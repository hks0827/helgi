import type { Session as AuthSession, SupabaseClient } from '@supabase/supabase-js'
import { liveQuery } from 'dexie'
import { db, SYNCED_TABLES, type SyncedTable } from '../db.ts'

/**
 * Supabase 동기화.
 *
 * 서버에는 helgi_rows 테이블 하나에 (tbl, id, data, deleted)로 모든 행을 저장한다(supabase/schema.sql).
 * 기기에서 일어난 쓰기는 db.ts의 미들웨어가 outbox에 쌓고, push가 그 시점의 행 상태를 올린다.
 * pull은 서버가 매긴 seq 커서 이후의 변경만 받는다. 아직 올리지 않은 로컬 변경이 있는 행은 덮어쓰지 않는다
 * (항상 push 후 pull 하므로, 충돌 시 마지막으로 올린 쪽이 이긴다).
 *
 * supabase-js는 앱 번들의 3분의 1이 넘으므로 첫 화면에 싣지 않고, 처음 동기화할 때 따로 받아 온다.
 */

const LS = {
  url: 'helgi.sync.url',
  key: 'helgi.sync.key',
  cursor: 'helgi.sync.cursor',
  lastSyncedAt: 'helgi.sync.lastSyncedAt',
  seeded: 'helgi.sync.seeded',
  tables: 'helgi.sync.tables',
}

export interface SyncConfig {
  url: string
  key: string
}

export function getConfig(): SyncConfig | null {
  const url = localStorage.getItem(LS.url) ?? import.meta.env.VITE_SUPABASE_URL
  const key = localStorage.getItem(LS.key) ?? import.meta.env.VITE_SUPABASE_KEY
  return url && key ? { url, key } : null
}

export function setConfig(cfg: SyncConfig | null): void {
  if (cfg) {
    localStorage.setItem(LS.url, cfg.url.trim().replace(/\/+$/, ''))
    localStorage.setItem(LS.key, cfg.key.trim())
  } else {
    localStorage.removeItem(LS.url)
    localStorage.removeItem(LS.key)
  }
  client = null
  clientFor = ''
}

let client: Promise<SupabaseClient> | null = null
let clientFor = ''
function getClient(): Promise<SupabaseClient> | null {
  const cfg = getConfig()
  if (!cfg) return null
  const id = `${cfg.url}|${cfg.key}`
  if (!client || clientFor !== id) {
    clientFor = id
    client = import('@supabase/supabase-js').then(({ createClient }) => {
      const c = createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true } })
      c.auth.onAuthStateChange((_e, session) => {
        setState({ user: session?.user.email ?? null })
        if (session) scheduleSync(0)
      })
      return c
    })
    // 받아 오기에 실패하면(오프라인 첫 실행 등) 다음 동기화 때 다시 시도한다.
    client.catch(() => {
      client = null
      clientFor = ''
    })
  }
  return client
}

// ---- 상태 (useSyncExternalStore용) ----

export interface SyncState {
  configured: boolean
  user: string | null
  running: boolean
  pending: number
  lastSyncedAt: number | null
  error: string | null
}

let state: SyncState = {
  configured: !!getConfig(),
  user: null,
  running: false,
  pending: 0,
  lastSyncedAt: Number(localStorage.getItem(LS.lastSyncedAt)) || null,
  error: null,
}
const listeners = new Set<() => void>()
function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
export const syncStore = {
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  get: () => state,
}

// ---- 인증 ----

export async function signIn(email: string, password: string): Promise<void> {
  const c = await getClient()
  if (!c) throw new Error('Supabase 주소와 키를 먼저 입력하세요.')
  const { error } = await c.auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw new Error(error.message)
}

export async function signOut(): Promise<void> {
  await (await getClient())?.auth.signOut()
  localStorage.removeItem(LS.cursor)
  localStorage.removeItem(LS.seeded)
  setState({ user: null })
}

async function currentSession(c: SupabaseClient): Promise<AuthSession | null> {
  const { data } = await c.auth.getSession()
  return data.session
}

// ---- push / pull ----

const CHUNK = 500

interface RemoteRow {
  tbl: SyncedTable
  id: string
  data: unknown
  deleted: boolean
  seq: number
}

