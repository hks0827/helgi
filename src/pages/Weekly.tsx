import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { monthDay, toDateStr } from '../lib/dates.ts'
import { inbodyLine, summaryShort } from '../lib/format.ts'
import { STATUS_LABEL, targetLabel, type ProgressStatus } from '../lib/progression.ts'
import {
  addDays,
  buildWeeklyReview,
  weeklyTrend,
  weekStartOf,
  type ExerciseReview,
  type MuscleVolume,
  type WeeklyReview,
  type WeekTrend,
} from '../lib/weekly.ts'
import { Icon, PageHeader, Section, Stats } from '../components/ui.tsx'
import { VOLUME_MAX, VOLUME_MIN } from '../lib/muscles.ts'
import { ExerciseListView, MonthView, TrendView } from './Stats.tsx'

const STATUS_CLS: Record<ProgressStatus, string> = {
  'load-up': 'bg-emerald-500/15 text-emerald-400',
  'reps-up': 'bg-emerald-500/10 text-emerald-300',
  same: 'bg-zinc-800 text-zinc-300',
  down: 'bg-rose-500/15 text-rose-400',
  pain: 'bg-amber-500/15 text-amber-400',
  new: 'bg-zinc-800 text-zinc-500',
}


const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

type Filter = 'all' | 'attention' | 'up' | 'same' | 'new'
const FILTER_LABEL: Record<Filter, string> = { all: '전체', attention: '주의', up: '진행', same: '유지', new: '신규' }

function filterOf(x: ExerciseReview): Exclude<Filter, 'all'> {
  if (x.status === 'pain' || x.status === 'down' || (x.stalled && x.status !== 'new')) return 'attention'
  if (x.status === 'load-up' || x.status === 'reps-up') return 'up'
  return x.status === 'new' ? 'new' : 'same'
}

const TREND_WEEKS = 8

type View = 'week' | 'trend' | 'month' | 'exercises'
const VIEW_LABEL: Record<View, string> = { week: '주간', trend: '추이', month: '월간', exercises: '종목' }

/**
 * 점검 탭. 주간 점검과 운동 뒤 분석(여러 주 추이, 월간 리포트, 종목 목록)을 위 칸으로 바꿔 본다.
 * 칸은 주소(?v=)에 남기되 기록을 쌓지 않는다(replace). 그래서 종목 상세에서 뒤로 오면 보던 칸으로, 한 번 더 뒤로 가면 홈으로 간다.
 */
export function Weekly() {
  const [params, setParams] = useSearchParams()
  const v = params.get('v')
  const view: View = v === 'trend' || v === 'month' || v === 'exercises' ? v : 'week'
  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="점검 보기" className="grid grid-cols-4 gap-1 rounded-xl bg-zinc-900 p-1">
        {(Object.keys(VIEW_LABEL) as View[]).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={k === view}
            onClick={() => setParams(k === 'week' ? {} : { v: k }, { replace: true })}
            className={`h-9 rounded-lg text-sm ${k === view ? 'bg-zinc-700 font-semibold text-zinc-50' : 'text-zinc-400'}`}
          >
            {VIEW_LABEL[k]}
          </button>
        ))}
      </div>
      {view === 'week' && <WeekView />}
      {view === 'trend' && <TrendView />}
      {view === 'month' && <MonthView />}
      {view === 'exercises' && <ExerciseListView />}
    </div>
  )
}

