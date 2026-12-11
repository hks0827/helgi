import { useState } from 'react'
import { BODY_PARTS, LOAD_TYPES, type BodyPart, type LoadType } from '../db.ts'
import { DEFAULT_STEP, type EquipmentInput } from '../lib/records.ts'
import { Chips } from './Chips.tsx'
import { Stepper } from './Stepper.tsx'

const LOAD_LABELS = Object.fromEntries(LOAD_TYPES.map((t) => [t.value, t.label])) as Record<LoadType, string>
const STEP_UNIT: Record<LoadType, string> = { kg: 'kg', lb: 'lb', pin: '칸', cardio: '단계', bodyweight: '' }

/** 기구 등록과 수정 폼. 이름, 부위, 단위가 핵심이다. */
export function EquipmentForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: Partial<EquipmentInput>
  submitLabel: string
  onSubmit: (input: EquipmentInput) => Promise<void>
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [bodyPart, setBodyPart] = useState<BodyPart>(initial?.bodyPart ?? '가슴')
  const [loadType, setLoadType] = useState<LoadType>(initial?.loadType ?? 'kg')
  const [step, setStep] = useState(initial?.step ?? DEFAULT_STEP.kg)
  const [unilateral, setUnilateral] = useState(initial?.unilateral ?? false)
  const [aliases, setAliases] = useState((initial?.aliases ?? []).join(', '))
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!name.trim()) return
    setBusy(true)
    try {
      await onSubmit({
        name,
        bodyPart,
        loadType,
        step,
        unilateral,
        aliases: aliases
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="text-sm text-slate-400">기구 이름</span>
        <input
          className="mt-1 h-11 w-full rounded-lg bg-slate-950 px-3"
          placeholder="예: 레그 컬"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus={!initial?.name}
        />
      </label>
      <div>
        <span className="text-sm text-slate-400">단위</span>
        <div className="mt-1">
          <Chips
            options={LOAD_TYPES.map((t) => t.value)}
            selected={[loadType]}
            labels={LOAD_LABELS}
            onToggle={(v) => {
              setLoadType(v)
              setStep(DEFAULT_STEP[v])
            }}
          />
        </div>
      </div>
      <div>
        <span className="text-sm text-slate-400">부위</span>
        <div className="mt-1">
          <Chips options={BODY_PARTS} selected={[bodyPart]} onToggle={setBodyPart} />
        </div>
      </div>
      {loadType !== 'bodyweight' && (
        <Stepper label="증감" value={step} step={loadType === 'pin' || loadType === 'cardio' ? 1 : 0.5} min={0.5} unit={STEP_UNIT[loadType]} onChange={setStep} />
      )}
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={unilateral} onChange={(e) => setUnilateral(e.target.checked)} />
        <span className="text-sm">한쪽씩 하는 운동(양쪽 각각 횟수 기록)</span>
      </label>
      <label className="block">
        <span className="text-sm text-slate-400">별칭(쉼표로 구분, 검색용)</span>
        <input
          className="mt-1 h-11 w-full rounded-lg bg-slate-950 px-3"
          placeholder="예: 불스스, 불가리안"
          value={aliases}
          onChange={(e) => setAliases(e.target.value)}
        />
      </label>
      <button
        disabled={busy || !name.trim()}
        onClick={submit}
        className="h-12 w-full rounded-xl bg-emerald-500 font-semibold text-slate-950 disabled:opacity-40"
      >
        {submitLabel}
      </button>
    </div>
  )
}
