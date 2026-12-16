import { useLiveQuery } from 'dexie-react-hooks'
import { useParams } from 'react-router-dom'
import { db } from '../db.ts'
import { SLOT_LABEL, monthDay, weekdayKo } from '../lib/dates.ts'
import { summaryKo, toDraft } from '../lib/format.ts'
import { loadSetsByEntry } from '../lib/history.ts'
import { PageHeader } from '../components/ui.tsx'

/** 한 동작의 헬스장별 기록 이력 */
export function ExerciseHistory() {
  const { id = '' } = useParams()
  const data = useLiveQuery(async () => {
    const exercise = await db.exercises.get(id)
    if (!exercise) return null
    const eqs = await db.equipment.where('exerciseId').equals(id).toArray()
    const gyms = await db.gyms.toArray()
    const entries = (await db.entries.where('equipmentId').anyOf(eqs.map((e) => e.id)).toArray())
      .filter((e) => e.status === 'done' || e.status === 'stopped')
      .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
    const [sessions, sets] = await Promise.all([db.sessions.bulkGet(entries.map((e) => e.sessionId)), loadSetsByEntry(entries.map((e) => e.id))])
    const rows = entries.map((entry, i) => {
      const eq = eqs.find((e) => e.id === entry.equipmentId)!
      const drafts = (sets.get(entry.id) ?? []).map(toDraft)
      return { entry, session: sessions[i], gym: gyms.find((g) => g.id === eq.gymId)?.name ?? '', text: summaryKo(drafts, eq.loadType) }
    })
    return { exercise, rows }
  }, [id])
  if (data === undefined) return null
  if (data === null) return <p>종목을 찾을 수 없습니다.</p>
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="종목 이력" title={data.exercise.name} />
      <ul className="space-y-2">
        {data.rows.map(({ entry, session, gym, text }) => (
          <li key={entry.id} className="card p-4">
            <p className="text-sm text-zinc-400">
              {session && `${monthDay(session.date)} ${weekdayKo(session.date)} ${SLOT_LABEL[session.slot]}`} · {gym}
            </p>
            <p>{text}</p>
            {entry.status === 'stopped' && (
              <p className="text-sm text-amber-400">
                중단{entry.painArea && ` · ${entry.painArea} 통증`}
                {entry.note && ` · ${entry.note}`}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