/** 처음 연결할 때 기기의 모든 기존 데이터를 outbox에 넣어 통째로 올린다. 여러 번 해도 안전하다. */
async function seedOutbox(): Promise<void> {
  const at = Date.now()
  await db.transaction('rw', [db.outbox, ...SYNCED_TABLES.map((n) => db.table(n))], async () => {
    for (const tbl of SYNCED_TABLES) {
      const ids = (await db.table(tbl).toCollection().primaryKeys()) as string[]
      await db.outbox.bulkPut(ids.map((id) => ({ key: `${tbl}:${id}`, tbl, id, at })))
    }
  })
}

/**
 * outbox를 올린다. 테이블별로 나눠 올리므로, 서버가 한 테이블을 거부해도(예: 서버 스키마가 아직 새 테이블을 모를 때)
 * 나머지 테이블의 동기화는 계속된다. 거부된 행은 outbox에 남아 다음 동기화 때 다시 올린다.
 * 반환값은 실패한 테이블의 오류 메시지 목록이다.
 */
async function push(c: SupabaseClient, userId: string): Promise<string[]> {
  const items = await db.outbox.orderBy('at').toArray()
  const errors = new Map<string, string>()
  for (let i = 0; i < items.length; i += CHUNK) {
    const chunk = items.slice(i, i + CHUNK)
    const byTable = new Map<SyncedTable, typeof chunk>()
    for (const it of chunk) byTable.set(it.tbl, [...(byTable.get(it.tbl) ?? []), it])
    const pushed: typeof chunk = []
    for (const [tbl, group] of byTable) {
      const rows = await Promise.all(
        group.map(async (it) => {
          const row = await db.table(it.tbl).get(it.id)
          return { user_id: userId, tbl: it.tbl, id: it.id, data: row ?? null, deleted: !row }
        }),
      )
      const { error } = await c.from('helgi_rows').upsert(rows, { onConflict: 'user_id,tbl,id' })
      if (error) errors.set(tbl, `${tbl} 올리기 실패: ${error.message}`)
      else pushed.push(...group)
    }
    // 올리는 동안 다시 바뀐 행(at이 달라진 것)은 남겨 둔다.
    await db.transaction('rw', db.outbox, async () => {
      const cur = await db.outbox.bulkGet(pushed.map((it) => it.key))
      const done = pushed.filter((it, j) => cur[j]?.at === it.at).map((it) => it.key)
      await db.outbox.bulkDelete(done)
    })
  }
  return [...errors.values()]
}

async function pull(c: SupabaseClient): Promise<void> {
  // 앱이 새 테이블을 알게 되면 처음부터 다시 받는다. 예전 버전은 모르는 테이블의 행을 건너뛰고 커서만 넘겼기 때문이다.
  const tables = SYNCED_TABLES.join(',')
  if (localStorage.getItem(LS.tables) !== tables) {
    localStorage.removeItem(LS.cursor)
    localStorage.setItem(LS.tables, tables)
  }
  let cursor = Number(localStorage.getItem(LS.cursor) ?? 0)
  for (;;) {
    const { data, error } = await c
      .from('helgi_rows')
      .select('tbl,id,data,deleted,seq')
      .gt('seq', cursor)
      .order('seq')
      .limit(1000)
    if (error) throw new Error(`받기 실패: ${error.message}`)
    const rows = (data ?? []) as RemoteRow[]
    if (!rows.length) break
    await applyRemote(rows)
    cursor = rows[rows.length - 1].seq
    localStorage.setItem(LS.cursor, String(cursor))
    if (rows.length < 1000) break
  }
}

/**
 * 기기의 행과 서버에서 온 행이 같은지 비교한다. 서버(jsonb)는 키 순서를 바꾸고 값이 undefined인 키를 버리므로,
 * 키 순서와 undefined 키는 무시한다.
 */
export function sameRow(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((x, i) => sameRow(x, b[i]))
  }
  const ra = a as Record<string, unknown>
  const rb = b as Record<string, unknown>
  const ka = Object.keys(ra).filter((k) => ra[k] !== undefined)
  const kb = Object.keys(rb).filter((k) => rb[k] !== undefined)
  return ka.length === kb.length && ka.every((k) => sameRow(ra[k], rb[k]))
}

