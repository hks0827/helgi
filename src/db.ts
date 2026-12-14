import Dexie, { type EntityTable } from 'dexie'

/**
 * 기구의 단위. SetRecord의 어떤 필드를 쓰는지 결정한다.
 * kg, lb: weight 필드(서로 환산하지 않는다), pin: 핀 번호, cardio: 단계와 시간, bodyweight: 횟수만
 */
export type LoadType = 'kg' | 'lb' | 'pin' | 'cardio' | 'bodyweight'
export type WeightUnit = 'kg' | 'lb'

export const LOAD_TYPES: { value: LoadType; label: string }[] = [
  { value: 'kg', label: 'kg' },
  { value: 'lb', label: 'lb' },
  { value: 'pin', label: '핀 번호' },
  { value: 'cardio', label: '유산소(단계, 분)' },
  { value: 'bodyweight', label: '맨몸(횟수)' },
]
export type Slot = 'lunch' | 'dinner'
/** both: 양쪽 동시(기본), each: 양쪽 각각 N회, left/right: 한쪽만 */
export type Side = 'both' | 'each' | 'left' | 'right'
/** pending: 대기(템플릿에서 복사된 줄), done: 완료, stopped: 중단, skipped: 생략 */
export type EntryStatus = 'pending' | 'done' | 'stopped' | 'skipped'

export const BODY_PARTS = ['가슴', '등', '어깨', '하체', '팔', '복근', '유산소'] as const
export type BodyPart = (typeof BODY_PARTS)[number]

export const PAIN_AREAS = ['무릎', '허리', '어깨', '손목', '팔꿈치', '목', '발목', '기타'] as const

export interface Timestamps {
  createdAt: number
  updatedAt: number
}

export interface Gym extends Timestamps {
  id: string
  name: string
  order: number
}

/** 운동 동작 그 자체. 헬스장과 무관하며, 같은 이름의 기구들을 헬스장 간에 묶는다. */
export interface Exercise extends Timestamps {
  id: string
  name: string
  aliases: string[]
  bodyPart: BodyPart
  unilateral: boolean
}

/** 특정 헬스장의 특정 기구. 단위는 기구가 가진다. v1에서는 Exercise와 1:1. */
export interface Equipment extends Timestamps {
  id: string
  gymId: string
  exerciseId: string
  loadType: LoadType
  /** 스테퍼 증감 폭. kg/lb는 무게, pin은 핀 칸 수, cardio는 단계 */
  step: number
  order: number
  active: boolean
}

export interface Session extends Timestamps {
  id: string
  /** YYYY-MM-DD (로컬 날짜) */
  date: string
  slot: Slot
  gymId: string
  bodyParts: BodyPart[]
  startedAt: number
  /** 0이면 진행 중. Dexie는 null을 인덱싱하지 못해 0을 쓴다. */
  endedAt: number
  note?: string
}

export interface Entry extends Timestamps {
  id: string
  sessionId: string
  equipmentId: string
  order: number
  status: EntryStatus
  note?: string
  painArea?: string
  /** 마지막 세트의 RIR(실패까지 남은 반복 수). 선택 입력 */
  rir?: number
  /** 기록이 확정된 시각. 직전 기록 조회 정렬에 쓴다. */
  completedAt?: number
}

export interface SetRecord {
  id: string
  entryId: string
  index: number
  /** 기록 당시 단위(unit)의 값 그대로 */
  weight?: number
  unit?: WeightUnit
  pin?: number
  level?: number
  durationSec?: number
  reps?: number
  side: Side
}

class HelgiDB extends Dexie {
  gyms!: EntityTable<Gym, 'id'>
  exercises!: EntityTable<Exercise, 'id'>
  equipment!: EntityTable<Equipment, 'id'>
  sessions!: EntityTable<Session, 'id'>
  entries!: EntityTable<Entry, 'id'>
  sets!: EntityTable<SetRecord, 'id'>

  constructor() {
    super('helgi')
    this.version(1).stores({
      gyms: 'id, order',
      exercises: 'id, name',
      equipment: 'id, gymId, exerciseId, order',
      sessions: 'id, date, gymId, endedAt, startedAt',
      entries: 'id, sessionId, equipmentId, completedAt',
      sets: 'id, entryId',
    })
  }
}

export const db = new HelgiDB()

export const uid = () => crypto.randomUUID()
export const now = () => Date.now()
