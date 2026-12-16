import { useEffect, useState, useSyncExternalStore } from 'react'
import { syncNow, syncStore } from '../lib/sync.ts'

/**
 * 운동 화면 위쪽의 동기화 경고. 기록은 기기에 먼저 저장되지만, 서버에 오래 못 올라가면
 * 다른 기기와 Claude에게는 저장이 안 된 것처럼 보인다. 그 상태를 숨기지 않고 알린다.
 * 정상일 때(올릴 것이 없거나 방금 저장해 곧 올라갈 때)는 아무것도 그리지 않는다.
 */
export function SyncBadge() {
  const s = useSyncExternalStore(syncStore.subscribe, syncStore.get)
  // 올릴 변경이 15초 넘게 남아 있을 때만 알린다. 저장 직후 몇 초는 정상적으로 대기 중이다.
  const waiting = s.pending > 0
  const [stuckSince, setStuckSince] = useState<number | null>(null)
  useEffect(() => {
    if (!waiting) return
    const since = Date.now()
    const t = window.setTimeout(() => setStuckSince(since), 15_000)
    return () => {
      window.clearTimeout(t)
      setStuckSince(null)
    }
  }, [waiting])
  const stuck = waiting && stuckSince !== null
  if (!s.user || !waiting || !(s.error || stuck)) return null
  return (
    <div role="status" className="flex items-center justify-between gap-2 rounded-lg bg-amber-950 p-2 text-xs text-amber-200">
      <span className="min-w-0">
        기기에만 있고 서버에 못 올린 변경 {s.pending}건
        {s.error && <span className="block truncate text-amber-300/70">{s.error}</span>}
      </span>
      <button className="shrink-0 rounded-md bg-amber-900 px-2 py-1" disabled={s.running} onClick={() => void syncNow()}>
        {s.running ? '올리는 중' : '다시 올리기'}
      </button>
    </div>
  )
}
