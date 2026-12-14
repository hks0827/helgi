import Dexie, { type DBCoreMutateRequest, type EntityTable } from 'dexie'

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

/** 클라우드와 동기화하는 테이블. 순서는 의미 없다. */
export const SYNCED_TABLES = ['gyms', 'exercises', 'equipment', 'sessions', 'entries', 'sets'] as const
export type SyncedTable = (typeof SYNCED_TABLES)[number]
const isSynced = (name: string): name is SyncedTable => (SYNCED_TABLES as readonly string[]).includes(name)

/** 아직 클라우드에 올리지 않은 변경. 행 단위로 하나씩만 남고, 올릴 때는 그 시점의 행 상태(없으면 삭제)를 보낸다. */
export interface OutboxItem {
  /** `${tbl}:${id}` */
  key: string
  tbl: SyncedTable
  id: string
  at: number
}

class HelgiDB extends Dexie {
  gyms!: EntityTable<Gym, 'id'>
  exercises!: EntityTable<Exercise, 'id'>
  equipment!: EntityTable<Equipment, 'id'>
  sessions!: EntityTable<Session, 'id'>
  entries!: EntityTable<Entry, 'id'>
  sets!: EntityTable<SetRecord, 'id'>
  outbox!: EntityTable<OutboxItem, 'key'>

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
    this.version(2).stores({ outbox: 'key, at' })
    this.use(outboxMiddleware)
  }
}

/**
 * 동기화 대상 테이블의 모든 쓰기(add, put, update, modify, delete)를 가로채 outbox에 기록한다.
 * 쓰기 트랜잭션에는 outbox를 자동으로 끼워 넣으므로, 화면 코드는 동기화를 의식할 필요가 없다.
 */
const outboxMiddleware: Parameters<Dexie['use']>[0] = {
  stack: 'dbcore',
  name: 'helgi-outbox',
  create(down) {
    // 기존 기기에서 v1 -> v2로 올라가는 동안 Dexie는 옛 스키마(outbox 없음)로 이 스택을 한 번 만든다.
    // 그때 outbox를 찾으면 'Table outbox not found'로 DB 열기 자체가 실패해 모든 기록이 안 보이게 된다.
    // outbox가 없는 스키마에서는 아무것도 가로채지 않는다.
    if (!down.schema.tables.some((t) => t.name === 'outbox')) return down
    return {
      ...down,
      transaction(stores, mode, options) {
        const scope = mode === 'readwrite' && stores.some(isSynced) && !stores.includes('outbox') ? [...stores, 'outbox'] : stores
        return down.transaction(scope, mode, options)
      },
      table(name) {
        const table = down.table(name)
        if (!isSynced(name)) return table
        const outbox = down.table('outbox')
        return {
          ...table,
          async mutate(req: DBCoreMutateRequest) {
            let ids: string[]
            if (req.type === 'add' || req.type === 'put') {
              ids = req.values.map((v: { id?: string }, i) => v?.id ?? req.keys?.[i])
            } else if (req.type === 'delete') {
              ids = req.keys
            } else {
              const found = await table.query({
                trans: req.trans,
                query: { index: table.schema.primaryKey, range: req.range },
                values: false,
              })
              ids = found.result as string[]
            }
            const res = await table.mutate(req)
            const at = Date.now()
            const values = ids.filter(Boolean).map((id) => ({ key: `${name}:${id}`, tbl: name, id, at }))
            if (values.length) await outbox.mutate({ type: 'put', trans: req.trans, values })
            return res
          },
        }
      },
    }
  },
}

export const db = new HelgiDB()

export const uid = () => crypto.randomUUID()
export const now = () => Date.now()
