import { useSessions } from '../sessions/SessionsContext'

// Wait for session history before showing an empty state.
export default function SessionsGate({ children }) {
  const { sessions, loading, error, refresh } = useSessions()

  if (error) {
    return (
      <div className="state-note error" role="alert">
        <span>{error}</span>
        <button type="button" className="btn-secondary" onClick={refresh}>Try again</button>
      </div>
    )
  }
  if (loading && sessions.length === 0) {
    return <p className="state-note" role="status">Loading your sessions…</p>
  }
  return children
}