function WeekView() {
  const thisWeek = weekStartOf(toDateStr())
  const [weekStart, setWeekStart] = useState(thisWeek)
  const [filter, setFilter] = useState<Filter>('all')
  const review = useLiveQuery(() => buildWeeklyReview(weekStart), [weekStart])
  // 막대는 이번 주까지 8주. 그보다 옛 주를 보고 있으면 그 주까지 8주.
  const trendEnd = weekStart > addDays(thisWeek, -7 * TREND_WEEKS) ? (weekStart > thisWeek ? weekStart : thisWeek) : weekStart
  const trend = useLiveQuery(() => weeklyTrend(trendEnd, TREND_WEEKS), [trendEnd])

  const counts = { all: review?.exercises.length ?? 0, attention: 0, up: 0, same: 0, new: 0 }
  for (const x of review?.exercises ?? []) counts[filterOf(x)]++
  const shown = (review?.exercises ?? []).filter((x) => filter === 'all' || filterOf(x) === filter)
  const weekSets = trend?.find((w) => w.weekStart === weekStart)?.sets

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="주간 점검"
        title={`${monthDay(weekStart)} ~ ${monthDay(addDays(weekStart, 6))}`}
        right={
          <div className="flex gap-1">
            <button aria-label="이전 주" className="btn h-10 w-10 px-0" onClick={() => setWeekStart(addDays(weekStart, -7))}>
              <Icon name="left" className="h-5 w-5" />
            </button>
            <button aria-label="다음 주" className="btn h-10 w-10 px-0" onClick={() => setWeekStart(addDays(weekStart, 7))}>
              <Icon name="right" className="h-5 w-5" />
            </button>
          </div>
        }
      />

      {trend && <TrendChart weeks={trend} selected={weekStart} onSelect={setWeekStart} />}

      {!review ? null : review.sessionCount === 0 ? (
        <p className="card p-4 text-sm text-zinc-400">이 주에 끝낸 운동이 없습니다.</p>
      ) : (
        <>
          <section className="card space-y-3 p-4">
            <div>
              <p className="text-sm text-zinc-400">주간 과부하율</p>
              <p className="flex items-baseline gap-2">
                <span className="text-4xl font-bold tabular-nums">{review.overloadRate == null ? '-' : `${Math.round(review.overloadRate * 100)}%`}</span>
                <span className="text-sm text-zinc-500">목표 50% 이상</span>
              </p>
              <p className="mt-1 text-sm text-zinc-400">직전 수행과 비교한 {review.comparable}종목 중 증량 또는 반복 증가 비율</p>
            </div>
            <Stats
              className="border-t border-zinc-800 pt-3"
              items={[
                { label: '운동', value: `${review.sessionCount}회` },
                { label: '세트', value: weekSets ?? '-' },
                { label: '종목', value: review.exercises.length },
              ]}
            />
            {review.rirMissing > 0 && (
              <p className="text-xs text-zinc-500">RIR 미기록 {review.rirMissing}종목. 마지막 세트 RIR을 남기면 증량 판단이 정확해집니다.</p>
            )}
          </section>

          {review.pains.length > 0 && (
            <section className="space-y-1 rounded-2xl bg-amber-500/10 p-4 text-sm text-amber-300 ring-1 ring-amber-500/30">
              {review.pains.map((p, i) => (
                <p key={i}>
                  {monthDay(p.date)} {p.name}: {p.painArea} 통증{p.note ? ` (${p.note})` : ''}
                </p>
              ))}
            </section>
          )}

          <Section title="종목별 진행">
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
              {(Object.keys(FILTER_LABEL) as Filter[]).map((f) => (
                <button
                  key={f}
                  disabled={f !== 'all' && counts[f] === 0}
                  onClick={() => setFilter(f)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-sm whitespace-nowrap disabled:opacity-40 ${
                    filter === f ? 'bg-emerald-500 font-semibold text-zinc-950' : 'bg-zinc-800 text-zinc-200'
                  }`}
                >
                  {FILTER_LABEL[f]} <span className="tabular-nums">{counts[f]}</span>
                </button>
              ))}
            </div>
            <ul className="space-y-2">
              {shown.map((x) => (
                <li key={x.eq.equipment.id} className="card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 font-semibold">
                      <Link to={`/exercise/${x.eq.exercise.id}`} className="text-emerald-400">
                        {x.eq.name}
                      </Link>{' '}
                      <span className="text-xs font-normal text-zinc-500">{x.gymName}</span>
                    </p>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_CLS[x.status]}`}>
                      {STATUS_LABEL[x.status]}
                      {x.stalled && x.status !== 'new' ? ' · 정체' : ''}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-400 tabular-nums">
                    {x.prev ? `${monthDay(x.prev.date)} ${summaryShort(x.prev.sets, x.eq.loadType)}` : '이전 기록 없음'} →{' '}
                    <span className="text-zinc-200">
                      {monthDay(x.cur.date)} {summaryShort(x.cur.sets, x.eq.loadType)}
                    </span>
                    {x.cur.rir != null && ` (RIR ${x.cur.rir})`}
                  </p>
                  {x.target && (
                    <p className="mt-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
                      {x.target.source === 'coach' ? '코치 목표' : '다음 목표'}: {targetLabel(x.target)}
                      {x.target.source === 'coach' && <span className="block text-xs text-emerald-300/70">{x.target.reason}</span>}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </Section>

          <Section title="근육별 주간 세트">
            <VolumeBars volume={review.volume} />
            <div className="space-y-1 px-1 text-xs text-zinc-500">
              <p>
                집계 방식: 종목 이름으로 근육을 추정해 주동근은 1세트, 보조근은 0.5세트로 셉니다(예: 숄더 프레스는 전면 삼각근 1, 측면 삼각근과
                삼두 0.5). 근육을 누르면 어떤 종목에서 몇 세트가 왔는지 보입니다.
              </p>
              <p>
                기준: 근육당 주 10~20세트(막대 뒤 띠), 주 2회 이상. 20세트 이상은 해롭다는 뜻이 아니라 추가 이득이 작고 불확실하다는 뜻입니다. 실패에
                가까운 세트(RIR 0~4)만 기준에 맞는 세트이므로, RIR이 없으면 실제 유효 세트는 이보다 적을 수 있습니다.
              </p>
              {review.guessed.length > 0 && (
                <p>이름으로 근육을 알 수 없어 부위로 센 종목: {review.guessed.map((g) => `${g.name}(${g.part})`).join(', ')}</p>
              )}
            </div>
          </Section>
        </>
      )}

      {review && <BodySection review={review} />}
    </div>
  )
}

/** 주별 세트 막대. 누르면 그 주로 이동한다. 고른 주만 강조하고 값을 적는다. */
function TrendChart({ weeks, selected, onSelect }: { weeks: WeekTrend[]; selected: string; onSelect: (w: string) => void }) {
  const max = Math.max(1, ...weeks.map((w) => w.sets))
  const cur = weeks.find((w) => w.weekStart === selected)
  return (
    <section className="card p-4">
      <div className="flex items-baseline justify-between">
        <p className="text-sm text-zinc-400">주별 세트</p>
        {cur && (
          <p className="text-sm tabular-nums">
            <span className="font-semibold">{cur.sets}세트</span> <span className="text-zinc-500">· 운동 {cur.sessions}회</span>
          </p>
        )}
      </div>
      <ol className="mt-3 flex h-28 items-end gap-2">
        {weeks.map((w) => {
          const on = w.weekStart === selected
          return (
            <li key={w.weekStart} className="flex h-full flex-1 flex-col items-stretch justify-end">
              <button
                aria-label={`${monthDay(w.weekStart)} 주 ${w.sets}세트, 운동 ${w.sessions}회`}
                className="flex h-full flex-col justify-end"
                onClick={() => onSelect(w.weekStart)}
              >
                <span
                  className={`block w-full rounded-t ${on ? 'bg-emerald-500' : 'bg-zinc-700'}`}
                  style={{ height: w.sets ? `${Math.max(4, (w.sets / max) * 100)}%` : '2px' }}
                />
              </button>
            </li>
          )
        })}
      </ol>
      <ol className="mt-1.5 flex gap-2 border-t border-zinc-800 pt-1.5 text-[10px] text-zinc-500 tabular-nums">
        {weeks.map((w) => (
          <li key={w.weekStart} className={`flex-1 text-center ${w.weekStart === selected ? 'font-semibold text-zinc-200' : ''}`}>
            {monthDay(w.weekStart)}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** 근육별 세트 가로 막대. 뒤의 띠가 10~20세트 기준, 범위 밖이거나 주 1회면 주의색과 이유를 붙인다. */
function VolumeBars({ volume }: { volume: MuscleVolume[] }) {
  const scale = Math.max(VOLUME_MAX + 5, ...volume.map((v) => v.sets))
  const pct = (n: number) => `${(n / scale) * 100}%`
  return (
    <ul className="card divide-y divide-zinc-800">
      {volume.map((v) => {
        const setsOff = v.sets < VOLUME_MIN || v.sets > VOLUME_MAX
        const off = setsOff || v.sessions < 2
        return (
          <li key={v.muscle} className="px-4 py-3 text-sm">
            <details>
              <summary className="cursor-pointer list-none space-y-1.5">
                <span className="flex justify-between gap-2">
                  <span>{v.muscle}</span>
                  <span className="text-zinc-300 tabular-nums">
                    <span className={setsOff ? 'text-amber-300' : ''}>
                      {fmt(v.sets)}세트{v.sets < VOLUME_MIN ? ' (10 미만)' : v.sets > VOLUME_MAX ? ' (20 초과)' : ''}
                    </span>
                    {' · '}
                    <span className={v.sessions < 2 ? 'text-amber-300' : ''}>주 {v.sessions}회</span>
                  </span>
                </span>
                <span className="relative block h-2 rounded-full bg-zinc-800">
                  <span className="absolute inset-y-0 bg-zinc-600/60" style={{ left: pct(VOLUME_MIN), width: pct(VOLUME_MAX - VOLUME_MIN) }} />
                  <span
                    className={`absolute inset-y-0 left-0 rounded-full ${off ? 'bg-amber-400' : 'bg-emerald-500'}`}
                    style={{ width: pct(Math.min(v.sets, scale)) }}
                  />
                </span>
              </summary>
              <ul className="mt-2 space-y-0.5 text-xs text-zinc-400">
                {v.sources.map((src) => (
                  <li key={src.name + src.share} className="flex justify-between">
                    <span>
                      {src.name} {src.share === 1 ? '(주동)' : '(보조)'}
                    </span>
                    <span>
                      {src.sets}세트 x {src.share} = {fmt(src.sets * src.share)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        )
      })}
    </ul>
  )
}

const NEXT_DAY = { better: '다음 날 나아짐', same: '다음 날 같음', worse: '다음 날 나빠짐' } as const

/** 이번 주 체감 기록 요약과 체성분 변화. 해석은 일요일 코치 점검이 한다(K9, K10.2, K11). */
function BodySection({ review }: { review: WeeklyReview }) {
  const f = review.feel
  const stats = [
    f.sleepAvg != null && `수면 평균 ${fmt(f.sleepAvg)}시간(최소 ${fmt(f.sleepMin!)})`,
    f.fatigueAvg != null && `피로 ${fmt(f.fatigueAvg)}/5`,
    f.sorenessAvg != null && `근육통 ${fmt(f.sorenessAvg)}/5`,
    f.conditionAvg != null && `컨디션 ${fmt(f.conditionAvg)}/5`,
  ].filter(Boolean)
  const ib = review.inbody
  const delta = (k: 'weightKg' | 'skeletalMuscleKg' | 'bodyFatPct', label: string, unit: string) => {
    const a = ib?.cur[k]
    const b = ib?.prev?.[k]
    if (a == null || b == null) return null
    const d = Math.round((a - b) * 10) / 10
    return `${label} ${d > 0 ? '+' : ''}${fmt(d)}${unit}`
  }
  const deltas = ib ? [delta('weightKg', '체중', 'kg'), delta('skeletalMuscleKg', '골격근', 'kg'), delta('bodyFatPct', '체지방률', '%p')].filter(Boolean) : []

  return (
    <Section
      title="체감 · 체성분"
      action={
        <Link to="/body" state={{ fromWeekly: true }} className="font-semibold text-emerald-400">
          인바디 기록
        </Link>
      }
    >
      <div className="card space-y-2 p-4 text-sm">
        {f.recorded > 0 ? (
          <>
            <p className="text-zinc-300">
              운동 {review.sessionCount}회 중 {f.recorded}회 기록{stats.length ? ` · ${stats.join(', ')}` : ''}
            </p>
            {f.pains.map((p, i) => (
              <p key={i} className="text-amber-300">
                {monthDay(p.date)} {p.area} 통증 {p.score}/10
                {p.nextDay ? ` · ${NEXT_DAY[p.nextDay]}${p.nextDayScore != null ? ` ${p.nextDayScore}/10` : ''}` : ''}
              </p>
            ))}
          </>
        ) : (
          <p className="text-zinc-400">이번 주 체감 기록이 없습니다. 운동을 끝낸 요약 화면에서 수면, 피로, 통증을 남길 수 있습니다.</p>
        )}
        {ib ? (
          <p className="text-zinc-300">
            {monthDay(ib.cur.date)} 인바디: {inbodyLine({ ...ib.cur, segments: undefined, conditions: undefined, note: undefined })}
            {deltas.length > 0 && <span className="text-zinc-400"> (직전 {monthDay(ib.prev!.date)} 대비 {deltas.join(', ')})</span>}
          </p>
        ) : (
          <p className="text-zinc-500">이번 주 인바디 측정이 없습니다.</p>
        )}
      </div>
    </Section>
  )
}
