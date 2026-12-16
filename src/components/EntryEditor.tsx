import { useState } from 'react'
import { PAIN_AREAS, type LoadType, type Side, type WeightUnit } from '../db.ts'
import { compatible, defaultDraft, isWeight, setLabel, type SetDraft } from '../lib/format.ts'
import { saveEntry } from '../lib/records.ts'
import { recordError, withTimeout } from '../lib/errors.ts'
import { targetLabel, type Target } from '../lib/progression.ts'
import type { EntryRow } from '../lib/summary.ts'
import { monthDay } from '../lib/dates.ts'
import { Chips } from './Chips.tsx'
import { NumberChips } from './NumberChips.tsx'
import { Icon } from './ui.tsx'
import { Sheet } from './Sheet.tsx'
import { Stepper } from './Stepper.tsx'

const RIR_OPTIONS = [0, 1, 2, 3, 4, 5] as const

function initialDrafts(row: EntryRow): SetDraft[] {
  if (row.sets.length > 0) return row.sets
  if (row.last && row.last.sets.length > 0 && compatible(row.last.sets, row.eq.loadType)) return row.last.sets
  const d = defaultDraft(row.eq.loadType, row.eq.exercise.unilateral)
  return Array.from({ length: row.eq.loadType === 'cardio' || row.eq.loadType === 'bodyweight' ? 1 : 5 }, () => ({ ...d }))
}

type Field = 'weight' | 'pin' | 'level' | 'durationMin' | 'distanceKm' | 'reps'

/** 단위별 세트 표의 열. 무게는 kg/lb, 핀은 번호, 유산소는 단계·분·km, 맨몸은 횟수만. */
function columnsFor(loadType: LoadType, unilateral: boolean): { field: Field; label: string }[] {
  const reps = { field: 'reps' as const, label: unilateral ? '회(각)' : '회' }
  if (isWeight(loadType)) return [{ field: 'weight', label: loadType }, reps]
  if (loadType === 'pin') return [{ field: 'pin', label: '핀' }, reps]
  if (loadType === 'cardio')
    return [
      { field: 'level', label: '단계' },
      { field: 'durationMin', label: '분' },
      { field: 'distanceKm', label: 'km' },
    ]
  return [reps]
}

/** 지난번 같은 순번 세트의 짧은 표기 */
function prevLabel(d: SetDraft | undefined, loadType: LoadType): string {
  return d ? setLabel(d, loadType) : '-'
}

/**
 * 표 안의 숫자 칸. 누르면 전체 선택되고, "14."처럼 입력 중인 글자와 지운 빈칸을 그대로 보여 준다.
 * 빈칸으로 두고 나가면 원래 값으로 돌아간다.
 */
function NumCell({ value, label, onChange }: { value: number | undefined; label: string; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  return (
    <input
      aria-label={label}
      className="h-11 w-full min-w-0 rounded-lg bg-zinc-800 text-center text-lg font-semibold tabular-nums outline-none focus:ring-2 focus:ring-emerald-500"
      inputMode="decimal"
      value={text ?? (value != null && Number.isFinite(value) ? value : '')}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const raw = e.target.value.replace(',', '.')
        if (!/^\d*\.?\d*$/.test(raw)) return
        setText(raw)
        const v = Number(raw)
        if (raw !== '' && raw !== '.' && !Number.isNaN(v)) onChange(Math.max(0, v))
      }}
      onBlur={() => setText(null)}
    />
  )
}

/**
 * 현재 종목의 세트 표. 한 줄이 한 세트(세트 번호, 지난번 같은 세트, 부하, 횟수)이고,
 * 지난번 값이 미리 채워져 있어 같으면 바로 완료를 누른다. 한 칸을 고치면 그 아래에서 같은 값이던 칸도
 * 함께 바뀌어, 세트마다 같은 값을 다시 넣지 않아도 된다.
 */
