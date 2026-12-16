import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { BODY_PARTS, db, type Equipment, type Exercise } from '../db.ts'
import { EntryEditor } from '../components/EntryEditor.tsx'
import { EquipmentForm } from '../components/EquipmentForm.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { SyncBadge } from '../components/SyncBadge.tsx'
import { SLOT_LABEL, monthDay, weekdayKo } from '../lib/dates.ts'
import { summaryShort } from '../lib/format.ts'
import { addEntry, createEquipment, deleteSession, endSession, matchesQuery, moveEntry, removeEntry } from '../lib/records.ts'
import { loadRows } from '../lib/summary.ts'

const STATUS_LABEL = { pending: '대기', done: '완료', stopped: '중단', skipped: '생략' } as const

export function SessionPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const session = useLiveQuery(() => db.sessions.get(id), [id])
  const gym = useLiveQuery(async () => (session ? db.gyms.get(session.gymId) : undefined), [session?.gymId])
  const rows = useLiveQuery(() => loadRows(id, true), [id])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // 저장 직후 화면 아래에 잠깐 띄우는 알림. 다음 종목 편집기가 같은 자리에 열려 저장된 걸 모르기 쉬웠다.
  const [saved, setSaved] = useState<{ name: string; next?: string; at: number } | null>(null)

  useEffect(() => {
    if (!saved) return
    const t = window.setTimeout(() => setSaved(null), 3000)
    return () => window.clearTimeout(t)
  }, [saved])

  if (session === null) return <p>세션을 찾을 수 없습니다.</p>
  if (!session || !rows) return null
  if (session.endedAt > 0) return <Navigate to={`/session/${id}/summary`} replace />

  const current = activeId && rows.some((r) => r.entry.id === activeId) ? activeId : rows.find((r) => r.entry.status === 'pending')?.entry.id

  const nextAfterSave = (savedId: string) => {
    const idx = rows.findIndex((r) => r.entry.id === savedId)
    const next = rows.slice(idx + 1).find((r) => r.entry.status === 'pending') ?? rows.find((r) => r.entry.status === 'pending' && r.entry.id !== savedId)
    setActiveId(next?.entry.id ?? '')
    setSaved({ name: rows[idx]?.eq.name ?? '', next: next?.eq.name, at: Date.now() })
    // 다음 종목(없으면 끝내기 버튼)으로 화면을 옮겨 무엇이 바뀌었는지 보이게 한다.
    window.setTimeout(() => {
      const el = document.getElementById(next ? `entry-${next.entry.id}` : 'finish-session')
      el?.scrollIntoView({ behavior: 'smooth', block: next ? 'start' : 'center' })
    }, 80)
  }

  const pending = rows.filter((r) => r.entry.status === 'pending').length
  const allDone = rows.length > 0 && pending === 0

  const finish = async () => {
    if (pending > 0 && !window.confirm(`기록하지 않은 종목 ${pending}개는 빼고 끝낼까요?`)) return
    await endSession(id)
    // 끝난 운동 화면은 요약으로 튕기므로, 기록에 남기지 않고 요약으로 바꾼다(뒤로 가기가 막히지 않게).
    navigate(`/session/${id}/summary`, { replace: true })
  }

  return (
    <div className="space-y-3">
      <header className="flex items-start justify-between">
        <div>
          <p className="text-sm text-slate-400">
            {monthDay(session.date)} {weekdayKo(session.date)} {SLOT_LABEL[session.slot]}
          </p>
          <h1 className="text-xl font-bold">
            {gym?.name}
            {session.bodyParts.length > 0 && <span className="text-slate-400"> · {session.bodyParts.join(', ')}</span>}
          </h1>
        </div>
        <button className="rounded-lg bg-slate-800 px-4 py-2 font-semibold" onClick={finish}>
          종료
        </button>
      </header>

      <SyncBadge />

      {rows.length === 0 && <p className="rounded-xl bg-slate-900 p-4 text-sm text-slate-400">종목을 추가해서 시작하세요.</p>}

      <ul className="space-y-2">
        {rows.map((row, i) => {
          const open = row.entry.id === current
          const status = row.entry.status
          return (
            <li key={row.entry.id} id={`entry-${row.entry.id}`} className={`scroll-mt-4 rounded-xl ${open ? 'bg-slate-800 p-4' : 'bg-slate-900 p-3'}`}>
              <div className="flex items-center justify-between gap-2" onClick={() => !open && setActiveId(row.entry.id)}>
                <div className="min-w-0">
                  <p className={`font-semibold ${status === 'done' ? 'text-slate-400' : ''}`}>
                    {row.eq.name}
                    {!open && row.pain && status === 'pending' && <span className="ml-2 text-xs text-amber-400">통증 기록 있음</span>}
                  </p>
                  {!open && (
                    <p className="truncate text-sm text-slate-500">
                      {status === 'pending'
                        ? row.last
                          ? `지난번 ${summaryShort(row.last.sets, row.eq.loadType)}`
                          : '첫 기록'
                        : `${STATUS_LABEL[status]} · ${summaryShort(row.sets, row.eq.loadType)}`}
                    </p>
                  )}
                </div>
                {open ? (
                  <div className="flex shrink-0 gap-1 text-sm text-slate-400">
                    <button className="px-2" onClick={() => moveEntry(id, row.entry.id, -1)} disabled={i === 0}>
                      위로
                    </button>
                    <button className="px-2" onClick={() => moveEntry(id, row.entry.id, 1)} disabled={i === rows.length - 1}>
                      아래로
                    </button>
                    <button
                      className="px-2 text-red-400"
                      onClick={async () => {
                        await removeEntry(row.entry.id)
                        setActiveId(null)
                      }}
                    >
                      빼기
                    </button>
                  </div>
                ) : (
                  <span className={`shrink-0 text-xs ${status === 'stopped' ? 'text-amber-400' : 'text-slate-500'}`}>{STATUS_LABEL[status]}</span>
                )}
              </div>
              {open && (
                <div className="mt-3">
                  <EntryEditor key={`${row.entry.id}:${row.entry.updatedAt}`} row={row} onSaved={() => nextAfterSave(row.entry.id)} />
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {allDone && <p className="rounded-xl bg-emerald-950 p-3 text-sm text-emerald-200">모든 종목을 기록했습니다. 더 할 종목이 없으면 운동 끝내기를 누르세요.</p>}

      <button className="h-12 w-full rounded-xl border border-dashed border-slate-600 text-slate-300" onClick={() => setAdding(true)}>
        + 종목 추가
      </button>

      <button
        id="finish-session"
        className={`h-14 w-full rounded-xl text-lg font-bold ${allDone ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-200'}`}
        onClick={finish}
      >
        운동 끝내기{pending > 0 && <span className="ml-2 text-sm font-normal text-slate-400">대기 {pending}개</span>}
      </button>

      <div className="flex justify-end text-sm">
        <button
          className="text-red-400"
          onClick={async () => {
            if (!window.confirm('진행 중인 이 운동 기록을 삭제할까요?')) return
            await deleteSession(id)
            navigate('/history', { replace: true })
          }}
        >
          기록 삭제
        </button>
      </div>

      {saved && (
        <div
          role="status"
          key={saved.at}
          className="fixed inset-x-3 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-md rounded-xl bg-emerald-900 p-3 text-sm text-emerald-100 shadow-lg ring-1 ring-emerald-700"
        >
          {saved.name} 저장됨{saved.next ? ` · 다음 ${saved.next}` : ' · 모든 종목 완료'}
        </div>
      )}

      <AddEntrySheet
        open={adding}
        gymId={session.gymId}
        bodyParts={priorityParts(rows, session.bodyParts)}
        onClose={() => setAdding(false)}
        onPick={async (equipmentId) => {
          const entryId = await addEntry(id, equipmentId)
          setActiveId(entryId)
          setAdding(false)
        }}
      />
    </div>
  )
}

/**
 * 종목 추가 목록에서 앞에 둘 부위 순서. 방금 추가한 종목의 부위가 가장 앞이고,
 * 그다음 이번 운동에서 한 다른 부위, 시작할 때 고른 부위 순이다. 나머지 부위는 원래 순서를 따른다.
 */
function priorityParts(rows: { entry: { createdAt: number }; eq: { exercise: Exercise } }[], sessionParts: string[]): string[] {
  const recent = [...rows].sort((a, b) => b.entry.createdAt - a.entry.createdAt).map((r) => r.eq.exercise.bodyPart as string)
  return [...new Set([...recent, ...sessionParts])]
}

const rank = (parts: string[], part: string) => {
  const i = parts.indexOf(part)
  return i < 0 ? parts.length : i
}

function AddEntrySheet({
  open,
  gymId,
  bodyParts,
  onClose,
  onPick,
}: {
  open: boolean
  gymId: string
  bodyParts: string[]
  onClose: () => void
  onPick: (equipmentId: string) => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const items = useLiveQuery(async () => {
    const eqs = (await db.equipment.where('gymId').equals(gymId).toArray()).filter((e) => e.active)
    const exs = await db.exercises.bulkGet(eqs.map((e) => e.exerciseId))
    return eqs.map((eq, i) => ({ eq, ex: exs[i] })).filter((x): x is { eq: Equipment; ex: Exercise } => !!x.ex)
  }, [gymId])

  const filtered = (items ?? [])
    .filter((x) => matchesQuery(x.ex, query))
    .sort((a, b) => {
      const pa = rank(bodyParts, a.ex.bodyPart)
      const pb = rank(bodyParts, b.ex.bodyPart)
      if (pa !== pb) return pa - pb
      const ba = BODY_PARTS.indexOf(a.ex.bodyPart)
      const bb = BODY_PARTS.indexOf(b.ex.bodyPart)
      return ba - bb || a.eq.order - b.eq.order
    })

  return (
    <Sheet
      open={open}
      onClose={() => {
        setCreating(false)
        setQuery('')
        onClose()
      }}
      title={creating ? '새 기구 등록' : '종목 추가'}
    >
      {creating ? (
        <EquipmentForm
          initial={{ name: query }}
          submitLabel="등록하고 추가"
          onSubmit={async (input) => {
            const eqId = await createEquipment(gymId, input)
            setCreating(false)
            setQuery('')
            await onPick(eqId)
          }}
        />
      ) : (
        <div className="space-y-3">
          <input
            className="h-11 w-full rounded-lg bg-slate-950 px-3"
            placeholder="이름이나 별칭으로 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ul className="divide-y divide-slate-800">
            {filtered.map(({ eq, ex }) => (
              <li key={eq.id}>
                <button
                  className="flex w-full justify-between py-3 text-left"
                  onClick={async () => {
                    setQuery('')
                    await onPick(eq.id)
                  }}
                >
                  <span>{ex.name}</span>
                  <span className="text-sm text-slate-500">
                    {ex.bodyPart} · {eq.loadType === 'pin' ? '핀' : eq.loadType === 'cardio' ? '유산소' : eq.loadType === 'bodyweight' ? '맨몸' : eq.loadType}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button className="h-11 w-full rounded-lg bg-slate-800 text-sm" onClick={() => setCreating(true)}>
            목록에 없는 기구 등록{query && `: ${query}`}
          </button>
        </div>
      )}
    </Sheet>
  )
}
