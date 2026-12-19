import { db, type BodyPart, type Entry, type LoadType, type Session, type Slot } from '../db.ts'
import { addDays, weekStartOf } from './weekly.ts'
import { parseDateStr, toDateStr } from './dates.ts'
import { isWeight, toDraft, type SetDraft } from './format.ts'
import { compare, loadOf, type ProgressStatus } from './progression.ts'
import { contributionOf, MUSCLES, type Muscle } from './muscles.ts'
import { loadHistory, loadSetsByEntry, resolveEquipmentMany, toPerformance, type History, type TimelineItem } from './history.ts'
import type { ResolvedEquipment } from './records.ts'

/**
 * 운동 뒤 집계와 분석(종목 상세, 여러 주 추이, 월간 리포트, 운동 직후 요약).
 * 계산은 같은 기구끼리만 비교한다. kg, lb, 핀은 서로 환산하지 않는다(K6.5).
 * 예외는 세션 전체의 무게 볼륨 하나로, 헬스장이 섞인 운동끼리 견주려고 lb를 kg로 환산해 더한다.
 */

const LB_TO_KG = 0.45359237
const round1 = (n: number) => Math.round(n * 10) / 10

/** 한 번의 수행(Entry 하나)의 숫자 요약 */
export interface PerfStat {
  /** 작업 세트(횟수가 있는 세트) 수 */
  sets: number
  totalReps: number
  /** 가장 무거운 부하(무게 또는 핀). 맨몸은 0 */
  topLoad: number
  /** 가장 무거운 부하에서 한 세트 최고 반복 */
  topReps: number
  /** 세트 한 번의 최고 반복(맨몸 PR) */
  maxReps: number
  /** kg/lb만. 세트마다 Epley(무게 x (1 + 반복/30)) 중 최고. RIR은 넣지 않는다 */
  e1rm?: number
  /** 부하 x 반복 합. 무게는 그 단위, 핀은 핀 번호 x 반복, 맨몸은 총 반복 */
  volume: number
  /** 부하별 한 세트 최고 반복 */
  repsByLoad: Map<number, number>
}

/** 기구 단위와 다른 단위로 남은 세트(기구 단위를 바꾼 경우)는 뺀다. */
function usable(d: SetDraft, loadType: LoadType): boolean {
  if ((d.reps ?? 0) <= 0) return false
  if (isWeight(loadType)) return (d.unit ?? loadType) === loadType
  return true
}

export function perfStat(sets: SetDraft[], loadType: LoadType): PerfStat | undefined {
  if (loadType === 'cardio') return undefined
  const work = sets.filter((d) => usable(d, loadType))
  if (!work.length) return undefined
  const repsByLoad = new Map<number, number>()
  let topLoad = 0
  let e1rm: number | undefined
  let volume = 0
  let totalReps = 0
  for (const d of work) {
    const load = loadOf(d, loadType)
    const reps = d.reps ?? 0
    totalReps += reps
    volume += loadType === 'bodyweight' ? reps : load * reps
    topLoad = Math.max(topLoad, load)
    repsByLoad.set(load, Math.max(repsByLoad.get(load) ?? 0, reps))
    if (isWeight(loadType) && load > 0) e1rm = Math.max(e1rm ?? 0, load * (1 + reps / 30))
  }
  return {
    sets: work.length,
    totalReps,
    topLoad,
    topReps: repsByLoad.get(topLoad) ?? 0,
    maxReps: Math.max(...work.map((d) => d.reps ?? 0)),
    e1rm: e1rm == null ? undefined : round1(e1rm),
    volume: round1(volume),
    repsByLoad,
  }
}

/** 부하 표기: "40kg", "6번핀", 맨몸은 "" */
export function loadText(load: number, loadType: LoadType): string {
  if (isWeight(loadType)) return `${fmt(load)}${loadType}`
  if (loadType === 'pin') return `${load}번핀`
  return ''
}

export const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''))

