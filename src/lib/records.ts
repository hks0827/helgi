import {
  db,
  now,
  uid,
  type BodyPart,
  type Entry,
  type EntryStatus,
  type Equipment,
  type Exercise,
  type LoadType,
  type Session,
  type SetRecord,
  type Slot,
} from '../db.ts'
import { toDateStr } from './dates.ts'
import { toDraft, type SetDraft } from './format.ts'

export interface ResolvedEquipment {
  equipment: Equipment
  exercise: Exercise
  loadType: LoadType
  name: string
  step: number
}

export async function resolveEquipment(equipmentId: string): Promise<ResolvedEquipment | undefined> {
  const equipment = await db.equipment.get(equipmentId)
  if (!equipment) return undefined
  const exercise = await db.exercises.get(equipment.exerciseId)
  if (!exercise) return undefined
  return {
    equipment,
    exercise,
    loadType: equipment.loadType,
    name: exercise.name,
    step: equipment.step,
  }
}

export async function setsOf(entryId: string): Promise<SetRecord[]> {
  return (await db.sets.where('entryId').equals(entryId).toArray()).sort((a, b) => a.index - b.index)
}

export interface LastRecord {
  entry: Entry
  session: Session
  sets: SetDraft[]
}

/** 같은 기구의 직전 기록(완료 또는 중단). 현재 세션은 제외한다. */
export async function getLastRecord(equipmentId: string, excludeSessionId?: string): Promise<LastRecord | undefined> {
  const entries = await db.entries.where('equipmentId').equals(equipmentId).toArray()
  const candidates = entries
    .filter((e) => (e.status === 'done' || e.status === 'stopped') && e.sessionId !== excludeSessionId)
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
  const entry = candidates[0]
  if (!entry) return undefined
  const session = await db.sessions.get(entry.sessionId)
  if (!session) return undefined
  return { entry, session, sets: (await setsOf(entry.id)).map(toDraft) }
}

/**
 * 같은 동작(헬스장 무관)의 가장 최근 기록에 통증이 남아 있으면 반환한다.
 * 가장 최근 기록에 통증이 없으면 회복된 것으로 보고 경고하지 않는다.
 */
export async function getRecentPain(
  exerciseId: string,
  excludeSessionId?: string,
): Promise<{ painArea: string; note?: string; date: string } | undefined> {
  const equipmentIds = (await db.equipment.where('exerciseId').equals(exerciseId).toArray()).map((e) => e.id)
  if (equipmentIds.length === 0) return undefined
  const entries = await db.entries.where('equipmentId').anyOf(equipmentIds).toArray()
  const latest = entries
    .filter((e) => (e.status === 'done' || e.status === 'stopped') && e.sessionId !== excludeSessionId)
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))[0]
  if (!latest?.painArea) return undefined
  const session = await db.sessions.get(latest.sessionId)
  return { painArea: latest.painArea, note: latest.note, date: session?.date ?? '' }
}

export async function getOpenSession(): Promise<Session | undefined> {
  return db.sessions.where('endedAt').equals(0).first()
}

/** 같은 시간대, 같은 요일의 최근 헬스장 → 같은 시간대 → 가장 최근 → 첫 번째 헬스장 */
export async function suggestGym(slot: Slot, date: Date = new Date()): Promise<string | undefined> {
  const sessions = (await db.sessions.toArray()).sort((a, b) => b.startedAt - a.startedAt)
  const weekday = date.getDay()
  const sameSlotDay = sessions.find((s) => s.slot === slot && new Date(s.startedAt).getDay() === weekday)
  const sameSlot = sessions.find((s) => s.slot === slot)
  const pick = sameSlotDay ?? sameSlot ?? sessions[0]
  if (pick) return pick.gymId
  return (await db.gyms.orderBy('order').first())?.id
}

/**
 * 세션을 시작한다. 같은 헬스장에서 선택한 부위가 겹치는 가장 최근 세션의
 * 종목 순서를 대기 줄로 복사한다. 템플릿은 별도로 저장하지 않는다.
 */
