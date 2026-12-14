import { db, now, uid, type Checkin, type InBody, type PainNote } from '../db.ts'
import { parseDateStr, toDateStr } from './dates.ts'

const addDays = (date: string, n: number) => {
  const d = parseDateStr(date)
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}

/** 체감 기록과 체성분(인바디) 저장·조회. 체감 기록 id는 세션 id와 같다(세션당 하나). */

export type CheckinInput = Omit<Checkin, 'id' | 'sessionId' | 'date' | 'createdAt' | 'updatedAt'>

/** 값이 없는 선택 필드는 지워서 저장한다(동기화되는 jsonb를 깔끔하게). */
function clean<T extends object>(o: T): T {
  const out = { ...o } as Record<string, unknown>
  for (const [k, v] of Object.entries(out)) {
    if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0 && k !== 'pains')) delete out[k]
  }
  return out as T
}

export async function saveCheckin(sessionId: string, input: CheckinInput): Promise<void> {
  const session = await db.sessions.get(sessionId)
  if (!session) throw new Error('세션을 찾을 수 없습니다.')
  const prev = await db.checkins.get(sessionId)
  const t = now()
  const row: Checkin = clean({
    ...input,
    id: sessionId,
    sessionId,
    date: session.date,
    pains: input.pains.filter((p) => p.area),
    createdAt: prev?.createdAt ?? t,
    updatedAt: t,
  })
  await db.checkins.put(row)
}

/** 새 체감 입력의 초깃값: 지난 기록의 수면 시간과, 이 세션에서 통증으로 남긴 부위 */
export async function checkinDefaults(sessionId: string): Promise<{ sleepHours: number; painAreas: string[] }> {
  const last = await db.checkins.orderBy('date').reverse().filter((c) => c.sleepHours != null).first()
  const entries = await db.entries.where('sessionId').equals(sessionId).toArray()
  const painAreas = [...new Set(entries.map((e) => e.painArea).filter((a): a is string => !!a))]
  return { sleepHours: last?.sleepHours ?? 7, painAreas }
}

export interface PainFollowUp {
  checkin: Checkin
  pain: PainNote
  index: number
}

/**
 * 다음 날 아침 통증 확인(K10.2) 대상: 어제(또는 그제) 운동에서 통증을 남겼고 아직 다음 날 상태를 묻지 않은 것.
 * 운동한 그날에는 묻지 않는다.
 */
export async function pendingPainFollowUps(today: string): Promise<PainFollowUp[]> {
  const rows = await db.checkins.where('date').between(addDays(today, -2), today, true, false).toArray()
  return rows.flatMap((checkin) =>
    checkin.pains.map((pain, index) => ({ checkin, pain, index })).filter((x) => x.pain.nextDay == null),
  )
}

export async function answerPainFollowUp(sessionId: string, index: number, nextDay: PainNote['nextDay'], nextDayScore?: number) {
  const c = await db.checkins.get(sessionId)
  if (!c) return
  const pains = c.pains.map((p, i) => (i === index ? clean({ ...p, nextDay, nextDayScore }) : p))
  await db.checkins.update(sessionId, { pains, updatedAt: now() })
}

export type InBodyInput = Omit<InBody, 'id' | 'createdAt' | 'updatedAt'>

export async function saveInBody(input: InBodyInput, id?: string): Promise<string> {
  const prev = id ? await db.inbody.get(id) : undefined
  const t = now()
  const row: InBody = clean({ ...input, id: id ?? uid(), createdAt: prev?.createdAt ?? t, updatedAt: t })
  if (row.segments) {
    const seg = Object.fromEntries(Object.entries(row.segments).filter(([, v]) => v != null && Number.isFinite(v)))
    if (Object.keys(seg).length) row.segments = seg
    else delete row.segments
  }
  // update가 아닌 put이라 지운 필드도 반영된다.
  await db.inbody.put(row)
  return row.id
}

export async function deleteInBody(id: string): Promise<void> {
  await db.inbody.delete(id)
}

/** 최신순 */
export async function listInBody(): Promise<InBody[]> {
  return (await db.inbody.toArray()).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
}

export interface WeekFeel {
  /** 체감을 남긴 운동 수 / 끝낸 운동 수 */
  recorded: number
  sleepAvg?: number
  sleepMin?: number
  fatigueAvg?: number
  sorenessAvg?: number
  conditionAvg?: number
  pains: { date: string; area: string; score: number; nextDay?: PainNote['nextDay']; nextDayScore?: number }[]
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined)

/** 주간 점검용 체감 요약 */
export function summarizeFeel(checkins: Checkin[]): WeekFeel {
  const nums = (k: 'sleepHours' | 'fatigue' | 'soreness' | 'condition') =>
    checkins.map((c) => c[k]).filter((v): v is NonNullable<typeof v> => v != null) as number[]
  const sleep = nums('sleepHours')
  return {
    recorded: checkins.length,
    sleepAvg: avg(sleep),
    sleepMin: sleep.length ? Math.min(...sleep) : undefined,
    fatigueAvg: avg(nums('fatigue')),
    sorenessAvg: avg(nums('soreness')),
    conditionAvg: avg(nums('condition')),
    pains: checkins
      .flatMap((c) => c.pains.map((p) => ({ date: c.date, ...p })))
      .sort((a, b) => a.date.localeCompare(b.date)),
  }
}
