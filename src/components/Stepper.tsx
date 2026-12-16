import { useState } from 'react'

/** [-] 값 [+]. 가운데 숫자는 직접 입력도 된다. */
export function Stepper({
  label,
  value,
  step = 1,
  min = 0,
  unit,
  onChange,
}: {
  label: string
  value: number
  step?: number
  min?: number
  unit?: string
  onChange: (v: number) => void
}) {
  const round = (v: number) => Math.round(v * 100) / 100
  // 입력 중인 글자. "14."처럼 숫자로 바꾸면 사라지는 중간 상태와 지운 빈칸을 그대로 보여 주려고 따로 둔다.
  const [text, setText] = useState<string | null>(null)
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 shrink-0 text-sm text-slate-400">{label}</span>
      <button
        className="h-11 w-11 shrink-0 rounded-lg bg-slate-800 text-xl active:bg-slate-700"
        onClick={() => onChange(Math.max(min, round(value - step)))}
      >
        -
      </button>
      <input
        className="h-11 w-full min-w-0 rounded-lg bg-slate-950 text-center text-lg tabular-nums"
        inputMode="decimal"
        value={text ?? (Number.isFinite(value) ? value : '')}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const raw = e.target.value.replace(',', '.')
          if (!/^\d*\.?\d*$/.test(raw)) return
          setText(raw)
          const v = Number(raw)
          if (raw !== '' && raw !== '.' && !Number.isNaN(v)) onChange(Math.max(min, v))
        }}
        onBlur={() => setText(null)}
      />
      <button
        className="h-11 w-11 shrink-0 rounded-lg bg-slate-800 text-xl active:bg-slate-700"
        onClick={() => onChange(round(value + step))}
      >
        +
      </button>
      <span className="w-10 shrink-0 text-sm text-slate-400">{unit}</span>
    </div>
  )
}
