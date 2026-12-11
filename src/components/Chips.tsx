/** 단일 또는 다중 선택 칩 */
export function Chips<T extends string>({
  options,
  selected,
  onToggle,
  labels,
}: {
  options: readonly T[]
  selected: readonly T[]
  onToggle: (v: T) => void
  labels?: Partial<Record<T, string>>
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = selected.includes(o)
        return (
          <button
            key={o}
            onClick={() => onToggle(o)}
            className={`rounded-full px-3 py-1.5 text-sm ${on ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-200'}`}
          >
            {labels?.[o] ?? o}
          </button>
        )
      })}
    </div>
  )
}
