import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { db } from './db.ts'
import { requestPersistentStorage } from './lib/storage.ts'
import { startSync } from './lib/sync.ts'

void requestPersistentStorage()

const root = createRoot(document.getElementById('root')!)

/**
 * 로컬 DB를 먼저 연다. 업그레이드 실패 등으로 열리지 않으면 빈 화면 대신 오류를 보여 준다.
 * 빈 화면은 "기록이 사라졌다"로 보여 사이트 데이터 삭제 같은 되돌릴 수 없는 조치를 부르기 쉽다.
 */
db.open().then(
  () => {
    startSync()
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  },
  (err: Error) => {
    root.render(
      <main className="mx-auto max-w-md space-y-3 p-6 text-sm">
        <h1 className="text-lg font-semibold text-rose-400">기록 저장소를 열지 못했습니다</h1>
        <p>기기에 저장된 기록은 그대로 남아 있을 수 있습니다. 사이트 데이터 삭제나 앱 재설치는 하지 마세요.</p>
        <p className="text-slate-400">
          {err.name}: {err.message}
        </p>
      </main>,
    )
  },
)
