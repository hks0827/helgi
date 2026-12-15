import { useEffect, useRef, useState } from 'react'
import { downloadBackup, importBackup, mergeBackup } from '../lib/backup.ts'
import { describePlan } from '../lib/format.ts'
import { isPersisted, requestPersistentStorage } from '../lib/storage.ts'
import { SyncSection } from '../components/SyncSection.tsx'
import { RecentErrors } from '../components/RecentErrors.tsx'

export function Settings() {
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const mergeRef = useRef<HTMLInputElement>(null)
  const [pasted, setPasted] = useState('')
  const [pasteMsg, setPasteMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pasting, setPasting] = useState(false)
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
      <RecentErrors />

      <section className="space-y-2 rounded-xl bg-slate-900 p-4">
        <h2 className="font-semibold">JSON 붙여넣기로 가져오기</h2>
        <p className="text-sm text-slate-400">
          복사한 백업 JSON이나 기록 초안을 붙여넣으면 기존 데이터를 유지한 채 합칩니다. 없는 헬스장과 기구는 새로 만들고, 같은 내용을 두 번 넣어도 중복되지 않습니다.
        </p>
        <textarea
          value={pasted}
          onChange={(e) => {
            setPasted(e.target.value)
            setPasteMsg(null)
          }}
          placeholder='{"app":"helgi","version":1,"data":{...}}'
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className="h-40 w-full rounded-lg bg-slate-800 p-2 font-mono text-xs"
        />
        <div className="flex gap-2">
          <button
            className="h-11 flex-1 rounded-lg bg-slate-800"
            onClick={async () => {
              try {
                setPasted(await navigator.clipboard.readText())
                setPasteMsg(null)
              } catch {
                setPasteMsg({ ok: false, text: '클립보드를 읽을 수 없습니다. 입력란을 길게 눌러 직접 붙여넣으세요.' })
              }
            }}
          >
            클립보드에서 붙여넣기
          </button>
          <button
            className="h-11 flex-1 rounded-lg bg-emerald-500 font-semibold text-slate-950 disabled:opacity-40"
            disabled={!pasted.trim() || pasting}
            onClick={async () => {
              setPasting(true)
              try {
                setPasteMsg({ ok: true, text: describePlan(await mergeBackup(pasted)) })
                setPasted('')
              } catch (err) {
                setPasteMsg({ ok: false, text: (err as Error).message })
              } finally {
                setPasting(false)
              }
            }}
          >
            가져오기
          </button>
        </div>
        {pasteMsg && (
          <p className={`whitespace-pre-wrap text-sm ${pasteMsg.ok ? 'text-emerald-400' : 'text-red-400'}`}>
            {pasteMsg.text}
          </p>
        )}
      </section>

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
