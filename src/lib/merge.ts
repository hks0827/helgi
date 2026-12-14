import type { CoachTarget, Checkin, Entry, Equipment, Exercise, Gym, InBody, Session, SetRecord, SyncedTable } from '../db.ts'

/**
 * 기기, 클라우드, 가져오기 파일이 공유하는 데이터 묶음. 백업 JSON의 data와 같은 모양이다.
 * 이 파일은 Dexie나 브라우저 API에 의존하지 않는다(scripts/helgi.ts에서 Node로도 쓴다).
 */
export interface Dataset {
  gyms: Gym[]
  exercises: Exercise[]
  equipment: Equipment[]
  sessions: Session[]
  entries: Entry[]
  sets: SetRecord[]
  checkins: Checkin[]
  inbody: InBody[]
  targets: CoachTarget[]
}

export const TABLE_NAMES: readonly SyncedTable[] = ['gyms', 'exercises', 'equipment', 'sessions', 'entries', 'sets', 'checkins', 'inbody', 'targets']

export interface Backup {
  app: 'helgi'
  version: 1
  exportedAt: string
  data: Dataset
}

export const emptyDataset = (): Dataset => ({
  gyms: [],
  exercises: [],
  equipment: [],
  sessions: [],
  entries: [],
  sets: [],
  checkins: [],
  inbody: [],
  targets: [],
})

/** 헬기 백업 JSON을 읽는다. 일부 테이블이 빠진 파일(예: 헬스장과 기구만)도 허용한다. */
export function parseBackup(text: string): Dataset {
  return backupToDataset(JSON.parse(text))
}

export function backupToDataset(value: unknown): Dataset {
  const parsed = value as Partial<Backup>
  if (parsed.app !== 'helgi' || parsed.version !== 1 || !parsed.data) {
    throw new Error('헬기 백업 파일이 아닙니다.')
  }
  const out = emptyDataset()
  for (const name of TABLE_NAMES) {
    const rows = (parsed.data as unknown as Record<string, unknown>)[name]
    if (rows === undefined) continue
    if (!Array.isArray(rows)) throw new Error(`백업의 ${name}가 배열이 아닙니다.`)
    ;(out as unknown as Record<string, unknown[]>)[name] = rows
  }
  return out
}

/** 이름 비교용: 공백 제거, 소문자. "케이블 플라이"와 "케이블플라이"를 같은 것으로 본다. */
export const normalizeName = (s: string) => s.replace(/\s+/g, '').toLowerCase()

export interface MergePlan {
  /** 새로 추가할 행. 기존 행은 건드리지 않는다. */
  add: Dataset
  /** 새로 생긴 이름들(확인 메시지용) */
  created: { gyms: string[]; exercises: string[]; equipment: string[] }
  /** 새로 추가되는 운동 기록(세션) 수 */
  sessions: number
  /** 같은 날짜, 시간대, 헬스장의 기록이 이미 있어 건너뛴 세션 */
  duplicates: string[]
  /** 새로 추가되는 체감 기록과 체성분 측정 수 */
  checkins: number
  inbody: number
}

/**
 * 가져올 데이터를 현재 데이터에 합치는 계획을 세운다. 기존 데이터는 지우거나 고치지 않는다.
 * - 헬스장: 이름으로 기존 것과 맞춘다.
 * - 동작: 이름 또는 별칭으로 맞춘다(공백, 대소문자 무시).
 * - 기구: (헬스장, 동작)으로 맞춘다. 단위가 달라도 기존 기구를 쓴다.
 * - 세션, 종목, 세트: id가 이미 있으면 건너뛴다. 같은 파일을 두 번 가져와도 중복되지 않는다.
 * - id가 달라도 같은 날짜, 시간대, 헬스장의 세션이 이미 있으면 그 세션과 딸린 종목, 세트를 건너뛴다.
 * - 체감 기록: 세션당 하나. 그 세션에 이미 체감 기록이 있거나 세션을 건너뛰었으면 건너뛴다.
 * - 체성분: id가 같거나 같은 날짜의 측정이 이미 있으면 건너뛴다.
 */
