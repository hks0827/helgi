import type { CoachTarget, LoadType } from '../db.ts'
import { isWeight, type SetDraft } from './format.ts'

/**
 * 점진적 과부하 계산. 순수 함수만 둔다(같은 기록이면 항상 같은 결과).
 * 규칙 근거는 docs/coach/knowledge.md의 K6(이중 진행), K10.4(통증), K16(주간 점검).
 */

export interface RepRange {
  min: number
  max: number
  /** 목표 RIR 범위 */
  rirMin: number
  rirMax: number
  kind: 'compound' | 'isolation'
}

const COMPOUND_WORDS = ['프레스', '스쿼트', '로우', '데드', '풀업', '친업', '랫풀', '풀다운', '런지', '딥스', '힙 쓰러스트', '힙쓰러스트', '벤치', '스텝업']

/** 종목 이름으로 복합/고립을 추정한다. 복합 6~12회 RIR 1~3, 고립 10~20회 RIR 0~2 (K3.3, K4.2) */
export function repRangeFor(exerciseName: string): RepRange {
  const name = exerciseName.replace(/\s+/g, '')
  const compound = COMPOUND_WORDS.some((w) => name.includes(w.replace(/\s+/g, '')))
  return compound
    ? { min: 6, max: 12, rirMin: 1, rirMax: 3, kind: 'compound' }
    : { min: 10, max: 20, rirMin: 0, rirMax: 2, kind: 'isolation' }
}

/** 한 번의 수행(한 Entry) */
export interface Performance {
  date: string
  completedAt: number
  status: 'done' | 'stopped'
  sets: SetDraft[]
  /** 마지막 세트 RIR */
  rir?: number
  painArea?: string
}

/** 세트의 부하 값. 무게(kg/lb), 핀 번호. 맨몸과 유산소는 0 */
export function loadOf(d: SetDraft, loadType: LoadType): number {
  if (isWeight(loadType)) return d.weight ?? 0
  if (loadType === 'pin') return d.pin ?? 0
  return 0
}

export interface TopSet {
  load: number
  /** 최고 부하 세트들의 총 반복 */
  repsAtTop: number
  /** 최고 부하 세트들의 최소 반복 */
  minRepsAtTop: number
  setsAtTop: number
  totalReps: number
  /** kg/lb만. Epley e1RM, RIR이 있으면 반복에 더한다(K3.4) */
  e1rm?: number
}

export function topSet(p: Performance, loadType: LoadType): TopSet | undefined {
  const sets = p.sets.filter((s) => (s.reps ?? 0) > 0)
  if (sets.length === 0) return undefined
  const load = Math.max(...sets.map((s) => loadOf(s, loadType)))
  const top = sets.filter((s) => loadOf(s, loadType) === load)
  const reps = top.map((s) => s.reps ?? 0)
  const last = top[top.length - 1]
  const e1rm = isWeight(loadType) && load > 0 ? Math.round(load * (1 + ((last.reps ?? 0) + (p.rir ?? 0)) / 30) * 10) / 10 : undefined
  return {
    load,
    repsAtTop: reps.reduce((a, b) => a + b, 0),
    minRepsAtTop: Math.min(...reps),
    setsAtTop: top.length,
    totalReps: sets.reduce((a, s) => a + (s.reps ?? 0), 0),
    e1rm,
  }
}

export type ProgressStatus = 'load-up' | 'reps-up' | 'same' | 'down' | 'pain' | 'new'

export const STATUS_LABEL: Record<ProgressStatus, string> = {
  'load-up': '증량',
  'reps-up': '반복 증가',
  same: '유지',
  down: '후퇴',
  pain: '통증',
  new: '신규',
}

/** 두 수행을 비교한다. 같은 기구끼리만 비교해야 한다(K6.5, K16.2). */
export function compare(prev: Performance | undefined, cur: Performance, loadType: LoadType): ProgressStatus {
  if (cur.painArea) return 'pain'
  if (!prev || loadType === 'cardio') return 'new'
  const a = topSet(prev, loadType)
  const b = topSet(cur, loadType)
  if (!a || !b) return 'new'
  if (loadType === 'bodyweight') {
    return b.totalReps > a.totalReps ? 'reps-up' : b.totalReps === a.totalReps ? 'same' : 'down'
  }
  if (b.load > a.load) return b.minRepsAtTop > 0 ? 'load-up' : 'down'
  if (b.load < a.load) return 'down'
  if (b.repsAtTop > a.repsAtTop) return 'reps-up'
  if (b.repsAtTop === a.repsAtTop) return 'same'
  return 'down'
}

/** 최근 수행들(오래된 순)에서 마지막 3회가 연속으로 진전 없음이면 정체(K6.4) */
export function isStalled(history: Performance[], loadType: LoadType): boolean {
  if (history.length < 4) return false
  const tail = history.slice(-4)
  for (let i = 1; i < tail.length; i++) {
    const s = compare(tail[i - 1], tail[i], loadType)
    if (s === 'load-up' || s === 'reps-up') return false
  }
  return true
}

export type TargetAction = 'increase' | 'reps' | 'decrease' | 'hold' | 'none'

