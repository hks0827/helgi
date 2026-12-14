/** 숫자 하나를 고르는 칩 줄. 고른 칩을 다시 누르면 선택이 풀린다(미입력). */
export function NumberChips<T extends number>({
  options,
  value,
  onChange,
  format = String,
  dense = false,
}: {
  options: readonly T[]
  value: T | undefined
  onChange: (v: T | undefined) => void
  format?: (v: T) => string
  dense?: boolean
}) {
  return (
    <div className={`flex flex-wrap ${dense ? 'gap-1' : 'gap-2'}`}>
      {options.map((o) => {
        const on = value === o
        return (
          <button
            key={o}
            type="button"
            onClick={() => onChange(on ? undefined : o)}
            className={`rounded-full tabular-nums ${dense ? 'min-w-8 px-2 py-1 text-sm' : 'min-w-10 px-3 py-1.5 text-sm'} ${
              on ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-200'
            }`}
          >
            {format(o)}
          </button>
        )
      })}
    </div>
  )
}
