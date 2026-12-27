/**
 * 헬기 클라우드 CLI. Claude(에이전트)나 사람이 터미널에서 Supabase의 기록을 읽고 넣는 통로.
 *
 *   node scripts/helgi.ts catalog                 헬스장별 기구와 단위
 *   node scripts/helgi.ts log [--days 14]         최근 기록(세트, 체감까지)
 *   node scripts/helgi.ts body [--days 90]        체성분(인바디) 측정과 체감 기록
 *   node scripts/helgi.ts export [파일]           전체 백업 JSON
 *   node scripts/helgi.ts import <파일> [--dry-run]  백업 JSON 또는 기록 초안(helgi-draft)을 합쳐 넣기
 *   node scripts/helgi.ts review [--week 월요일] [--file 백업.json]
 *                                                 주간 점검(앱 점검 탭과 같은 계산). 기본은 이번 주(한국 시간).
 *
 * 모든 명령에 --file 백업.json을 주면 클라우드 대신 그 파일을 읽는다(로그인 불필요, 저장 명령은 --dry-run만).
 *   node scripts/helgi.ts targets <파일> [--dry-run]  코치 목표 저장(docs/coach/targets-format.md)
 *   node scripts/helgi.ts targets-list [--week 월요일]  저장된 코치 목표. 기본은 다음 주
 *
 * 환경 변수(또는 저장소 루트의 .env.local):
 *   HELGI_EMAIL 또는 HELGI_SUPABASE_EMAIL, HELGI_PASSWORD 또는 HELGI_SUPABASE_PASSWORD (필수)
 *   HELGI_SUPABASE_URL, HELGI_SUPABASE_KEY (선택, 없으면 배포 앱과 같은 공개 주소와 publishable key)
 * 앱과 같은 계정으로 로그인하므로 RLS가 그대로 적용된다. Node 22.18 이상(TypeScript를 그대로 실행).
 * `npm run helgi`는 NODE_USE_ENV_PROXY=1로 실행해 Node fetch가 HTTPS 프록시를 따르게 한다.
 */
// 주간 점검은 앱의 IndexedDB 코드를 그대로 쓰므로 다른 모듈보다 먼저 메모리 IndexedDB를 깐다.
import 'fake-indexeddb/auto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { emptyDataset, normalizeName, parseBackup, TABLE_NAMES, type Dataset } from '../src/lib/merge.ts'
import type { CoachTarget } from '../src/db.ts'
import { toDateStr } from '../src/lib/dates.ts'
import { planImport } from '../src/lib/draft.ts'
import { checkinLine, describePlan, inbodyLine, summaryKo, toDraft } from '../src/lib/format.ts'

const envFile = new URL('../.env.local', import.meta.url)
if (existsSync(envFile)) process.loadEnvFile(envFile)

// 날짜와 주 경계는 사용자 기준(한국 시간)으로 계산한다.
process.env.TZ = 'Asia/Seoul'

// 배포 앱(.github/workflows/deploy.yml)과 같은 공개 값. publishable key는 공개용이며 RLS가 접근을 막는다.
const DEFAULT_URL = 'https://dakmvtlwkvlgankmlbie.supabase.co'
const DEFAULT_KEY = 'sb_publishable_9iwaqvnzpi6HxDeRRyTVEA_AUhGygOf'

/** 앞의 이름부터 찾는다. 작업 환경마다 변수 이름이 달라도 되게 한다. */
function env(names: string[], fallback?: string): string {
  for (const n of names) if (process.env[n]) return process.env[n]!
  if (fallback) return fallback
  throw new Error(`환경 변수 ${names.join(' 또는 ')}가 없습니다. scripts/helgi.ts 머리말 참고.`)
}

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return toDateStr(new Date(y, m - 1, d + n))
}
/** 그 날짜가 속한 주의 월요일 */
function weekStartOf(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const day = new Date(y, m - 1, d).getDay()
  return addDays(date, -((day + 6) % 7))
}

