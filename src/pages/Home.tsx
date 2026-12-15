import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BODY_PARTS, db, type BodyPart, type Gym, type Slot } from '../db.ts'
import { Chips } from '../components/Chips.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { SLOT_LABEL, inferSlot, monthDay, toDateStr, weekdayKo } from '../lib/dates.ts'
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
    return { gyms, counts, open, recent, suggested }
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
      <header>
        <p className="text-sm text-slate-400">
          {monthDay(today)} {weekdayKo(today)}요일
        </p>
        <h1 className="text-2xl font-bold">오늘 어디서 운동하나요?</h1>
      </header>

      <PainFollowUps today={today} />

      {data.open && (
        <Link to={`/session/${data.open.id}`} className="block rounded-2xl bg-emerald-500 p-4 text-slate-950">
          <p className="text-sm font-semibold">진행 중인 운동</p>
          <p className="text-lg font-bold">
            {monthDay(data.open.date)} {SLOT_LABEL[data.open.slot]} · {gymName(data.open.gymId)}
            {data.open.bodyParts.length > 0 && ` · ${data.open.bodyParts.join(', ')}`}
          </p>
          <p className="text-sm">이어서 기록하기</p>
        </Link>
      )}

      {data.gyms.length === 0 ? (
        <div className="space-y-3 rounded-2xl bg-slate-900 p-5">
          <p className="font-semibold">먼저 헬스장을 만들어 주세요.</p>
          <p className="text-sm text-slate-400">다니는 헬스장과 그곳의 기구, 기구별 단위(kg, lb, 핀 번호)를 등록하면 기록을 시작할 수 있습니다.</p>
          <Link to="/gyms" className="block h-12 rounded-xl bg-emerald-500 text-center leading-[3rem] font-semibold text-slate-950">
            헬스장 만들기
          </Link>
        </div>
      ) : (
        !data.open && (
          <div className="grid grid-cols-2 gap-3">
            {data.gyms.map((g, i) => (
              <button
                key={g.id}
                onClick={() => {
                  setPicked(g)
                  setSlot(inferSlot())
                  setParts([])
                }}
                className={`rounded-2xl p-5 text-left ${g.id === data.suggested ? 'bg-slate-800 ring-2 ring-emerald-500' : 'bg-slate-900'}`}
              >
                <p className="text-xl font-bold">{g.name}</p>
                <p className="mt-1 text-sm text-slate-400">기구 {data.counts[i]}개</p>
              </button>
            ))}
          </div>
        )
      )}

      {data.recent.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-slate-400">최근 운동</h2>
          <ul className="space-y-2">
            {data.recent.map((s) => (
              <li key={s.id}>
                <Link to={`/session/${s.id}/summary`} className="block rounded-xl bg-slate-900 p-3 text-sm">
                  {monthDay(s.date)} {weekdayKo(s.date)} {SLOT_LABEL[s.slot]} · {gymName(s.gymId)}
                  {s.bodyParts.length > 0 && ` · ${s.bodyParts.join(', ')}`}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Sheet open={!!picked} onClose={() => setPicked(null)} title={`${picked?.name ?? ''}에서 시작`}>
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-sm text-slate-400">시간대</p>
            <Chips options={['lunch', 'dinner'] as const} selected={[slot]} labels={SLOT_LABEL} onToggle={setSlot} />
          </div>
          <div>
            <p className="mb-2 text-sm text-slate-400">부위(고르면 지난번 같은 부위 운동 순서를 불러옵니다)</p>
            <Chips
              options={BODY_PARTS}
              selected={parts}
              onToggle={(p) => setParts((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]))}
            />
          </div>
          <button className="h-12 w-full rounded-xl bg-emerald-500 font-semibold text-slate-950" onClick={start}>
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
        <div key={`${checkin.id}:${index}`} className="space-y-2 rounded-2xl bg-amber-500/15 p-4">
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
                className="h-10 flex-1 rounded-lg bg-slate-800 text-sm"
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
