import { useState } from 'react'
import { PAIN_AREAS, type LoadType, type Side } from '../db.ts'
import { compatible, defaultDraft, isWeight, summaryShort, type SetDraft } from '../lib/format.ts'
import { saveEntry } from '../lib/records.ts'
import { recordError, withTimeout } from '../lib/errors.ts'
import { targetLabel, type Target } from '../lib/progression.ts'
import type { EntryRow } from '../lib/summary.ts'
import { monthDay } from '../lib/dates.ts'
import { Chips } from './Chips.tsx'
import { Sheet } from './Sheet.tsx'
import { Stepper } from './Stepper.tsx'

const RIR_OPTIONS = ['0', '1', '2', '3', '4', '5']

function initialDrafts(row: EntryRow): SetDraft[] {
  if (row.sets.length > 0) return row.sets
  if (row.last && row.last.sets.length > 0 && compatible(row.last.sets, row.eq.loadType)) return row.last.sets
  const d = defaultDraft(row.eq.loadType, row.eq.exercise.unilateral)
  return Array.from({ length: row.eq.loadType === 'cardio' || row.eq.loadType === 'bodyweight' ? 1 : 5 }, () => ({ ...d }))
}

/** 부하 입력 칸. 단위에 따라 다른 필드를 보여준다. */
function LoadFields({ d, loadType, step, onChange }: { d: SetDraft; loadType: LoadType; step: number; onChange: (d: SetDraft) => void }) {
  if (isWeight(loadType))
    return <Stepper label="무게" value={d.weight ?? 0} step={step} unit={loadType} onChange={(v) => onChange({ ...d, weight: v, unit: loadType })} />
  if (loadType === 'pin')
    return <Stepper label="핀" value={d.pin ?? 0} step={step} unit="번" onChange={(v) => onChange({ ...d, pin: v })} />
  if (loadType === 'cardio')
    return (
      <>
        <Stepper label="단계" value={d.level ?? 0} step={step} unit="단계" onChange={(v) => onChange({ ...d, level: v })} />
        <Stepper label="시간" value={d.durationMin ?? 0} step={1} unit="분" onChange={(v) => onChange({ ...d, durationMin: v })} />
        <Stepper label="거리" value={d.distanceKm ?? 0} step={0.1} unit="km" onChange={(v) => onChange({ ...d, distanceKm: v })} />
      </>
    )
  return null
}

/**
 * 현재 종목 한 줄의 입력. 기본은 "무게 x 횟수 x 세트 수" 묶음 입력이고,
 * 세트마다 값이 다를 때만 세트별 편집으로 펼친다.
 */