async function connect(): Promise<{ c: SupabaseClient; userId: string }> {
  const c = createClient(env(['HELGI_SUPABASE_URL'], DEFAULT_URL), env(['HELGI_SUPABASE_KEY'], DEFAULT_KEY), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await c.auth.signInWithPassword({
    email: env(['HELGI_EMAIL', 'HELGI_SUPABASE_EMAIL']),
    password: env(['HELGI_PASSWORD', 'HELGI_SUPABASE_PASSWORD']),
  })
  if (error) throw new Error(`로그인 실패: ${error.message}`)
  return { c, userId: data.user.id }
}

async function load(c: SupabaseClient): Promise<Dataset> {
  const out = emptyDataset() as unknown as Record<string, unknown[]>
  const PAGE = 1000
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await c
      .from('helgi_rows')
      .select('tbl,data')
      .eq('deleted', false)
      .order('seq')
      .range(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    for (const r of data as { tbl: string; data: unknown }[]) out[r.tbl]?.push(r.data)
    if (data.length < PAGE) break
  }
  return out as unknown as Dataset
}

async function upsert(c: SupabaseClient, userId: string, data: Dataset): Promise<void> {
  const rows = TABLE_NAMES.flatMap((tbl) => data[tbl].map((r) => ({ user_id: userId, tbl, id: r.id, data: r, deleted: false })))
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await c.from('helgi_rows').upsert(rows.slice(i, i + 500), { onConflict: 'user_id,tbl,id' })
    if (error) throw new Error(error.message)
  }
}

function catalog(d: Dataset): string {
  const ex = new Map(d.exercises.map((e) => [e.id, e]))
  const lines: string[] = []
  for (const g of [...d.gyms].sort((a, b) => a.order - b.order)) {
    lines.push(`# ${g.name}`)
    const eqs = d.equipment.filter((q) => q.gymId === g.id).sort((a, b) => a.order - b.order)
    for (const q of eqs) {
      const e = ex.get(q.exerciseId)
      const alias = e?.aliases.length ? ` (별칭: ${e.aliases.join(', ')})` : ''
      lines.push(`- ${e?.name ?? '?'} | ${e?.bodyPart ?? '?'} | ${q.loadType}${e?.unilateral ? ' | 한쪽씩' : ''}${q.active ? '' : ' | 숨김'}${alias}`)
    }
  }
  return lines.join('\n')
}

function log(d: Dataset, days: number): string {
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)
  const gym = new Map(d.gyms.map((g) => [g.id, g.name]))
  const eq = new Map(d.equipment.map((q) => [q.id, q]))
  const ex = new Map(d.exercises.map((e) => [e.id, e]))
  const lines: string[] = []
  const sessions = d.sessions.filter((s) => s.date >= since).sort((a, b) => a.startedAt - b.startedAt)
  for (const s of sessions) {
    lines.push(`## ${s.date} ${s.slot === 'lunch' ? '점심' : '저녁'} ${gym.get(s.gymId) ?? '?'} [${s.bodyParts.join(', ')}]${s.note ? ` - ${s.note}` : ''}`)
    const entries = d.entries.filter((e) => e.sessionId === s.id).sort((a, b) => a.order - b.order)
    for (const e of entries) {
      const q = eq.get(e.equipmentId)
      const name = ex.get(q?.exerciseId ?? '')?.name ?? '?'
      const sets = d.sets.filter((x) => x.entryId === e.id).sort((a, b) => a.index - b.index)
      const body = summaryKo(sets.map(toDraft), q?.loadType ?? 'kg')
      const extra = [e.status !== 'done' ? e.status : '', e.painArea ? `통증: ${e.painArea}` : '', e.note ?? ''].filter(Boolean).join(', ')
      lines.push(`- ${name}: ${body}${extra ? ` (${extra})` : ''}`)
    }
    const c = d.checkins.find((x) => x.sessionId === s.id)
    if (c) lines.push(`- 체감: ${checkinLine(c) || '입력한 값 없음'}`)
  }
  return lines.join('\n') || `${since} 이후 기록이 없습니다.`
}

