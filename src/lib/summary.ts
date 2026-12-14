import { db, type Checkin, type Entry, type Session } from '../db.ts'
import { SLOT_LABEL, monthDay, weekdayKo } from './dates.ts'
import { checkinLine, summaryKo, toDraft, type SetDraft } from './format.ts'
import type { Target } from './progression.ts'
import { targetFor } from './weekly.ts'
import { getLastRecord, getRecentPain, resolveEquipment, setsOf, type LastRecord, type ResolvedEquipment } from './records.ts'

export interface EntryRow {
  entry: Entry
  eq: ResolvedEquipment
  sets: SetDraft[]
  last?: LastRecord
  pain?: { painArea: string; note?: string; date: string }
  /** 이중 진행 규칙으로 계산한 이번 목표 */
  target?: Target
}

/** 세션의 종목 줄과 각 줄의 직전 기록, 통증 경고를 함께 불러온다. */
export async function loadRows(sessionId: string, withHistory: boolean): Promise<EntryRow[]> {
  const entries = (await db.entries.where('sessionId').equals(sessionId).toArray()).sort((a, b) => a.order - b.order)
  const rows: EntryRow[] = []
  for (const entry of entries) {
    const eq = await resolveEquipment(entry.equipmentId)
    if (!eq) continue
    const sets = (await setsOf(entry.id)).map(toDraft)
    const row: EntryRow = { entry, eq, sets }
    if (withHistory) {
      row.last = await getLastRecord(entry.equipmentId, sessionId)
      row.pain = await getRecentPain(eq.exercise.id, sessionId)
      row.target = await targetFor(eq, sessionId)
    }
    rows.push(row)
  }
  return rows
}

/** 수기 기록과 같은 형식의 텍스트 */
export function sessionText(session: Session, gymName: string, rows: EntryRow[], checkin?: Checkin): string {
  const head = [
    `${monthDay(session.date)} ${weekdayKo(session.date)}요일`,
    `${SLOT_LABEL[session.slot]}, ${gymName}${session.bodyParts.length ? ` ㅡ ${session.bodyParts.join(', ')}` : ''}`,
  ]
  const lines = rows
    .filter((r) => r.entry.status !== 'pending')
    .map((r) => {
      if (r.entry.status === 'skipped') return `${r.eq.name} 생략`
      let line = `${r.eq.name} ${summaryKo(r.sets, r.eq.loadType)}`
      if (r.entry.status === 'stopped') {
        const why = [r.entry.painArea && `${r.entry.painArea} 통증`, r.entry.note].filter(Boolean).join(', ')
        line += ` 이후 중단${why ? ` (${why})` : ''}`
      } else if (r.entry.note) {
        line += ` (${r.entry.note})`
      }
      return line
    })
  const feel = checkin ? checkinLine(checkin) : ''
  return [...head, ...lines, ...(feel ? [`체감: ${feel}`] : [])].join('\n')
}
