import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BODY_PARTS, db, type BodyPart } from '../db.ts'
import { Chips } from '../components/Chips.tsx'
import { LineChart } from '../components/LineChart.tsx'
import { Icon, PageHeader, Section, Stats } from '../components/ui.tsx'
import { buildMonthReport, buildTrends, fmt, shiftMonth, type MonthReport, type Trends } from '../lib/analysis.ts'
import { SLOT_LABEL, monthDay, parseDateStr, toDateStr, weekdayKo } from '../lib/dates.ts'
import { VOLUME_MAX, VOLUME_MIN, type Muscle } from '../lib/muscles.ts'
import { addDays, weekStartOf } from '../lib/weekly.ts'

const one = (n: number) => fmt(Math.round(n * 10) / 10)
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `${n}` : '±0')

/* ───────────────────────── 여러 주 추이 ───────────────────────── */

/** 주별 과부하율 꺾은선과 근육별 주간 세트 막대(8~12주) */
export function TrendView() {
  const [n, setN] = useState<8 | 12>(12)
  const end = weekStartOf(toDateStr())
  const data = useLiveQuery(() => buildTrends(end, n), [end, n])
  const [sel, setSel] = useState<number | null>(null)
  if (!data) return null
  const selected = sel != null && sel < data.weeks.length ? sel : data.weeks.length - 1
  const week = data.weeks[selected]

  return (
    <>
      <PageHeader
        eyebrow="여러 주 추이"
        title={`최근 ${n}주`}
        right={
          <div className="flex gap-1">
            {([8, 12] as const).map((k) => (
              <button key={k} onClick={() => setN(k)} className={`btn h-9 px-3 ${k === n ? 'text-emerald-400' : 'text-zinc-400'}`}>
                {k}주
              </button>
            ))}
          </div>
        }
      />
      <section className="card space-y-2 p-4">
        <p className="text-sm text-zinc-400">주별 과부하율</p>
        <LineChart
          label="주별 과부하율"
          points={data.weeks.map((w, i) => ({
            x: i,
            y: w.overloadRate == null ? undefined : Math.round(w.overloadRate * 100),
            xLabel: monthDay(w.weekStart),
            detail: `${monthDay(w.weekStart)} 주 · ${w.comparable}종목 비교 · 운동 ${w.sessions}회 · ${w.sets}세트`,
          }))}
          format={(y) => `${Math.round(y)}%`}
          yMin={0}
          yMax={100}
          target={{ y: 50, label: '목표 50%' }}
        />
        <p className="text-xs text-zinc-500">
          그 주에 한 종목마다 마지막 수행을 바로 앞 수행과 비교해, 증량 또는 반복이 늘어난 비율입니다. 점검 탭 주간 화면과 같은 계산이며, 운동이 없거나
          비교할 종목이 없는 주는 선이 끊깁니다.
        </p>
      </section>

      <Section title="근육별 주간 세트" action={<span className="tabular-nums">{monthDay(week.weekStart)} 주</span>}>
        <MuscleWeeks data={data} selected={selected} onSelect={setSel} />
        <p className="px-1 text-xs text-zinc-500">
          막대 뒤 띠가 기준 {VOLUME_MIN}~{VOLUME_MAX}세트입니다(주동 1, 보조 0.5세트). 막대를 누르면 그 주 값이 보입니다. 기준 밖인 주는 주황색입니다.
        </p>
      </Section>
    </>
  )
}

