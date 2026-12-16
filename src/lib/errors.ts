/**
 * 앱 오류 기록과 자동 복구.
 *
 * - 잡히지 않은 오류(버튼 처리 중 실패 등)는 이 기기에 최근 30개까지 남기고 화면 위에 알린다.
 *   설정 > 최근 오류에서 복사해 Claude에게 보낼 수 있다.
 * - 새 버전 배포 직후 옛 화면이 사라진 파일을 부르거나(동적 import 실패), 새 버전이 DB를 올리면서
 *   옛 화면의 DB 연결이 닫히는 경우는 오류가 아니라 "옛 화면" 문제라서, 기록하지 않고 한 번 새로 고친다.
 */

export interface ErrorLog {
  at: number
  where: string
  message: string
  stack?: string
  path: string
  build: string
}

const KEY = 'helgi.errors'
const MAX = 30
export const BUILD: string = (import.meta.env?.VITE_BUILD as string | undefined)?.slice(0, 7) || 'dev'

let latest: ErrorLog | null = null
const listeners = new Set<() => void>()

export const errorStore = {
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  /** 화면 위 알림에 띄울 가장 최근 오류(닫으면 null) */
  get: () => latest,
  dismiss() {
    latest = null
    listeners.forEach((fn) => fn())
  },
}

export function readErrors(): ErrorLog[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as ErrorLog[]
  } catch {
    return []
  }
}

export function clearErrors(): void {
  localStorage.removeItem(KEY)
  errorStore.dismiss()
}

function messageOf(err: unknown): { message: string; stack?: string } {
  if (err instanceof Error) return { message: `${err.name}: ${err.message}`, stack: err.stack?.slice(0, 800) }
  return { message: String(err) }
}

export function recordError(where: string, err: unknown): ErrorLog {
  const { message, stack } = messageOf(err)
  const log: ErrorLog = { at: Date.now(), where, message, stack, path: location.hash || '/', build: BUILD }
  try {
    localStorage.setItem(KEY, JSON.stringify([log, ...readErrors()].slice(0, MAX)))
  } catch {
    // 저장 공간이 없어도 알림은 띄운다.
  }
  latest = log
  listeners.forEach((fn) => fn())
  return log
}

export function formatErrors(logs: ErrorLog[]): string {
  return logs
    .map((l) => `[${new Date(l.at).toLocaleString('ko-KR')}] ${l.where} @ ${l.path} (build ${l.build})\n${l.message}${l.stack ? `\n${l.stack}` : ''}`)
    .join('\n\n')
}

/** 새 버전 배포로 옛 화면이 깨지는 오류. 새로 고치면 사라진다. */
export function isStaleAppError(err: unknown): boolean {
  const { message } = messageOf(err)
  return /dynamically imported module|Importing a module script failed|Failed to fetch dynamically|ChunkLoadError|DatabaseClosedError|VersionChangeError/i.test(message)
}

const RELOAD_KEY = 'helgi.reloadAt'

/** 한 번만 새로 고친다. 30초 안에 또 부르면 무한 새로 고침을 막기 위해 오류로 남긴다. */
export function reloadOnce(reason: string, err?: unknown): void {
  const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0)
  if (Date.now() - last < 30_000) {
    recordError(`새로 고침 반복(${reason})`, err ?? reason)
    return
  }
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  location.reload()
}

function handle(where: string, err: unknown) {
  if (isStaleAppError(err)) reloadOnce(where, err)
  else recordError(where, err)
}

let installed = false
export function installErrorHandlers(): void {
  if (installed) return
  installed = true
  window.addEventListener('error', (e) => {
    // 이미지 등 리소스 로드 실패는 e.error가 없다. 화면 동작 오류만 남긴다.
    if (e.error) handle('오류', e.error)
  })
  window.addEventListener('unhandledrejection', (e) => handle('처리 실패', e.reason))
}

/**
 * 새 서비스 워커가 페이지를 넘겨받으면(새 버전 배포) 옛 코드로 계속 돌지 않게 새로 고친다.
 * 기록은 누를 때마다 저장되므로 새로 고쳐도 잃는 것은 아직 확정하지 않은 입력값뿐이다.
 * 그래서 화면을 보고 있는 중이면 다음에 앱으로 돌아올 때 새로 고친다.
 */
export function reloadOnNewVersion(): void {
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return
  const loadedAt = Date.now()
  let pending = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (document.visibilityState === 'hidden' || Date.now() - loadedAt < 10_000) reloadOnce('새 버전')
    else pending = true
  })
  document.addEventListener('visibilitychange', () => {
    if (pending && document.visibilityState === 'visible') reloadOnce('새 버전')
  })
}

/**
 * 기기 저장소 작업이 끝나지 않을 때(일부 폰에서 앱을 다시 열었을 때 IndexedDB가 멈추는 경우) 버튼이
 * "저장 중"이나 흐린 상태로 영원히 남지 않게, 정해진 시간이 지나면 오류로 끝낸다.
 */
export function withTimeout<T>(p: Promise<T>, what: string, ms = 8000): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    t = setTimeout(() => reject(new Error(`${what}이 ${ms / 1000}초 안에 끝나지 않았습니다. 앱을 완전히 닫았다가 다시 열어 주세요.`)), ms)
  })
  return Promise.race([p, timeout]).finally(() => clearTimeout(t))
}
