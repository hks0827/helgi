import { useState, useSyncExternalStore } from 'react'
import { BUILD, clearErrors, errorStore, formatErrors, readErrors } from '../lib/errors.ts'

/** 이 기기에서 난 최근 오류. 복사해서 Claude에게 보내면 원인을 바로 볼 수 있다. */
export function RecentErrors() {
  useSyncExternalStore(errorStore.subscribe, errorStore.get)
  const [, rerender] = useState(0)
  const [copied, setCopied] = useState(false)
  const logs = readErrors()
  return (
    <section className="card space-y-2 p-4">
      <h2 className="font-semibold">최근 오류</h2>
      <p className="text-sm text-zinc-400">앱 버전 {BUILD}</p>
      {logs.length === 0 ? (
        <p className="text-sm text-zinc-400">기록된 오류가 없습니다.</p>
      ) : (
        <>
          <ul className="space-y-1 text-xs text-zinc-400">
            {logs.slice(0, 5).map((l) => (
              <li key={l.at} className="break-all">
                {new Date(l.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · {l.where} · {l.message}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button
              className="btn flex-1"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(formatErrors(logs))
                  setCopied(true)
                } catch {
                  setCopied(false)
                }
              }}
            >
              {copied ? '복사됨' : `오류 ${logs.length}건 복사`}
            </button>
            <button
              className="btn flex-1"
              onClick={() => {
                clearErrors()
                setCopied(false)
                rerender((n) => n + 1)
              }}
            >
              비우기
            </button>
          </div>
        </>
      )}
    </section>
  )
}
