import type { BodyPart, Entry, EntryStatus, Equipment, Exercise, Gym, LoadType, Session, SetRecord, Side, Slot } from '../db.ts'
import { backupToDataset, emptyDataset, normalizeName, planMerge, type Dataset, type MergePlan } from './merge.ts'

/**
 * 기록 초안(helgi-draft). 수기 기록 텍스트를 Claude가 이 형식으로 옮기면,
 * 헬스장, 동작, 기구(단위 포함)는 이름으로 찾아 쓰고 없으면 만들어 준다.
 * id, 순서, 시각 같은 기계적인 값은 여기서 채운다. 형식 설명은 docs/draft-format.md.
 */
export interface Draft {
  app: 'helgi-draft'
  /** 시각 해석에 쓸 UTC 오프셋. 기본 +09:00 */
  tz?: string
  /** 기록 없이 헬스장 기구만 등록할 때 */
  gyms?: DraftGym[]
  sessions?: DraftSession[]
}

export interface DraftGym {
  name: string
  equipment?: DraftEquipment[]
}

export interface DraftEquipment {
  exercise: string
  bodyPart?: BodyPart
  load?: LoadType
  aliases?: string[]
  unilateral?: boolean
  step?: number
}

export interface DraftSession {
  /** YYYY-MM-DD */
  date: string
  slot: Slot
  gym: string
  bodyParts?: BodyPart[]
  /** HH:MM, 없으면 점심 12:00, 저녁 19:00 */
  start?: string
  /** HH:MM, 없으면 시작 + 60분 */
  end?: string
  note?: string
  entries: DraftEntry[]
}

export interface DraftEntry extends DraftEquipment {
  status?: Exclude<EntryStatus, 'pending'>
  note?: string
  pain?: string
  sets?: DraftSet[]
}

export interface DraftSet {
  weight?: number
  unit?: 'kg' | 'lb'
  pin?: number
  level?: number
  minutes?: number
  reps?: number
  side?: Side
  /** 같은 세트를 몇 번 반복했는지. "15개 5세트"는 reps 15, count 5 */
  count?: number
}

export const isDraft = (v: unknown): v is Draft => (v as Draft)?.app === 'helgi-draft'

const DEFAULT_STEP: Record<LoadType, number> = { kg: 5, lb: 10, pin: 1, cardio: 1, bodyweight: 1 }

function inferLoad(sets: DraftSet[] | undefined): LoadType {
  const s = sets?.find((x) => x.pin != null || x.weight != null || x.level != null || x.minutes != null)
  if (!s) return 'bodyweight'
  if (s.pin != null) return 'pin'
  if (s.weight != null) return s.unit === 'lb' ? 'lb' : 'kg'
  return 'cardio'
}

function toEpoch(date: string, hhmm: string, tz: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`날짜 형식이 잘못됐습니다: ${date}`)
  if (!/^\d{1,2}:\d{2}$/.test(hhmm)) throw new Error(`시각 형식이 잘못됐습니다: ${hhmm}`)
  const t = Date.parse(`${date}T${hhmm.padStart(5, '0')}:00${tz}`)
  if (Number.isNaN(t)) throw new Error(`시각을 해석할 수 없습니다: ${date} ${hhmm}`)
  return t
}

/**
 * 초안을 현재 데이터 기준의 Dataset으로 바꾼다. 결과는 planMerge로 합친다.
 * 세션 id는 날짜, 시간대, 헬스장으로 정해지므로 같은 초안을 두 번 넣어도 중복되지 않는다.
 */
