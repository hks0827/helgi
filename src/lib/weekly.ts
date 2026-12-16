import { db, type BodyPart, type Entry, type InBody } from '../db.ts'
import { summarizeFeel, type WeekFeel } from './body.ts'
import { parseDateStr, toDateStr } from './dates.ts'
import { compare, fromCoach, isStalled, nextTarget, type Performance, type ProgressStatus, type Target } from './progression.ts'
import { contributionOf, MUSCLES, type Contribution, type Muscle } from './muscles.ts'
import { loadHistory, loadSetsByEntry, resolveEquipmentMany, type TimelineItem } from './history.ts'
import type { ResolvedEquipment } from './records.ts'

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

export interface ExerciseReview {
  eq: ResolvedEquipment
  gymName: string
  prev?: Performance
  cur: Performance
  status: ProgressStatus
  stalled: boolean
  target?: Target
}

export interface MuscleVolume {
  muscle: Muscle
  /** 분수 집계(주동 1, 보조 0.5) */
  sets: number
  /** 주동근으로 수행한 세트 */
  direct: number
  sessions: number
  sources: { name: string; sets: number; share: number }[]
}

export interface WeeklyReview {
  weekStart: string
  weekEnd: string
  sessionCount: number
  exercises: ExerciseReview[]
  /** 증량 또는 반복 증가 비율(비교 가능한 종목 기준, 0~1). 비교 대상이 없으면 undefined */
  overloadRate?: number
  comparable: number
  volume: MuscleVolume[]
  /** 이름 규칙에 없어 부위로 추정한 종목 */
  guessed: { name: string; part: BodyPart; c: Contribution }[]
  pains: { name: string; painArea: string; date: string; note?: string }[]
  rirMissing: number
  /** 이번 주 운동에 남긴 체감 기록 요약 */
  feel: WeekFeel
  /** 이번 주 마지막 체성분 측정과 그 직전 측정 */
  inbody?: { cur: InBody; prev?: InBody }
}

const RANK: Record<ProgressStatus, number> = { pain: 0, down: 1, same: 2, 'reps-up': 3, 'load-up': 4, new: 5 }

