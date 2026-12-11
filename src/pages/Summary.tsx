import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { db } from '../db.ts'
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
    return { session, rows, text: sessionText(session, gym?.name ?? '', rows) }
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
              navigate(`/session/${id}`)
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
            navigate('/history')
          }}
        >
          기록 삭제
        </button>
      </div>
    </div>
  )
}