export function draftToDataset(draft: Draft, current: Dataset, newId: () => string = () => crypto.randomUUID()): Dataset {
  const out = emptyDataset()
  const t = Date.now()
  const tz = draft.tz ?? '+09:00'

  const gyms = new Map<string, Gym>(current.gyms.map((g) => [normalizeName(g.name), g]))
  const gymOf = (name: string): Gym => {
    const k = normalizeName(name)
    if (!k) throw new Error('헬스장 이름이 비어 있습니다.')
    let g = gyms.get(k)
    if (!g) {
      g = { id: newId(), name: name.trim(), order: gyms.size, createdAt: t, updatedAt: t }
      gyms.set(k, g)
    }
    if (!out.gyms.includes(g)) out.gyms.push(g)
    return g
  }

  const exercises = new Map<string, Exercise>()
  const indexEx = (e: Exercise) => {
    for (const n of [e.name, ...e.aliases]) if (!exercises.has(normalizeName(n))) exercises.set(normalizeName(n), e)
  }
  current.exercises.forEach(indexEx)
  const exerciseOf = (d: DraftEquipment, fallbackPart?: BodyPart): Exercise => {
    let e = [d.exercise, ...(d.aliases ?? [])].map((n) => exercises.get(normalizeName(n))).find(Boolean)
    if (!e) {
      const bodyPart = d.bodyPart ?? fallbackPart
      if (!bodyPart) throw new Error(`새 동작 "${d.exercise}"의 부위(bodyPart)가 필요합니다.`)
      e = {
        id: newId(),
        name: d.exercise.trim(),
        aliases: d.aliases ?? [],
        bodyPart,
        unilateral: d.unilateral ?? false,
        createdAt: t,
        updatedAt: t,
      }
      indexEx(e)
    }
    if (!out.exercises.includes(e)) out.exercises.push(e)
    return e
  }

  const equipment = new Map<string, Equipment>(current.equipment.map((q) => [`${q.gymId}|${q.exerciseId}`, q]))
  const equipmentOf = (gym: Gym, ex: Exercise, d: DraftEquipment, sets?: DraftSet[]): Equipment => {
    const k = `${gym.id}|${ex.id}`
    let q = equipment.get(k)
    if (!q) {
      const loadType = d.load ?? inferLoad(sets)
      q = {
        id: newId(),
        gymId: gym.id,
        exerciseId: ex.id,
        loadType,
        step: d.step ?? DEFAULT_STEP[loadType],
        order: [...equipment.values()].filter((x) => x.gymId === gym.id).length,
        active: true,
        createdAt: t,
        updatedAt: t,
      }
      equipment.set(k, q)
    }
    if (!out.equipment.includes(q)) out.equipment.push(q)
    return q
  }

  for (const g of draft.gyms ?? []) {
    const gym = gymOf(g.name)
    for (const d of g.equipment ?? []) equipmentOf(gym, exerciseOf(d), d)
  }

  for (const s of draft.sessions ?? []) {
    const gym = gymOf(s.gym)
    const startedAt = toEpoch(s.date, s.start ?? (s.slot === 'lunch' ? '12:00' : '19:00'), tz)
    let endedAt = s.end ? toEpoch(s.date, s.end, tz) : startedAt + 60 * 60 * 1000
    if (endedAt <= startedAt) endedAt = startedAt + 60 * 60 * 1000
    const sessionId = `d-${s.date}-${s.slot}-${gym.id}`
    const parts = new Set<BodyPart>(s.bodyParts ?? [])
    const fallbackPart = s.bodyParts?.length === 1 ? s.bodyParts[0] : undefined
    const n = s.entries.length

    s.entries.forEach((d, order) => {
      const ex = exerciseOf(d, fallbackPart)
      const eq = equipmentOf(gym, ex, d, d.sets)
      parts.add(ex.bodyPart)
      const status = d.status ?? (d.sets?.length ? 'done' : 'skipped')
      const entryId = `${sessionId}-${order}`
      const entry: Entry = {
        id: entryId,
        sessionId,
        equipmentId: eq.id,
        order,
        status,
        createdAt: t,
        updatedAt: t,
      }
      if (d.note) entry.note = d.note
      if (d.pain) entry.painArea = d.pain
      if (status !== 'skipped') entry.completedAt = Math.round(startedAt + ((endedAt - startedAt) * (order + 1)) / (n + 1))
      out.entries.push(entry)

      let index = 0
      for (const ds of d.sets ?? []) {
        for (let c = 0; c < (ds.count ?? 1); c++) {
          const set: SetRecord = { id: `${entryId}-${index}`, entryId, index, side: ds.side ?? (ex.unilateral ? 'each' : 'both') }
          if (eq.loadType === 'kg' || eq.loadType === 'lb') {
            if (ds.weight != null) {
              set.weight = ds.weight
              set.unit = ds.unit ?? eq.loadType
            }
          } else if (eq.loadType === 'pin') {
            if (ds.pin != null) set.pin = ds.pin
          } else if (eq.loadType === 'cardio') {
            if (ds.level != null) set.level = ds.level
            if (ds.minutes != null) set.durationSec = Math.round(ds.minutes * 60)
          }
          if (ds.reps != null) set.reps = ds.reps
          out.sets.push(set)
          index++
        }
      }
    })

    const session: Session = {
      id: sessionId,
      date: s.date,
      slot: s.slot,
      gymId: gym.id,
      bodyParts: [...parts],
      startedAt,
      endedAt,
      createdAt: t,
      updatedAt: t,
    }
    if (s.note) session.note = s.note
    out.sessions.push(session)
  }
  return out
}

/** 가져오기 텍스트(백업 JSON 또는 기록 초안)를 현재 데이터에 합치는 계획. 앱과 CLI가 같이 쓴다. */
export function planImport(text: string, current: Dataset): MergePlan {
  let value: unknown
  try {
    value = JSON.parse(stripCodeFence(text))
  } catch (err) {
    throw new Error(`JSON 형식이 올바르지 않습니다. 복사가 중간에 끊기지 않았는지 확인하세요.\n(${(err as Error).message})`)
  }
  const incoming = isDraft(value) ? draftToDataset(value, current) : backupToDataset(value)
  return planMerge(current, incoming)
}

/** 채팅에서 복사할 때 함께 딸려 오는 ```json ... ``` 코드 블록 표시를 걷어낸다. */
function stripCodeFence(text: string): string {
  const t = text.trim()
  const m = /^```[a-zA-Z]*\s*\n([\s\S]*?)\n?```$/.exec(t)
  return m ? m[1] : t
}
