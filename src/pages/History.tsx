import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BODY_PARTS, db, type BodyPart } from '../db.ts'
import { Chips } from '../components/Chips.tsx'
import { SLOT_LABEL, monthDay, weekdayKo } from '../lib/dates.ts'

export function History() {
  const [gymId, setGymId] = useState<string>('all')
  const [part, setPart] = useState<BodyPart | null>(null)
  const data = useLiveQuery(async () => {
    const gyms = await db.gyms.orderBy('order').toArray()
    const sessions = await db.sessions.orderBy('startedAt').reverse().toArray()
    const counts = await Promise.all(sessions.map((s) => db.entries.where('sessionId').equals(s.id).count()))
    return { gyms, sessions: sessions.map((s, i) => ({ s, count: counts[i] })) }
  })
  if (!data) return null
  const gymName = (id: string) => data.gyms.find((g) => g.id === id)?.name ?? ''
  const list = data.sessions.filter(({ s }) => (gymId === 'all' || s.gymId === gymId) && (!part || s.bodyParts.includes(part)))

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">기록</h1>
      <Chips
        options={['all', ...data.gyms.map((g) => g.id)]}
        selected={[gymId]}
        labels={{ all: '전체', ...Object.fromEntries(data.gyms.map((g) => [g.id, g.name])) }}
        onToggle={setGymId}
      />
      <Chips options={BODY_PARTS} selected={part ? [part] : []} onToggle={(p) => setPart(part === p ? null : p)} />
      {list.length === 0 && <p className="text-sm text-slate-400">기록이 없습니다.</p>}
      <ul className="space-y-2">
        {list.map(({ s, count }) => (
          <li key={s.id}>
            <Link
              to={s.endedAt > 0 ? `/session/${s.id}/summary` : `/session/${s.id}`}
              className="flex items-center justify-between rounded-xl bg-slate-900 p-3"
            >
              <span>
                <span className="font-semibold">
                  {monthDay(s.date)} {weekdayKo(s.date)}
                </span>{' '}
                <span className="text-slate-400">
                  {SLOT_LABEL[s.slot]} · {gymName(s.gymId)}
                  {s.bodyParts.length > 0 && ` · ${s.bodyParts.join(', ')}`}
                </span>
              </span>
              <span className="text-sm text-slate-500">{s.endedAt > 0 ? `${count}종목` : '진행 중'}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