export type PRKind = 'e1rm' | 'load' | 'reps' | 'volume'

export interface PR {
  kind: PRKind
  /** "e1RM 52.5kg", "40kg 12회" */
  label: string
  /** 이전 최고. "이전 50kg" */
  before: string
}

/**
 * 지난 기록(prior) 모두와 비교한 이번 수행의 개인 기록. 첫 기록은 PR로 치지 않는다.
 * 무게별 최고 반복은 그 무게로 해 본 적이 있을 때만 센다(처음 든 무게는 최고 무게 PR로 잡힌다).
 */
export function findPRs(prior: PerfStat[], cur: PerfStat, loadType: LoadType): PR[] {
  if (!prior.length) return []
  const out: PR[] = []
  const best = (f: (p: PerfStat) => number | undefined) => Math.max(0, ...prior.map((p) => f(p) ?? 0))
  if (loadType === 'bodyweight') {
    const reps = best((p) => p.maxReps)
    if (cur.maxReps > reps) out.push({ kind: 'reps', label: `한 세트 ${cur.maxReps}회`, before: `이전 ${reps}회` })
    const vol = best((p) => p.totalReps)
    if (cur.totalReps > vol) out.push({ kind: 'volume', label: `총 ${cur.totalReps}회`, before: `이전 ${vol}회` })
    return out
  }
  const unit = isWeight(loadType) ? loadType : ''
  if (cur.e1rm != null) {
    const e = best((p) => p.e1rm)
    if (cur.e1rm > e) out.push({ kind: 'e1rm', label: `e1RM ${fmt(cur.e1rm)}${unit}`, before: `이전 ${fmt(e)}${unit}` })
  }
  const top = best((p) => p.topLoad)
  if (cur.topLoad > top) {
    out.push({ kind: 'load', label: `최고 ${loadText(cur.topLoad, loadType)} x ${cur.topReps}회`, before: `이전 ${loadText(top, loadType)}` })
  }
  for (const [load, reps] of [...cur.repsByLoad].sort((a, b) => b[0] - a[0])) {
    if (load > top) continue
    const prev = Math.max(0, ...prior.map((p) => p.repsByLoad.get(load) ?? 0))
    if (prev > 0 && reps > prev) out.push({ kind: 'reps', label: `${loadText(load, loadType)} ${reps}회`, before: `이전 ${prev}회` })
  }
  const vol = best((p) => p.volume)
  if (cur.volume > vol) {
    const v = loadType === 'pin' ? `${fmt(cur.volume)}(핀 x 회)` : `${fmt(cur.volume)}${unit}`
    out.push({ kind: 'volume', label: `볼륨 ${v}`, before: `이전 ${fmt(vol)}${unit}` })
  }
  return out
}

/* ───────────────────────── 종목 상세 ───────────────────────── */

export interface ExercisePoint {
  entry: Entry
  session: Session
  sets: SetDraft[]
  /** 유산소는 없음 */
  stat?: PerfStat
  /** 이 수행에서 세운 PR(그 전 기록과 비교) */
  prs: PR[]
}

export interface EquipmentDetail {
  eq: ResolvedEquipment
  gymName: string
  /** 날짜순(오래된 것부터). 횟수 있는 세트가 없는 근력 기록은 빠진다 */
  points: ExercisePoint[]
  best?: {
    e1rm?: ExercisePoint
    load?: ExercisePoint
    volume?: ExercisePoint
    reps?: ExercisePoint
  }
  /** 부하별 최고 반복(무거운 순) */
  repRecords: { load: number; reps: number; date: string }[]
}

