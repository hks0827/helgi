import { useState, useSyncExternalStore } from 'react'
import { errorStore, formatErrors } from '../lib/errors.ts'

/** 잡히지 않은 오류를 화면 위에 알린다. 복사해서 그대로 Claude에게 보내면 된다. */
export function ErrorToast() {
  const err = useSyncExternalStore(errorStore.subscribe, errorStore.get)
  const [copied, setCopied] = useState(false)
  if (!err) return null
  return (
    <div role="alert" className="fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-50 space-y-2 rounded-xl bg-rose-950 p-3 text-sm shadow-lg ring-1 ring-rose-800">
      <p className="font-semibold text-rose-200">문제가 생겼습니다. 기록은 그대로 저장되어 있습니다.</p>
      <p className="text-xs break-all text-rose-300">{err.message}</p>
      <div className="flex gap-2">
        <button
          className="h-9 flex-1 rounded-lg bg-rose-900"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(formatErrors([err]))
              setCopied(true)
            } catch {
              setCopied(false)
            }
          }}
        >
          {copied ? '복사됨' : '오류 내용 복사'}
        </button>
        <button
          className="h-9 flex-1 rounded-lg bg-rose-900"
          onClick={() => {
            setCopied(false)
            errorStore.dismiss()
          }}
        >
          닫기
        </button>
      </div>
    </div>
  )
}