/** 월요일부터 7일간의 주간 점검(K16) */
export async function buildWeeklyReview(weekStart: string): Promise<WeeklyReview> {
  const weekEnd = addDays(weekStart, 6)
  const sessions = (await db.sessions.where('date').between(weekStart, weekEnd, true, true).toArray()).filter((s) => s.endedAt > 0)
  const gyms = new Map((await db.gyms.toArray()).map((g) => [g.id, g.name]))

  // 이 주의 기록을 한꺼번에 읽어 세션별로 묶는다(세션 안에서는 Entry id 순).
  const weekEntries = sessions.length
    ? (await db.entries.where('sessionId').anyOf(sessions.map((s) => s.id)).toArray()).filter(
        (e) => e.status === 'done' || e.status === 'stopped',
      )
    : []
  const entriesBySession = new Map<string, Entry[]>()
  for (const e of weekEntries) entriesBySession.set(e.sessionId, [...(entriesBySession.get(e.sessionId) ?? []), e])
  const [eqs, weekSets] = await Promise.all([
    resolveEquipmentMany(weekEntries.map((e) => e.equipmentId)),
    loadSetsByEntry(weekEntries.map((e) => e.id)),
  ])

  const byEquipment = new Map<string, true>()
  const vol = new Map<Muscle, MuscleVolume & { sessionIds: Set<string> }>()
  const guessed = new Map<string, { name: string; part: BodyPart; c: Contribution }>()
  const pains: WeeklyReview['pains'] = []
  let rirMissing = 0

  for (const s of sessions) {
    for (const e of entriesBySession.get(s.id) ?? []) {
      const eq = eqs.get(e.equipmentId)
      if (!eq) continue
      byEquipment.set(e.equipmentId, true)
      const part = eq.exercise.bodyPart
      if (eq.loadType !== 'cardio') {
        const n = (weekSets.get(e.id) ?? []).filter((x) => (x.reps ?? 0) > 0).length
        const { c, guessed: g } = contributionOf(eq.name, part)
        if (g) guessed.set(eq.name, { name: eq.name, part, c })
        for (const [m, share] of Object.entries(c) as [Muscle, number][]) {
          let v = vol.get(m)
          if (!v) vol.set(m, (v = { muscle: m, sets: 0, direct: 0, sessions: 0, sources: [], sessionIds: new Set() }))
          v.sets += n * share
          if (share === 1) v.direct += n
          v.sessionIds.add(s.id)
          const src = v.sources.find((x) => x.name === eq.name && x.share === share)
          if (src) src.sets += n
          else v.sources.push({ name: eq.name, sets: n, share })
        }
        if (e.status === 'done' && e.rir == null) rirMissing++
      }
      if (e.painArea) pains.push({ name: eq.name, painArea: e.painArea, date: s.date, note: e.note })
    }
  }

  const exercises: ExerciseReview[] = []
  const past = await loadHistory([...byEquipment.keys()])
  // 이번 주 마지막 수행까지의 순서. 비교와 정체 판단에는 마지막 4회만 쓰므로 그 세트만 읽는다.
  const timelines = new Map<string, TimelineItem[]>()
  for (const equipmentId of byEquipment.keys()) {
    const eq = eqs.get(equipmentId)
    if (!eq || eq.loadType === 'cardio') continue
    timelines.set(equipmentId, past.timeline(equipmentId).filter((x) => x.session.date <= weekEnd))
  }
  await past.loadSets([...timelines.values()].flatMap((t) => t.slice(-4)))
  for (const [equipmentId, upto] of timelines) {
    const eq = eqs.get(equipmentId)!
    const thisWeek = upto.filter((x) => x.session.date >= weekStart)
    if (!thisWeek.length) continue
    // thisWeek은 upto의 끝부분이므로 이번 주 마지막 수행(cur)은 upto의 마지막이다.
    // 주 2회 하는 종목은 같은 주 안의 직전 수행이 비교 대상(prev)이 된다.
    const tail = upto.slice(-4).map((x) => past.performance(x))
    const cur = tail[tail.length - 1]
    const prev = tail.length >= 2 ? tail[tail.length - 2] : undefined
    const status = cur.painArea || thisWeek.some((x) => x.entry.painArea) ? 'pain' : compare(prev, cur, eq.loadType)
    const t = nextTarget(cur, eq.loadType, eq.step, eq.name)
    exercises.push({
      eq,
      gymName: gyms.get(eq.equipment.gymId) ?? '',
      prev,
      cur,
      status,
      // 마지막 4회만 넘겨도 같다(4회 미만이면 정체 아님, 아니면 마지막 4회로 판단).
      stalled: isStalled(tail, eq.loadType),
      target: t.action === 'none' ? undefined : t,
    })
  }
  // 다음 주 코치 목표가 저장돼 있으면 규칙 목표 대신 보여 준다.
  const nextCoach = new Map((await db.targets.where('weekStart').equals(addDays(weekStart, 7)).toArray()).map((t) => [t.equipmentId, t]))
  for (const x of exercises) {
    const ct = nextCoach.get(x.eq.equipment.id)
    if (ct) x.target = fromCoach(ct, x.eq.loadType, x.eq.name)
  }
  exercises.sort((a, b) => RANK[a.status] - RANK[b.status] || a.eq.name.localeCompare(b.eq.name))

  const comparableList = exercises.filter((x) => x.status !== 'new')
  const progressed = comparableList.filter((x) => x.status === 'load-up' || x.status === 'reps-up').length
  const volume: MuscleVolume[] = MUSCLES.filter((m) => vol.has(m)).map((m) => {
    const { sessionIds, ...v } = vol.get(m)!
    return { ...v, sessions: sessionIds.size, sources: v.sources.sort((a, b) => b.share - a.share || b.sets - a.sets) }
  })

  const checkins = (await db.checkins.bulkGet(sessions.map((s) => s.id))).filter((c) => !!c)
  const measured = (await db.inbody.where('date').belowOrEqual(weekEnd).toArray()).sort((a, b) => a.date.localeCompare(b.date))
  const cur = measured[measured.length - 1]
  const inbody = cur && cur.date >= weekStart ? { cur, prev: measured[measured.length - 2] } : undefined

  return {
    weekStart,
    weekEnd,
    sessionCount: sessions.length,
    feel: summarizeFeel(checkins),
    inbody,
    exercises,
    overloadRate: comparableList.length > 0 ? progressed / comparableList.length : undefined,
    comparable: comparableList.length,
    volume,
    guessed: [...guessed.values()],
    pains,
    rirMissing,
  }
}

export interface WeekTrend {
  weekStart: string
  sessions: number
  /** 유산소를 뺀 완료·중단 세트 수(횟수가 있는 세트) */
  sets: number
}

/** endWeekStart까지 n주의 주별 운동 횟수와 세트 수. 점검 탭 위 막대에 쓴다. */
export async function weeklyTrend(endWeekStart: string, n: number): Promise<WeekTrend[]> {
  const start = addDays(endWeekStart, -7 * (n - 1))
  const sessions = (await db.sessions.where('date').between(start, addDays(endWeekStart, 6), true, true).toArray()).filter((s) => s.endedAt > 0)
  const entries = (await Promise.all(sessions.map((s) => db.entries.where('sessionId').equals(s.id).toArray())))
    .flat()
    .filter((e) => e.status === 'done' || e.status === 'stopped')
  const [eqs, sets] = await Promise.all([resolveEquipmentMany(entries.map((e) => e.equipmentId)), loadSetsByEntry(entries.map((e) => e.id))])
  const weekOf = new Map(sessions.map((s) => [s.id, weekStartOf(s.date)]))
  const out = Array.from({ length: n }, (_, i) => ({ weekStart: addDays(start, 7 * i), sessions: 0, sets: 0 }))
  const byWeek = new Map(out.map((w) => [w.weekStart, w]))
  for (const s of sessions) byWeek.get(weekOf.get(s.id)!)!.sessions++
  for (const e of entries) {
    if (eqs.get(e.equipmentId)?.loadType === 'cardio') continue
    const w = byWeek.get(weekOf.get(e.sessionId)!)
    if (w) w.sets += (sets.get(e.id) ?? []).filter((x) => (x.reps ?? 0) > 0).length
  }
  return out
}