/** 한 동작의 기구(헬스장)별 추이와 개인 기록 */
export async function buildExerciseDetail(exerciseId: string): Promise<EquipmentDetail[]> {
  const eqRows = await db.equipment.where('exerciseId').equals(exerciseId).toArray()
  const [eqs, gyms, history] = await Promise.all([
    resolveEquipmentMany(eqRows.map((e) => e.id)),
    db.gyms.toArray(),
    loadHistory(eqRows.map((e) => e.id)),
  ])
  const gymName = new Map(gyms.map((g) => [g.id, g.name]))
  const timelines = new Map([...eqs.keys()].map((id) => [id, history.timeline(id).filter((x) => x.session.endedAt > 0)]))
  await history.loadSets([...timelines.values()].flat())
  const out: EquipmentDetail[] = []
  for (const [id, timeline] of timelines) {
    const eq = eqs.get(id)!
    const points: ExercisePoint[] = []
    for (const item of timeline) {
      const sets = history.sets.get(item.entry.id)!.map(toDraft)
      const stat = perfStat(sets, eq.loadType)
      if (!stat && eq.loadType !== 'cardio') continue
      const prior = points.flatMap((p) => (p.stat ? [p.stat] : []))
      points.push({ ...item, sets, stat, prs: stat ? findPRs(prior, stat, eq.loadType) : [] })
    }
    const pick = (f: (s: PerfStat) => number | undefined) =>
      points.reduce<ExercisePoint | undefined>((b, p) => (p.stat && (f(p.stat) ?? 0) > (b?.stat ? (f(b.stat) ?? 0) : 0) ? p : b), undefined)
    const byLoad = new Map<number, { load: number; reps: number; date: string }>()
    for (const p of points) {
      for (const [load, reps] of p.stat?.repsByLoad ?? []) {
        const cur = byLoad.get(load)
        if (!cur || reps > cur.reps) byLoad.set(load, { load, reps, date: p.session.date })
      }
    }
    out.push({
      eq,
      gymName: gymName.get(eq.equipment.gymId) ?? '',
      points,
      best:
        points.length && eq.loadType !== 'cardio'
          ? {
              e1rm: pick((s) => s.e1rm),
              load: eq.loadType === 'bodyweight' ? undefined : pick((s) => s.topLoad * 1000 + s.topReps),
              volume: pick((s) => s.volume),
              reps: eq.loadType === 'bodyweight' ? pick((s) => s.maxReps) : undefined,
            }
          : undefined,
      repRecords: eq.loadType === 'bodyweight' || eq.loadType === 'cardio' ? [] : [...byLoad.values()].sort((a, b) => b.load - a.load),
    })
  }
  // 기록이 많은 기구부터
  return out.sort((a, b) => b.points.length - a.points.length || a.gymName.localeCompare(b.gymName))
}

/* ───────────────────────── 기간 기록 읽기 ───────────────────────── */

interface RangeData {
  sessions: Session[]
  entries: Entry[]
  eqs: Map<string, ResolvedEquipment>
  sets: Map<string, SetDraft[]>
}

/** from~to(포함) 날짜의 끝난 세션과 완료·중단 종목, 세트 */
async function loadRange(from: string, to: string): Promise<RangeData> {
  const sessions = (await db.sessions.where('date').between(from, to, true, true).toArray()).filter((s) => s.endedAt > 0)
  const entries = (await Promise.all(sessions.map((s) => db.entries.where('sessionId').equals(s.id).toArray())))
    .flat()
    .filter((e) => e.status === 'done' || e.status === 'stopped')
  const [eqs, raw] = await Promise.all([resolveEquipmentMany(entries.map((e) => e.equipmentId)), loadSetsByEntry(entries.map((e) => e.id))])
  const sets = new Map([...raw].map(([id, list]) => [id, list.map(toDraft)]))
  return { sessions, entries, eqs, sets }
}

/** 근육별 세트(주동 1, 보조 0.5). 유산소는 뺀다. */
function addMuscleSets(target: Map<Muscle, number>, eq: ResolvedEquipment, sets: SetDraft[]) {
  if (eq.loadType === 'cardio') return
  const n = sets.filter((x) => (x.reps ?? 0) > 0).length
  const { c } = contributionOf(eq.name, eq.exercise.bodyPart)
  for (const [m, share] of Object.entries(c) as [Muscle, number][]) target.set(m, (target.get(m) ?? 0) + n * share)
}

