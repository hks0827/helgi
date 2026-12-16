import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

/**
 * 화면 하단에서 올라오는 시트.
 *
 * 열릴 때 같은 화면의 기록을 하나 쌓아서, 휴대폰의 뒤로 가기가 화면을 떠나는 대신 시트를 닫게 한다.
 * 닫기 버튼이나 바깥을 눌러 닫으면 쌓아 둔 기록을 되돌린다.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const key = useId()
  const location = useLocation()
  const navigate = useNavigate()
  const pushed = useRef(false)
  const downOnBackdrop = useRef(false)
  const onTop = (location.state as { sheet?: string } | null)?.sheet === key

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  useEffect(() => {
    // 뒤로 가기로 쌓아 둔 기록이 빠졌다: 시트를 닫는다.
    // onTop이 바뀔 때만 본다. 열리는 렌더에서는 onTop이 그대로라 쌓기 전 위치를 보고 바로 닫지 않는다.
    if (open && pushed.current && !onTop) {
      pushed.current = false
      onClose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onTop])

  // 그리기 전에 쌓는다. 시트가 보인 직후 바로 뒤로 가도 쌓기 전 화면을 떠나지 않게.
  useLayoutEffect(() => {
    if (open && !pushed.current) {
      pushed.current = true
      navigate(location, { state: { ...((location.state as object | null) ?? {}), sheet: key } })
    } else if (!open && pushed.current) {
      // 화면 코드가 시트를 닫았다(항목 선택 등). 쌓아 둔 기록이 아직 맨 위면 되돌린다.
      pushed.current = false
      if (onTop) navigate(-1)
    }
    // location과 navigate는 열고 닫을 때의 값만 쓴다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60"
      // 바깥을 눌러 닫기는 누르기 시작한 곳도 바깥일 때만. 키보드가 내려가며 화면이 움직이면
      // 버튼을 누른 손가락이 바깥에서 떨어져 시트가 그냥 닫히는(등록이 안 된 것처럼 보이는) 일을 막는다.
      onPointerDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && downOnBackdrop.current) onClose()
        downOnBackdrop.current = false
      }}
    >
      <div className="mx-auto max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-zinc-900 p-4 pt-2 pb-8">
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-zinc-700" />
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="px-2 py-1 font-semibold text-emerald-400" onClick={onClose}>
            닫기
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