async function applyRemote(rows: RemoteRow[]): Promise<void> {
  await db.transaction('rw', [db.outbox, ...SYNCED_TABLES.map((n) => db.table(n))], async () => {
    const keys = rows.map((r) => `${r.tbl}:${r.id}`)
    const pending = await db.outbox.bulkGet(keys)
    // 방금 올린 행이 그대로 되돌아오는 경우가 대부분이다. 같은 행을 다시 쓰면 열려 있는 화면이 모두 다시 계산되므로 건너뛴다.
    const local = new Map<string, unknown>()
    for (const tbl of SYNCED_TABLES) {
      const ids = rows.filter((r) => r.tbl === tbl).map((r) => r.id)
      if (!ids.length) continue
      const found = await db.table(tbl).bulkGet(ids)
      ids.forEach((id, j) => local.set(`${tbl}:${id}`, found[j]))
    }
    const applied: string[] = []
    for (const [i, r] of rows.entries()) {
      if (pending[i] || !SYNCED_TABLES.includes(r.tbl)) continue
      const cur = local.get(keys[i])
      if (r.deleted || !r.data) {
        if (cur === undefined) continue
        await db.table(r.tbl).delete(r.id)
      } else {
        if (sameRow(cur, r.data)) continue
        await db.table(r.tbl).put(r.data)
      }
      applied.push(keys[i])
    }
    // 위의 쓰기도 미들웨어가 outbox에 넣으므로, 서버에서 온 것은 바로 지운다.
    await db.outbox.bulkDelete(applied)
  })
}

let inflight: Promise<void> | null = null
let again = false

/**
 * push 후 pull. 이미 돌고 있으면 그 작업이 끝난 뒤 한 번 더 돈다.
 * 돌고 있는 동안 생긴 로컬 변경(예: 받기 중에 저장한 종목)은 이번 push에 실리지 않았으므로,
 * 다시 돌지 않으면 다음 저장이나 화면 복귀 때까지 서버에 올라가지 않는다.
 */
export function syncNow(): Promise<void> {
  if (inflight) {
    again = true
    return inflight
  }
  inflight = (async () => {
    do {
      again = false
      await runSync()
    } while (again)
  })().finally(() => {
    inflight = null
  })
  return inflight
}

async function runSync(): Promise<void> {
  const pending = getClient()
  setState({ configured: !!pending })
  if (!pending || !navigator.onLine) return
  let c: SupabaseClient
  try {
    c = await pending
  } catch (err) {
    setState({ error: `동기화 모듈을 받지 못했습니다: ${(err as Error).message}` })
    return
  }
  const session = await currentSession(c)
  setState({ user: session?.user.email ?? null })
  if (!session) return
  setState({ running: true, error: null })
  try {
    if (localStorage.getItem(LS.seeded) !== session.user.id) {
      await seedOutbox()
      localStorage.setItem(LS.seeded, session.user.id)
    }
    const pushErrors = await push(c, session.user.id)
    await pull(c)
    const t = Date.now()
    localStorage.setItem(LS.lastSyncedAt, String(t))
    setState({ lastSyncedAt: t, error: pushErrors.length ? pushErrors.join('\n') : null })
    if (pushErrors.length) retryLater()
    else failures = 0
  } catch (err) {
    setState({ error: (err as Error).message })
    retryLater()
  } finally {
    setState({ running: false })
  }
}

/**
 * 실패하면(헬스장 지하처럼 네트워크가 끊기는 곳) 다음 저장이나 화면 복귀를 기다리지 않고 5초, 10초, 20초... 최대 1분 간격으로 다시 시도한다.
 * 기록은 기기에 먼저 저장되므로 동기화가 늦어도 잃지 않는다.
 */
let failures = 0
function retryLater() {
  failures++
  scheduleSync(Math.min(60_000, 5_000 * 2 ** (failures - 1)))
}

/** 서버 커서를 처음으로 돌려 전체를 다시 받는다. */
export async function fullResync(): Promise<void> {
  localStorage.removeItem(LS.cursor)
  localStorage.removeItem(LS.seeded)
  await syncNow()
}

let timer: ReturnType<typeof setTimeout> | undefined
function scheduleSync(delayMs: number) {
  clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), delayMs)
}

let started = false
/** 앱 시작 시 한 번 호출. 시작, 화면 복귀, 온라인 복귀, 로컬 변경(2초 뒤)에 동기화한다. */
export function startSync(): void {
  if (started) return
  started = true
  void getClient()?.catch(() => {})
  liveQuery(() => db.outbox.count()).subscribe((n: number) => {
    setState({ pending: n })
    if (n > 0) scheduleSync(2000)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleSync(0)
  })
  window.addEventListener('online', () => scheduleSync(0))
  scheduleSync(0)
}