const workSets = (eq: ResolvedEquipment | undefined, sets: SetDraft[] | undefined) =>
  !eq || eq.loadType === 'cardio' ? 0 : (sets ?? []).filter((x) => (x.reps ?? 0) > 0).length

/* ───────────────────────── 여러 주 추이 ───────────────────────── */

export interface WeekPoint {
  weekStart: string
  sessions: number
  sets: number
  /** 증량 또는 반복 증가 비율(0~1). 비교할 종목이 없으면 undefined */
  overloadRate?: number
  comparable: number
  muscles: Map<Muscle, number>
}

export interface Trends {
  weeks: WeekPoint[]
  /** 기간 안에 한 번이라도 나온 근육(정해진 순서) */
  muscles: Muscle[]
}

/**
 * endWeekStart까지 n주의 주별 세트, 근육별 세트, 과부하율.
 * 과부하율은 점검 탭과 같은 방식이다: 그 주에 한 기구마다 그 주 마지막 수행을 바로 앞 수행과 비교하고,
 * 그 주에 통증 기록이 있으면 '통증'으로 본다. 신규(앞 수행 없음)는 분모에서 뺀다.
 */
export async function buildTrends(endWeekStart: string, n: number): Promise<Trends> {
  const start = addDays(endWeekStart, -7 * (n - 1))
  const end = addDays(endWeekStart, 6)
  const { sessions, entries, eqs, sets } = await loadRange(start, end)
  const weeks: WeekPoint[] = Array.from({ length: n }, (_, i) => ({
    weekStart: addDays(start, 7 * i),
    sessions: 0,
    sets: 0,
    comparable: 0,
    muscles: new Map(),
  }))
  const byWeek = new Map(weeks.map((w) => [w.weekStart, w]))
  const sessionById = new Map(sessions.map((s) => [s.id, s]))
  for (const s of sessions) byWeek.get(weekStartOf(s.date))!.sessions++
  // 주별로 나온 기구와 통증
  const done = new Map<string, Map<string, boolean>>()
  for (const e of entries) {
    const s = sessionById.get(e.sessionId)!
    const w = byWeek.get(weekStartOf(s.date))!
    const eq = eqs.get(e.equipmentId)
    if (!eq) continue
    w.sets += workSets(eq, sets.get(e.id))
    addMuscleSets(w.muscles, eq, sets.get(e.id) ?? [])
    if (eq.loadType === 'cardio') continue
    let m = done.get(w.weekStart)
    if (!m) done.set(w.weekStart, (m = new Map()))
    m.set(e.equipmentId, (m.get(e.equipmentId) ?? false) || !!e.painArea)
  }

  // 과부하율: 기구별 전체 수행 순서에서 주마다 마지막 수행과 그 앞 수행을 비교한다.
  const history = await loadHistory([...new Set([...done.values()].flatMap((m) => [...m.keys()]))])
  const pairs: { week: WeekPoint; eq: ResolvedEquipment; pain: boolean; cur: TimelineItem; prev?: TimelineItem }[] = []
  for (const [weekStart, m] of done) {
    const weekEnd = addDays(weekStart, 6)
    for (const [equipmentId, pain] of m) {
      const upto = history.timeline(equipmentId).filter((x) => x.session.date <= weekEnd)
      if (!upto.length) continue
      pairs.push({ week: byWeek.get(weekStart)!, eq: eqs.get(equipmentId)!, pain, cur: upto[upto.length - 1], prev: upto[upto.length - 2] })
    }
  }
  await history.loadSets(pairs.flatMap((p) => [p.cur, p.prev]))
  const progressed = new Map<WeekPoint, number>()
  for (const p of pairs) {
    const cur = history.performance(p.cur)
    const status: ProgressStatus = cur.painArea || p.pain ? 'pain' : compare(p.prev && history.performance(p.prev), cur, p.eq.loadType)
    if (status === 'new') continue
    p.week.comparable++
    if (status === 'load-up' || status === 'reps-up') progressed.set(p.week, (progressed.get(p.week) ?? 0) + 1)
  }
  for (const w of weeks) if (w.comparable) w.overloadRate = (progressed.get(w) ?? 0) / w.comparable
  const seen = new Set(weeks.flatMap((w) => [...w.muscles.keys()]))
  return { weeks, muscles: MUSCLES.filter((m) => seen.has(m)) }
}

