import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { db, type Checkin } from '../db.ts'
import { CheckinForm } from '../components/CheckinForm.tsx'
import { PageHeader, Section, Stats } from '../components/ui.tsx'
import { SLOT_LABEL, durationText, monthDay, weekdayKo } from '../lib/dates.ts'
import { saveCheckin } from '../lib/body.ts'
import { checkinLine, groupSets, setLabel, type SetDraft } from '../lib/format.ts'
import { deleteSession, reopenSession } from '../lib/records.ts'
import { loadRows, sessionText } from '../lib/summary.ts'

export function Summary() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const data = useLiveQuery(async () => {
    const session = await db.sessions.get(id)
    if (!session) return null
    const gym = await db.gyms.get(session.gymId)
    const rows = await loadRows(id, false)
    const checkin = await db.checkins.get(id)
    const fresh = Date.now() - session.endedAt < 12 * 60 * 60 * 1000
    return { session, rows, checkin, fresh, gymName: gym?.name ?? '', text: sessionText(session, gym?.name ?? '', rows, checkin) }
  }, [id])
  const [copied, setCopied] = useState(false)

  if (data === undefined) return null
  if (data === null) return <p>세션을 찾을 수 없습니다.</p>

  const copy = async () => {
    await navigator.clipboard.writeText(data.text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const { session } = data
  const recorded = data.rows.filter((r) => r.entry.status !== 'pending')
  const sets = recorded.reduce((n, r) => n + (r.eq.loadType === 'cardio' ? 0 : r.sets.length), 0)

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`${monthDay(session.date)} ${weekdayKo(session.date)}요일 ${SLOT_LABEL[session.slot]}`}
        title={data.gymName}
      />
      <div className="card space-y-3 p-4">
        {session.bodyParts.length > 0 && <p className="text-sm text-zinc-400">{session.bodyParts.join(', ')}</p>}
        <Stats
          items={[
            { label: '시간', value: durationText(session.startedAt, session.endedAt) },
            { label: '종목', value: `${recorded.length}종목` },
            { label: '세트', value: sets },
          ]}
        />
      </div>

      <CheckinCard
        sessionId={id}
        checkin={data.checkin}
        fresh={data.fresh}
        painAreas={[...new Set(data.rows.map((r) => r.entry.painArea).filter((a): a is string => !!a))]}
      />

      <Section title="종목">
        <ul className="space-y-2">
          {recorded.map((r) => (
            <li key={r.entry.id} className="card p-4">
              <div className="flex items-baseline justify-between gap-2">
                <Link className="truncate font-semibold text-emerald-400" to={`/exercise/${r.eq.exercise.id}`}>
                  {r.eq.name}
                </Link>
                {r.entry.status !== 'done' && (
                  <span className={`shrink-0 text-xs font-semibold ${r.entry.status === 'stopped' ? 'text-amber-400' : 'text-zinc-500'}`}>
                    {r.entry.status === 'stopped' ? '중단' : '생략'}
                  </span>
                )}
              </div>
              {r.sets.length > 0 && (
                <ol className="mt-2 space-y-1 text-sm tabular-nums">
                  {setRuns(r.sets).map(({ from, to, set }) => (
                    <li key={from} className="flex gap-3">
                      <span className="w-10 shrink-0 text-zinc-500">{from === to ? `${from}` : `${from}~${to}`}</span>
                      <span>{setLabel(set, r.eq.loadType)}</span>
                    </li>
                  ))}
                </ol>
              )}
              {(r.entry.painArea || r.entry.note || r.entry.rir != null) && (
                <p className="mt-2 text-sm text-zinc-400">
                  {[r.entry.rir != null && `RIR ${r.entry.rir}`, r.entry.painArea && `${r.entry.painArea} 통증`, r.entry.note].filter(Boolean).join(' · ')}
                </p>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="수기 형식">
        <div className="card space-y-3 p-4">
          <pre className="font-sans text-sm leading-relaxed whitespace-pre-wrap text-zinc-300">{data.text}</pre>
          <button className="btn-primary w-full" onClick={copy}>
            {copied ? '복사했습니다' : '텍스트 복사'}
          </button>
        </div>
      </Section>

      <div className="grid grid-cols-2 gap-2">
        <button
          className="btn"
          onClick={async () => {
            try {
              await reopenSession(id)
              navigate(`/session/${id}`, { replace: true })
            } catch (e) {
              window.alert((e as Error).message)
            }
          }}
        >
          다시 열어 수정
        </button>
        <button
          className="btn text-rose-400"
          onClick={async () => {
            if (!window.confirm('이 운동 기록을 삭제할까요?')) return
            await deleteSession(id)
            navigate('/history', { replace: true })
          }}
        >
          기록 삭제
        </button>
      </div>
    </div>
  )
}

/** 연속된 같은 세트를 세트 번호 범위로 묶는다. "1~5 30lb × 15" */
function setRuns(sets: SetDraft[]): { from: number; to: number; set: SetDraft }[] {
  let n = 0
  return groupSets(sets).map(({ set, count }) => {
    const from = n + 1
    n += count
    return { from, to: n, set }
  })
}

/** 운동 종료 체감 기록. 방금 끝낸 운동에 아직 없으면 입력 칸을 펼쳐 둔다. */
function CheckinCard({
  sessionId,
  checkin,
  painAreas,
  fresh,
}: {
  sessionId: string
  checkin?: Checkin
  painAreas: string[]
  /** 방금 끝낸 운동이면 입력 칸을 바로 펼친다 */
  fresh: boolean
}) {
  const [editing, setEditing] = useState<boolean | null>(null)
  const open = editing ?? (!checkin && fresh)
  if (!open) {
    return (
      <section className="card p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold">체감</p>
          <button className="text-sm font-semibold text-emerald-400" onClick={() => setEditing(true)}>
            {checkin ? '수정' : '남기기'}
          </button>
        </div>
        <p className="mt-1 text-sm text-zinc-300">{checkin ? checkinLine(checkin) || '입력한 값 없음' : '아직 남기지 않았습니다.'}</p>
      </section>
    )
  }
  return (
    <section className="card space-y-3 p-4">
      <div>
        <p className="font-semibold">운동 체감</p>
        <p className="text-xs text-zinc-500">코치가 증량과 회복 판단에 씁니다. 아는 것만 누르세요.</p>
      </div>
      <CheckinForm
        initial={checkin}
        painAreas={painAreas}
        onCancel={() => setEditing(false)}
        onSave={async (input) => {
          await saveCheckin(sessionId, input)
          setEditing(false)
        }}
      />
    </section>
  )
}
