import { HashRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { ErrorToast } from './components/ErrorToast.tsx'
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

function Nav() {
  const cls = ({ isActive }: { isActive: boolean }) =>
    `flex-1 py-3 text-center text-sm ${isActive ? 'text-emerald-400' : 'text-slate-400'}`
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-800 bg-[#0b0f14] pb-[env(safe-area-inset-bottom)]">
      <NavLink to="/" end className={cls}>
        홈
      </NavLink>
      <NavLink to="/history" className={cls}>
        기록
      </NavLink>
      <NavLink to="/weekly" className={cls}>
        점검
      </NavLink>
      <NavLink to="/gyms" className={cls}>
        헬스장
      </NavLink>
      <NavLink to="/settings" className={cls}>
        설정
      </NavLink>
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
      <main className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-24">
        <Screens />
      </main>
      <ErrorToast />
      <Nav />
    </HashRouter>
  )
}