function body(d: Dataset, days: number): string {
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)
  const lines = ['# 체성분']
  const inbody = d.inbody.filter((b) => b.date >= since).sort((a, b) => a.date.localeCompare(b.date))
  for (const b of inbody) lines.push(`- ${b.date}: ${inbodyLine(b)}`)
  if (!inbody.length) lines.push('(없음)')
  lines.push('', '# 체감')
  const checkins = d.checkins.filter((c) => c.date >= since).sort((a, b) => a.date.localeCompare(b.date))
  for (const c of checkins) lines.push(`- ${c.date}: ${checkinLine(c) || '입력한 값 없음'}`)
  if (!checkins.length) lines.push('(없음)')
  return lines.join('\n')
}

/** 클라우드 데이터를 메모리 IndexedDB에 넣고 앱의 주간 점검 계산을 그대로 돌린다. */
async function review(d: Dataset, weekStart: string): Promise<string> {
  const { db } = await import('../src/db.ts')
  const { buildWeeklyReview } = await import('../src/lib/weekly.ts')
  const { STATUS_LABEL, targetLabel } = await import('../src/lib/progression.ts')
  await db.transaction('rw', TABLE_NAMES.map((t) => db.table(t)), async () => {
    for (const t of TABLE_NAMES) await db.table(t).bulkPut(d[t])
  })
  const r = await buildWeeklyReview(weekStart)
  const n1 = (x?: number) => (x == null ? '-' : String(Math.round(x * 10) / 10))
  const lines = [`# 주간 점검 ${r.weekStart} ~ ${r.weekEnd}`, `운동 ${r.sessionCount}회`]
  lines.push(
    `과부하율: ${r.overloadRate == null ? '-' : `${Math.round(r.overloadRate * 100)}%`} (직전 수행과 비교한 ${r.comparable}종목 기준), RIR 미기록 ${r.rirMissing}종목`,
  )
  lines.push('', '## 종목별 진행 (상태 | 종목 @헬스장 | 직전 -> 이번 | 다음 목표 | 기구 id)')
  for (const x of r.exercises) {
    const prev = x.prev ? `${x.prev.date} ${summaryKo(x.prev.sets, x.eq.loadType)}` : '이전 없음'
    const cur = `${x.cur.date} ${summaryKo(x.cur.sets, x.eq.loadType)}${x.cur.rir != null ? ` RIR ${x.cur.rir}` : ''}`
    const t = x.target ? `${x.target.source === 'coach' ? '코치' : '규칙'} ${targetLabel(x.target)}` : '-'
    lines.push(`- ${STATUS_LABEL[x.status]}${x.stalled ? '·정체' : ''} | ${x.eq.name} @${x.gymName} | ${prev} -> ${cur} | ${t} | ${x.eq.equipment.id}`)
  }
  lines.push('', '## 근육별 주간 세트 (주동 1, 보조 0.5)')
  for (const v of r.volume) {
    lines.push(`- ${v.muscle}: ${n1(v.sets)}세트, 주 ${v.sessions}회 (${v.sources.map((s) => `${s.name} ${s.sets}x${s.share}`).join(', ')})`)
  }
  if (r.guessed.length) lines.push(`- 부위로 추정한 종목: ${r.guessed.map((g) => `${g.name}(${g.part})`).join(', ')}`)
  lines.push('', '## 통증과 체감')
  for (const p of r.pains) lines.push(`- ${p.date} ${p.name}: ${p.painArea}${p.note ? ` (${p.note})` : ''}`)
  const f = r.feel
  lines.push(
    `- 체감 기록 ${f.recorded}/${r.sessionCount}회. 수면 평균 ${n1(f.sleepAvg)}시간(최소 ${n1(f.sleepMin)}), 피로 ${n1(f.fatigueAvg)}/5, 근육통 ${n1(f.sorenessAvg)}/5, 컨디션 ${n1(f.conditionAvg)}/5`,
  )
  for (const p of f.pains) lines.push(`- 통증 ${p.date} ${p.area} ${p.score}/10${p.nextDay ? `, 다음 날 ${p.nextDay} ${p.nextDayScore ?? ''}` : ''}`)
  if (r.inbody) lines.push(`- 인바디 ${r.inbody.cur.date}: ${inbodyLine(r.inbody.cur)}${r.inbody.prev ? ` / 직전 ${r.inbody.prev.date}: ${inbodyLine(r.inbody.prev)}` : ''}`)
  return lines.join('\n')
}

