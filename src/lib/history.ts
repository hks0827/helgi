import { db, type Entry, type Equipment, type Exercise, type Session, type SetRecord } from '../db.ts'
import { toDraft, type SetDraft } from './format.ts'
import type { Performance } from './progression.ts'
import type { ResolvedEquipment } from './records.ts'

/**
 * 화면에 필요한 기록을 테이블마다 한 번씩만 읽어 오는 도구.
 *
 * IndexedDB는 요청 한 번마다 왕복 비용이 있어서, 종목마다 "직전 기록 → 세션 → 세트"를 차례로 읽으면
 * 쿼리 수가 종목 수 x 과거 기록 수만큼 늘어난다. 여기서는 필요한 행을 한꺼번에 읽은 뒤 메모리에서 묶는다.
 * 결과(정렬과 동점 처리 포함)는 예전의 한 건씩 읽던 방식과 같게 유지한다.
 */

const unique = <T>(xs: T[]) => [...new Set(xs)]

/**
 * 세트를 Entry별로 묶는다. 각 묶음은 세트 순서(index)대로 정렬된다.
 * anyOf는 커서로 한 행씩 넘기므로 행이 많으면 느리다. Entry마다 인덱스 조회(getAll)를 한꺼번에 보낸다.
 */
export async function loadSetsByEntry(entryIds: string[]): Promise<Map<string, SetRecord[]>> {
  const ids = unique(entryIds)
  const lists = await Promise.all(ids.map((id) => db.sets.where('entryId').equals(id).toArray()))
  return new Map(ids.map((id, i) => [id, lists[i].sort((a, b) => a.index - b.index)]))
}

/** 기구 id들을 기구와 동작까지 풀어 둔다. 기구나 동작이 없어진 id는 빠진다. */
export async function resolveEquipmentMany(equipmentIds: string[]): Promise<Map<string, ResolvedEquipment>> {
  const ids = unique(equipmentIds)
  const eqs = (await db.equipment.bulkGet(ids)).filter((e): e is Equipment => !!e)
  const exs = await db.exercises.bulkGet(unique(eqs.map((e) => e.exerciseId)))
  const exMap = new Map(exs.filter((x): x is Exercise => !!x).map((x) => [x.id, x]))
  const out = new Map<string, ResolvedEquipment>()
  for (const equipment of eqs) {
    const exercise = exMap.get(equipment.exerciseId)
    if (!exercise) continue
    out.set(equipment.id, { equipment, exercise, loadType: equipment.loadType, name: exercise.name, step: equipment.step })
  }
  return out
}

export interface LastRecord {
  entry: Entry
  session: Session
  sets: SetDraft[]
}

/** 수행 순서상의 한 기록. 세트는 필요한 것만 따로 읽는다(History.loadSets). */
export interface TimelineItem {
  entry: Entry
  session: Session
}

/**
 * 여러 기구의 완료·중단 기록과 그 세션을 한 번에 읽은 묶음.
 * 세트는 행 수가 가장 많으므로 실제로 쓰는 기록(직전 기록, 최근 몇 회)만 loadSets로 읽는다.
 */
export class History {
  /** 기구별 완료·중단 Entry(Entry id 순) */
  readonly byEquipment: Map<string, Entry[]>
  readonly sessions: Map<string, Session>
  readonly sets = new Map<string, SetRecord[]>()

  constructor(byEquipment: Map<string, Entry[]>, sessions: Map<string, Session>) {
    this.byEquipment = byEquipment
    this.sessions = sessions
  }

  of(equipmentId: string): Entry[] {
    return this.byEquipment.get(equipmentId) ?? []
  }

  /** 같은 기구에서 가장 최근에 확정한 기록(completedAt 기준). 세션이 없어졌으면 undefined */
  latest(equipmentId: string): TimelineItem | undefined {
    const entry = latest(this.of(equipmentId))
    const session = entry && this.sessions.get(entry.sessionId)
    return entry && session ? { entry, session } : undefined
  }

