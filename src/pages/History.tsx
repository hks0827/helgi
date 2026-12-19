import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BODY_PARTS, db, type BodyPart, type Entry, type Gym, type Session, type Slot } from '../db.ts'
import { Chips } from '../components/Chips.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { PageHeader } from '../components/ui.tsx'
import { SLOT_LABEL, durationText, inferSlot, monthDay, toDateStr, weekdayKo } from '../lib/dates.ts'
import { addDays } from '../lib/weekly.ts'
import { getOpenSession, startSession } from '../lib/records.ts'

export function History() {
  const [gymId, setGymId] = useState<string>('all')
  const [part, setPart] = useState<BodyPart | null>(null)
  const [adding, setAdding] = useState(false)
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
      open: await getOpenSession(),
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
      <PageHeader
        title="기록"
        right={
          data.gyms.length > 0 && (
            <button className="btn h-10 px-4 text-sm font-semibold text-emerald-400" onClick={() => setAdding(true)}>
              + 기록 추가
            </button>
          )
        }
      />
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
      <Sheet open={adding} onClose={() => setAdding(false)} title="운동 기록 추가">
        {adding && <AddSession gyms={data.gyms} open={data.open} gymId={gymId === 'all' ? undefined : gymId} />}
      </Sheet>
    </div>
  )
}

/**
 * 날짜를 골라 그날 운동을 넣는다. 고른 날짜로 세션을 만들고 운동 화면에서 종목을 기록한 뒤 끝내면 된다.
 * 지난 날짜면 시작 시각은 시간대 기본값(점심 12시, 저녁 19시)으로 잡는다.
 */
function AddSession({ gyms, open, gymId }: { gyms: Gym[]; open?: Session; gymId?: string }) {
  const navigate = useNavigate()
  const today = toDateStr()
  const [date, setDate] = useState(addDays(today, -1))
  const [gym, setGym] = useState(gymId ?? gyms[0].id)
  const [slot, setSlot] = useState<Slot>(inferSlot())
  const [parts, setParts] = useState<BodyPart[]>([])
  const [error, setError] = useState('')
  const dateRef = useRef<HTMLInputElement>(null)

  if (open)
    return (
      <div className="space-y-3">
        <p className="text-sm text-zinc-300">
          진행 중인 운동({monthDay(open.date)} {SLOT_LABEL[open.slot]})이 있습니다. 먼저 끝내면 다른 날짜 기록을 추가할 수 있습니다.
        </p>
        <button className="btn-primary w-full" onClick={() => navigate(`/session/${open.id}`, { replace: true })}>
          진행 중인 운동으로
        </button>
      </div>
    )

  const quick = [
    [today, '오늘'],
    [addDays(today, -1), '어제'],
    [addDays(today, -2), '그제'],
  ] as const

  const submit = async () => {
    // 폰의 날짜 선택기는 상태 반영이 늦을 수 있어 칸의 실제 값을 읽는다.
    const picked = dateRef.current?.value || date
    if (!/^\d{4}-\d{2}-\d{2}$/.test(picked)) return setError('날짜를 골라 주세요.')
    if (picked > today) return setError('앞으로 올 날짜에는 기록할 수 없습니다.')
    try {
      const id = await startSession({ gymId: gym, slot, bodyParts: parts, date: picked })
      // 시트가 쌓아 둔 기록 자리를 운동 화면으로 바꾼다. 운동 화면에서 뒤로 가면 기록 탭으로 온다.
      navigate(`/session/${id}`, { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-sm text-zinc-400">날짜</p>
        <div className="flex items-center gap-2">
          <input
            ref={dateRef}
            type="date"
            aria-label="날짜"
            className="field flex-1"
            max={today}
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
              setError('')
            }}
          />
          {/^\d{4}-\d{2}-\d{2}$/.test(date) && <span className="w-12 shrink-0 text-sm text-zinc-400">{weekdayKo(date)}요일</span>}
        </div>
        <div className="mt-2">
          <Chips
            options={quick.map(([d]) => d)}
            selected={[date]}
            labels={Object.fromEntries(quick)}
            onToggle={(d) => {
              setDate(d)
              setError('')
            }}
          />
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm text-zinc-400">헬스장</p>
        <Chips options={gyms.map((g) => g.id)} selected={[gym]} labels={Object.fromEntries(gyms.map((g) => [g.id, g.name]))} onToggle={setGym} />
      </div>
      <div>
        <p className="mb-2 text-sm text-zinc-400">시간대</p>
        <Chips options={['lunch', 'dinner'] as const} selected={[slot]} labels={SLOT_LABEL} onToggle={setSlot} />
      </div>
      <div>
        <p className="mb-2 text-sm text-zinc-400">부위(고르면 그날 이전의 같은 부위 운동 순서를 불러옵니다)</p>
        <Chips options={BODY_PARTS} selected={parts} onToggle={(p) => setParts((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]))} />
      </div>
      {error && <p className="text-sm text-rose-400">{error}</p>}
      <button className="btn-primary w-full" onClick={submit}>
        이 날짜로 기록 시작
      </button>
    </div>
  )
}
