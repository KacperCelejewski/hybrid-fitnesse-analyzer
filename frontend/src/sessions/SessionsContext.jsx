import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { createSession as apiCreate, deleteSession as apiDelete, listSessions, updateSession as apiUpdate } from '../api/sessions'
import { useAuth } from '../auth/AuthContext'

const SessionsContext = createContext(null)

export function SessionsProvider({ children }) {
  const { isAuthenticated } = useAuth()
  const [sessions, setSessions] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setSessions(await listSessions())
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    async function sync() {
      if (!isAuthenticated) {
        if (active) setSessions([])
        return
      }
      setLoading(true)
      setError(null)
      try {
        const data = await listSessions()
        if (active) setSessions(data)
      } catch (err) {
        if (active) setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    sync()
    return () => {
      active = false
    }
  }, [isAuthenticated])

  // Quiet refresh for background imports: keeps the current list and ignores failures.
  const reload = useCallback(async () => {
    try {
      setSessions(await listSessions())
    } catch {
      // The visible list stays as it was.
    }
  }, [])

  // Create a session and prepend it to the local list so the UI updates at once.
  const addSession = useCallback(async (payload) => {
    const created = await apiCreate(payload)
    setSessions((prev) => [created, ...prev])
    return created
  }, [])

  const updateSession = useCallback(async (id, payload) => {
    const updated = await apiUpdate(id, payload)
    setSessions((prev) => prev
      .map((session) => session.id === id ? updated : session)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id))
    return updated
  }, [])

  const removeSession = useCallback(async (id) => {
    await apiDelete(id)
    setSessions((prev) => prev.filter((s) => s.id !== id))
  }, [])

  const value = { sessions, loading, error, refresh, reload, addSession, updateSession, removeSession }
  return <SessionsContext.Provider value={value}>{children}</SessionsContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSessions() {
  const ctx = useContext(SessionsContext)
  if (!ctx) {
    throw new Error('useSessions must be used within a SessionsProvider')
  }
  return ctx
}
