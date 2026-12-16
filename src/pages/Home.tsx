import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BODY_PARTS, db, type BodyPart, type Gym, type Slot } from '../db.ts'
import { Chips } from '../components/Chips.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { SLOT_LABEL, durationText, inferSlot, monthDay, toDateStr, weekdayKo } from '../lib/dates.ts'
import { resolveEquipmentMany } from '../lib/history.ts'
import { addDays, weekStartOf } from '../lib/weekly.ts'
import { PageHeader, Section } from '../components/ui.tsx'
import { getOpenSession, startSession, suggestGym } from '../lib/records.ts'
import { answerPainFollowUp, pendingPainFollowUps } from '../lib/body.ts'

export function Home() {
  const navigate = useNavigate()
  const data = useLiveQuery(async () => {
    const gyms = await db.gyms.orderBy('order').toArray()
    const counts = await Promise.all(
      gyms.map((g) => db.equipment.where('gymId').equals(g.id).filter((e) => e.active).count()),
    )
    const open = await getOpenSession()
    const recent = (await db.sessions.orderBy('startedAt').reverse().filter((s) => s.endedAt > 0).limit(3).toArray())
    const suggested = await suggestGym(inferSlot())
    // 최근 운동 카드에 보일 종목 이름(세션마다 인덱스 조회를 한꺼번에)
    const recentEntries = await Promise.all(recent.map((s) => db.entries.where('sessionId').equals(s.id).toArray()))
    const eqs = await resolveEquipmentMany(recentEntries.flat().map((e) => e.equipmentId))
    const recentCards = recent.map((s, i) => {
      const done = recentEntries[i].filter((e) => e.status === 'done' || e.status === 'stopped').sort((a, b) => a.order - b.order)
      return { s, count: done.length, names: done.map((e) => eqs.get(e.equipmentId)?.name).filter((n): n is string => !!n) }
    })
    const weekStart = weekStartOf(toDateStr())
    const weekDates = new Set(
      (await db.sessions.where('date').between(weekStart, addDays(weekStart, 6), true, true).toArray()).filter((s) => s.endedAt > 0).map((s) => s.date),
    )
    return { gyms, counts, open, recentCards, suggested, weekStart, weekDates }
  })
  const [picked, setPicked] = useState<Gym | null>(null)
  const [slot, setSlot] = useState<Slot>(inferSlot())
  const [parts, setParts] = useState<BodyPart[]>([])

  if (!data) return null
  const gymName = (id: string) => data.gyms.find((g) => g.id === id)?.name ?? ''
  const today = toDateStr()

  const start = async () => {
    if (!picked) return
    const id = await startSession({ gymId: picked.id, slot, bodyParts: parts })
    // 시작 시트가 쌓아 둔 기록 자리를 운동 화면으로 바꾼다. 운동 화면에서 뒤로 가면 홈으로 온다.
    navigate(`/session/${id}`, { replace: true })
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={`${monthDay(today)} ${weekdayKo(today)}요일`} title="오늘 어디서 운동하나요?" />

      <WeekStrip weekStart={data.weekStart} today={today} worked={data.weekDates} />

      <PainFollowUps today={today} />

      {data.open && (
        <Link to={`/session/${data.open.id}`} className="block rounded-2xl bg-emerald-500 p-4 text-zinc-950">
          <p className="text-sm font-semibold">진행 중인 운동</p>
          <p className="text-lg font-bold">
            {monthDay(data.open.date)} {SLOT_LABEL[data.open.slot]} · {gymName(data.open.gymId)}
            {data.open.bodyParts.length > 0 && ` · ${data.open.bodyParts.join(', ')}`}
          </p>
          <p className="text-sm font-semibold">이어서 기록하기</p>
        </Link>
      )}

      {data.gyms.length === 0 ? (
        <div className="card space-y-3 p-5">
          <p className="font-semibold">먼저 헬스장을 만들어 주세요.</p>
          <p className="text-sm text-zinc-400">다니는 헬스장과 그곳의 기구, 기구별 단위(kg, lb, 핀 번호)를 등록하면 기록을 시작할 수 있습니다.</p>
          <Link to="/gyms" className="btn-primary">
            헬스장 만들기
          </Link>
        </div>
      ) : (
        !data.open && (
          <Section title="운동 시작">
            <div className="grid grid-cols-2 gap-3">
              {data.gyms.map((g, i) => {
                const suggested = g.id === data.suggested
                return (
                  <button
                    key={g.id}
                    onClick={() => {
                      setPicked(g)
                      setSlot(inferSlot())
                      setParts([])
                    }}
                    className={`card flex min-h-28 flex-col justify-between p-4 text-left active:bg-zinc-800 ${suggested ? 'ring-2 ring-emerald-500' : ''}`}
                  >
                    <span className="flex w-full items-start justify-between gap-2">
                      <span className="text-xl font-bold">{g.name}</span>
                      {suggested && <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-400">추천</span>}
                    </span>
                    <span className="text-sm text-zinc-400">기구 {data.counts[i]}개</span>
                  </button>
                )
              })}
            </div>
          </Section>
        )
      )}

      {data.recentCards.length > 0 && (
        <Section title="최근 운동" action={<Link to="/history">전체 보기</Link>}>
          <ul className="space-y-2">
            {data.recentCards.map(({ s, count, names }) => (
              <li key={s.id}>
                <Link to={`/session/${s.id}/summary`} className="card block p-4 active:bg-zinc-800">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-semibold">
                      {monthDay(s.date)} {weekdayKo(s.date)} {SLOT_LABEL[s.slot]} · {gymName(s.gymId)}
                    </p>
                    <span className="shrink-0 text-sm text-zinc-500 tabular-nums">{durationText(s.startedAt, s.endedAt)}</span>
                  </div>
                  <p className="mt-1 truncate text-sm text-zinc-400">
                    {s.bodyParts.length > 0 && `${s.bodyParts.join(', ')} · `}
                    {count}종목{names.length > 0 && ` · ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` 외 ${names.length - 3}` : ''}`}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Sheet open={!!picked} onClose={() => setPicked(null)} title={`${picked?.name ?? ''}에서 시작`}>
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-sm text-zinc-400">시간대</p>
            <Chips options={['lunch', 'dinner'] as const} selected={[slot]} labels={SLOT_LABEL} onToggle={setSlot} />
          </div>
          <div>
            <p className="mb-2 text-sm text-zinc-400">부위(고르면 지난번 같은 부위 운동 순서를 불러옵니다)</p>
            <Chips
              options={BODY_PARTS}
              selected={parts}
              onToggle={(p) => setParts((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]))}
            />
          </div>
          <button className="btn-primary w-full" onClick={start}>
            시작
          </button>
        </div>
      </Sheet>
    </div>
  )
}

/** 전날 운동에서 남긴 통증의 다음 날 아침 상태를 한 번 눌러 기록한다(K10.2). */
function PainFollowUps({ today }: { today: string }) {
  const items = useLiveQuery(() => pendingPainFollowUps(today), [today])
  if (!items?.length) return null
  return (
    <section className="space-y-2">
      {items.map(({ checkin, pain, index }) => (
        <div key={`${checkin.id}:${index}`} className="space-y-2 rounded-2xl bg-amber-500/10 p-4 ring-1 ring-amber-500/30">
          <p className="text-sm text-amber-200">
            {monthDay(checkin.date)} {pain.area} 통증 {pain.score}/10. 오늘은 어떤가요?
          </p>
          <div className="flex gap-2">
            {(
              [
                ['better', '나아짐'],
                ['same', '같음'],
                ['worse', '나빠짐'],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                className="btn h-10 flex-1"
                onClick={() => answerPainFollowUp(checkin.id, index, v)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}

const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일']

/** 이번 주 월~일 중 운동한 날. 오늘은 테두리로 표시한다. */
function WeekStrip({ weekStart, today, worked }: { weekStart: string; today: string; worked: Set<string> }) {
  return (
    <div className="card flex items-center justify-between p-3">
      <p className="pl-1 text-sm whitespace-nowrap">
        <span className="text-zinc-400">이번 주</span> <span className="font-semibold tabular-nums">{worked.size}회</span>
      </p>
      <ol className="flex gap-1">
        {WEEKDAYS.map((w, i) => {
          const date = addDays(weekStart, i)
          const on = worked.has(date)
          return (
            <li
              key={w}
              aria-label={`${w}요일${on ? ' 운동함' : ''}`}
              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                on ? 'bg-emerald-500 text-zinc-950' : 'bg-zinc-800 text-zinc-500'
              } ${date === today ? 'ring-2 ring-zinc-300' : ''}`}
            >
              {w}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