function MuscleWeeks({ data, selected, onSelect }: { data: Trends; selected: number; onSelect: (i: number) => void }) {
  if (!data.muscles.length) return <p className="card p-4 text-sm text-zinc-400">이 기간에 근력 운동 기록이 없습니다.</p>
  const max = Math.max(VOLUME_MAX + 5, ...data.weeks.flatMap((w) => [...w.muscles.values()]))
  const pct = (v: number) => `${(v / max) * 100}%`
  const first = Math.max(0, data.weeks.findIndex((w) => w.sessions > 0))
  return (
    <ul className="card divide-y divide-zinc-800">
      {data.muscles.map((m: Muscle) => {
        const vals = data.weeks.map((w) => w.muscles.get(m) ?? 0)
        const done = vals.filter((v) => v > 0)
        // 평균과 기준 안 주 수는 기록을 시작한 주부터 센다(앱을 쓰기 전의 빈 주는 빼고).
        const active = vals.slice(first)
        const avg = active.reduce((a, b) => a + b, 0) / active.length
        const inRange = active.filter((v) => v >= VOLUME_MIN && v <= VOLUME_MAX).length
        return (
          <li key={m} className="px-4 py-3">
            <p className="flex items-baseline justify-between gap-2 text-sm">
              <span>{m}</span>
              <span className="text-zinc-400 tabular-nums">
                <span className="font-semibold text-zinc-100">{one(vals[selected])}세트</span> · 평균 {one(avg)} · 기준 안 {inRange}/{active.length}주
              </span>
            </p>
            <div className="relative mt-2 h-12">
              <span className="absolute inset-x-0 bg-zinc-800" style={{ bottom: pct(VOLUME_MIN), height: pct(VOLUME_MAX - VOLUME_MIN) }} />
              <ol className="relative flex h-full items-end gap-0.5">
                {vals.map((v, i) => {
                  const off = v < VOLUME_MIN || v > VOLUME_MAX
                  return (
                    <li key={i} className="flex h-full flex-1">
                      <button
                        aria-label={`${m} ${monthDay(data.weeks[i].weekStart)} 주 ${one(v)}세트`}
                        onClick={() => onSelect(i)}
                        className="flex h-full w-full items-end"
                      >
                        <span
                          className={`block w-full rounded-t-sm ${off ? 'bg-amber-400' : 'bg-emerald-500'} ${i === selected ? '' : 'opacity-60'}`}
                          style={{ height: v ? `max(2px, ${pct(Math.min(v, max))})` : '0' }}
                        />
                      </button>
                    </li>
                  )
                })}
              </ol>
            </div>
            {done.length === 0 && <p className="text-xs text-zinc-500">기록 없음</p>}
          </li>
        )
      })}
      <li className="flex justify-between px-4 py-2 text-[10px] text-zinc-500 tabular-nums">
        <span>{monthDay(data.weeks[0].weekStart)}</span>
        <span>{monthDay(data.weeks[data.weeks.length - 1].weekStart)}</span>
      </li>
    </ul>
  )
}

/* ───────────────────────── 월간 리포트 ───────────────────────── */

export function MonthView() {
  const thisMonth = toDateStr().slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const report = useLiveQuery(() => buildMonthReport(month), [month])
  const [day, setDay] = useState<string | null>(null)
  const [y, m] = month.split('-').map(Number)

  return (
    <>
      <PageHeader
        eyebrow="월간 리포트"
        title={`${y}년 ${m}월`}
        right={
          <div className="flex gap-1">
            <button aria-label="이전 달" className="btn h-10 w-10 px-0" onClick={() => (setMonth(shiftMonth(month, -1)), setDay(null))}>
              <Icon name="left" className="h-5 w-5" />
            </button>
            <button
              aria-label="다음 달"
              className="btn h-10 w-10 px-0"
              disabled={month >= thisMonth}
              onClick={() => (setMonth(shiftMonth(month, 1)), setDay(null))}
            >
              <Icon name="right" className="h-5 w-5" />
            </button>
          </div>
        }
      />
      {report && report.month === month && <MonthBody report={report} day={day} onDay={setDay} />}
    </>
  )
}

