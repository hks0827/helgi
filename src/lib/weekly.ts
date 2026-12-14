import { db, type BodyPart, type Entry } from '../db.ts'
import { parseDateStr, toDateStr } from './dates.ts'
import { toDraft } from './format.ts'
import { compare, isStalled, nextTarget, type Performance, type ProgressStatus, type Target } from './progression.ts'
import { resolveEquipment, setsOf, type ResolvedEquipment } from './records.ts'

/** 그 날짜가 속한 주의 월요일(YYYY-MM-DD, 로컬) */
export function weekStartOf(date: string): string {
  const d = parseDateStr(date)
  const diff = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - diff)
  return toDateStr(d)
}

export function addDays(date: string, n: number): string {
  const d = parseDateStr(date)
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}

function toPerformance(entry: Entry, date: string, sets: Awaited<ReturnType<typeof setsOf>>): Performance {
  return {
    date,
    completedAt: entry.completedAt ?? 0,
    status: entry.status === 'stopped' ? 'stopped' : 'done',
    sets: sets.map(toDraft),
    rir: entry.rir,
    painArea: entry.painArea,
  }
}

/** 기구 하나의 완료·중단 수행 전체(오래된 순) */
export async function performancesOf(equipmentId: string, excludeSessionId?: string): Promise<Performance[]> {
  const entries = (await db.entries.where('equipmentId').equals(equipmentId).toArray()).filter(
    (e) => (e.status === 'done' || e.status === 'stopped') && e.sessionId !== excludeSessionId,
  )
  const out: Performance[] = []
  for (const e of entries) {
    const session = await db.sessions.get(e.sessionId)
    if (!session) continue
    out.push(toPerformance(e, session.date, await setsOf(e.id)))
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.completedAt - b.completedAt)
}

/** 다음 수행 목표. 기록이 없으면 undefined */
export async function targetFor(eq: ResolvedEquipment, excludeSessionId?: string): Promise<Target | undefined> {
  const history = await performancesOf(eq.equipment.id, excludeSessionId)
  const last = history[history.length - 1]
  if (!last) return undefined
  const t = nextTarget(last, eq.loadType, eq.step, eq.name)
  return t.action === 'none' ? undefined : t
}

export interface ExerciseReview {
  eq: ResolvedEquipment
  gymName: string
  prev?: Performance
  cur: Performance
  status: ProgressStatus
  stalled: boolean
  target?: Target
}

export interface PartVolume {
  part: BodyPart
  sets: number
  sessions: number
}

export interface WeeklyReview {
  weekStart: string
  weekEnd: string
  sessionCount: number
  exercises: ExerciseReview[]
  /** 증량 또는 반복 증가 비율(비교 가능한 종목 기준, 0~1). 비교 대상이 없으면 undefined */
  overloadRate?: number
  comparable: number
  volume: PartVolume[]
  pains: { name: string; painArea: string; date: string; note?: string }[]
  rirMissing: number
}

const RANK: Record<ProgressStatus, number> = { pain: 0, down: 1, same: 2, 'reps-up': 3, 'load-up': 4, new: 5 }

/** 월요일부터 7일간의 주간 점검(K16) */
export async function buildWeeklyReview(weekStart: string): Promise<WeeklyReview> {
  const weekEnd = addDays(weekStart, 6)
  const sessions = (await db.sessions.where('date').between(weekStart, weekEnd, true, true).toArray()).filter((s) => s.endedAt > 0)
  const gyms = new Map((await db.gyms.toArray()).map((g) => [g.id, g.name]))

  const byEquipment = new Map<string, true>()
  const partSets = new Map<BodyPart, number>()
  const partSessions = new Map<BodyPart, Set<string>>()
  const pains: WeeklyReview['pains'] = []
  let rirMissing = 0

  for (const s of sessions) {
    const entries = (await db.entries.where('sessionId').equals(s.id).toArray()).filter((e) => e.status === 'done' || e.status === 'stopped')
    for (const e of entries) {
      const eq = await resolveEquipment(e.equipmentId)
      if (!eq) continue
      byEquipment.set(e.equipmentId, true)
      const part = eq.exercise.bodyPart
      if (eq.loadType !== 'cardio') {
        const n = await db.sets.where('entryId').equals(e.id).count()
        partSets.set(part, (partSets.get(part) ?? 0) + n)
        if (!partSessions.has(part)) partSessions.set(part, new Set())
        partSessions.get(part)!.add(s.id)
        if (e.status === 'done' && e.rir == null) rirMissing++
      }
      if (e.painArea) pains.push({ name: eq.name, painArea: e.painArea, date: s.date, note: e.note })
    }
  }

  const exercises: ExerciseReview[] = []
  for (const equipmentId of byEquipment.keys()) {
    const eq = await resolveEquipment(equipmentId)
    if (!eq || eq.loadType === 'cardio') continue
    const history = await performancesOf(equipmentId)
    const upto = history.filter((p) => p.date <= weekEnd)
    const thisWeek = upto.filter((p) => p.date >= weekStart)
    const cur = thisWeek[thisWeek.length - 1]
    if (!cur) continue
    // 이번 주 마지막 수행을 바로 직전 수행과 비교한다. 주 2회 하는 종목은 같은 주 안의 직전 수행이 비교 대상이 된다.
    const prev = upto[upto.indexOf(cur) - 1]
    const status = cur.painArea || thisWeek.some((p) => p.painArea) ? 'pain' : compare(prev, cur, eq.loadType)
    const t = nextTarget(cur, eq.loadType, eq.step, eq.name)
    exercises.push({
      eq,
      gymName: gyms.get(eq.equipment.gymId) ?? '',
      prev,
      cur,
      status,
      stalled: isStalled(upto, eq.loadType),
      target: t.action === 'none' ? undefined : t,
    })
  }
  exercises.sort((a, b) => RANK[a.status] - RANK[b.status] || a.eq.name.localeCompare(b.eq.name))

  const comparableList = exercises.filter((x) => x.status !== 'new')
  const progressed = comparableList.filter((x) => x.status === 'load-up' || x.status === 'reps-up').length
  const volume: PartVolume[] = [...partSets.entries()].map(([part, sets]) => ({ part, sets, sessions: partSessions.get(part)?.size ?? 0 }))

  return {
    weekStart,
    weekEnd,
    sessionCount: sessions.length,
    exercises,
    overloadRate: comparableList.length > 0 ? progressed / comparableList.length : undefined,
    comparable: comparableList.length,
    volume,
    pains,
    rirMissing,
  }
}
