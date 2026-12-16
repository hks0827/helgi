import type { Checkin, InBody, LoadType, SetRecord, Side, WeightUnit } from '../db.ts'
import { SEGMENT_LABEL, SEGMENTS } from './segments.ts'
import type { MergePlan } from './merge.ts'

/** 편집 화면에서 쓰는 세트 초안. 시간은 분 단위로 다룬다. */
export interface SetDraft {
  weight?: number
  /** 무게 기록의 단위. 과거 기록을 표시할 때 기구의 현재 단위 대신 쓴다. */
  unit?: WeightUnit
  pin?: number
  level?: number
  durationMin?: number
  distanceKm?: number
  reps?: number
  side: Side
}

export function toDraft(s: SetRecord): SetDraft {
  return {
    weight: s.weight,
    unit: s.unit,
    pin: s.pin,
    level: s.level,
    durationMin: s.durationSec != null ? Math.round((s.durationSec / 60) * 10) / 10 : undefined,
    distanceKm: s.distanceKm,
    reps: s.reps,
    side: s.side,
  }
}

export function defaultDraft(loadType: LoadType, unilateral: boolean): SetDraft {
  const side: Side = unilateral ? 'each' : 'both'
  switch (loadType) {
    case 'kg':
      return { weight: 10, unit: 'kg', reps: 15, side }
    case 'lb':
      return { weight: 20, unit: 'lb', reps: 15, side }
    case 'pin':
      return { pin: 5, reps: 15, side }
    case 'cardio':
      return { level: 10, durationMin: 10, side }
    case 'bodyweight':
      return { reps: 15, side }
  }
}

/** 부하 표기만. "40kg", "90lb", "6번핀", "15단계 3분 2.5km"(시간·거리는 있을 때만), 맨몸은 빈 문자열 */
export function loadLabel(d: SetDraft, loadType: LoadType): string {
  switch (loadType) {
    case 'kg':
    case 'lb':
      return `${fmtNum(d.weight ?? 0)}${d.unit ?? loadType}`
    case 'pin':
      return `${d.pin ?? 0}번핀`
    case 'cardio':
      return [`${d.level ?? 0}단계`, d.durationMin ? `${fmtNum(d.durationMin)}분` : '', d.distanceKm ? `${fmtNum(d.distanceKm)}km` : '']
        .filter(Boolean)
        .join(' ')
    case 'bodyweight':
      return ''
  }
}

function fmtNum(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '')
}

function repsLabel(d: SetDraft): string {
  if (d.reps == null) return ''
  if (d.side === 'each') return `양쪽 각 ${d.reps}개`
  if (d.side === 'left') return `왼쪽 ${d.reps}개`
  if (d.side === 'right') return `오른쪽 ${d.reps}개`
  return `${d.reps}개`
}

function sameSet(a: SetDraft, b: SetDraft): boolean {
  return (
    a.weight === b.weight &&
    a.unit === b.unit &&
    a.pin === b.pin &&
    a.level === b.level &&
    a.durationMin === b.durationMin &&
    a.distanceKm === b.distanceKm &&
    a.reps === b.reps &&
    a.side === b.side
  )
}

/** 연속된 같은 세트를 묶는다. */
export function groupSets(drafts: SetDraft[]): { set: SetDraft; count: number }[] {
  const groups: { set: SetDraft; count: number }[] = []
  for (const d of drafts) {
    const last = groups[groups.length - 1]
    if (last && sameSet(last.set, d)) last.count++
    else groups.push({ set: d, count: 1 })
  }
  return groups
}

/** 수기 기록 형식. "40kg 15개 5세트", "15단계 3분", "100개" */
export function summaryKo(drafts: SetDraft[], loadType: LoadType): string {
  if (drafts.length === 0) return '기록 없음'
  return groupSets(drafts)
    .map(({ set, count }) => {
      const parts = [loadLabel(set, loadType), repsLabel(set)].filter(Boolean)
      if (loadType !== 'cardio' && !(loadType === 'bodyweight' && count === 1 && set.side === 'both')) {
        parts.push(`${count}세트`)
      } else if (loadType === 'cardio' && count > 1) {
        parts.push(`${count}회`)
      }
      return parts.join(' ')
    })
    .join(', ')
}

