import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { db, type LoadType } from '../db.ts'
import { LineChart, type ChartPoint } from '../components/LineChart.tsx'
import { PageHeader, Section } from '../components/ui.tsx'
import { SLOT_LABEL, monthDay, toDateStr, weekdayKo } from '../lib/dates.ts'
import { summaryKo } from '../lib/format.ts'
import { buildExerciseDetail, fmt, loadText, type EquipmentDetail, type ExercisePoint, type PerfStat } from '../lib/analysis.ts'
import { addDays } from '../lib/weekly.ts'

type Range = '1m' | '3m' | 'all'
const RANGE_LABEL: Record<Range, string> = { '1m': '1개월', '3m': '3개월', all: '전체' }

type Metric = 'e1rm' | 'top' | 'topReps' | 'volume' | 'maxReps' | 'totalReps'
interface MetricDef {
  label: string
  value: (s: PerfStat) => number | undefined
  format: (n: number, t: LoadType) => string
  help: string
}
const METRICS: Record<Metric, MetricDef> = {
  e1rm: {
    label: 'e1RM',
    value: (s) => s.e1rm,
    format: (n, t) => `${fmt(Math.round(n * 10) / 10)}${t}`,
    help: '추정 1회 최대(Epley: 무게 x (1 + 반복/30)). 그날 가장 높은 세트 기준이며 반복이 많을수록 오차가 큽니다.',
  },
  top: {
    label: '최고 부하',
    value: (s) => s.topLoad,
    format: (n, t) => loadText(Math.round(n * 10) / 10, t),
    help: '그날 가장 무거운 세트의 부하.',
  },
  topReps: {
    label: '최고 부하 반복',
    value: (s) => s.topReps,
    format: (n) => `${Math.round(n)}회`,
    help: '그날 가장 무거운 부하에서 한 세트 최고 반복. 핀은 무게를 몰라 핀 번호와 반복을 함께 봅니다.',
  },
  volume: {
    label: '볼륨',
    value: (s) => s.volume,
    format: (n, t) => (t === 'pin' ? fmt(Math.round(n)) : `${fmt(Math.round(n))}${t}`),
    help: '세트마다 부하 x 반복의 합. 핀은 핀 번호 x 반복이라 같은 기구 안에서만 비교됩니다.',
  },
  maxReps: { label: '한 세트 최고', value: (s) => s.maxReps, format: (n) => `${Math.round(n)}회`, help: '세트 한 번의 최고 반복.' },
  totalReps: { label: '총 반복', value: (s) => s.totalReps, format: (n) => `${Math.round(n)}회`, help: '그날 모든 세트 반복의 합.' },
}
const METRICS_FOR: Record<LoadType, Metric[]> = {
  kg: ['e1rm', 'top', 'volume'],
  lb: ['e1rm', 'top', 'volume'],
  pin: ['top', 'topReps', 'volume'],
  bodyweight: ['maxReps', 'totalReps'],
  cardio: [],
}

/** 종목 상세: 기구(헬스장)별 추이 그래프, 개인 기록, 수행 이력 */
export function ExerciseHistory() {
  const { id = '' } = useParams()
  const data = useLiveQuery(async () => {
    const exercise = await db.exercises.get(id)
    if (!exercise) return null
    return { exercise, details: await buildExerciseDetail(id) }
  }, [id])
  const [eqId, setEqId] = useState<string | null>(null)

  if (data === undefined) return null
  if (data === null) return <p>종목을 찾을 수 없습니다.</p>
  const details = data.details.filter((d) => d.points.length > 0)
  const detail = details.find((d) => d.eq.equipment.id === eqId) ?? details[0]

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={`종목 · ${data.exercise.bodyPart}`} title={data.exercise.name} />
      {!detail ? (
        <p className="card p-4 text-sm text-zinc-400">아직 끝낸 운동에 이 종목 기록이 없습니다.</p>
      ) : (
        <>
          {details.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {details.map((d) => (
                <button
                  key={d.eq.equipment.id}
                  onClick={() => setEqId(d.eq.equipment.id)}
                  className={`rounded-full px-3.5 py-1.5 text-sm ${d === detail ? 'bg-emerald-500 font-semibold text-zinc-950' : 'bg-zinc-800 text-zinc-200'}`}
                >
                  {d.gymName} · {unitName(d.eq.loadType)}
                </button>
              ))}
            </div>
          )}
          <DetailView key={detail.eq.equipment.id} detail={detail} />
        </>
      )}
    </div>
  )
}

function unitName(t: LoadType): string {
  return t === 'pin' ? '핀' : t === 'cardio' ? '유산소' : t === 'bodyweight' ? '맨몸' : t
}

