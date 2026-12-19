import type { Slot } from '../db.ts'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

const pad = (n: number) => String(n).padStart(2, '0')

/** 로컬 시간 기준 YYYY-MM-DD */
export function toDateStr(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function parseDateStr(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function weekdayOf(s: string): number {
  return parseDateStr(s).getDay()
}

export function weekdayKo(s: string): string {
  return WEEKDAYS[weekdayOf(s)]
}

/** "12.10" */
export function monthDay(s: string): string {
  const d = parseDateStr(s)
  return `${d.getMonth() + 1}.${d.getDate()}`
}

/** 지난 날짜로 넣는 운동의 시작 시각: 그날 점심 12시, 저녁 19시(가져오기 초안과 같은 기본값). */
export function slotStart(date: string, slot: Slot): number {
  const d = parseDateStr(date)
  d.setHours(slot === 'lunch' ? 12 : 19)
  return d.getTime()
}

/** 15시 이전은 점심, 이후는 저녁 */
export function inferSlot(d: Date = new Date()): Slot {
  return d.getHours() < 15 ? 'lunch' : 'dinner'
}

export const SLOT_LABEL: Record<Slot, string> = { lunch: '점심', dinner: '저녁' }

/** 걸린 시간(분)을 "1시간 5분" 꼴로. 기록이 이상하면(0 이하, 6시간 초과) 빈 값. */
export function durationText(startedAt: number, endedAt: number): string {
  const min = Math.round((endedAt - startedAt) / 60000)
  if (!(min > 0) || min > 360) return '-'
  if (min < 60) return `${min}분`
  return min % 60 ? `${Math.floor(min / 60)}시간 ${min % 60}분` : `${min / 60}시간`
}