/* ───────────────────────── 월간 리포트 ───────────────────────── */

export interface DaySession {
  id: string
  slot: Slot
  gymName: string
  bodyParts: BodyPart[]
  sets: number
  exercises: number
}

export interface GroupStat {
  gymName: string
  slot: Slot
  sessions: number
  sets: number
  /** 걸린 시간을 아는 운동의 평균(분) */
  avgMin?: number
  parts: { part: BodyPart; n: number }[]
}

export interface MonthPR {
  date: string
  sessionId: string
  name: string
  exerciseId: string
  pr: PR
}

export interface MonthReport {
  /** YYYY-MM */
  month: string
  first: string
  last: string
  sessions: number
  days: number
  sets: number
  avgMin?: number
  byDate: Map<string, DaySession[]>
  groups: GroupStat[]
  muscles: { muscle: Muscle; sets: number; perWeek: number }[]
  parts: { part: BodyPart; n: number }[]
  prs: MonthPR[]
  prev: { sessions: number; sets: number }
}

const durationMin = (s: Session) => {
  const min = Math.round((s.endedAt - s.startedAt) / 60000)
  return min > 0 && min <= 360 ? min : undefined
}

export function monthBounds(month: string): { first: string; last: string } {
  const first = `${month}-01`
  const d = parseDateStr(first)
  d.setMonth(d.getMonth() + 1)
  d.setDate(0)
  return { first, last: toDateStr(d) }
}

export function shiftMonth(month: string, delta: number): string {
  const d = parseDateStr(`${month}-01`)
  d.setMonth(d.getMonth() + delta)
  return toDateStr(d).slice(0, 7)
}

