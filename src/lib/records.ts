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
import { slotStart, toDateStr } from './dates.ts'
import { type SetDraft } from './format.ts'

export interface ResolvedEquipment {
  equipment: Equipment
  exercise: Exercise
  loadType: LoadType
  name: string
  step: number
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
 * 운동이 끝난 뒤에 넣고 있는 세션인가: 시작한 지 6시간이 넘었다(지난 날짜로 추가했거나 지난 기록을 다시 연 경우).
 * 6시간은 걸린 시간 표시가 '-'가 되는 기준과 같다. 자정을 넘겨 이어지는 운동은 여기에 들지 않는다.
 */
export function isAfterTheFact(session: Pick<Session, 'startedAt'>, t: number = now()): boolean {
  return t - session.startedAt > 6 * 60 * 60 * 1000
}

/**
 * 세션을 시작한다. 같은 헬스장에서 선택한 부위가 겹치는 가장 최근 세션의
 * 종목 순서를 대기 줄로 복사한다. 템플릿은 별도로 저장하지 않는다.
 *
 * date에 지난 날짜를 주면 그날 운동을 뒤늦게 넣는 세션이 된다. 시작 시각은 그날의 시간대 기본값이고,
 * 루틴은 그날 이전의 같은 부위 운동에서 가져온다.
 */
export async function startSession(input: { gymId: string; slot: Slot; bodyParts: BodyPart[]; date?: string }): Promise<string> {
  const t = now()
  const today = toDateStr(new Date(t))
  const date = input.date ?? today
  if (date > today) throw new Error('앞으로 올 날짜에는 기록할 수 없습니다.')
  if (await getOpenSession()) throw new Error('진행 중인 운동이 있습니다. 먼저 끝내 주세요.')
  const startedAt = date < today ? slotStart(date, input.slot) : t
  const session: Session = {
    id: uid(),
    date,
    slot: input.slot,
    gymId: input.gymId,
    bodyParts: input.bodyParts,
    startedAt,
    endedAt: 0,
    createdAt: t,
    updatedAt: t,
  }

  const previous = (await db.sessions.where('gymId').equals(input.gymId).toArray())
    .filter((s) => s.endedAt > 0 && s.startedAt < startedAt && s.bodyParts.some((p) => input.bodyParts.includes(p)))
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
  const entry = await db.entries.get(entryId)
  const session = entry && (await db.sessions.get(entry.sessionId))
  // 뒤늦게 넣는 기록은 그 운동의 시각으로 남긴다. 지금 시각으로 두면 이 기구의 "가장 최근 기록"이 되어
  // 다음 운동의 지난번 값과 목표가 어긋난다.
  const completedAt = entry && session && isAfterTheFact(session, t) ? session.startedAt + (entry.order + 1) * 60_000 : t
  const sets: SetRecord[] = drafts.map((d, index) => ({
    id: uid(),
    entryId,
    index,
    weight: d.weight,
    unit: d.weight != null ? d.unit : undefined,
    pin: d.pin,
    level: d.level,
    durationSec: d.durationMin != null ? Math.round(d.durationMin * 60) : undefined,
    // 거리는 넣은 경우만 남긴다(0은 "안 잼").
    distanceKm: d.distanceKm ? d.distanceKm : undefined,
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
      completedAt,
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

/**
 * 세션을 끝낸다. 기록하지 않은 대기 줄은 지운다.
 * 뒤늦게 넣은 세션은 끝난 시각을 알 수 없으므로 가져오기 초안처럼 시작 후 1시간으로 둔다.
 */
export async function endSession(sessionId: string): Promise<void> {
  const t = now()
  const session = await db.sessions.get(sessionId)
  const endedAt = session && isAfterTheFact(session, t) ? session.startedAt + 60 * 60 * 1000 : t
  await db.transaction('rw', db.sessions, db.entries, db.sets, async () => {
    const pending = await db.entries
      .where('sessionId')
      .equals(sessionId)
      .filter((e) => e.status === 'pending')
      .toArray()
    await db.entries.bulkDelete(pending.map((e) => e.id))
    await db.sessions.update(sessionId, { endedAt, updatedAt: t })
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
/**
 * 이름으로 동작을 찾아 쓰고, 없으면 만든다.
 * keep이면 이미 있는 동작의 부위와 한쪽씩 여부는 그대로 두고 별칭만 더한다. 다른 헬스장에 같은 동작의 기구를
 * 새로 등록할 때, 폼의 기본값(부위 가슴)이 기존 동작을 덮어써 다른 헬스장 기록의 부위까지 바뀌던 것을 막는다.
 */
async function upsertExercise(input: EquipmentInput, t: number, keep = false): Promise<Exercise> {
  const name = input.name.trim()
  const found = await db.exercises.where('name').equals(name).first()
  if (found && keep) {
    const aliases = [...new Set([...found.aliases, ...input.aliases])]
    if (aliases.length === found.aliases.length) return found
    await db.exercises.update(found.id, { aliases, updatedAt: t })
    return { ...found, aliases, updatedAt: t }
  }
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
    const exercise = await upsertExercise(input, t, true)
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