export function planMerge(current: Dataset, incoming: Dataset): MergePlan {
  const add = emptyDataset()
  const created: MergePlan['created'] = { gyms: [], exercises: [], equipment: [] }

  const gymByName = new Map(current.gyms.map((g) => [normalizeName(g.name), g.id]))
  const gymIds = new Set(current.gyms.map((g) => g.id))
  const gymName = new Map(current.gyms.map((g) => [g.id, g.name]))
  const gymMap = new Map<string, string>()
  let gymOrder = current.gyms.length
  for (const g of incoming.gyms) {
    const found = gymByName.get(normalizeName(g.name)) ?? (gymIds.has(g.id) ? g.id : undefined)
    if (found) {
      gymMap.set(g.id, found)
      continue
    }
    add.gyms.push({ ...g, order: gymOrder++ })
    gymByName.set(normalizeName(g.name), g.id)
    gymIds.add(g.id)
    gymName.set(g.id, g.name)
    gymMap.set(g.id, g.id)
    created.gyms.push(g.name)
  }

  const exByName = new Map<string, string>()
  const exIds = new Set<string>()
  const exName = new Map<string, string>()
  const indexExercise = (e: Exercise) => {
    exIds.add(e.id)
    exName.set(e.id, e.name)
    for (const n of [e.name, ...(e.aliases ?? [])]) {
      const k = normalizeName(n)
      if (k && !exByName.has(k)) exByName.set(k, e.id)
    }
  }
  current.exercises.forEach(indexExercise)
  const exMap = new Map<string, string>()
  for (const e of incoming.exercises) {
    const found =
      [e.name, ...(e.aliases ?? [])].map((n) => exByName.get(normalizeName(n))).find(Boolean) ??
      (exIds.has(e.id) ? e.id : undefined)
    if (found) {
      exMap.set(e.id, found)
      continue
    }
    const row = { ...e, aliases: e.aliases ?? [] }
    add.exercises.push(row)
    indexExercise(row)
    exMap.set(e.id, e.id)
    created.exercises.push(e.name)
  }

  const eqKey = (gymId: string, exerciseId: string) => `${gymId}|${exerciseId}`
  const eqByPair = new Map(current.equipment.map((q) => [eqKey(q.gymId, q.exerciseId), q.id]))
  const eqIds = new Set(current.equipment.map((q) => q.id))
  const eqCount = new Map<string, number>()
  for (const q of current.equipment) eqCount.set(q.gymId, (eqCount.get(q.gymId) ?? 0) + 1)
  const eqMap = new Map<string, string>()
  for (const q of incoming.equipment) {
    const gymId = gymMap.get(q.gymId) ?? q.gymId
    const exerciseId = exMap.get(q.exerciseId) ?? q.exerciseId
    const found = eqByPair.get(eqKey(gymId, exerciseId)) ?? (eqIds.has(q.id) ? q.id : undefined)
    if (found) {
      eqMap.set(q.id, found)
      continue
    }
    const order = eqCount.get(gymId) ?? 0
    eqCount.set(gymId, order + 1)
    add.equipment.push({ ...q, gymId, exerciseId, order })
    eqByPair.set(eqKey(gymId, exerciseId), q.id)
    eqIds.add(q.id)
    eqMap.set(q.id, q.id)
    created.equipment.push(`${gymName.get(gymId) ?? '?'} / ${exName.get(exerciseId) ?? '?'} (${q.loadType})`)
  }

  const sessionIds = new Set(current.sessions.map((s) => s.id))
  const slotKey = (s: Session, gymId: string) => `${s.date}|${s.slot}|${gymId}`
  const slots = new Set(current.sessions.map((s) => slotKey(s, s.gymId)))
  const duplicates: string[] = []
  const skippedSessions = new Set<string>()
  for (const s of incoming.sessions) {
    if (sessionIds.has(s.id)) continue
    const gymId = gymMap.get(s.gymId) ?? s.gymId
    if (slots.has(slotKey(s, gymId))) {
      skippedSessions.add(s.id)
      duplicates.push(`${s.date} ${s.slot === 'lunch' ? '점심' : '저녁'} ${gymName.get(gymId) ?? ''}`.trim())
      continue
    }
    sessionIds.add(s.id)
    slots.add(slotKey(s, gymId))
    add.sessions.push({ ...s, gymId })
  }
  const entryIds = new Set(current.entries.map((e) => e.id))
  const skippedEntries = new Set<string>()
  for (const e of incoming.entries) {
    if (skippedSessions.has(e.sessionId)) {
      skippedEntries.add(e.id)
      continue
    }
    if (entryIds.has(e.id)) continue
    entryIds.add(e.id)
    add.entries.push({ ...e, equipmentId: eqMap.get(e.equipmentId) ?? e.equipmentId })
  }
  const setIds = new Set(current.sets.map((s) => s.id))
  for (const s of incoming.sets) {
    if (skippedEntries.has(s.entryId) || setIds.has(s.id)) continue
    setIds.add(s.id)
    add.sets.push(s)
  }

  const checkinSessions = new Set(current.checkins.map((c) => c.sessionId))
  for (const c of incoming.checkins) {
    if (skippedSessions.has(c.sessionId) || checkinSessions.has(c.sessionId) || !sessionIds.has(c.sessionId)) continue
    checkinSessions.add(c.sessionId)
    add.checkins.push({ ...c, pains: c.pains ?? [] })
  }
  const inbodyKeys = new Set(current.inbody.flatMap((b) => [b.id, b.date]))
  for (const b of incoming.inbody) {
    if (inbodyKeys.has(b.id) || inbodyKeys.has(b.date)) continue
    inbodyKeys.add(b.id).add(b.date)
    add.inbody.push(b)
  }
  // 코치 목표: 기구가 이 데이터에 있고 같은 id가 없을 때만. 기구 id는 합친 결과로 바꾼다.
  const targetIds = new Set(current.targets.map((t) => t.id))
  for (const t of incoming.targets) {
    const equipmentId = eqMap.get(t.equipmentId) ?? t.equipmentId
    const id = `${t.weekStart}:${equipmentId}`
    if (targetIds.has(id)) continue
    targetIds.add(id)
    add.targets.push({ ...t, id, equipmentId })
  }

  return { add, created, sessions: add.sessions.length, duplicates, checkins: add.checkins.length, inbody: add.inbody.length }
}