interface TargetInput {
  gym: string
  exercise: string
  load?: number
  reps: number
  sets: number
  rirMin?: number
  rirMax?: number
  reason: string
  rules?: string[]
}

/** 코치 목표 파일을 기구 id로 풀어 저장할 행을 만든다. 하나라도 못 찾으면 전체를 거부한다. */
function planTargets(text: string, d: Dataset): CoachTarget[] {
  const input = JSON.parse(text) as { weekStart: string; targets: TargetInput[] }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.weekStart ?? '') || weekStartOf(input.weekStart) !== input.weekStart) {
    throw new Error(`weekStart는 월요일 날짜(YYYY-MM-DD)여야 합니다: ${input.weekStart}`)
  }
  const gymId = new Map(d.gyms.map((g) => [normalizeName(g.name), g.id]))
  // 띄어쓰기만 다른 동작("암 풀다운"과 "암풀 다운")이 따로 있을 수 있어, 이름이 맞는 동작을 모두 모은 뒤 헬스장으로 좁힌다.
  const exIds = new Map<string, Set<string>>()
  for (const e of d.exercises)
    for (const n of [e.name, ...e.aliases]) {
      const key = normalizeName(n)
      exIds.set(key, (exIds.get(key) ?? new Set()).add(e.id))
    }
  const t = Date.now()
  const errors: string[] = []
  const rows: CoachTarget[] = []
  for (const x of input.targets ?? []) {
    const g = gymId.get(normalizeName(x.gym ?? ''))
    const e = exIds.get(normalizeName(x.exercise ?? ''))
    const found = d.equipment.filter((q) => q.gymId === g && e?.has(q.exerciseId))
    const q = found[0]
    if (found.length > 1) {
      errors.push(`${x.gym} / ${x.exercise}: 이름이 같은 기구가 ${found.length}개라 하나로 정할 수 없습니다.`)
      continue
    }
    if (!q) {
      errors.push(`${x.gym} / ${x.exercise}: ${!g ? '헬스장' : !e ? '동작' : '그 헬스장의 기구'}을 찾을 수 없습니다.`)
      continue
    }
    if (!(x.reps > 0 && x.sets > 0) || !x.reason) {
      errors.push(`${x.gym} / ${x.exercise}: reps, sets(양수)와 reason이 필요합니다.`)
      continue
    }
    const id = `${input.weekStart}:${q.id}`
    const prev = d.targets.find((r) => r.id === id)
    const row: CoachTarget = { id, weekStart: input.weekStart, equipmentId: q.id, reps: x.reps, sets: x.sets, reason: x.reason, createdAt: prev?.createdAt ?? t, updatedAt: t }
    if (x.load != null) row.load = x.load
    if (x.rirMin != null) row.rirMin = x.rirMin
    if (x.rirMax != null) row.rirMax = x.rirMax
    if (x.rules?.length) row.rules = x.rules
    rows.push(row)
  }
  if (errors.length) throw new Error(errors.join('\n'))
  return rows
}