export interface Target {
  action: TargetAction
  /** 부하 값(무게 또는 핀). 맨몸은 0 */
  load: number
  unit?: string
  /** 세트당 목표 반복 */
  reps: number
  sets: number
  range: RepRange
  /** 사람이 읽는 이유 */
  reason: string
  rules: string[]
  /** rule: 앱 규칙(이중 진행)으로 계산, coach: 주간 점검에서 코치가 정함 */
  source?: 'rule' | 'coach'
}

/**
 * 다음 수행 목표. 이중 진행(K6.2):
 * 최고 부하 세트가 모두 범위 상단 이상이고 RIR이 목표 이하(또는 미기록)면 한 단계 증량,
 * 범위 하단 미만이면 한 단계 감량, 그 사이면 같은 부하에서 반복 +1.
 * 통증 기록이 있으면 부하를 올리지 않는다(K10.4).
 */
export function nextTarget(last: Performance, loadType: LoadType, step: number, exerciseName: string): Target {
  const range = repRangeFor(exerciseName)
  const unit = isWeight(loadType) ? (last.sets.find((s) => s.unit)?.unit ?? loadType) : loadType === 'pin' ? '번핀' : undefined
  const ts = topSet(last, loadType)
  const base = { range, unit }
  if (loadType === 'cardio' || !ts) return { ...base, action: 'none', load: 0, reps: 0, sets: 0, reason: '', rules: [] }

  const sets = last.status === 'done' ? last.sets.length : Math.max(last.sets.length, 1)
  if (last.painArea) {
    return {
      ...base,
      action: 'hold',
      load: ts.load,
      reps: ts.minRepsAtTop,
      sets,
      reason: `${last.painArea} 통증 기록. 부하를 올리지 않고 통증 0~10점을 함께 기록`,
      rules: ['K10.2', 'K10.4'],
    }
  }

  if (loadType === 'bodyweight') {
    return { ...base, action: 'reps', load: 0, reps: ts.minRepsAtTop + 1, sets, reason: '맨몸: 세트당 반복 +1', rules: ['K6.1'] }
  }

  const rirOk = last.rir == null || last.rir <= range.rirMax
  if (ts.minRepsAtTop >= range.max && rirOk) {
    const load = ts.load + step
    // 무게 기구는 e1RM으로 새 부하에서 가능한 반복을 추정한다(K3.4). 핀은 실제 무게를 몰라 범위 하단.
    const est = ts.e1rm ? Math.floor(30 * (ts.e1rm / load - 1)) : range.min
    const reps = Math.min(range.max, Math.max(range.min, est))
    return {
      ...base,
      action: 'increase',
      load,
      reps,
      sets,
      reason: `모든 세트가 범위 상단(${range.max}회) 도달${last.rir == null ? ', RIR 미기록' : `, RIR ${last.rir}`}. 한 단계 증량 후 ${reps}회 목표`,
      rules: ['K6.2', 'K6.3'],
    }
  }
  if (ts.minRepsAtTop < range.min && last.status === 'done') {
    const down = Math.max(0, ts.load - step)
    return {
      ...base,
      action: 'decrease',
      load: down,
      reps: range.min,
      sets,
      reason: `범위 하단(${range.min}회) 미달. 한 단계 낮춰 ${range.min}회 이상`,
      rules: ['K6.2'],
    }
  }
  const reps = Math.min(range.max, ts.minRepsAtTop + 1)
  return {
    ...base,
    action: 'reps',
    load: ts.load,
    reps,
    sets,
    reason:
      ts.minRepsAtTop >= range.max
        ? `범위 상단이지만 RIR ${last.rir}로 여유가 적음. 같은 부하에서 반복 유지 또는 +1`
        : `범위(${range.min}~${range.max}회) 안. 같은 부하에서 반복 +1`,
    rules: ['K6.2'],
  }
}

/** "30kg x 13회 x 5세트 (RIR 0~2)" */
/** 코치가 정한 목표를 화면용 Target으로 바꾼다. RIR 범위가 없으면 종목 기본값을 쓴다. */
export function fromCoach(ct: CoachTarget, loadType: LoadType, exerciseName: string): Target {
  const base = repRangeFor(exerciseName)
  const range = { ...base, rirMin: ct.rirMin ?? base.rirMin, rirMax: ct.rirMax ?? base.rirMax }
  const unit = isWeight(loadType) ? loadType : loadType === 'pin' ? '번핀' : undefined
  return {
    action: 'reps',
    load: ct.load ?? 0,
    unit,
    reps: ct.reps,
    sets: ct.sets,
    range,
    reason: ct.reason,
    rules: ct.rules ?? [],
    source: 'coach',
  }
}

export function targetLabel(t: Target): string {
  if (t.action === 'none') return ''
  const load = t.unit === '번핀' ? `${t.load}번핀` : t.unit ? `${t.load}${t.unit}` : ''
  const tail = t.action === 'hold' ? ' · 통증으로 부하 유지' : ` (RIR ${t.range.rirMin}~${t.range.rirMax})`
  return [load, `${t.reps}회`, `${t.sets}세트`].filter(Boolean).join(' x ') + tail
}
