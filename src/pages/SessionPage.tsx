import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { BODY_PARTS, db, type Equipment, type Exercise } from '../db.ts'
import { EntryEditor } from '../components/EntryEditor.tsx'
import { EquipmentForm } from '../components/EquipmentForm.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { SyncBadge } from '../components/SyncBadge.tsx'
import { Icon } from '../components/ui.tsx'
import { SLOT_LABEL, monthDay, toDateStr, weekdayKo } from '../lib/dates.ts'
import { summaryShort } from '../lib/format.ts'
import { addEntry, createEquipment, deleteSession, endSession, matchesQuery, moveEntry, removeEntry } from '../lib/records.ts'
import { loadRows } from '../lib/summary.ts'

const STATUS_LABEL = { pending: '대기', done: '완료', stopped: '중단', skipped: '생략' } as const

function StatusBadge({ status }: { status: keyof typeof STATUS_LABEL }) {
  if (status === 'done')
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-zinc-950" aria-label="완료">
        <Icon name="check" className="h-4 w-4" />
      </span>
    )
  const cls = status === 'stopped' ? 'bg-amber-500/15 text-amber-400' : 'bg-zinc-800 text-zinc-400'
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${cls}`}>{STATUS_LABEL[status]}</span>
}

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

  const doneSets = rows.reduce((n, r) => n + (r.entry.status === 'pending' || r.eq.loadType === 'cardio' ? 0 : r.sets.length), 0)
  const recorded = rows.length - pending

  return (
    <div className="space-y-3">
      <header className="sticky top-0 z-20 -mx-4 space-y-2 bg-black/90 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-3 backdrop-blur">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-zinc-400">
              {monthDay(session.date)} {weekdayKo(session.date)} {SLOT_LABEL[session.slot]}
              {session.bodyParts.length > 0 && ` · ${session.bodyParts.join(', ')}`}
              {session.date < toDateStr() && <span className="ml-1.5 rounded-full bg-sky-500/15 px-2 py-0.5 text-xs font-semibold text-sky-400">지난 날짜</span>}
            </p>
            <h1 className="truncate text-2xl font-bold tracking-tight">{gym?.name}</h1>
          </div>
          <button className="btn-primary h-10 shrink-0 px-5 text-sm" onClick={finish}>
            종료
          </button>
        </div>
        {rows.length > 0 && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-zinc-400 tabular-nums">
              <span>
                종목 {recorded}/{rows.length}
              </span>
              <span>세트 {doneSets}</span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-zinc-800">
              <div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${(recorded / rows.length) * 100}%` }} />
            </div>
          </div>
        )}
      </header>

      <SyncBadge />

      {rows.length === 0 && <p className="card p-4 text-sm text-zinc-400">종목을 추가해서 시작하세요.</p>}

      <ul className="space-y-3">
        {rows.map((row, i) => {
          const open = row.entry.id === current
          const status = row.entry.status
          return (
            <li key={row.entry.id} id={`entry-${row.entry.id}`} className={`card scroll-mt-32 ${open ? 'p-4 ring-1 ring-zinc-700' : 'p-4'}`}>
              <div className="flex items-center justify-between gap-2" onClick={() => !open && setActiveId(row.entry.id)}>
                <div className="min-w-0">
                  <p className={`truncate font-semibold ${open ? 'text-lg text-emerald-400' : status === 'pending' ? '' : 'text-zinc-300'}`}>{row.eq.name}</p>
                  {!open && (
                    <p className="truncate text-sm text-zinc-500">
                      {status === 'pending'
                        ? row.last
                          ? `지난번 ${summaryShort(row.last.sets, row.eq.loadType)}`
                          : '첫 기록'
                        : summaryShort(row.sets, row.eq.loadType)}
                      {row.pain && status === 'pending' && <span className="ml-2 text-amber-400">통증 기록 있음</span>}
                    </p>
                  )}
                </div>
                {open ? (
                  <div className="flex shrink-0 text-zinc-400">
                    <button aria-label="위로" title="위로" className="p-2 disabled:opacity-30" onClick={() => moveEntry(id, row.entry.id, -1)} disabled={i === 0}>
                      <Icon name="up" className="h-5 w-5" />
                    </button>
                    <button
                      aria-label="아래로"
                      title="아래로"
                      className="p-2 disabled:opacity-30"
                      onClick={() => moveEntry(id, row.entry.id, 1)}
                      disabled={i === rows.length - 1}
                    >
                      <Icon name="down" className="h-5 w-5" />
                    </button>
                    <button
                      className="p-2 text-sm text-rose-400"
                      onClick={async () => {
                        await removeEntry(row.entry.id)
                        setActiveId(null)
                      }}
                    >
                      빼기
                    </button>
                  </div>
                ) : (
                  <StatusBadge status={status} />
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

      {allDone && <p className="rounded-2xl bg-emerald-500/10 p-3 text-sm text-emerald-300">모든 종목을 기록했습니다. 더 할 종목이 없으면 운동 끝내기를 누르세요.</p>}

      <button className="btn h-12 w-full bg-zinc-900 text-emerald-400" onClick={() => setAdding(true)}>
        + 종목 추가
      </button>

      <button
        id="finish-session"
        className={`h-14 w-full rounded-2xl text-lg font-bold ${allDone ? 'bg-emerald-500 text-zinc-950' : 'bg-zinc-800 text-zinc-200'}`}
        onClick={finish}
      >
        운동 끝내기{pending > 0 && <span className="ml-2 text-sm font-normal text-zinc-400">대기 {pending}개</span>}
      </button>

      <div className="flex justify-center pt-2 text-sm">
        <button
          className="px-3 py-2 text-rose-400"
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
          className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center gap-2 rounded-2xl bg-zinc-800 p-3 text-sm text-zinc-100 shadow-lg ring-1 ring-zinc-700"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-zinc-950">
            <Icon name="check" className="h-4 w-4" />
          </span>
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
            className="field"
            placeholder="이름이나 별칭으로 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ul className="divide-y divide-zinc-800">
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
                  <span className="text-sm text-zinc-500">
                    {ex.bodyPart} · {eq.loadType === 'pin' ? '핀' : eq.loadType === 'cardio' ? '유산소' : eq.loadType === 'bodyweight' ? '맨몸' : eq.loadType}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button className="btn w-full" onClick={() => setCreating(true)}>
            목록에 없는 기구 등록{query && `: ${query}`}
          </button>
        </div>
      )}
    </Sheet>
  )
}
