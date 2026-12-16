import { useRef, useState } from 'react'
import { BODY_PARTS, LOAD_TYPES, type BodyPart, type LoadType } from '../db.ts'
import { DEFAULT_STEP, type EquipmentInput } from '../lib/records.ts'
import { recordError, withTimeout } from '../lib/errors.ts'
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
  const [error, setError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  /**
   * 이름은 상태가 아니라 입력 칸의 실제 값으로 읽는다. 폰의 한글 키보드는 조합 중인 글자를
   * 입력 이벤트로 늦게 넘기거나 안 넘겨서, 칸에는 이름이 보이는데 상태는 비어 버튼이 흐린 채 눌리지 않았다.
   */
  const submit = async () => {
    const typed = (nameRef.current?.value ?? name).trim()
    if (!typed) {
      setError('기구 이름을 입력하세요.')
      nameRef.current?.focus()
      return
    }
    setBusy(true)
    setError(null)
    try {
      const input: EquipmentInput = {
        name: typed,
        bodyPart,
        loadType,
        step,
        unilateral,
        aliases: aliases
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
      }
      await withTimeout(onSubmit(input), '기구 등록')
    } catch (err) {
      recordError('기구 등록', err)
      setError(`등록하지 못했습니다: ${(err as Error)?.message ?? err}`)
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
          ref={nameRef}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onCompositionEnd={(e) => setName(e.currentTarget.value)}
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
      {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
      <button
        disabled={busy}
        onClick={submit}
        className="h-12 w-full rounded-xl bg-emerald-500 font-semibold text-slate-950 disabled:opacity-40"
      >
        {submitLabel}
      </button>
    </div>
  )
}
