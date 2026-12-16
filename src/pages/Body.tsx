import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { db, type InBody } from '../db.ts'
import { Chips } from '../components/Chips.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { deleteInBody, listInBody, saveInBody, type InBodyInput } from '../lib/body.ts'
import { monthDay, toDateStr, weekdayKo } from '../lib/dates.ts'
import { checkinLine } from '../lib/format.ts'
import { INBODY_CONDITIONS, SEGMENT_LABEL, SEGMENTS, type Segment } from '../lib/segments.ts'

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

const MAIN: { key: 'weightKg' | 'skeletalMuscleKg' | 'bodyFatKg' | 'bodyFatPct'; label: string; unit: string }[] = [
  { key: 'weightKg', label: '체중', unit: 'kg' },
  { key: 'skeletalMuscleKg', label: '골격근량', unit: 'kg' },
  { key: 'bodyFatKg', label: '체지방량', unit: 'kg' },
  { key: 'bodyFatPct', label: '체지방률', unit: '%' },
]

function Delta({ cur, prev, unit }: { cur?: number; prev?: number; unit: string }) {
  if (cur == null || prev == null) return null
  const d = Math.round((cur - prev) * 10) / 10
  if (d === 0) return <span className="text-xs text-slate-500"> ±0</span>
  return (
    <span className="text-xs text-slate-400">
      {' '}
      {d > 0 ? '+' : ''}
      {fmt(d)}
      {unit}
    </span>
  )
}