function describeTargets(rows: CoachTarget[], d: Dataset): string {
  const eq = new Map(d.equipment.map((q) => [q.id, q]))
  const ex = new Map(d.exercises.map((e) => [e.id, e.name]))
  const gym = new Map(d.gyms.map((g) => [g.id, g.name]))
  return (
    rows
      .map((r) => {
        const q = eq.get(r.equipmentId)
        const load = r.load == null ? '' : q?.loadType === 'pin' ? `${r.load}번핀 x ` : `${r.load}${q?.loadType ?? ''} x `
        const rir = r.rirMin != null || r.rirMax != null ? ` RIR ${r.rirMin ?? ''}~${r.rirMax ?? ''}` : ''
        return `- ${r.weekStart} ${ex.get(q?.exerciseId ?? '') ?? '?'} @${gym.get(q?.gymId ?? '') ?? '?'}: ${load}${r.reps}회 x ${r.sets}세트${rir} | ${r.reason}`
      })
      .join('\n') || '(없음)'
  )
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2)
  const flag = (name: string) => args.includes(name)
  const opt = (name: string) => {
    const i = args.indexOf(name)
    return i >= 0 ? args[i + 1] : undefined
  }
  const positional = args.filter((a, i) => !a.startsWith('--') && !['--days', '--week', '--file'].includes(args[i - 1]))

  if (!cmd || cmd === 'help') {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0])
    return
  }
  // --file: 클라우드 대신 백업 파일을 읽는다(로그인 불필요). 저장하는 명령은 --dry-run으로만 쓸 수 있다.
  const file = opt('--file')
  if (file && (cmd === 'import' || cmd === 'targets') && !flag('--dry-run')) throw new Error('--file은 읽기 전용입니다. --dry-run과 함께 쓰세요.')
  const conn = file ? undefined : await connect()
  const data = file ? parseBackup(readFileSync(file, 'utf8')) : await load(conn!.c)
  const { c, userId } = conn ?? ({} as { c: SupabaseClient; userId: string })
  switch (cmd) {
    case 'catalog':
      console.log(catalog(data))
      break
    case 'log':
      console.log(log(data, Number(opt('--days') ?? 14)))
      break
    case 'body':
      console.log(body(data, Number(opt('--days') ?? 90)))
      break
    case 'export': {
      const json = JSON.stringify({ app: 'helgi', version: 1, exportedAt: new Date().toISOString(), data }, null, 2)
      if (positional[0]) writeFileSync(positional[0], json)
      else console.log(json)
      break
    }
    case 'import': {
      if (!positional[0]) throw new Error('가져올 파일을 지정하세요.')
      const plan = planImport(readFileSync(positional[0], 'utf8'), data)
      console.log(describePlan(plan))
      if (flag('--dry-run')) console.log('(dry-run: 저장하지 않음)')
      else {
        await upsert(c, userId, plan.add)
        console.log('클라우드에 저장했습니다. 앱을 열면 받아옵니다.')
      }
      break
    }
    case 'review': {
      const week = opt('--week') ?? weekStartOf(toDateStr(new Date()))
      console.log(await review(data, weekStartOf(week)))
      break
    }
    case 'targets': {
      if (!positional[0]) throw new Error('목표 파일을 지정하세요.')
      const rows = planTargets(readFileSync(positional[0], 'utf8'), data)
      console.log(describeTargets(rows, data))
      if (flag('--dry-run')) console.log('(dry-run: 저장하지 않음)')
      else {
        await upsert(c, userId, { ...emptyDataset(), targets: rows })
        console.log(`코치 목표 ${rows.length}개를 저장했습니다. 앱을 열면 받아옵니다.`)
      }
      break
    }
    case 'targets-list': {
      const week = weekStartOf(opt('--week') ?? addDays(weekStartOf(toDateStr(new Date())), 7))
      console.log(describeTargets(data.targets.filter((t) => t.weekStart === week), data))
      break
    }
    default:
      throw new Error(`알 수 없는 명령: ${cmd}`)
  }
}

main().catch((err: Error) => {
  console.error(err.message)
  process.exit(1)
})
