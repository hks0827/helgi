import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BODY_PARTS, db, type BodyPart, type Entry } from '../db.ts'
import { Chips } from '../components/Chips.tsx'
import { PageHeader } from '../components/ui.tsx'
import { SLOT_LABEL, durationText, monthDay, weekdayKo } from '../lib/dates.ts'

export function History() {
  const [gymId, setGymId] = useState<string>('all')
  const [part, setPart] = useState<BodyPart | null>(null)
  const data = useLiveQuery(async () => {
    const gyms = await db.gyms.orderBy('order').toArray()
    // 역순 정렬이나 키 순회는 커서로 한 행씩 넘겨 느리다. 테이블을 한 번에 읽어(getAll) 메모리에서 정렬하고 센다.
    const [sessions, entries, equipment, exercises] = await Promise.all([
      db.sessions.toArray(),
      db.entries.toArray(),
      db.equipment.toArray(),
      db.exercises.toArray(),
    ])
    sessions.sort((a, b) => b.startedAt - a.startedAt)
    const exName = new Map(exercises.map((x) => [x.id, x.name]))
    const eqName = new Map(equipment.map((q) => [q.id, exName.get(q.exerciseId)]))
    const bySession = new Map<string, Entry[]>()
    for (const e of entries) bySession.set(e.sessionId, [...(bySession.get(e.sessionId) ?? []), e])
    return {
      gyms,
      sessions: sessions.map((s) => {
        const list = (bySession.get(s.id) ?? []).sort((a, b) => a.order - b.order)
        const names = list.filter((e) => e.status === 'done' || e.status === 'stopped').map((e) => eqName.get(e.equipmentId))
        return { s, count: list.length, names: names.filter((n): n is string => !!n) }
      }),
    }
  })
  if (!data) return null
  const gymName = (id: string) => data.gyms.find((g) => g.id === id)?.name ?? ''
  const list = data.sessions.filter(({ s }) => (gymId === 'all' || s.gymId === gymId) && (!part || s.bodyParts.includes(part)))

  return (
    <div className="space-y-4">
      <PageHeader title="기록" />
      <div className="space-y-2">
        <Chips
          options={['all', ...data.gyms.map((g) => g.id)]}
          selected={[gymId]}
          labels={{ all: '전체', ...Object.fromEntries(data.gyms.map((g) => [g.id, g.name])) }}
          onToggle={setGymId}
        />
        <Chips options={BODY_PARTS} selected={part ? [part] : []} onToggle={(p) => setPart(part === p ? null : p)} />
      </div>
      {list.length === 0 && <p className="card p-4 text-sm text-zinc-400">기록이 없습니다.</p>}
      <ul className="space-y-2">
        {list.map(({ s, count, names }) => {
          const ended = s.endedAt > 0
          return (
            <li key={s.id}>
              <Link to={ended ? `/session/${s.id}/summary` : `/session/${s.id}`} className="card block p-4 active:bg-zinc-800">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-semibold">
                    {monthDay(s.date)} {weekdayKo(s.date)} <span className="font-normal text-zinc-400">{SLOT_LABEL[s.slot]}</span>
                  </p>
                  {ended ? (
                    <span className="shrink-0 text-sm text-zinc-500 tabular-nums">{durationText(s.startedAt, s.endedAt)}</span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-400">진행 중</span>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-zinc-300">
                  {gymName(s.gymId)}
                  {s.bodyParts.length > 0 && ` · ${s.bodyParts.join(', ')}`}
                  {ended && <span className="text-zinc-500"> · {count}종목</span>}
                </p>
                {names.length > 0 && (
                  <p className="mt-2 truncate text-sm text-zinc-500">
                    {names.slice(0, 3).join(', ')}
                    {names.length > 3 && ` 외 ${names.length - 3}`}
                  </p>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