export async function buildMonthReport(month: string): Promise<MonthReport> {
  const { first, last } = monthBounds(month)
  const prevBounds = monthBounds(shiftMonth(month, -1))
  const [{ sessions, entries, eqs, sets }, prevRange, gyms] = await Promise.all([
    loadRange(first, last),
    loadRange(prevBounds.first, prevBounds.last),
    db.gyms.toArray(),
  ])
  const gymName = new Map(gyms.map((g) => [g.id, g.name]))
  const bySession = new Map<string, Entry[]>()
  for (const e of entries) bySession.set(e.sessionId, [...(bySession.get(e.sessionId) ?? []), e])
  const sessionSets = (s: Session) => (bySession.get(s.id) ?? []).reduce((n, e) => n + workSets(eqs.get(e.equipmentId), sets.get(e.id)), 0)

  const byDate = new Map<string, DaySession[]>()
  const groups = new Map<string, GroupStat & { mins: number[]; partCount: Map<BodyPart, number> }>()
  const partCount = new Map<BodyPart, number>()
  const muscles = new Map<Muscle, number>()
  let total = 0
  const mins: number[] = []
  for (const s of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    const n = sessionSets(s)
    total += n
    const list = bySession.get(s.id) ?? []
    byDate.set(s.date, [
      ...(byDate.get(s.date) ?? []),
      { id: s.id, slot: s.slot, gymName: gymName.get(s.gymId) ?? '', bodyParts: s.bodyParts, sets: n, exercises: list.length },
    ])
    const key = `${s.gymId}:${s.slot}`
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { gymName: gymName.get(s.gymId) ?? '', slot: s.slot, sessions: 0, sets: 0, parts: [], mins: [], partCount: new Map() }))
    g.sessions++
    g.sets += n
    const min = durationMin(s)
    if (min) {
      g.mins.push(min)
      mins.push(min)
    }
    for (const p of s.bodyParts) {
      g.partCount.set(p, (g.partCount.get(p) ?? 0) + 1)
      partCount.set(p, (partCount.get(p) ?? 0) + 1)
    }
    for (const e of list) {
      const eq = eqs.get(e.equipmentId)
      if (eq) addMuscleSets(muscles, eq, sets.get(e.id) ?? [])
    }
  }
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : undefined)
  const sortParts = (m: Map<BodyPart, number>) => [...m].map(([part, n]) => ({ part, n })).sort((a, b) => b.n - a.n)
  // 주 평균은 지나간 날만으로 나눈다(이번 달이면 오늘까지).
  const today = toDateStr()
  const elapsed = today < first ? 0 : parseDateStr(today < last ? today : last).getDate()
  const weeksInMonth = Math.max(1, elapsed) / 7

  // 이달 PR: 이달에 한 기구의 전체 기록을 읽어 이달 수행마다 그 전 기록과 비교한다.
  const prs: MonthPR[] = []
  const monthEq = [...new Set(entries.map((e) => e.equipmentId))].filter((id) => {
    const t = eqs.get(id)?.loadType
    return t && t !== 'cardio'
  })
  const history = await loadHistory(monthEq)
  const timelines = new Map(monthEq.map((id) => [id, history.timeline(id).filter((x) => x.session.endedAt > 0 && x.session.date <= last)]))
  await history.loadSets([...timelines.values()].flat())
  for (const [id, timeline] of timelines) {
    const eq = eqs.get(id)!
    const prior: PerfStat[] = []
    for (const item of timeline) {
      const stat = perfStat(history.sets.get(item.entry.id)!.map(toDraft), eq.loadType)
      if (!stat) continue
      if (item.session.date >= first) {
        for (const pr of findPRs(prior, stat, eq.loadType)) {
          prs.push({ date: item.session.date, sessionId: item.session.id, name: eq.name, exerciseId: eq.exercise.id, pr })
        }
      }
      prior.push(stat)
    }
  }
  prs.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name))

  const prevSets = prevRange.entries.reduce((n, e) => n + workSets(prevRange.eqs.get(e.equipmentId), prevRange.sets.get(e.id)), 0)
  return {
    month,
    first,
    last,
    sessions: sessions.length,
    days: byDate.size,
    sets: total,
    avgMin: avg(mins),
    byDate,
    groups: [...groups.values()]
      .map(({ mins: m, partCount: pc, ...g }) => ({ ...g, avgMin: avg(m), parts: sortParts(pc) }))
      .sort((a, b) => b.sessions - a.sessions),
    muscles: MUSCLES.filter((m) => muscles.has(m)).map((m) => ({ muscle: m, sets: muscles.get(m)!, perWeek: muscles.get(m)! / weeksInMonth })),
    parts: sortParts(partCount),
    prs,
    prev: { sessions: prevRange.sessions.length, sets: prevSets },
  }
}

/* ───────────────────────── 운동 직후 요약 ───────────────────────── */

export interface SessionInsight {
  prs: { name: string; exerciseId: string; prs: PR[] }[]
  /** 직전 수행 대비 상태별 종목 이름 */
  progress: Partial<Record<ProgressStatus, string[]>>
  /** 직전 같은 부위 운동과의 비교 */
  previous?: {
    session: Session
    gymName: string
    sets: [number, number]
    reps: [number, number]
    /** kg 환산 무게 x 반복 합(핀, 맨몸 제외) */
    volumeKg: [number, number]
  }
}

