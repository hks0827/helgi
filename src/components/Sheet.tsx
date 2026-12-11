import { useEffect, type ReactNode } from 'react'

/** 화면 하단에서 올라오는 시트 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60" onClick={onClose}>
      <div
        className="max-h-[90vh] overflow-y-auto rounded-t-2xl bg-slate-900 p-4 pb-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="px-2 py-1 text-slate-400" onClick={onClose}>
            닫기
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
