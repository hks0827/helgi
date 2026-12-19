import { useState, type PointerEvent } from 'react'

export interface ChartPoint {
  /** 가로 위치(날짜 ms 또는 순번) */
  x: number
  /** 값이 없으면 선을 끊는다 */
  y?: number
  /** 아래 x축 이름 */
  xLabel: string
  /** 점을 고르면 위에 보여 줄 설명 */
  detail: string
  /** PR 같은 강조 점 */
  mark?: boolean
}

const W = 320
const H = 150
const L = 34
const R = 10
const T = 10
const B = 20

/**
 * 한 계열 꺾은선. 점을 누르거나 끌면 가장 가까운 점의 설명이 위 줄에 나온다(기본은 마지막 점).
 * target을 주면 그 값에 점선 기준선을 긋는다.
 */
export function LineChart({
  points,
  format,
  target,
  yMin,
  yMax,
  label,
}: {
  points: ChartPoint[]
  format: (y: number) => string
  target?: { y: number; label: string }
  yMin?: number
  yMax?: number
  label: string
}) {
  const valued = points.map((p, i) => ({ ...p, i })).filter((p): p is ChartPoint & { y: number; i: number } => p.y != null)
  const [sel, setSel] = useState<number | null>(null)
  if (!valued.length) return <p className="py-8 text-center text-sm text-zinc-500">이 기간에 기록이 없습니다.</p>

  const ys = valued.map((p) => p.y)
  let lo = yMin ?? Math.min(...ys, ...(target ? [target.y] : []))
  let hi = yMax ?? Math.max(...ys, ...(target ? [target.y] : []))
  if (hi === lo) {
    hi += Math.max(1, Math.abs(hi) * 0.1)
    lo = yMin ?? lo - Math.max(1, Math.abs(lo) * 0.1)
  } else if (yMin == null || yMax == null) {
    const pad = (hi - lo) * 0.12
    if (yMin == null) lo -= pad
    if (yMax == null) hi += pad
  }
  const xs = points.map((p) => p.x)
  const x0 = Math.min(...xs)
  const x1 = Math.max(...xs)
  const px = (x: number) => (x1 === x0 ? L + (W - L - R) / 2 : L + ((x - x0) / (x1 - x0)) * (W - L - R))
  const py = (y: number) => T + (1 - (y - lo) / (hi - lo)) * (H - T - B)

  // 값이 없는 점에서 선을 끊는다.
  const segments: string[] = []
  let cur = ''
  for (const p of points) {
    if (p.y == null) {
      if (cur) segments.push(cur)
      cur = ''
      continue
    }
    cur += `${cur ? 'L' : 'M'}${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`
  }
  if (cur) segments.push(cur)

  const selected = valued.find((p) => p.i === sel) ?? valued[valued.length - 1]
  const ticks = [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1]

  const pick = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect()
    const x = ((e.clientX - box.left) / box.width) * W
    let best = valued[0]
    for (const p of valued) if (Math.abs(px(p.x) - x) < Math.abs(px(best.x) - x)) best = p
    setSel(best.i)
  }

  return (
    <figure>
      <figcaption className="flex min-h-5 items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold tabular-nums">{format(selected.y)}</span>
        <span className="truncate text-zinc-400">{selected.detail}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full touch-pan-y select-none" role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={py(t)} y2={py(t)} className="stroke-zinc-800" strokeWidth={1} />
            <text x={L - 4} y={py(t) + 3} textAnchor="end" className="fill-zinc-500 text-[9px] tabular-nums">
              {format(t)}
            </text>
          </g>
        ))}
        {target && (
          <g>
            <line x1={L} x2={W - R} y1={py(target.y)} y2={py(target.y)} className="stroke-zinc-500" strokeWidth={1} strokeDasharray="3 3" />
            <text x={W - R} y={py(target.y) - 3} textAnchor="end" className="fill-zinc-400 text-[9px]">
              {target.label}
            </text>
          </g>
        )}
        <line x1={px(selected.x)} x2={px(selected.x)} y1={T} y2={H - B} className="stroke-zinc-600" strokeWidth={1} />
        {segments.map((d) => (
          <path key={d} d={d} fill="none" className="stroke-emerald-500" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {valued.map((p) => (
          <circle
            key={p.i}
            cx={px(p.x)}
            cy={py(p.y)}
            r={p.i === selected.i ? 4.5 : p.mark ? 3.5 : 2.5}
            className={p.mark ? 'fill-amber-300 stroke-black' : 'fill-emerald-500 stroke-black'}
            strokeWidth={1.5}
          />
        ))}
        <text x={L} y={H - 5} className="fill-zinc-500 text-[9px]">
          {points[0].xLabel}
        </text>
        <text x={W - R} y={H - 5} textAnchor="end" className="fill-zinc-500 text-[9px]">
          {points[points.length - 1].xLabel}
        </text>
        <rect x={0} y={0} width={W} height={H} fill="transparent" onPointerDown={pick} onPointerMove={(e) => e.buttons && pick(e)} />
      </svg>
    </figure>
  )
}
