import { db, type Checkin, type Entry, type Session } from '../db.ts'
import { SLOT_LABEL, monthDay, weekdayKo } from './dates.ts'
import { checkinLine, summaryKo, toDraft, type SetDraft } from './format.ts'
import { fromCoach, nextTarget, type Target } from './progression.ts'
import { weekStartOf } from './weekly.ts'
import { loadHistory, loadSetsByEntry, resolveEquipmentMany, type LastRecord } from './history.ts'
import type { ResolvedEquipment } from './records.ts'

export interface EntryRow {
  entry: Entry
  eq: ResolvedEquipment
  sets: SetDraft[]
  last?: LastRecord
  pain?: { painArea: string; note?: string; date: string }
  /** 이번 목표. 이번 주 코치 목표가 있으면 그것, 없으면 이중 진행 규칙으로 계산 */
  target?: Target
}

/**
 * 세션의 종목 줄과 각 줄의 직전 기록, 통증 경고, 이번 목표를 함께 불러온다.
 * 운동 화면은 저장할 때마다 이 함수를 다시 부르므로, 종목 수나 쌓인 기록 수와 무관하게 쿼리 수가 일정하도록 한꺼번에 읽는다.
 */
export async function loadRows(sessionId: string, withHistory: boolean): Promise<EntryRow[]> {
  const entries = (await db.entries.where('sessionId').equals(sessionId).toArray()).sort((a, b) => a.order - b.order)
  const [eqs, sets] = await Promise.all([
    resolveEquipmentMany(entries.map((e) => e.equipmentId)),
    loadSetsByEntry(entries.map((e) => e.id)),
  ])
  let withPast: ((row: EntryRow) => void) | undefined
  if (withHistory) {
    // 통증 경고는 동작 기준(다른 헬스장의 같은 동작 포함), 직전 기록과 목표는 기구 기준이다.
    const exerciseIds = [...new Set([...eqs.values()].map((eq) => eq.exercise.id))]
    const [related, session] = await Promise.all([
      exerciseIds.length ? db.equipment.where('exerciseId').anyOf(exerciseIds).toArray() : Promise.resolve([]),
      db.sessions.get(sessionId),
    ])
    // 이 세션보다 앞선 기록만 본다. 지난 날짜 운동을 넣을 때도 그날 기준의 지난번 값과 목표가 나온다.
    const history = await loadHistory(related.map((e) => e.id), sessionId, session)
    const siblings = new Map<string, string[]>()
    for (const e of related) siblings.set(e.exerciseId, [...(siblings.get(e.exerciseId) ?? []), e.id])
    // 세트는 직전 기록(확정 시각 기준)과 목표 계산에 쓰는 마지막 수행(날짜 기준)만 읽는다.
    const past = new Map(
      [...eqs.keys()].map((id) => {
        const timeline = history.timeline(id)
        return [id, { latest: history.latest(id), lastPerf: timeline[timeline.length - 1] }] as const
      }),
    )
    await history.loadSets([...past.values()].flatMap((p) => [p.latest, p.lastPerf]))
    // 코치 목표는 세션 날짜가 속한 주의 것을 쓴다.
    const coach = session ? await db.targets.where('weekStart').equals(weekStartOf(session.date)).toArray() : []
    const coachByEq = new Map(coach.map((t) => [t.equipmentId, t]))
    withPast = (row) => {
      const { latest, lastPerf } = past.get(row.eq.equipment.id)!
      row.last = latest && history.lastRecord(latest)
      row.pain = history.recentPain(siblings.get(row.eq.exercise.id) ?? [])
      const ct = coachByEq.get(row.eq.equipment.id)
      if (ct) row.target = fromCoach(ct, row.eq.loadType, row.eq.name)
      else if (lastPerf) {
        const t = nextTarget(history.performance(lastPerf), row.eq.loadType, row.eq.step, row.eq.name)
        if (t.action !== 'none') row.target = t
      }
    }
  }
  const rows: EntryRow[] = []
  for (const entry of entries) {
    const eq = eqs.get(entry.equipmentId)
    if (!eq) continue
    const row: EntryRow = { entry, eq, sets: (sets.get(entry.id) ?? []).map(toDraft) }
    withPast?.(row)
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