export async function startSession(input: { gymId: string; slot: Slot; bodyParts: BodyPart[] }): Promise<string> {
  const t = now()
  const session: Session = {
    id: uid(),
    date: toDateStr(new Date(t)),
    slot: input.slot,
    gymId: input.gymId,
    bodyParts: input.bodyParts,
    startedAt: t,
    endedAt: 0,
    createdAt: t,
    updatedAt: t,
  }

  const previous = (await db.sessions.where('gymId').equals(input.gymId).toArray())
    .filter((s) => s.endedAt > 0 && s.bodyParts.some((p) => input.bodyParts.includes(p)))
    .sort((a, b) => b.startedAt - a.startedAt)[0]

  const templateEntries: Entry[] = []
  if (previous) {
    const prevEntries = (await db.entries.where('sessionId').equals(previous.id).toArray()).sort(
      (a, b) => a.order - b.order,
    )
    for (const pe of prevEntries) {
      if (pe.status === 'skipped' || pe.status === 'pending') continue
      const eq = await db.equipment.get(pe.equipmentId)
      if (!eq?.active) continue
      templateEntries.push({
        id: uid(),
        sessionId: session.id,
        equipmentId: pe.equipmentId,
        order: templateEntries.length,
        status: 'pending',
        createdAt: t,
        updatedAt: t,
      })
    }
  }

  await db.transaction('rw', db.sessions, db.entries, async () => {
    await db.sessions.add(session)
    await db.entries.bulkAdd(templateEntries)
  })
  return session.id
}

export async function addEntry(sessionId: string, equipmentId: string): Promise<string> {
  const t = now()
  const count = await db.entries.where('sessionId').equals(sessionId).count()
  const id = uid()
  await db.entries.add({
    id,
    sessionId,
    equipmentId,
    order: count,
    status: 'pending',
    createdAt: t,
    updatedAt: t,
  })
  return id
}

/** 종목 한 줄을 확정한다. 기존 세트는 모두 교체된다. */
export async function saveEntry(
  entryId: string,
  drafts: SetDraft[],
  status: Exclude<EntryStatus, 'pending'>,
  extra: { painArea?: string; note?: string; rir?: number } = {},
): Promise<void> {
  const t = now()
  const sets: SetRecord[] = drafts.map((d, index) => ({
    id: uid(),
    entryId,
    index,
    weight: d.weight,
    unit: d.weight != null ? d.unit : undefined,
    pin: d.pin,
    level: d.level,
    durationSec: d.durationMin != null ? Math.round(d.durationMin * 60) : undefined,
    reps: d.reps,
    side: d.side,
  }))
  await db.transaction('rw', db.entries, db.sets, async () => {
    await db.sets.where('entryId').equals(entryId).delete()
    await db.sets.bulkAdd(sets)
    await db.entries.update(entryId, {
      status,
      painArea: extra.painArea,
      note: extra.note,
      rir: extra.rir,
      completedAt: t,
      updatedAt: t,
    })
  })
}

export async function removeEntry(entryId: string): Promise<void> {
  await db.transaction('rw', db.entries, db.sets, async () => {
    await db.sets.where('entryId').equals(entryId).delete()
    await db.entries.delete(entryId)
  })
}

export async function moveEntry(sessionId: string, entryId: string, delta: -1 | 1): Promise<void> {
  const entries = (await db.entries.where('sessionId').equals(sessionId).toArray()).sort((a, b) => a.order - b.order)
  const i = entries.findIndex((e) => e.id === entryId)
  const j = i + delta
  if (i < 0 || j < 0 || j >= entries.length) return
  ;[entries[i], entries[j]] = [entries[j], entries[i]]
  await db.transaction('rw', db.entries, async () => {
    await Promise.all(entries.map((e, order) => db.entries.update(e.id, { order })))
  })
}

/** 세션을 끝낸다. 기록하지 않은 대기 줄은 지운다. */
export async function endSession(sessionId: string): Promise<void> {
  const t = now()
  await db.transaction('rw', db.sessions, db.entries, db.sets, async () => {
    const pending = await db.entries
      .where('sessionId')
      .equals(sessionId)
      .filter((e) => e.status === 'pending')
      .toArray()
    await db.entries.bulkDelete(pending.map((e) => e.id))
    await db.sessions.update(sessionId, { endedAt: t, updatedAt: t })
  })
}

export async function reopenSession(sessionId: string): Promise<void> {
  const open = await getOpenSession()
  if (open && open.id !== sessionId) throw new Error('진행 중인 다른 세션이 있습니다.')
  await db.sessions.update(sessionId, { endedAt: 0, updatedAt: now() })
}

export async function deleteSession(sessionId: string): Promise<void> {
  await db.transaction('rw', [db.sessions, db.entries, db.sets, db.checkins], async () => {
    const entries = await db.entries.where('sessionId').equals(sessionId).toArray()
    await db.sets.where('entryId').anyOf(entries.map((e) => e.id)).delete()
    await db.entries.bulkDelete(entries.map((e) => e.id))
    await db.checkins.where('sessionId').equals(sessionId).delete()
    await db.sessions.delete(sessionId)
  })
}

