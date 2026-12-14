/**
 * 헬기 클라우드 CLI. Claude(에이전트)나 사람이 터미널에서 Supabase의 기록을 읽고 넣는 통로.
 *
 *   node scripts/helgi.ts catalog                 헬스장별 기구와 단위
 *   node scripts/helgi.ts log [--days 14]         최근 기록(세트, 체감까지)
 *   node scripts/helgi.ts body [--days 90]        체성분(인바디) 측정과 체감 기록
 *   node scripts/helgi.ts export [파일]           전체 백업 JSON
 *   node scripts/helgi.ts import <파일> [--dry-run]  백업 JSON 또는 기록 초안(helgi-draft)을 합쳐 넣기
 *
 * 필요한 환경 변수(또는 저장소 루트의 .env.local):
 *   HELGI_SUPABASE_URL, HELGI_SUPABASE_KEY(publishable key), HELGI_EMAIL, HELGI_PASSWORD
 * 앱과 같은 계정으로 로그인하므로 RLS가 그대로 적용된다. Node 22.18 이상(TypeScript를 그대로 실행).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { emptyDataset, TABLE_NAMES, type Dataset } from '../src/lib/merge.ts'
import { planImport } from '../src/lib/draft.ts'
import { checkinLine, describePlan, inbodyLine, summaryKo, toDraft } from '../src/lib/format.ts'

const envFile = new URL('../.env.local', import.meta.url)
if (existsSync(envFile)) process.loadEnvFile(envFile)

function env(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`환경 변수 ${name}가 없습니다. scripts/helgi.ts 머리말 참고.`)
  return v
}

async function connect(): Promise<{ c: SupabaseClient; userId: string }> {
  const c = createClient(env('HELGI_SUPABASE_URL'), env('HELGI_SUPABASE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await c.auth.signInWithPassword({ email: env('HELGI_EMAIL'), password: env('HELGI_PASSWORD') })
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

async function main() {
  const [cmd, ...args] = process.argv.slice(2)
  const flag = (name: string) => args.includes(name)
  const opt = (name: string) => {
    const i = args.indexOf(name)
    return i >= 0 ? args[i + 1] : undefined
  }
  const positional = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--days'))

  if (!cmd || cmd === 'help') {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0])
    return
  }
  const { c, userId } = await connect()
  const data = await load(c)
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
    default:
      throw new Error(`알 수 없는 명령: ${cmd}`)
  }
}

main().catch((err: Error) => {
  console.error(err.message)
  process.exit(1)
})
