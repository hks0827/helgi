import { useRef, type MouseEvent } from 'react'
import { HashRouter, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { ErrorToast } from './components/ErrorToast.tsx'
import { Icon } from './components/ui.tsx'
import { Home } from './pages/Home.tsx'
import { Gyms } from './pages/Gyms.tsx'
import { GymDetail } from './pages/GymDetail.tsx'
import { SessionPage } from './pages/SessionPage.tsx'
import { Summary } from './pages/Summary.tsx'
import { History } from './pages/History.tsx'
import { ExerciseHistory } from './pages/ExerciseHistory.tsx'
import { Settings } from './pages/Settings.tsx'
import { Weekly } from './pages/Weekly.tsx'
import { Body } from './pages/Body.tsx'

const TABS = [
  { to: '/', label: '홈', icon: 'home' },
  { to: '/history', label: '기록', icon: 'history' },
  { to: '/weekly', label: '점검', icon: 'chart' },
  { to: '/gyms', label: '헬스장', icon: 'gym' },
  { to: '/settings', label: '설정', icon: 'settings' },
] as const

/** 이 탭에서 앱이 쌓은 기록 중 지금 몇 번째인가. 앱 밖에서 생긴 기록은 0으로 본다. */
function historyIndex(): number {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx
  return typeof idx === 'number' && idx > 0 ? idx : 0
}

/**
 * 아래 탭 이동은 기록을 쌓지 않는다.
 *
 * 기록은 항상 [홈, 탭, 그 탭에서 들어간 화면...] 모양을 유지한다.
 * 탭을 누르면 쌓인 하위 화면을 걷어 내고 탭 자리를 바꾼다. 그래서 뒤로 가기는
 * 하위 화면 -> 탭 첫 화면 -> 홈 -> 앱 나가기 순서로 한 단계씩 간다.
 */
function useTabNavigate() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const pending = useRef<string | null>(null)

  return (to: string) => {
    // 되돌아가는 중에 다시 누르면 도착할 탭만 바꾼다.
    if (pending.current) {
      pending.current = to
      return
    }
    const idx = historyIndex()
    if (to !== '/' && idx === 0) {
      // 홈(맨 아래)에서 탭으로: 한 칸 쌓는다. 앱을 탭 화면으로 열었다면 맨 아래를 홈으로 바꿔 둔다.
      if (pathname !== '/') navigate('/', { replace: true })
      navigate(to)
      return
    }
    const back = to === '/' ? idx : idx - 1
    if (back <= 0) {
      if (pathname !== to) navigate(to, { replace: true })
      return
    }
    pending.current = to
    const onPop = () => {
      window.removeEventListener('popstate', onPop)
      const target = pending.current!
      pending.current = null
      navigate(target, { replace: true })
    }
    window.addEventListener('popstate', onPop)
    window.history.go(-back)
  }
}

function Nav() {
  const goTab = useTabNavigate()
  const cls = ({ isActive }: { isActive: boolean }) =>
    `flex flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-medium ${isActive ? 'text-emerald-400' : 'text-zinc-500'}`
  const onClick = (to: string) => (e: MouseEvent) => {
    e.preventDefault()
    goTab(to)
  }
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-800/80 bg-black/90 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto flex max-w-md">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={cls} onClick={onClick(t.to)}>
            <Icon name={t.icon} className="h-6 w-6" />
            {t.label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

function Screens() {
  const { pathname } = useLocation()
  return (
    // 다른 화면으로 이동하면 복구 화면을 거둔다.
    <ErrorBoundary key={pathname}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/gyms" element={<Gyms />} />
        <Route path="/gyms/:id" element={<GymDetail />} />
        <Route path="/session/:id" element={<SessionPage />} />
        <Route path="/session/:id/summary" element={<Summary />} />
        <Route path="/history" element={<History />} />
        <Route path="/exercise/:id" element={<ExerciseHistory />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/weekly" element={<Weekly />} />
        <Route path="/body" element={<Body />} />
      </Routes>
    </ErrorBoundary>
  )
}

export default function App() {
  return (
    <HashRouter>
      <main className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28">
        <Screens />
      </main>
      <ErrorToast />
      <Nav />
    </HashRouter>
  )
}