export function EntryEditor({ row, onSaved }: { row: EntryRow; onSaved: () => void }) {
  const { loadType } = row.eq
  const [sets, setSets] = useState<SetDraft[]>(() => initialDrafts(row))
  const [stopOpen, setStopOpen] = useState(false)
  const [done, setDone] = useState(Math.max(0, sets.length - 1))
  const [pain, setPain] = useState<string | undefined>()
  const [note, setNote] = useState(row.entry.note ?? '')
  const [rir, setRir] = useState<number | undefined>(row.entry.rir)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const unilateral = row.eq.exercise.unilateral
  const columns = columnsFor(loadType, unilateral)
  const lastUsable = row.last?.entry.status === 'done' && row.last.sets.length > 0 && compatible(row.last.sets, loadType)
  const prevSets = row.last && compatible(row.last.sets, loadType) ? row.last.sets : []
  const isCardio = loadType === 'cardio'

  const edit = (i: number, field: Field, v: number) => {
    const old = sets[i][field]
    setSets(
      sets.map((d, j) => {
        if (j !== i && !(j > i && d[field] === old)) return d
        const next: SetDraft = { ...d, [field]: v }
        if (field === 'weight') next.unit = loadType as WeightUnit
        if (field === 'reps' && d.side === 'both' && unilateral) next.side = 'each' as Side
        return next
      }),
    )
  }

  /** 입력 칸을 목표 부하, 반복, 세트로 바꾼다. 단위는 기구 단위 그대로(환산 없음). */
  const applyTarget = (t: Target) => {
    const base: SetDraft = { ...(sets[0] ?? defaultDraft(loadType, unilateral)), reps: t.reps }
    if (isWeight(loadType)) Object.assign(base, { weight: t.load, unit: loadType })
    else if (loadType === 'pin') base.pin = t.load
    setSets(Array.from({ length: t.sets }, () => ({ ...base })))
  }

  /**
   * 저장은 한 번에 하나만. 저장 중에는 버튼을 막고, 실패하면 조용히 넘어가지 않고 이 자리에 알린다
   * (저장이 안 됐는데 화면이 그대로면 사용자는 눌러도 반응이 없다고 느낀다).
   */
  const save = async (status: 'done' | 'skipped' | 'stopped', drafts: SetDraft[], extra: Parameters<typeof saveEntry>[3], beforeNext?: () => void) => {
    if (saving) return
    setSaving(true)
    setSaveError(null)
    try {
      await withTimeout(saveEntry(row.entry.id, drafts, status, extra), '종목 저장')
      beforeNext?.()
      onSaved()
    } catch (err) {
      recordError('종목 저장', err)
      setSaveError(`저장하지 못했습니다: ${(err as Error)?.message ?? err}. 다시 눌러 보세요.`)
    } finally {
      setSaving(false)
    }
  }
  const finish = (drafts: SetDraft[]) => save('done', drafts, { note: note.trim() || undefined, rir })
  const grid = { gridTemplateColumns: `2rem minmax(0, 1.3fr) repeat(${columns.length}, minmax(0, 1fr)) 1.75rem` }

  return (
    <div className="space-y-3">
      {(row.target || row.pain || !row.last) && (
        <div className="space-y-1.5">
          {!row.last && <p className="text-sm text-zinc-500">이 기구의 첫 기록입니다.</p>}
          {row.pain && (
            <p className="rounded-xl bg-amber-500/15 px-3 py-2 text-sm text-amber-300">
              {monthDay(row.pain.date)} {row.pain.painArea} 통증 기록{row.pain.note ? `: ${row.pain.note}` : ''}
            </p>
          )}
          {row.target && (
            <div className="flex items-start justify-between gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
              <p>
                {row.target.source === 'coach' ? '코치 목표' : '이번 목표'}: {targetLabel(row.target)}
                <span className="block text-xs text-emerald-300/70">{row.target.reason}</span>
              </p>
              {!isCardio && (
                <button className="shrink-0 rounded-lg bg-emerald-500/20 px-2 py-1 text-xs font-semibold" onClick={() => applyTarget(row.target!)}>
                  목표로 채우기
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div>
        <div className="grid items-center gap-2 px-1 pb-1 text-xs font-semibold text-zinc-500" style={grid}>
          <span className="text-center">{isCardio ? '회차' : '세트'}</span>
          <span>{row.last ? `지난번 ${monthDay(row.last.session.date)}${row.last.entry.status === 'stopped' ? ' 중단' : ''}` : '지난번'}</span>
          {columns.map((c) => (
            <span key={c.field} className="text-center">
              {c.label}
            </span>
          ))}
          <span />
        </div>
        <ul className="space-y-1.5">
          {sets.map((d, i) => (
            <li key={i} className="grid items-center gap-2 px-1" style={grid}>
              <span className="text-center font-semibold text-zinc-400 tabular-nums">{i + 1}</span>
              <button
                className="truncate text-left text-sm text-zinc-500 tabular-nums"
                disabled={!prevSets[i]}
                onClick={() => setSets(sets.map((x, j) => (j === i ? { ...prevSets[i] } : x)))}
              >
                {prevLabel(prevSets[i], loadType)}
              </button>
              {columns.map((c) => (
                <NumCell key={c.field} label={`${i + 1}세트 ${c.label}`} value={d[c.field]} onChange={(v) => edit(i, c.field, v)} />
              ))}
              <button
                aria-label={`${i + 1}세트 빼기`}
                className="flex h-11 items-center justify-center text-zinc-600 disabled:opacity-0"
                disabled={sets.length <= 1}
                onClick={() => setSets(sets.filter((_, j) => j !== i))}
              >
                <Icon name="close" className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        <button
          className="mt-2 h-10 w-full rounded-xl bg-zinc-800/70 text-sm font-semibold text-zinc-300 active:bg-zinc-700"
          onClick={() => setSets([...sets, { ...(sets[sets.length - 1] ?? defaultDraft(loadType, unilateral)) }])}
        >
          + {isCardio ? '회차' : '세트'} 추가
        </button>
      </div>

      {!isCardio && (
        <div className="flex items-center gap-3">
          <p className="shrink-0 text-xs text-zinc-400">
            마지막 세트 RIR
            <span className="block text-zinc-500">선택</span>
          </p>
          <NumberChips options={RIR_OPTIONS} value={rir} dense format={(v) => (v === 5 ? '5+' : String(v))} onChange={setRir} />
        </div>
      )}

      <input className="field text-sm" placeholder="메모(선택)" value={note} onChange={(e) => setNote(e.target.value)} />

      {saveError && <p role="alert" className="rounded-xl bg-rose-950 p-2 text-sm text-rose-200">{saveError}</p>}
      <div className="grid grid-cols-2 gap-2">
        {lastUsable && row.entry.status === 'pending' ? (
          <button className="btn h-12" disabled={saving} onClick={() => finish(row.last!.sets)}>
            지난번과 같게
          </button>
        ) : (
          <span />
        )}
        <button className="btn-primary" disabled={saving} onClick={() => finish(sets)}>
          {saving ? '저장 중…' : '이대로 완료'}
        </button>
      </div>
      <div className="flex justify-end gap-5 text-sm text-zinc-400">
        <button disabled={saving} onClick={() => save('skipped', [], {})}>
          생략
        </button>
        <button
          className="text-amber-400"
          onClick={() => {
            setDone(Math.max(0, sets.length - 1))
            setStopOpen(true)
          }}
        >
          중단
        </button>
      </div>

      <Sheet open={stopOpen} onClose={() => setStopOpen(false)} title={`${row.eq.name} 중단`}>
        <div className="space-y-4">
          <Stepper label="한 세트" value={done} min={0} unit="세트" onChange={(v) => setDone(Math.min(v, sets.length))} />
          <div>
            <p className="mb-2 text-sm text-zinc-400">통증 부위(선택)</p>
            <Chips options={PAIN_AREAS} selected={pain ? [pain] : []} onToggle={(p) => setPain(pain === p ? undefined : p)} />
          </div>
          <input
            className="field"
            placeholder="메모 (예: 1세트 이후 무릎 아파 중단)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button
            className="h-12 w-full rounded-xl bg-amber-500 font-semibold text-zinc-950"
            disabled={saving}
            onClick={() => save('stopped', sets.slice(0, done), { painArea: pain, note: note.trim() || undefined }, () => setStopOpen(false))}
          >
            중단으로 기록
          </button>
        </div>
      </Sheet>
    </div>
  )
}
