import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { db, type Checkin } from '../db.ts'
import { CheckinForm } from '../components/CheckinForm.tsx'
import { saveCheckin } from '../lib/body.ts'
import { checkinLine } from '../lib/format.ts'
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
    return { session, rows, checkin, fresh, text: sessionText(session, gym?.name ?? '', rows, checkin) }
  }, [id])
  const [copied, setCopied] = useState(false)

  if (data === undefined) return null
  if (data === null) return <p>세션을 찾을 수 없습니다.</p>

  const copy = async () => {
    await navigator.clipboard.writeText(data.text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">운동 요약</h1>
      <CheckinCard
        sessionId={id}
        checkin={data.checkin}
        fresh={data.fresh}
        painAreas={[...new Set(data.rows.map((r) => r.entry.painArea).filter((a): a is string => !!a))]}
      />
      <pre className="whitespace-pre-wrap rounded-xl bg-slate-900 p-4 font-sans leading-relaxed">{data.text}</pre>
      <button className="h-12 w-full rounded-xl bg-emerald-500 font-semibold text-slate-950" onClick={copy}>
        {copied ? '복사했습니다' : '텍스트 복사'}
      </button>
      <ul className="space-y-1 text-sm">
        {data.rows.map((r) => (
          <li key={r.entry.id}>
            <Link className="text-slate-400 underline" to={`/exercise/${r.eq.exercise.id}`}>
              {r.eq.name} 이력 보기
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex justify-between text-sm text-slate-400">
        <button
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
          className="text-red-400"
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
      <section className="rounded-xl bg-slate-900 p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold">체감</p>
          <button className="text-sm text-slate-400" onClick={() => setEditing(true)}>
            {checkin ? '수정' : '남기기'}
          </button>
        </div>
        <p className="mt-1 text-sm text-slate-300">{checkin ? checkinLine(checkin) || '입력한 값 없음' : '아직 남기지 않았습니다.'}</p>
      </section>
    )
  }
  return (
    <section className="space-y-3 rounded-xl bg-slate-900 p-4">
      <div>
        <p className="font-semibold">운동 체감</p>
        <p className="text-xs text-slate-500">코치가 증량과 회복 판단에 씁니다. 아는 것만 누르세요.</p>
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