export function EntryEditor({ row, onSaved }: { row: EntryRow; onSaved: () => void }) {
  const { loadType, step } = row.eq
  const init = initialDrafts(row)
  const uniform = init.every((d) => JSON.stringify(d) === JSON.stringify(init[0]))
  const [base, setBase] = useState<SetDraft>(init[0])
  const [count, setCount] = useState(init.length)
  const [perSet, setPerSet] = useState<SetDraft[] | null>(uniform ? null : init)
  const [stopOpen, setStopOpen] = useState(false)
  const [done, setDone] = useState(Math.max(0, init.length - 1))
  const [pain, setPain] = useState<string | undefined>()
  const [note, setNote] = useState(row.entry.note ?? '')
  const [rir, setRir] = useState<number | undefined>(row.entry.rir)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const unilateral = row.eq.exercise.unilateral
  const drafts = (): SetDraft[] => perSet ?? Array.from({ length: count }, () => ({ ...base }))
  const lastUsable = row.last?.entry.status === 'done' && row.last.sets.length > 0 && compatible(row.last.sets, loadType)
  const isCardio = loadType === 'cardio'

  /** 입력 칸을 목표 부하, 반복, 세트로 바꾼다. 단위는 기구 단위 그대로(환산 없음). */
  const applyTarget = (t: Target) => {
    const next: SetDraft = { ...base, reps: t.reps }
    if (isWeight(loadType)) Object.assign(next, { weight: t.load, unit: loadType })
    else if (loadType === 'pin') next.pin = t.load
    setBase(next)
    setCount(t.sets)
    setPerSet(null)
  }

  /**
   * 저장은 한 번에 하나만. 저장 중에는 버튼을 막고, 실패하면 조용히 넘어가지 않고 이 자리에 알린다
   * (저장이 안 됐는데 화면이 그대로면 사용자는 눌러도 반응이 없다고 느낀다).
   */
  const save = async (status: 'done' | 'skipped' | 'stopped', sets: SetDraft[], extra: Parameters<typeof saveEntry>[3], beforeNext?: () => void) => {
    if (saving) return
    setSaving(true)
    setSaveError(null)
    try {
      await withTimeout(saveEntry(row.entry.id, sets, status, extra), '종목 저장')
      beforeNext?.()
      onSaved()
    } catch (err) {
      recordError('종목 저장', err)
      setSaveError(`저장하지 못했습니다: ${(err as Error)?.message ?? err}. 다시 눌러 보세요.`)
    } finally {
      setSaving(false)
    }
  }
  const finish = (sets: SetDraft[]) => save('done', sets, { note: note.trim() || undefined, rir })

  return (
    <div className="space-y-3">
      {row.last ? (
        <p className="text-sm text-slate-400">
          지난번 {monthDay(row.last.session.date)}: {summaryShort(row.last.sets, loadType)}
          {row.last.entry.status === 'stopped' && ' (중단)'}
        </p>
      ) : (
        <p className="text-sm text-slate-500">이 기구의 첫 기록입니다.</p>
      )}
      {row.target && (
        <div className="flex items-start justify-between gap-2 rounded-lg bg-emerald-500/10 p-2 text-sm text-emerald-300">
          <p>
            {row.target.source === 'coach' ? '코치 목표' : '이번 목표'}: {targetLabel(row.target)}
            <span className="block text-xs text-emerald-300/70">{row.target.reason}</span>
          </p>
          {!isCardio && (
            <button className="shrink-0 rounded-md bg-emerald-500/20 px-2 py-1 text-xs" onClick={() => applyTarget(row.target!)}>
              목표로 채우기
            </button>
          )}
        </div>
      )}
      {row.pain && (
        <p className="rounded-lg bg-amber-500/15 p-2 text-sm text-amber-300">
          {monthDay(row.pain.date)} {row.pain.painArea} 통증 기록{row.pain.note ? `: ${row.pain.note}` : ''}
        </p>
      )}

      {perSet === null ? (
        <div className="space-y-2">
          <LoadFields d={base} loadType={loadType} step={step} onChange={setBase} />
          {!isCardio && (
            <Stepper
              label={unilateral ? '횟수(각)' : '횟수'}
              value={base.reps ?? 0}
              onChange={(v) => setBase({ ...base, reps: v, side: (unilateral ? 'each' : 'both') as Side })}
            />
          )}
          <Stepper label={isCardio ? '회차' : '세트'} value={count} min={1} onChange={setCount} />
        </div>
      ) : (
        <div className="space-y-3">
          {perSet.map((d, i) => (
            <div key={i} className="space-y-2 rounded-lg bg-slate-950/60 p-2">
              <div className="flex justify-between text-xs text-slate-400">
                <span>{i + 1}세트</span>
                <button onClick={() => setPerSet(perSet.filter((_, j) => j !== i))}>삭제</button>
              </div>
              <LoadFields d={d} loadType={loadType} step={step} onChange={(nd) => setPerSet(perSet.map((x, j) => (j === i ? nd : x)))} />
              {!isCardio && (
                <Stepper label="횟수" value={d.reps ?? 0} onChange={(v) => setPerSet(perSet.map((x, j) => (j === i ? { ...x, reps: v } : x)))} />
              )}
            </div>
          ))}
          <button
            className="h-10 w-full rounded-lg border border-dashed border-slate-600 text-sm"
            onClick={() => setPerSet([...perSet, { ...perSet[perSet.length - 1] }])}
          >
            + 세트 추가
          </button>
        </div>
      )}

      {!isCardio && (
        <div>
          <p className="mb-1 text-xs text-slate-400">마지막 세트 RIR(더 할 수 있었던 횟수, 선택)</p>
          <Chips
            options={RIR_OPTIONS}
            selected={rir == null ? [] : [String(rir)]}
            labels={{ '5': '5+' }}
            onToggle={(v) => setRir(rir === Number(v) ? undefined : Number(v))}
          />
        </div>
      )}

      <input
        className="h-10 w-full rounded-lg bg-slate-950 px-3 text-sm"
        placeholder="메모(선택)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />

      {saveError && <p role="alert" className="rounded-lg bg-rose-950 p-2 text-sm text-rose-200">{saveError}</p>}
      <div className="grid grid-cols-2 gap-2">
        {lastUsable && row.entry.status === 'pending' ? (
          <button className="h-12 rounded-xl bg-slate-700 font-semibold disabled:opacity-50" disabled={saving} onClick={() => finish(row.last!.sets)}>
            지난번과 같게
          </button>
        ) : (
          <span />
        )}
        <button className="h-12 rounded-xl bg-emerald-500 font-semibold text-slate-950 disabled:opacity-50" disabled={saving} onClick={() => finish(drafts())}>
          {saving ? '저장 중…' : '이대로 완료'}
        </button>
      </div>
      <div className="flex justify-between text-sm text-slate-400">
        <button onClick={() => setPerSet(perSet ? null : drafts())}>{perSet ? '묶음 입력으로' : '세트별로 다르게'}</button>
        <div className="flex gap-4">
          <button
            disabled={saving}
            onClick={() => save('skipped', [], {})}
          >
            생략
          </button>
          <button
            className="text-amber-400"
            onClick={() => {
              setDone(Math.max(0, drafts().length - 1))
              setStopOpen(true)
            }}
          >
            중단
          </button>
        </div>
      </div>

      <Sheet open={stopOpen} onClose={() => setStopOpen(false)} title={`${row.eq.name} 중단`}>
        <div className="space-y-4">
          <Stepper label="한 세트" value={done} min={0} unit="세트" onChange={(v) => setDone(Math.min(v, drafts().length))} />
          <div>
            <p className="mb-2 text-sm text-slate-400">통증 부위(선택)</p>
            <Chips options={PAIN_AREAS} selected={pain ? [pain] : []} onToggle={(p) => setPain(pain === p ? undefined : p)} />
          </div>
          <input
            className="h-11 w-full rounded-lg bg-slate-950 px-3"
            placeholder="메모 (예: 1세트 이후 무릎 아파 중단)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button
            className="h-12 w-full rounded-xl bg-amber-500 font-semibold text-slate-950"
            disabled={saving}
            onClick={() => save('stopped', drafts().slice(0, done), { painArea: pain, note: note.trim() || undefined }, () => setStopOpen(false))}
          >
            중단으로 기록
          </button>
        </div>
      </Sheet>
    </div>
  )
}
