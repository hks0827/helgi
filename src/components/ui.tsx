import type { ReactNode } from 'react'

/** 화면 맨 위 제목. 작은 윗줄(날짜 등), 큰 제목, 오른쪽 동작 하나. */
export function PageHeader({ eyebrow, title, right }: { eyebrow?: ReactNode; title: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 pt-2">
      <div className="min-w-0">
        {eyebrow && <p className="text-sm text-zinc-400">{eyebrow}</p>}
        <h1 className="truncate text-[1.75rem] leading-tight font-bold tracking-tight">{title}</h1>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </header>
  )
}

/** 제목이 붙은 묶음. 제목 오른쪽에 링크나 버튼 하나를 둘 수 있다. */
export function Section({ title, action, children, className = '' }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`space-y-2 ${className}`}>
      <div className="flex items-baseline justify-between px-1">
        <h2 className="text-base font-semibold">{title}</h2>
        {action && <div className="text-sm text-zinc-400">{action}</div>}
      </div>
      {children}
    </section>
  )
}

/** 숫자 몇 개를 나란히 보여 주는 줄(시간, 세트, 종목 등). */
export function Stats({ items, className = '' }: { items: { label: string; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={`grid gap-2 ${className}`} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <dt className="text-xs text-zinc-400">{it.label}</dt>
          <dd className="truncate text-lg font-semibold tabular-nums">{it.value}</dd>
        </div>
      ))}
    </dl>
  )
}

const ICON_PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  history: 'M4 5h16M4 12h16M4 19h10',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  gym: 'M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6 6 18',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  check: 'M5 12.5 10 17 19 7',
} as const

export type IconName = keyof typeof ICON_PATHS

export function Icon({ name, className = 'h-6 w-6' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={ICON_PATHS[name]} />
    </svg>
  )
}
