import { useState, useSyncExternalStore } from 'react'
import { fullResync, getConfig, setConfig, signIn, signOut, startSync, syncNow, syncStore } from '../lib/sync.ts'

const fmt = (t: number | null) =>
  t ? new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '없음'

export function SyncSection() {
  const s = useSyncExternalStore(syncStore.subscribe, syncStore.get)
  const cfg = getConfig()
  const [url, setUrl] = useState(cfg?.url ?? '')
  const [key, setKey] = useState(cfg?.key ?? '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  // 배포 빌드에 Supabase 주소와 publishable key가 들어 있으면 입력 칸을 숨긴다.
  const builtIn = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_KEY)
  const input = 'h-11 w-full rounded-lg bg-slate-800 px-3 text-sm'
  const btn = 'h-11 w-full rounded-lg bg-slate-800 disabled:opacity-50'

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      window.alert((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-2 rounded-xl bg-slate-900 p-4">
      <h2 className="font-semibold">클라우드 동기화</h2>
      {s.user ? (
        <>
          <p className="text-sm text-slate-400">
            {s.user} 계정으로 동기화 중입니다. 기록이 바뀌면 몇 초 뒤 자동으로 올라가고, 앱을 열 때 받아옵니다.
          </p>
          <p className="text-sm">
            마지막 동기화: {fmt(s.lastSyncedAt)} · 올릴 변경 {s.pending}건{s.running && ' · 동기화 중'}
          </p>
          {s.error && <p className="text-sm text-rose-400">{s.error}</p>}
          <button className={btn} disabled={busy || s.running} onClick={() => run(syncNow)}>
            지금 동기화
          </button>
          <button className={btn} disabled={busy || s.running} onClick={() => run(fullResync)}>
            전체 다시 맞추기
          </button>
          <button className={btn} disabled={busy} onClick={() => run(signOut)}>
            로그아웃(기기 데이터는 유지)
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-400">
            Supabase에 기록을 올려 두면 기기를 바꿔도 남고, Claude가 기록을 읽고 넣을 수 있습니다. 처음 로그인하면 이 기기의
            기존 기록이 모두 올라갑니다.
          </p>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              // 자동 완성(iOS 키체인 등)은 onChange 없이 값을 채우기도 해서, 제출 시점의 실제 입력값을 읽는다.
              const f = new FormData(e.currentTarget)
              const v = (k: string) => String(f.get(k) ?? '').trim()
              const next = { url: v('url') || url, key: v('key') || key, email: v('email'), password: String(f.get('password') ?? '') }
              if (!next.url || !next.key || !next.email || !next.password) {
                window.alert('URL, key, 이메일, 비밀번호를 모두 입력하세요.')
                return
              }
              void run(async () => {
                setConfig({ url: next.url, key: next.key })
                startSync()
                await signIn(next.email, next.password)
                await syncNow()
                setPassword('')
              })
            }}
          >
            {!builtIn && (
              <>
                <input className={input} name="url" placeholder="Project URL (https://xxxx.supabase.co)" value={url} onChange={(e) => setUrl(e.target.value)} />
                <input className={input} name="key" placeholder="Publishable key (sb_publishable_...)" value={key} onChange={(e) => setKey(e.target.value)} />
              </>
            )}
            <input
              className={input}
              name="email"
              type="email"
              autoComplete="username"
              placeholder="이메일"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              className={input}
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="비밀번호"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {s.error && <p className="text-sm text-rose-400">{s.error}</p>}
            <button type="submit" className="h-11 w-full rounded-lg bg-emerald-600 font-semibold disabled:opacity-50" disabled={busy}>
              {busy ? '로그인 중...' : '로그인하고 동기화 시작'}
            </button>
          </form>
        </>
      )}
    </section>
  )
}