/** 목록용 짧은 형식. "40kg x 15 x 5" */
export function summaryShort(drafts: SetDraft[], loadType: LoadType): string {
  if (drafts.length === 0) return '-'
  return groupSets(drafts)
    .map(({ set, count }) => {
      if (loadType === 'cardio') return loadLabel(set, loadType) + (count > 1 ? ` x ${count}` : '')
      const load = loadLabel(set, loadType)
      const reps = `${set.reps ?? 0}${set.side === 'each' ? '(각)' : ''}`
      return [load, reps, String(count)].filter(Boolean).join(' x ')
    })
    .join(' / ')
}

/** 세트 한 줄. "10kg × 15", "4번핀 × 15(각)", "10단계 20분", 맨몸 "15회" */
export function setLabel(d: SetDraft, loadType: LoadType): string {
  const load = loadLabel(d, loadType)
  if (loadType === 'cardio') return load
  const reps = `${d.reps ?? 0}${d.side === 'each' ? '(각)' : ''}`
  return load ? `${load} × ${reps}` : `${reps}회`
}

/** 무게 기구인지 */
export const isWeight = (t: LoadType): t is WeightUnit => t === 'kg' || t === 'lb'

/** 과거 세트가 현재 기구 단위로 그대로 다시 쓸 수 있는지. 단위가 바뀌었으면 false */
export function compatible(drafts: SetDraft[], loadType: LoadType): boolean {
  if (!isWeight(loadType)) return true
  return drafts.every((d) => d.unit === loadType)
}

/** 가져오기 결과 안내 문구 */
export function describePlan(plan: MergePlan): string {
  const lines = [`운동 기록 ${plan.sessions}개를 추가했습니다.`]
  if (plan.created.gyms.length) lines.push(`새 헬스장: ${plan.created.gyms.join(', ')}`)
  if (plan.created.equipment.length) lines.push(`새 기구 ${plan.created.equipment.length}개: ${plan.created.equipment.join(', ')}`)
  if (plan.duplicates.length) lines.push(`이미 있어서 건너뛴 기록: ${plan.duplicates.join(', ')}`)
  if (plan.checkins) lines.push(`체감 기록 ${plan.checkins}개`)
  if (plan.inbody) lines.push(`체성분 측정 ${plan.inbody}개`)
  return lines.join('\n')
}


const NEXT_DAY_LABEL = { better: '나아짐', same: '같음', worse: '나빠짐' } as const

/** 체감 기록 한 줄: "컨디션 4/5, 수면 6.5시간, 피로 3/5, 근육통 2/5(가슴), 무릎 통증 4/10(다음 날 나아짐 2/10)" */
export function checkinLine(c: Checkin): string {
  const parts: string[] = []
  if (c.condition != null) parts.push(`컨디션 ${c.condition}/5`)
  if (c.sleepHours != null) parts.push(`수면 ${fmtNum(c.sleepHours)}시간`)
  if (c.fatigue != null) parts.push(`피로 ${c.fatigue}/5`)
  if (c.soreness != null) parts.push(`근육통 ${c.soreness}/5${c.sorenessAreas?.length ? `(${c.sorenessAreas.join(', ')})` : ''}`)
  for (const p of c.pains) {
    const next = p.nextDay ? `(다음 날 ${NEXT_DAY_LABEL[p.nextDay]}${p.nextDayScore != null ? ` ${p.nextDayScore}/10` : ''})` : ''
    parts.push(`${p.area} 통증 ${p.score}/10${next}`)
  }
  if (c.note) parts.push(c.note)
  return parts.join(', ')
}

/** 체성분 한 줄: "체중 72.3kg, 골격근 33.1kg, 체지방 18.2%" */
export function inbodyLine(b: InBody): string {
  const parts: string[] = []
  if (b.weightKg != null) parts.push(`체중 ${fmtNum(b.weightKg)}kg`)
  if (b.skeletalMuscleKg != null) parts.push(`골격근 ${fmtNum(b.skeletalMuscleKg)}kg`)
  if (b.bodyFatKg != null) parts.push(`체지방량 ${fmtNum(b.bodyFatKg)}kg`)
  if (b.bodyFatPct != null) parts.push(`체지방률 ${fmtNum(b.bodyFatPct)}%`)
  const seg = SEGMENTS.filter((s) => b.segments?.[s] != null).map((s) => `${SEGMENT_LABEL[s]} ${fmtNum(b.segments![s]!)}`)
  if (seg.length) parts.push(`부위별 근육(kg) ${seg.join(' ')}`)
  if (b.conditions?.length) parts.push(`조건: ${b.conditions.join(', ')}`)
  if (b.note) parts.push(b.note)
  return parts.join(', ')
}
