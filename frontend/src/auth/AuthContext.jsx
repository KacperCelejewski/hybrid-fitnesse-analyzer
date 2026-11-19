import { createContext, useContext, useEffect, useState } from 'react'
import { apiRequest, getStoredToken, setUnauthorizedHandler, storeToken } from '../api/client'
import { clearPlanOffline, clearPlanOfflineUnlessOwnedBy } from '../offline/offlineStore'
import { clearReminderPrefs, clearReminderPrefsUnlessOwnedBy } from '../lib/reminderStorage'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getStoredToken())
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(getStoredToken()))
  // True when a stored token exists but the server could not be reached to confirm it.
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)

  function endSession() {
    storeToken(null)
    setToken(null)
    setUser(null)
    setOffline(false)
    clearPlanOffline()
    clearReminderPrefs()
  }

  useEffect(() => {
    setUnauthorizedHandler(endSession)
    return () => setUnauthorizedHandler(null)
  }, [])

  // On first load with a stored token, resolve the current user. A 401 drops the
  // session and the offline copy; any other failure keeps the token and goes offline.
  // When there is no token, loading already starts as false (see useState above).
  useEffect(() => {
    if (!token) {
      return
    }
    let active = true
    apiRequest('/api/auth/me', { token })
      .then((me) => {
        if (!active) return
        setUser(me)
        setOffline(false)
        clearPlanOfflineUnlessOwnedBy(me.id)
        clearReminderPrefsUnlessOwnedBy(me.id)
      })
      .catch((error) => {
        if (!active) return
        if (error.status === 401) {
          endSession()
        } else {
          setOffline(true)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token, attempt])

  async function login(email, password) {
    const res = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    await clearPlanOfflineUnlessOwnedBy(res.user.id)
    clearReminderPrefsUnlessOwnedBy(res.user.id)
    storeToken(res.token)
    setToken(res.token)
    setUser(res.user)
    setOffline(false)
    return res.user
  }

  async function register(email, password, displayName) {
    const res = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: { email, password, displayName },
    })
    await clearPlanOfflineUnlessOwnedBy(res.user.id)
    clearReminderPrefsUnlessOwnedBy(res.user.id)
    storeToken(res.token)
    setToken(res.token)
    setUser(res.user)
    setOffline(false)
    return res.user
  }

  function retry() {
    setLoading(true)
    setAttempt((n) => n + 1)
  }

  const value = {
    token, user, loading, offline, isAuthenticated: Boolean(token), login, register, logout: endSession, retry,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// Co-located with the provider by design; Fast Refresh granularity is not a concern here.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