function sessionTotals(list: Entry[], eqs: Map<string, ResolvedEquipment>, sets: Map<string, SetDraft[]>) {
  let n = 0
  let reps = 0
  let kg = 0
  for (const e of list) {
    const eq = eqs.get(e.equipmentId)
    if (!eq || eq.loadType === 'cardio') continue
    for (const d of sets.get(e.id) ?? []) {
      if ((d.reps ?? 0) <= 0) continue
      n++
      reps += d.reps!
      if (d.weight != null && isWeight(eq.loadType)) kg += d.weight * d.reps! * ((d.unit ?? eq.loadType) === 'lb' ? LB_TO_KG : 1)
    }
  }
  return { sets: n, reps, kg: Math.round(kg) }
}

/** 운동 하나의 PR, 직전 수행 대비 진행, 직전 같은 부위 운동과의 볼륨 비교 */
export async function buildSessionInsight(sessionId: string): Promise<SessionInsight | undefined> {
  const session = await db.sessions.get(sessionId)
  if (!session) return undefined
  const entries = (await db.entries.where('sessionId').equals(sessionId).toArray())
    .filter((e) => e.status === 'done' || e.status === 'stopped')
    .sort((a, b) => a.order - b.order)
  const [eqs, raw] = await Promise.all([resolveEquipmentMany(entries.map((e) => e.equipmentId)), loadSetsByEntry(entries.map((e) => e.id))])
  const sets = new Map([...raw].map(([id, list]) => [id, list.map(toDraft)]))

  // 이 운동보다 앞선 기록만 본다(지난 날짜로 넣은 운동도 그날 기준).
  const ids = entries.map((e) => e.equipmentId).filter((id) => eqs.get(id) && eqs.get(id)!.loadType !== 'cardio')
  const history: History = await loadHistory(ids, sessionId, session)
  const timelines = new Map(ids.map((id) => [id, history.timeline(id)]))
  await history.loadSets([...timelines.values()].flat())

  const prs: SessionInsight['prs'] = []
  const progress: SessionInsight['progress'] = {}
  for (const e of entries) {
    const eq = eqs.get(e.equipmentId)
    const timeline = timelines.get(e.equipmentId)
    if (!eq || !timeline) continue
    const cur = sets.get(e.id) ?? []
    const stat = perfStat(cur, eq.loadType)
    if (!stat) continue
    const prior = timeline.map((x) => perfStat(history.sets.get(x.entry.id)!.map(toDraft), eq.loadType)).filter((p): p is PerfStat => !!p)
    const found = findPRs(prior, stat, eq.loadType)
    if (found.length) prs.push({ name: eq.name, exerciseId: eq.exercise.id, prs: found })
    const last = timeline[timeline.length - 1]
    const status = compare(last && history.performance(last), toPerformance(e, session.date, raw.get(e.id) ?? []), eq.loadType)
    ;(progress[status] ??= []).push(eq.name)
  }

  // 직전 같은 부위 운동(헬스장 무관)
  let previous: SessionInsight['previous']
  if (session.bodyParts.length) {
    const before = (await db.sessions.where('startedAt').below(session.startedAt).toArray())
      .filter((s) => s.endedAt > 0 && s.id !== sessionId && s.bodyParts.some((p) => session.bodyParts.includes(p)))
      .sort((a, b) => b.startedAt - a.startedAt)[0]
    if (before) {
      const prevEntries = (await db.entries.where('sessionId').equals(before.id).toArray()).filter(
        (e) => e.status === 'done' || e.status === 'stopped',
      )
      const [peqs, praw, gym] = await Promise.all([
        resolveEquipmentMany(prevEntries.map((e) => e.equipmentId)),
        loadSetsByEntry(prevEntries.map((e) => e.id)),
        db.gyms.get(before.gymId),
      ])
      const a = sessionTotals(prevEntries, peqs, new Map([...praw].map(([id, l]) => [id, l.map(toDraft)])))
      const b = sessionTotals(entries, eqs, sets)
      previous = { session: before, gymName: gym?.name ?? '', sets: [a.sets, b.sets], reps: [a.reps, b.reps], volumeKg: [a.kg, b.kg] }
    }
  }
  return { prs, progress, previous }
}