function MonthBody({ report: r, day, onDay }: { report: MonthReport; day: string | null; onDay: (d: string | null) => void }) {
  const dSessions = r.sessions - r.prev.sessions
  const dSets = r.sets - r.prev.sets
  return (
    <>
      <section className="card space-y-2 p-4">
        <Stats
          items={[
            { label: '운동', value: `${r.sessions}회` },
            { label: '운동한 날', value: `${r.days}일` },
            { label: '세트', value: r.sets },
            { label: '평균 시간', value: r.avgMin ? `${r.avgMin}분` : '-' },
          ]}
        />
        <p className="text-xs text-zinc-500 tabular-nums">
          지난달 대비 운동 {signed(dSessions)}회, 세트 {signed(dSets)} (지난달 {r.prev.sessions}회 · {r.prev.sets}세트)
        </p>
      </section>

      <Calendar report={r} day={day} onDay={onDay} />

      {r.sessions > 0 && (
        <>
          <Section title="헬스장 · 시간대별">
            <ul className="card divide-y divide-zinc-800">
              {r.groups.map((g) => (
                <li key={g.gymName + g.slot} className="px-4 py-3 text-sm">
                  <p className="flex justify-between gap-2">
                    <span className="font-semibold">
                      {g.gymName} · {SLOT_LABEL[g.slot]}
                    </span>
                    <span className="tabular-nums">{g.sessions}회</span>
                  </p>
                  <p className="mt-0.5 text-zinc-400 tabular-nums">
                    회당 {one(g.sets / g.sessions)}세트{g.avgMin ? ` · 평균 ${g.avgMin}분` : ''}
                    {g.parts.length > 0 && ` · ${g.parts.map((p) => `${p.part} ${p.n}`).join(', ')}`}
                  </p>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="근육별 세트" action={<span>주 평균, 기준 {VOLUME_MIN}~{VOLUME_MAX}</span>}>
            <MonthMuscles report={r} />
          </Section>

          <Section title={`이달 PR ${r.prs.length}개`}>
            {r.prs.length === 0 ? (
              <p className="card p-4 text-sm text-zinc-400">이달에는 지난 기록을 넘어선 종목이 없습니다.</p>
            ) : (
              <ul className="card divide-y divide-zinc-800">
                {r.prs.slice(0, 15).map((x, i) => (
                  <li key={i}>
                    <Link to={`/exercise/${x.exerciseId}`} className="flex items-baseline justify-between gap-2 px-4 py-2.5 text-sm active:bg-zinc-800">
                      <span className="min-w-0">
                        <span className="font-semibold">{x.name}</span> <span className="text-zinc-300">{x.pr.label}</span>
                      </span>
                      <span className="shrink-0 text-xs text-zinc-500 tabular-nums">
                        {x.pr.before} · {monthDay(x.date)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {r.prs.length > 15 && <p className="px-1 text-xs text-zinc-500">최근 15개만 보입니다.</p>}
          </Section>
        </>
      )}
    </>
  )
}

const WEEK_HEAD = ['월', '화', '수', '목', '금', '토', '일']

/** 월요일 시작 달력. 운동한 날에 점(밝은 점 점심, 진한 점 저녁), 날을 누르면 그날 운동이 아래에 나온다. */
function Calendar({ report: r, day, onDay }: { report: MonthReport; day: string | null; onDay: (d: string | null) => void }) {
  const start = weekStartOf(r.first)
  const cells: string[] = []
  for (let d = start; d <= r.last || cells.length % 7; d = addDays(d, 1)) cells.push(d)
  const today = toDateStr()
  const picked = day ? (r.byDate.get(day) ?? []) : []
  return (
    <section className="card p-3">
      <div className="grid grid-cols-7 text-center text-[11px] text-zinc-500">
        {WEEK_HEAD.map((w) => (
          <span key={w} className="py-1">
            {w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d) => {
          const inMonth = d >= r.first && d <= r.last
          const list = r.byDate.get(d) ?? []
          const on = d === day
          return (
            <button
              key={d}
              disabled={!inMonth || !list.length}
              aria-label={`${monthDay(d)} 운동 ${list.length}회`}
              onClick={() => onDay(on ? null : d)}
              className={`flex h-11 flex-col items-center justify-center rounded-lg text-sm tabular-nums ${
                !inMonth ? 'invisible' : on ? 'bg-emerald-500 font-semibold text-zinc-950' : list.length ? 'bg-zinc-800 font-semibold' : 'text-zinc-500'
              } ${d === today && !on ? 'ring-1 ring-zinc-500' : ''}`}
            >
              {parseDateStr(d).getDate()}
              <span className="flex h-1.5 gap-0.5">
                {list.map((s) => (
                  <span key={s.id} className={`h-1.5 w-1.5 rounded-full ${on ? 'bg-zinc-950' : s.slot === 'lunch' ? 'bg-emerald-300' : 'bg-emerald-600'}`} />
                ))}
              </span>
            </button>
          )
        })}
      </div>
      <p className="mt-2 flex gap-3 px-1 text-[11px] text-zinc-500">
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> 점심
        </span>
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" /> 저녁
        </span>
      </p>
      {day && picked.length > 0 && (
        <ul className="mt-2 space-y-1.5 border-t border-zinc-800 pt-2">
          {picked.map((s) => (
            <li key={s.id}>
              <Link to={`/session/${s.id}/summary`} className="block rounded-lg px-2 py-1.5 text-sm active:bg-zinc-800">
                <span className="font-semibold">
                  {monthDay(day)} {weekdayKo(day)} {SLOT_LABEL[s.slot]} · {s.gymName}
                </span>
                <span className="block text-zinc-400">
                  {[s.bodyParts.join(', '), `${s.exercises}종목`, `${s.sets}세트`].filter(Boolean).join(' · ')}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function MonthMuscles({ report }: { report: MonthReport }) {
  const scale = Math.max(VOLUME_MAX + 5, ...report.muscles.map((m) => m.perWeek))
  const pct = (n: number) => `${(n / scale) * 100}%`
  return (
    <ul className="card divide-y divide-zinc-800">
      {report.muscles.map((m) => {
        const off = m.perWeek < VOLUME_MIN || m.perWeek > VOLUME_MAX
        return (
          <li key={m.muscle} className="space-y-1.5 px-4 py-2.5 text-sm">
            <p className="flex justify-between gap-2">
              <span>{m.muscle}</span>
              <span className="text-zinc-400 tabular-nums">
                <span className={off ? 'text-amber-300' : 'text-zinc-100'}>주 {one(m.perWeek)}세트</span> · 합계 {one(m.sets)}
              </span>
            </p>
            <span className="relative block h-2 rounded-full bg-zinc-800">
              <span className="absolute inset-y-0 bg-zinc-600/60" style={{ left: pct(VOLUME_MIN), width: pct(VOLUME_MAX - VOLUME_MIN) }} />
              <span className={`absolute inset-y-0 left-0 rounded-full ${off ? 'bg-amber-400' : 'bg-emerald-500'}`} style={{ width: pct(Math.min(m.perWeek, scale)) }} />
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/* ───────────────────────── 종목 목록 ───────────────────────── */

/** 기록이 있는 종목 목록. 누르면 종목 상세(추이와 PR)로 간다. */
export function ExerciseListView() {
  const [part, setPart] = useState<BodyPart | 'all'>('all')
  const data = useLiveQuery(async () => {
    const [exercises, equipment, entries, sessions] = await Promise.all([
      db.exercises.toArray(),
      db.equipment.toArray(),
      db.entries.toArray(),
      db.sessions.toArray(),
    ])
    const exOf = new Map(equipment.map((q) => [q.id, q.exerciseId]))
    const dateOf = new Map(sessions.filter((s) => s.endedAt > 0).map((s) => [s.id, s.date]))
    const stat = new Map<string, { n: number; last: string }>()
    for (const e of entries) {
      if (e.status !== 'done' && e.status !== 'stopped') continue
      const date = dateOf.get(e.sessionId)
      const ex = exOf.get(e.equipmentId)
      if (!date || !ex) continue
      const s = stat.get(ex) ?? { n: 0, last: '' }
      s.n++
      if (date > s.last) s.last = date
      stat.set(ex, s)
    }
    return exercises
      .filter((x) => stat.has(x.id))
      .map((x) => ({ x, ...stat.get(x.id)! }))
      .sort((a, b) => b.last.localeCompare(a.last) || b.n - a.n)
  })
  if (!data) return null
  const parts = BODY_PARTS.filter((p) => data.some((d) => d.x.bodyPart === p))
  const list = data.filter((d) => part === 'all' || d.x.bodyPart === part)
  return (
    <>
      <PageHeader eyebrow="종목별 추이와 개인 기록" title="종목" />
      {data.length === 0 ? (
        <p className="card p-4 text-sm text-zinc-400">아직 끝낸 운동이 없습니다.</p>
      ) : (
        <>
          <Chips
            options={['all', ...parts] as (BodyPart | 'all')[]}
            selected={[part]}
            labels={{ all: '전체' }}
            onToggle={(v) => setPart(v)}
          />
          <ul className="card divide-y divide-zinc-800">
            {list.map(({ x, n, last }) => (
              <li key={x.id}>
                <Link to={`/exercise/${x.id}`} className="flex items-center justify-between gap-2 px-4 py-3 active:bg-zinc-800">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{x.name}</span>
                    <span className="text-xs text-zinc-500">
                      {x.bodyPart} · {n}회 · 마지막 {monthDay(last)}
                    </span>
                  </span>
                  <Icon name="right" className="h-5 w-5 shrink-0 text-zinc-500" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
