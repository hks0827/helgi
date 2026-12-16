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
            className={`rounded-full px-3.5 py-1.5 text-sm ${on ? 'bg-emerald-500 font-semibold text-zinc-950' : 'bg-zinc-800 text-zinc-200 active:bg-zinc-700'}`}
          >
            {labels?.[o] ?? o}
          </button>
        )
      })}
    </div>
  )
}
