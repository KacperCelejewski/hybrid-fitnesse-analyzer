import { CalendarDays, ChartNoAxesColumn, House, LogOut, Plus, UserRound } from 'lucide-react'
import Logo from './Logo'

const LINKS = [
  { id: 'today', label: 'Today', Icon: House },
  { id: 'calendar', label: 'Calendar', Icon: CalendarDays },
  { id: 'trends', label: 'Trends', Icon: ChartNoAxesColumn },
  { id: 'profile', label: 'Profile', Icon: UserRound },
]

function initials(user) {
  const source = user?.displayName || user?.email || '?'
  return source.trim().slice(0, 2).toUpperCase()
}

export function Sidebar({ active, onNavigate, user, onLogout }) {
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <Logo />
      </div>
      <button
        type="button"
        className="log-cta"
        aria-current={active === 'log' ? 'page' : undefined}
        onClick={() => onNavigate('log')}
      >
        <Plus size={18} aria-hidden="true" />
        Log workout
      </button>
      <nav aria-label="Main">
        <ul className="nav-links">
          {LINKS.map(({ id, label, Icon }) => (
            <li key={id}>
              <button
                type="button"
                className="nav-item"
                aria-current={active === id ? 'page' : undefined}
                onClick={() => onNavigate(id)}
              >
                <Icon size={18} aria-hidden="true" />
                {label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="sidebar-footer">
        <div className="user-avatar" aria-hidden="true">{initials(user)}</div>
        <div className="user-info">
          <div className="user-name">{user?.displayName || 'Athlete'}</div>
          <div className="user-email" title={user?.email}>{user?.email}</div>
        </div>
        <button type="button" className="icon-btn" onClick={onLogout} aria-label="Sign out">
          <LogOut size={18} aria-hidden="true" />
        </button>
      </div>
    </aside>
  )
}

export function TabBar({ active, onNavigate }) {
  const left = LINKS.slice(0, 2)
  const right = LINKS.slice(2)
  const tab = ({ id, label, Icon }) => (
    <li key={id}>
      <button
        type="button"
        className="tab-item"
        aria-current={active === id ? 'page' : undefined}
        onClick={() => onNavigate(id)}
      >
        <Icon size={22} aria-hidden="true" />
        <span>{label}</span>
      </button>
    </li>
  )
  return (
    <nav className="tabbar" aria-label="Main">
      <ul>
        {left.map(tab)}
        <li>
          <button
            type="button"
            className="tab-item tab-log"
            aria-current={active === 'log' ? 'page' : undefined}
            onClick={() => onNavigate('log')}
          >
            <span className="tab-log-icon"><Plus size={22} aria-hidden="true" /></span>
            <span>Log</span>
          </button>
        </li>
        {right.map(tab)}
      </ul>
    </nav>
  )
}
