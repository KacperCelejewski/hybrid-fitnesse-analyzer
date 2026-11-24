import { useRef, useState } from 'react'
import './App.css'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { SessionsProvider } from './sessions/SessionsContext'
import AuthPage from './pages/AuthPage'
import Today from './pages/Today'
import Calendar from './pages/Calendar'
import LogWorkout from './pages/LogWorkout'
import Trends from './pages/Trends'
import Profile from './pages/Profile'
import OfflinePlan from './pages/OfflinePlan'
import { Sidebar, TabBar } from './components/Nav'

function AppShell() {
  const { user, logout } = useAuth()
  const [page, setPage] = useState('today')
  const [prefill, setPrefill] = useState(null)
  const [editing, setEditing] = useState(false)
  const [logKey, setLogKey] = useState(0)
  const mainRef = useRef(null)

  function navigate(next) {
    setPage(next)
    window.scrollTo(0, 0)
    mainRef.current?.focus({ preventScroll: true })
  }

  // Opening the log form always starts it fresh, optionally prefilled from a past session.
  function openLog(session, { edit = false } = {}) {
    setPrefill(session)
    setEditing(edit)
    setLogKey((k) => k + 1)
    navigate('log')
  }

  const pages = {
    today: (
      <Today
        onLog={() => openLog(null)}
        onOpenCalendar={() => navigate('calendar')}
        onRepeat={(session) => openLog(session)}
        onEdit={(session) => openLog(session, { edit: true })}
      />
    ),
    calendar: (
      <Calendar
        onRepeat={(session) => openLog(session)}
        onEdit={(session) => openLog(session, { edit: true })}
        onOpenProfile={() => navigate('profile')}
      />
    ),
    log: <LogWorkout key={logKey} prefill={prefill} editing={editing} onOpenToday={() => navigate('today')} onOpenProfile={() => navigate('profile')} />,
    trends: <Trends />,
    profile: <Profile />,
  }

  return (
    <SessionsProvider>
      <div className="app-layout">
        <Sidebar active={page} onNavigate={(id) => (id === 'log' ? openLog(null) : navigate(id))} user={user} onLogout={logout} />
        <main className="main-content" ref={mainRef} tabIndex={-1}>
          {pages[page]}
        </main>
        <TabBar active={page} onNavigate={(id) => (id === 'log' ? openLog(null) : navigate(id))} />
      </div>
    </SessionsProvider>
  )
}

function AuthGate() {
  const { token, isAuthenticated, loading, offline } = useAuth()
  if (loading) {
    return <div className="auth-loading" role="status">Loading…</div>
  }
  if (isAuthenticated && offline) return <OfflinePlan key={token} />
  return isAuthenticated ? <AppShell key={token} /> : <AuthPage />
}

export default function App() {
  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  )
}
