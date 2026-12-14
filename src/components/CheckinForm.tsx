import { useState, type ReactNode } from 'react'
import { BODY_PARTS, PAIN_AREAS, type Checkin, type PainNote, type Scale5 } from '../db.ts'
import { Chips } from './Chips.tsx'
import { NumberChips } from './NumberChips.tsx'
import type { CheckinInput } from '../lib/body.ts'

const SCALE: readonly Scale5[] = [1, 2, 3, 4, 5]
const SLEEP = [4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9] as const
const PAIN_SCORE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const
const SORE_PARTS = BODY_PARTS.filter((p) => p !== '유산소')

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold">{label}</span>
        {hint && <span className="text-xs text-slate-500">{hint}</span>}
      </div>
      {children}
    </div>
  )
}

/**
 * 운동 종료 체감 입력. 모든 칸은 선택이며 칩 한 번으로 고른다(다시 누르면 해제).
 * 이 세션에서 통증으로 남긴 부위는 통증 목록에 미리 들어 있다.
 */
export function CheckinForm({
  initial,
  painAreas,
  onSave,
  onCancel,
  saveLabel = '저장',
}: {
  initial?: Checkin
  painAreas: string[]
  onSave: (input: CheckinInput) => Promise<void>
  onCancel?: () => void
  saveLabel?: string
}) {
  const [condition, setCondition] = useState(initial?.condition)
  const [sleepHours, setSleep] = useState(initial?.sleepHours)
  const [fatigue, setFatigue] = useState(initial?.fatigue)
  const [soreness, setSoreness] = useState(initial?.soreness)
  const [sorenessAreas, setSorenessAreas] = useState<string[]>(initial?.sorenessAreas ?? [])
  const [pains, setPains] = useState<PainNote[]>(
    initial?.pains ?? painAreas.map((area) => ({ area, score: -1 })),
  )
  const [note, setNote] = useState(initial?.note ?? '')
  const [saving, setSaving] = useState(false)

  const togglePain = (area: string) =>
    setPains((ps) => (ps.some((p) => p.area === area) ? ps.filter((p) => p.area !== area) : [...ps, { area, score: -1 }]))
  const setScore = (area: string, score: number | undefined) =>
    setPains((ps) => ps.map((p) => (p.area === area ? { ...p, score: score ?? -1 } : p)))

  const missingScore = pains.some((p) => p.score < 0)

  const save = async () => {
    setSaving(true)
    try {
      await onSave({
        condition,
        sleepHours,
        fatigue,
        soreness,
        sorenessAreas: soreness && soreness > 1 ? sorenessAreas : undefined,
        pains: pains.filter((p) => p.score >= 0),
        note: note.trim() || undefined,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <Row label="컨디션" hint="1 매우 나쁨 · 5 매우 좋음">
        <NumberChips options={SCALE} value={condition} onChange={setCondition} />
      </Row>
      <Row label="지난밤 수면" hint="시간">
        <NumberChips options={SLEEP} value={sleepHours as (typeof SLEEP)[number] | undefined} onChange={setSleep} dense />
      </Row>
      <Row label="피로도" hint="1 매우 개운 · 5 매우 피곤">
        <NumberChips options={SCALE} value={fatigue} onChange={setFatigue} />
      </Row>
      <Row label="운동 전 근육통" hint="1 없음 · 5 심함">
        <NumberChips options={SCALE} value={soreness} onChange={setSoreness} />
        {soreness != null && soreness > 1 && (
          <Chips
            options={SORE_PARTS}
            selected={sorenessAreas as (typeof SORE_PARTS)[number][]}
            onToggle={(p) => setSorenessAreas((xs) => (xs.includes(p) ? xs.filter((x) => x !== p) : [...xs, p]))}
          />
        )}
      </Row>
      <Row label="통증" hint="부위를 고르고 0~10">
        <Chips options={PAIN_AREAS} selected={pains.map((p) => p.area) as (typeof PAIN_AREAS)[number][]} onToggle={togglePain} />
        {pains.map((p) => (
          <div key={p.area} className="space-y-1 rounded-lg bg-slate-950/60 p-2">
            <p className="text-xs text-amber-300">{p.area} 통증 강도</p>
            <NumberChips options={PAIN_SCORE} value={p.score < 0 ? undefined : (p.score as (typeof PAIN_SCORE)[number])} onChange={(v) => setScore(p.area, v)} dense />
          </div>
        ))}
      </Row>
      <input
        className="h-11 w-full rounded-lg bg-slate-950 px-3 text-sm"
        placeholder="메모 (선택)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {missingScore && <p className="text-xs text-amber-400">강도를 고르지 않은 통증은 저장되지 않습니다.</p>}
      <div className="flex gap-2">
        {onCancel && (
          <button className="h-12 flex-1 rounded-xl bg-slate-800" onClick={onCancel}>
            나중에
          </button>
        )}
        <button className="h-12 flex-[2] rounded-xl bg-emerald-500 font-semibold text-slate-950 disabled:opacity-50" disabled={saving} onClick={save}>
          {saveLabel}
        </button>
      </div>
    </div>
  )
}
