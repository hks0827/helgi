import { useEffect, useRef, useState } from 'react'
import { downloadBackup, importBackup, mergeBackup } from '../lib/backup.ts'
import { describePlan } from '../lib/format.ts'
import { isPersisted, requestPersistentStorage } from '../lib/storage.ts'
import { SyncSection } from '../components/SyncSection.tsx'

export function Settings() {
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const mergeRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    void isPersisted().then(setPersisted)
  }, [])

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">설정</h1>

      <section className="space-y-2 rounded-xl bg-slate-900 p-4">
        <h2 className="font-semibold">데이터 보존</h2>
        <p className="text-sm text-slate-400">
          기록은 이 기기의 브라우저 저장소에 저장됩니다. 클라우드 동기화를 켜지 않았다면 가끔 백업 파일을 내려받아 두세요.
        </p>
        <p className="text-sm">
          영구 저장: {persisted === null ? '확인 불가' : persisted ? '허용됨' : '허용 안 됨'}
          {persisted === false && (
            <button className="ml-2 underline" onClick={async () => setPersisted(await requestPersistentStorage())}>
              요청
            </button>
          )}
        </p>
      </section>

      <SyncSection />

      <section className="space-y-2 rounded-xl bg-slate-900 p-4">
        <h2 className="font-semibold">백업</h2>
        <button className="h-11 w-full rounded-lg bg-slate-800" onClick={() => downloadBackup()}>
          JSON으로 내보내기
        </button>
        <button className="h-11 w-full rounded-lg bg-slate-800" onClick={() => mergeRef.current?.click()}>
          JSON 합쳐서 가져오기(기존 데이터 유지)
        </button>
        <input
          ref={mergeRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            try {
              window.alert(describePlan(await mergeBackup(await file.text())))
            } catch (err) {
              window.alert((err as Error).message)
            }
          }}
        />
        <button className="h-11 w-full rounded-lg bg-slate-800" onClick={() => fileRef.current?.click()}>
          JSON 가져오기(현재 데이터를 덮어씀)
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file || !window.confirm('현재 데이터를 모두 지우고 백업으로 바꿀까요?')) return
            try {
              await importBackup(await file.text())
              window.alert('가져왔습니다.')
            } catch (err) {
              window.alert((err as Error).message)
            }
          }}
        />
      </section>
    </div>
  )
}