export interface EquipmentInput {
  name: string
  bodyPart: BodyPart
  loadType: LoadType
  unilateral: boolean
  step: number
  aliases: string[]
}

export const DEFAULT_STEP: Record<LoadType, number> = { kg: 5, lb: 10, pin: 1, cardio: 1, bodyweight: 1 }

/** 이름이 같은 동작이 있으면 재사용하고, 없으면 만든다. 다른 헬스장의 같은 기구와 기록이 묶인다. */
async function upsertExercise(input: EquipmentInput, t: number): Promise<Exercise> {
  const name = input.name.trim()
  const found = await db.exercises.where('name').equals(name).first()
  if (found) {
    const patch = { bodyPart: input.bodyPart, unilateral: input.unilateral, aliases: input.aliases, updatedAt: t }
    await db.exercises.update(found.id, patch)
    return { ...found, ...patch }
  }
  const exercise: Exercise = {
    id: uid(),
    name,
    aliases: input.aliases,
    bodyPart: input.bodyPart,
    unilateral: input.unilateral,
    createdAt: t,
    updatedAt: t,
  }
  await db.exercises.add(exercise)
  return exercise
}

export async function createEquipment(gymId: string, input: EquipmentInput): Promise<string> {
  const t = now()
  return db.transaction('rw', db.exercises, db.equipment, async () => {
    const exercise = await upsertExercise(input, t)
    const existing = await db.equipment
      .where('gymId')
      .equals(gymId)
      .filter((e) => e.exerciseId === exercise.id)
      .first()
    if (existing) {
      await db.equipment.update(existing.id, { active: true, loadType: input.loadType, step: input.step, updatedAt: t })
      return existing.id
    }
    const id = uid()
    const order = await db.equipment.where('gymId').equals(gymId).count()
    await db.equipment.add({
      id,
      gymId,
      exerciseId: exercise.id,
      loadType: input.loadType,
      step: input.step,
      order,
      active: true,
      createdAt: t,
      updatedAt: t,
    })
    return id
  })
}

/** 기구 수정. 이름을 바꾸면 그 이름의 동작으로 다시 연결된다(기록은 기구에 남는다). */
export async function updateEquipment(equipmentId: string, input: EquipmentInput): Promise<void> {
  const t = now()
  await db.transaction('rw', db.exercises, db.equipment, async () => {
    const exercise = await upsertExercise(input, t)
    await db.equipment.update(equipmentId, {
      exerciseId: exercise.id,
      loadType: input.loadType,
      step: input.step,
      updatedAt: t,
    })
  })
}

/** 기록이 있으면 숨기고(active=false), 없으면 지운다. */
export async function removeEquipment(equipmentId: string): Promise<'hidden' | 'deleted'> {
  const used = await db.entries.where('equipmentId').equals(equipmentId).count()
  if (used > 0) {
    await db.equipment.update(equipmentId, { active: false, updatedAt: now() })
    return 'hidden'
  }
  await db.equipment.delete(equipmentId)
  return 'deleted'
}

export async function createGym(name: string): Promise<string> {
  const t = now()
  const id = uid()
  const order = await db.gyms.count()
  await db.gyms.add({ id, name: name.trim(), order, createdAt: t, updatedAt: t })
  return id
}

export async function renameGym(id: string, name: string): Promise<void> {
  await db.gyms.update(id, { name: name.trim(), updatedAt: now() })
}

/** 기록이 있는 헬스장은 지울 수 없다. */
export async function deleteGym(id: string): Promise<void> {
  const used = await db.sessions.where('gymId').equals(id).count()
  if (used > 0) throw new Error('이 헬스장에 기록이 있어 삭제할 수 없습니다.')
  await db.transaction('rw', db.gyms, db.equipment, async () => {
    await db.equipment.where('gymId').equals(id).delete()
    await db.gyms.delete(id)
  })
}

/** 이름과 별칭으로 검색한다. 공백은 무시한다. */
export function matchesQuery(exercise: Exercise, query: string): boolean {
  const q = query.replace(/\s+/g, '').toLowerCase()
  if (!q) return true
  return [exercise.name, ...exercise.aliases].some((s) => s.replace(/\s+/g, '').toLowerCase().includes(q))
}
