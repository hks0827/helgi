import Dexie, { type DBCoreMutateRequest, type EntityTable } from 'dexie'
import { reloadOnce } from './lib/errors.ts'
import type { Segment } from './lib/segments.ts'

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

/** 1~5 척도. 피로도와 근육통은 1이 가장 좋고, 컨디션은 5가 가장 좋다. */
export type Scale5 = 1 | 2 | 3 | 4 | 5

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
  /** 유산소 거리(km) */
  distanceKm?: number
  reps?: number
  side: Side
}

/** 통증 하나. 운동 중 강도와, 통증이 있던 다음 날 아침의 변화(K10.2) */
export interface PainNote {
  area: string
  /** 0~10. 운동 중(또는 직후) 가장 심했을 때 */
  score: number
  /** 다음 날 아침 상태. 묻기 전에는 없음 */
  nextDay?: 'better' | 'same' | 'worse'
  /** 다음 날 아침 통증 0~10 */
  nextDayScore?: number
}

/**
 * 운동 한 번에 붙는 체감 기록(코치 K15의 수면, 피로, 근육통, 통증). 세션과 1:1이며 id는 세션 id와 같다.
 * 모든 값은 선택 입력이다. 기록하지 않은 값은 코치가 "모름"으로 처리한다(K1.4).
 */
export interface Checkin extends Timestamps {
  id: string
  sessionId: string
  /** 세션 날짜(YYYY-MM-DD). 조회용 */
  date: string
  /** 전반 컨디션 1(매우 나쁨)~5(매우 좋음) */
  condition?: Scale5
  /** 지난밤 수면 시간 */
  sleepHours?: number
  /** 오늘 피로도 1(매우 개운)~5(매우 피곤) */
  fatigue?: Scale5
  /** 운동 전 근육통 1(없음)~5(심함) */
  soreness?: Scale5
  sorenessAreas?: string[]
  pains: PainNote[]
  note?: string
}

/** 체성분 측정 한 번(인바디 등). 값은 모두 kg 또는 %이며 측정한 것만 넣는다. */
export interface InBody extends Timestamps {
  id: string
  /** YYYY-MM-DD */
  date: string
  weightKg?: number
  skeletalMuscleKg?: number
  bodyFatKg?: number
  bodyFatPct?: number
  /** 부위별 근육량(kg) */
  segments?: Partial<Record<Segment, number>>
  /** 측정 조건(아침 공복 등). 비교 가능성 판단에 쓴다(K11) */
  conditions?: string[]
  note?: string
}

/**
 * 코치가 주간 점검에서 정한 기구별 목표(K16.4). 그 주(weekStart의 월~일) 운동 화면의 "이번 목표"로 쓰이며,
 * 앱 규칙(이중 진행)으로 계산한 목표보다 우선한다. id는 `${weekStart}:${equipmentId}`로 같은 주·기구에 하나만 둔다.
 * 앱은 읽기만 하고, 쓰기는 코치(CLI)가 한다.
 */
export interface CoachTarget extends Timestamps {
  id: string
  /** 적용 주의 월요일 YYYY-MM-DD */
  weekStart: string
  equipmentId: string
  /** 무게(kg/lb) 또는 핀 번호. 맨몸은 없음 */
  load?: number
  /** 세트당 목표 반복 */
  reps: number
  sets: number
  rirMin?: number
  rirMax?: number
  /** 목표의 이유(코치 설명) */
  reason: string
  /** 근거 규칙 번호(K6.2 등) */
  rules?: string[]
}

/** 클라우드와 동기화하는 테이블. 순서는 의미 없다. */
export const SYNCED_TABLES = ['gyms', 'exercises', 'equipment', 'sessions', 'entries', 'sets', 'checkins', 'inbody', 'targets'] as const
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
  checkins!: EntityTable<Checkin, 'id'>
  inbody!: EntityTable<InBody, 'id'>
  targets!: EntityTable<CoachTarget, 'id'>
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
    // v3: 체감 기록과 체성분. 새 테이블만 더하므로 기존 데이터 변환(upgrade)은 없다.
    this.version(3).stores({ checkins: 'id, date, sessionId', inbody: 'id, date' })
    // v4: 코치 목표. 새 테이블만 더한다.
    this.version(4).stores({ targets: 'id, weekStart, equipmentId' })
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

// 다른 창(새 버전 앱)이 DB를 올리려 하면 이 창의 연결을 닫고 새로 고쳐 새 버전으로 맞춘다.
// 닫지 않으면 새 창이 막히고, 닫기만 하면 이 창의 모든 저장이 DatabaseClosedError로 실패한다.
db.on('versionchange', () => {
  db.close()
  reloadOnce('DB 새 버전')
  return false
})

export const uid = () => crypto.randomUUID()
export const now = () => Date.now()