  /** 기구 하나의 수행 순서(날짜, 확정 시각 순). 세션이 없어진 기록은 뺀다. */
  timeline(equipmentId: string): TimelineItem[] {
    const out: TimelineItem[] = []
    for (const entry of this.of(equipmentId)) {
      const session = this.sessions.get(entry.sessionId)
      if (session) out.push({ entry, session })
    }
    return out.sort((a, b) => a.session.date.localeCompare(b.session.date) || (a.entry.completedAt ?? 0) - (b.entry.completedAt ?? 0))
  }

  /**
   * 같은 동작(헬스장 무관)의 가장 최근 기록에 통증이 남아 있으면 반환한다.
   * 가장 최근 기록에 통증이 없으면 회복된 것으로 보고 경고하지 않는다.
   */
  recentPain(equipmentIds: string[]): { painArea: string; note?: string; date: string } | undefined {
    // 기구 id 순으로 이어 붙여야 동점일 때 예전(anyOf 결과를 정렬)과 같은 기록을 고른다.
    const entry = latest([...equipmentIds].sort().flatMap((id) => this.of(id)))
    if (!entry?.painArea) return undefined
    return { painArea: entry.painArea, note: entry.note, date: this.sessions.get(entry.sessionId)?.date ?? '' }
  }

  async loadSets(items: (TimelineItem | undefined)[]): Promise<void> {
    const need = items.filter((x): x is TimelineItem => !!x && !this.sets.has(x.entry.id)).map((x) => x.entry.id)
    for (const [id, list] of await loadSetsByEntry(need)) this.sets.set(id, list)
  }

  /** loadSets로 세트를 읽어 둔 기록만 넘긴다. */
  performance(item: TimelineItem): Performance {
    return toPerformance(item.entry, item.session.date, this.setRecords(item))
  }

  lastRecord(item: TimelineItem): LastRecord {
    return { ...item, sets: this.setRecords(item).map(toDraft) }
  }

  private setRecords(item: TimelineItem): SetRecord[] {
    const sets = this.sets.get(item.entry.id)
    if (!sets) throw new Error(`세트를 먼저 읽어야 합니다: ${item.entry.id}`)
    return sets
  }
}

function latest(entries: Entry[]): Entry | undefined {
  let best: Entry | undefined
  // 동점이면 앞의 것을 고른다. 예전의 안정 정렬 후 [0]과 같다.
  for (const e of entries) if (!best || (e.completedAt ?? 0) > (best.completedAt ?? 0)) best = e
  return best
}

export function toPerformance(entry: Entry, date: string, sets: SetRecord[]): Performance {
  return {
    date,
    completedAt: entry.completedAt ?? 0,
    status: entry.status === 'stopped' ? 'stopped' : 'done',
    sets: sets.map(toDraft),
    rir: entry.rir,
    painArea: entry.painArea,
  }
}

/**
 * 기구들의 완료·중단 기록과 세션을 읽는다. excludeSessionId의 기록은 뺀다(진행 중인 세션 자신).
 * before를 주면 그 세션보다 먼저 시작한 세션의 기록만 남긴다(지난 날짜 운동을 넣을 때 그 뒤의 기록을 "지난번"으로 쓰지 않게).
 */
export async function loadHistory(equipmentIds: string[], excludeSessionId?: string, before?: Pick<Session, 'startedAt'>): Promise<History> {
  const ids = unique(equipmentIds)
  const lists = await Promise.all(ids.map((id) => db.entries.where('equipmentId').equals(id).toArray()))
  const byEquipment = new Map(
    ids.map((id, i) => [
      id,
      lists[i].filter((e) => (e.status === 'done' || e.status === 'stopped') && e.sessionId !== excludeSessionId),
    ]),
  )
  const sessionIds = unique([...byEquipment.values()].flat().map((e) => e.sessionId))
  let sessions = (await db.sessions.bulkGet(sessionIds)).filter((s): s is Session => !!s)
  if (before) {
    sessions = sessions.filter((s) => s.startedAt < before.startedAt)
    const keep = new Set(sessions.map((s) => s.id))
    for (const [id, list] of byEquipment) byEquipment.set(id, list.filter((e) => keep.has(e.sessionId)))
  }
  return new History(byEquipment, new Map(sessions.map((s) => [s.id, s])))
}