function DetailView({ detail }: { detail: EquipmentDetail }) {
  const metrics = METRICS_FOR[detail.eq.loadType]
  const [range, setRange] = useState<Range>('3m')
  const [metric, setMetric] = useState<Metric | undefined>(metrics[0])
  const t = detail.eq.loadType
  const from = range === 'all' ? '' : addDays(toDateStr(), range === '1m' ? -30 : -91)
  const inRange = detail.points.filter((p) => p.session.date >= from)
  const m = metric && METRICS[metric]

  const chart: ChartPoint[] = m
    ? inRange.map((p) => ({
        x: p.session.startedAt,
        y: p.stat && m.value(p.stat),
        xLabel: monthDay(p.session.date),
        detail: `${monthDay(p.session.date)} · ${summaryKo(p.sets, t)}`,
        mark: p.prs.length > 0,
      }))
    : []

  return (
    <>
      {m && (
        <section className="card space-y-3 p-4">
          <div className="flex flex-wrap gap-2">
            {metrics.map((k) => (
              <button
                key={k}
                onClick={() => setMetric(k)}
                className={`rounded-full px-3 py-1 text-sm ${k === metric ? 'bg-zinc-100 font-semibold text-zinc-950' : 'bg-zinc-800 text-zinc-300'}`}
              >
                {METRICS[k].label}
              </button>
            ))}
          </div>
          <LineChart points={chart} format={(n) => m.format(n, t)} label={`${detail.eq.name} ${m.label} 추이`} yMin={metric === 'volume' ? 0 : undefined} />
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1">
              {(Object.keys(RANGE_LABEL) as Range[]).map((r) => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={`rounded-lg px-2.5 py-1 text-xs ${r === range ? 'bg-zinc-700 font-semibold text-zinc-100' : 'text-zinc-400'}`}
                >
                  {RANGE_LABEL[r]}
                </button>
              ))}
            </div>
            <span className="flex items-center gap-1 text-xs text-zinc-500">
              <span className="inline-block h-2 w-2 rounded-full bg-amber-300" /> PR
            </span>
          </div>
          <p className="text-xs text-zinc-500">{m.help}</p>
        </section>
      )}

      {detail.best && <Records detail={detail} />}

      <Section title={`기록 ${detail.points.length}회`}>
        <ul className="space-y-2">
          {[...detail.points].reverse().map((p) => (
            <HistoryRow key={p.entry.id} p={p} loadType={t} />
          ))}
        </ul>
      </Section>
    </>
  )
}

function Records({ detail }: { detail: EquipmentDetail }) {
  const t = detail.eq.loadType
  const b = detail.best!
  const tiles: { label: string; value: string; sub: string; p?: ExercisePoint }[] = []
  if (b.e1rm?.stat?.e1rm) tiles.push({ label: '최고 e1RM', value: `${fmt(b.e1rm.stat.e1rm)}${t}`, sub: '', p: b.e1rm })
  if (b.load?.stat) tiles.push({ label: '최고 부하', value: loadText(b.load.stat.topLoad, t), sub: `${b.load.stat.topReps}회`, p: b.load })
  if (b.reps?.stat) tiles.push({ label: '한 세트 최고', value: `${b.reps.stat.maxReps}회`, sub: '', p: b.reps })
  if (b.volume?.stat)
    tiles.push({
      label: t === 'bodyweight' ? '총 반복 최고' : '최고 볼륨',
      value: t === 'bodyweight' ? `${b.volume.stat.totalReps}회` : t === 'pin' ? fmt(b.volume.stat.volume) : `${fmt(b.volume.stat.volume)}${t}`,
      sub: '',
      p: b.volume,
    })
  const [all, setAll] = useState(false)
  const reps = all ? detail.repRecords : detail.repRecords.slice(0, 6)
  return (
    <Section title="개인 기록">
      <div className="grid grid-cols-3 gap-2">
        {tiles.map((x) => (
          <div key={x.label} className="card p-3">
            <p className="text-xs text-zinc-400">{x.label}</p>
            <p className="truncate text-lg font-semibold tabular-nums">{x.value}</p>
            <p className="text-xs text-zinc-500 tabular-nums">
              {[x.sub, x.p && monthDay(x.p.session.date)].filter(Boolean).join(' · ')}
            </p>
          </div>
        ))}
      </div>
      {detail.repRecords.length > 0 && (
        <div className="card p-4">
          <p className="text-sm font-semibold">{t === 'pin' ? '핀별 최고 반복' : '무게별 최고 반복'}</p>
          <table className="mt-2 w-full text-sm tabular-nums">
            <tbody>
              {reps.map((r) => (
                <tr key={r.load} className="border-t border-zinc-800 first:border-0">
                  <td className="py-1.5">{loadText(r.load, t)}</td>
                  <td className="py-1.5 text-right font-semibold">{r.reps}회</td>
                  <td className="w-16 py-1.5 text-right text-zinc-500">{monthDay(r.date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {detail.repRecords.length > 6 && (
            <button className="mt-2 text-sm font-semibold text-emerald-400" onClick={() => setAll(!all)}>
              {all ? '접기' : `${detail.repRecords.length - 6}개 더 보기`}
            </button>
          )}
        </div>
      )}
    </Section>
  )
}

function HistoryRow({ p, loadType }: { p: ExercisePoint; loadType: LoadType }) {
  const { entry, session } = p
  return (
    <li>
      <Link to={`/session/${session.id}/summary`} className="card block p-4 active:bg-zinc-800">
        <p className="text-sm text-zinc-400">
          {monthDay(session.date)} {weekdayKo(session.date)} {SLOT_LABEL[session.slot]}
          {p.stat?.e1rm != null && <span className="text-zinc-500"> · e1RM {fmt(p.stat.e1rm)}</span>}
        </p>
        <p>{summaryKo(p.sets, loadType)}</p>
        {p.prs.length > 0 && <p className="mt-1 text-sm text-amber-300">PR · {p.prs.map((x) => x.label).join(', ')}</p>}
        {entry.status === 'stopped' && (
          <p className="text-sm text-amber-400">
            중단{entry.painArea && ` · ${entry.painArea} 통증`}
            {entry.note && ` · ${entry.note}`}
          </p>
        )}
      </Link>
    </li>
  )
}