/** 체성분(인바디) 측정 목록과 최근 체감 기록 */
export function Body() {
  const location = useLocation()
  const navigate = useNavigate()
  const list = useLiveQuery(listInBody)
  const checkins = useLiveQuery(async () => {
    const rows = await db.checkins.orderBy('date').reverse().limit(14).toArray()
    const sessions = await db.sessions.bulkGet(rows.map((r) => r.sessionId))
    const gyms = new Map((await db.gyms.toArray()).map((g) => [g.id, g.name]))
    return rows.map((c, i) => ({ c, gym: gyms.get(sessions[i]?.gymId ?? '') ?? '' }))
  })
  const [editing, setEditing] = useState<InBody | 'new' | null>(null)

  if (!list || !checkins) return null

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">몸 상태</h1>
        {/* 점검에서 들어왔으면 되돌아가서 점검 -> 몸 상태 -> 점검으로 기록이 쌓이지 않게 한다. */}
        <Link
          to="/weekly"
          replace
          className="text-sm text-slate-400"
          onClick={(e) => {
            if ((location.state as { fromWeekly?: boolean } | null)?.fromWeekly) {
              e.preventDefault()
              navigate(-1)
            }
          }}
        >
          점검으로
        </Link>
      </header>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">인바디</h2>
          <button className="rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-semibold text-slate-950" onClick={() => setEditing('new')}>
            측정 추가
          </button>
        </div>
        {list.length === 0 && (
          <p className="rounded-xl bg-slate-900 p-4 text-sm text-slate-400">
            측정 결과지를 보고 체중, 골격근량, 체지방을 넣으세요. 가능하면 같은 조건(아침 공복, 화장실 후)에서 재야 비교가 됩니다.
          </p>
        )}
        <ul className="space-y-2">
          {list.map((b, i) => {
            const prev = list[i + 1]
            return (
              <li key={b.id} className="rounded-xl bg-slate-900 p-3" onClick={() => setEditing(b)}>
                <p className="text-sm text-slate-400">
                  {monthDay(b.date)} {weekdayKo(b.date)}
                  {b.conditions?.length ? ` · ${b.conditions.join(', ')}` : ''}
                </p>
                <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-sm">
                  {MAIN.filter((m) => b[m.key] != null).map((m) => (
                    <p key={m.key}>
                      <span className="text-slate-400">{m.label}</span> {fmt(b[m.key]!)}
                      {m.unit}
                      <Delta cur={b[m.key]} prev={prev?.[m.key]} unit={m.unit} />
                    </p>
                  ))}
                </div>
                {b.segments && (
                  <p className="mt-1 text-xs text-slate-500">
                    {SEGMENTS.filter((s) => b.segments?.[s] != null)
                      .map((s) => `${SEGMENT_LABEL[s]} ${fmt(b.segments![s]!)}`)
                      .join(' · ')}
                  </p>
                )}
                {b.note && <p className="mt-1 text-xs text-slate-500">{b.note}</p>}
              </li>
            )
          })}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">최근 체감</h2>
        {checkins.length === 0 ? (
          <p className="rounded-xl bg-slate-900 p-4 text-sm text-slate-400">운동을 끝내면 요약 화면에서 수면, 피로, 통증을 남길 수 있습니다.</p>
        ) : (
          <ul className="space-y-1">
            {checkins.map(({ c, gym }) => (
              <li key={c.id} className="rounded-lg bg-slate-900 px-3 py-2 text-sm">
                <Link to={`/session/${c.sessionId}/summary`} className="block">
                  <span className="text-slate-400">
                    {monthDay(c.date)} {weekdayKo(c.date)} {gym}
                  </span>{' '}
                  {checkinLine(c) || '입력한 값 없음'}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? '인바디 측정 추가' : '인바디 측정 수정'}>
        {editing !== null && (
          <InBodyForm
            key={editing === 'new' ? 'new' : editing.id}
            initial={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </div>
  )
}

function NumField({ label, unit, value, onChange }: { label: string; unit: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2">
      <span className="w-20 shrink-0 text-sm text-slate-400">{label}</span>
      <input
        className="h-11 w-full min-w-0 rounded-lg bg-slate-950 px-3 text-right text-lg tabular-nums"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(',', '.'))}
      />
      <span className="w-6 shrink-0 text-sm text-slate-400">{unit}</span>
    </label>
  )
}

const toStr = (n?: number) => (n == null ? '' : String(n))
const toNum = (s: string): number | undefined => {
  const n = Number(s)
  return s.trim() === '' || !Number.isFinite(n) ? undefined : n
}

function InBodyForm({ initial, onDone }: { initial?: InBody; onDone: () => void }) {
  const [date, setDate] = useState(initial?.date ?? toDateStr())
  const [main, setMain] = useState<Record<string, string>>(() =>
    Object.fromEntries(MAIN.map((m) => [m.key, toStr(initial?.[m.key])])),
  )
  const [segs, setSegs] = useState<Record<string, string>>(() =>
    Object.fromEntries(SEGMENTS.map((s) => [s, toStr(initial?.segments?.[s])])),
  )
  const [showSegs, setShowSegs] = useState(!!initial?.segments)
  const [conditions, setConditions] = useState<string[]>(initial?.conditions ?? ['아침 공복', '화장실 후'])
  const [note, setNote] = useState(initial?.note ?? '')
  const [error, setError] = useState('')

  const save = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('날짜를 골라 주세요.')
    const input: InBodyInput = {
      date,
      weightKg: toNum(main.weightKg),
      skeletalMuscleKg: toNum(main.skeletalMuscleKg),
      bodyFatKg: toNum(main.bodyFatKg),
      bodyFatPct: toNum(main.bodyFatPct),
      segments: Object.fromEntries(SEGMENTS.map((s) => [s, toNum(segs[s])]).filter(([, v]) => v != null)) as Partial<Record<Segment, number>>,
      conditions,
      note: note.trim() || undefined,
    }
    if (MAIN.every((m) => input[m.key] == null)) return setError('체중, 골격근량, 체지방 중 하나는 넣어 주세요.')
    await saveInBody(input, initial?.id)
    onDone()
  }

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2">
        <span className="w-20 shrink-0 text-sm text-slate-400">측정일</span>
        <input type="date" className="h-11 w-full rounded-lg bg-slate-950 px-3" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      {MAIN.map((m) => (
        <NumField key={m.key} label={m.label} unit={m.unit} value={main[m.key]} onChange={(v) => setMain({ ...main, [m.key]: v })} />
      ))}
      <button className="text-sm text-slate-400 underline" onClick={() => setShowSegs(!showSegs)}>
        부위별 근육량 {showSegs ? '접기' : '넣기'}
      </button>
      {showSegs &&
        SEGMENTS.map((s) => (
          <NumField key={s} label={SEGMENT_LABEL[s]} unit="kg" value={segs[s]} onChange={(v) => setSegs({ ...segs, [s]: v })} />
        ))}
      <div className="space-y-1.5">
        <p className="text-sm text-slate-400">측정 조건</p>
        <Chips
          options={INBODY_CONDITIONS}
          selected={conditions as (typeof INBODY_CONDITIONS)[number][]}
          onToggle={(c) => setConditions((xs) => (xs.includes(c) ? xs.filter((x) => x !== c) : [...xs, c]))}
        />
      </div>
      <input className="h-11 w-full rounded-lg bg-slate-950 px-3 text-sm" placeholder="메모 (선택)" value={note} onChange={(e) => setNote(e.target.value)} />
      {error && <p className="text-sm text-rose-400">{error}</p>}
      <button className="h-12 w-full rounded-xl bg-emerald-500 font-semibold text-slate-950" onClick={save}>
        저장
      </button>
      {initial && (
        <button
          className="w-full text-sm text-red-400"
          onClick={async () => {
            if (!window.confirm('이 측정을 삭제할까요?')) return
            await deleteInBody(initial.id)
            onDone()
          }}
        >
          측정 삭제
        </button>
      )}
    </div>
  )
}
