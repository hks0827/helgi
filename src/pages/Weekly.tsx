import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { monthDay, toDateStr } from '../lib/dates.ts'
import { summaryShort } from '../lib/format.ts'
import { STATUS_LABEL, targetLabel, type ProgressStatus } from '../lib/progression.ts'
import { addDays, buildWeeklyReview, weekStartOf } from '../lib/weekly.ts'

const STATUS_CLS: Record<ProgressStatus, string> = {
  'load-up': 'text-emerald-400',
  'reps-up': 'text-emerald-300',
  same: 'text-slate-300',
  down: 'text-rose-400',
  pain: 'text-amber-400',
  new: 'text-slate-500',
}

/** 주간 볼륨 기준: 근육당 주 10~20세트, 주 2회 이상(K2.2, K5.3) */
function volumeNote(sets: number, sessions: number): string | null {
  const notes = []
  if (sets < 10) notes.push('10세트 미만')
  if (sets > 20) notes.push('20세트 초과')
  if (sessions < 2) notes.push('주 1회')
  return notes.length ? notes.join(', ') : null
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

export function Weekly() {
  const [weekStart, setWeekStart] = useState(() => weekStartOf(toDateStr()))
  const review = useLiveQuery(() => buildWeeklyReview(weekStart), [weekStart])

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <button className="rounded-lg bg-slate-800 px-3 py-2" onClick={() => setWeekStart(addDays(weekStart, -7))}>
          이전
        </button>
        <h1 className="text-lg font-bold">
          {monthDay(weekStart)} ~ {monthDay(addDays(weekStart, 6))} 주간 점검
        </h1>
        <button className="rounded-lg bg-slate-800 px-3 py-2" onClick={() => setWeekStart(addDays(weekStart, 7))}>
          다음
        </button>
      </header>

      {!review ? null : review.sessionCount === 0 ? (
        <p className="rounded-xl bg-slate-900 p-4 text-sm text-slate-400">이 주에 끝낸 운동이 없습니다.</p>
      ) : (
        <>
          <section className="rounded-xl bg-slate-900 p-4">
            <p className="text-sm text-slate-400">주간 과부하율</p>
            <p className="text-3xl font-bold">
              {review.overloadRate == null ? '-' : `${Math.round(review.overloadRate * 100)}%`}
            </p>
            <p className="text-sm text-slate-400">
              직전 수행과 비교한 {review.comparable}종목 중 증량 또는 반복 증가. 목표 50% 이상. 운동 {review.sessionCount}회
            </p>
            {review.rirMissing > 0 && (
              <p className="mt-2 text-xs text-slate-500">RIR 미기록 {review.rirMissing}종목. 마지막 세트 RIR을 남기면 증량 판단이 정확해집니다.</p>
            )}
          </section>

          {review.pains.length > 0 && (
            <section className="space-y-1 rounded-xl bg-amber-500/15 p-3 text-sm text-amber-300">
              {review.pains.map((p, i) => (
                <p key={i}>
                  {monthDay(p.date)} {p.name}: {p.painArea} 통증{p.note ? ` (${p.note})` : ''}
                </p>
              ))}
            </section>
          )}

          <section className="space-y-2">
            <h2 className="font-semibold">종목별 진행</h2>
            <ul className="space-y-2">
              {review.exercises.map((x) => (
                <li key={x.eq.equipment.id} className="rounded-xl bg-slate-900 p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-semibold">
                      {x.eq.name} <span className="text-xs font-normal text-slate-500">{x.gymName}</span>
                    </p>
                    <span className={`text-sm font-semibold ${STATUS_CLS[x.status]}`}>
                      {STATUS_LABEL[x.status]}
                      {x.stalled && x.status !== 'new' ? ' · 정체' : ''}
                    </span>
                  </div>
                  <p className="text-sm text-slate-400">
                    {x.prev ? `${monthDay(x.prev.date)} ${summaryShort(x.prev.sets, x.eq.loadType)}` : '이전 기록 없음'} →{' '}
                    {monthDay(x.cur.date)} {summaryShort(x.cur.sets, x.eq.loadType)}
                    {x.cur.rir != null && ` (RIR ${x.cur.rir})`}
                  </p>
                  {x.target && <p className="mt-1 text-sm text-emerald-300">다음 목표: {targetLabel(x.target)}</p>}
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold">근육별 주간 세트</h2>
            <ul className="divide-y divide-slate-800 rounded-xl bg-slate-900">
              {review.volume.map((v) => {
                const note = volumeNote(v.sets, v.sessions)
                return (
                  <li key={v.muscle} className="p-3 text-sm">
                    <details>
                      <summary className="flex cursor-pointer justify-between">
                        <span>{v.muscle}</span>
                        <span className={note ? 'text-amber-300' : 'text-slate-300'}>
                          {fmt(v.sets)}세트 · 주 {v.sessions}회{note ? ` · ${note}` : ''}
                        </span>
                      </summary>
                      <ul className="mt-2 space-y-0.5 text-xs text-slate-400">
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
            <div className="space-y-1 text-xs text-slate-500">
              <p>
                집계 방식: 종목 이름으로 근육을 추정해 주동근은 1세트, 보조근은 0.5세트로 셉니다(예: 숄더 프레스는 전면 삼각근 1, 측면 삼각근과
                삼두 0.5). 근육을 누르면 어떤 종목에서 몇 세트가 왔는지 보입니다.
              </p>
              <p>
                기준: 근육당 주 10~20세트, 주 2회 이상. 20세트 이상은 해롭다는 뜻이 아니라 추가 이득이 작고 불확실하다는 뜻입니다. 실패에 가까운 세트(RIR
                0~4)만 기준에 맞는 세트이므로, RIR이 없으면 실제 유효 세트는 이보다 적을 수 있습니다.
              </p>
              {review.guessed.length > 0 && (
                <p>이름으로 근육을 알 수 없어 부위로 센 종목: {review.guessed.map((g) => `${g.name}(${g.part})`).join(', ')}</p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
