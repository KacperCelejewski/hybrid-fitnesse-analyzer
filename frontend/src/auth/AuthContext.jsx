import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { apiRequest, getStoredToken, setUnauthorizedHandler, storeToken, TOKEN_KEY } from '../api/client'
import { clearPlanOffline, purgeUnconsentedPlan } from '../offline/offlineStore'
import { clearReminderPrefs, clearReminderPrefsUnlessOwnedBy } from '../lib/reminderStorage'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getStoredToken())
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(getStoredToken()))
  // True when a stored token exists but the server could not be reached to confirm it.
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const endSession = useCallback(() => {
    if (token !== getStoredToken()) return
    clearPlanOffline(token)
    storeToken(null)
    setToken(null)
    setUser(null)
    setLoading(false)
    setOffline(false)
    clearReminderPrefs()
  }, [token])

  useEffect(() => {
    setUnauthorizedHandler(endSession)
    return () => setUnauthorizedHandler(null)
  }, [endSession])

  useEffect(() => { purgeUnconsentedPlan() }, [])

  useEffect(() => {
    function syncSession() {
      const current = getStoredToken()
      if (current === token) return
      setToken(current)
      setUser(null)
      setOffline(false)
      setLoading(Boolean(current))
    }
    function onStorage(event) {
      if (event.key === TOKEN_KEY || event.key === null) syncSession()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', syncSession)
    document.addEventListener('visibilitychange', syncSession)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', syncSession)
      document.removeEventListener('visibilitychange', syncSession)
    }
  }, [token])

  // A stale response from a previous tab's session must not change the current one.
  useEffect(() => {
    if (!token) {
      return
    }
    let active = true
    apiRequest('/api/auth/me', { token })
      .then((me) => {
        if (!active || token !== getStoredToken()) return
        setUser(me)
        setOffline(false)
        clearReminderPrefsUnlessOwnedBy(me.id)
      })
      .catch((error) => {
        if (!active || token !== getStoredToken()) return
        if (error.status === 401 || error.status === 403) {
          endSession()
        } else {
          setOffline(true)
        }
      })
      .finally(() => {
        if (active && token === getStoredToken()) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token, attempt, endSession])

  async function login(email, password) {
    const res = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    clearPlanOffline(getStoredToken())
    clearReminderPrefsUnlessOwnedBy(res.user.id)
    storeToken(res.token)
    setToken(res.token)
    setUser(res.user)
    setLoading(false)
    setOffline(false)
    return res.user
  }

  async function register(email, password, displayName) {
    const res = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: { email, password, displayName },
    })
    clearPlanOffline(getStoredToken())
    clearReminderPrefsUnlessOwnedBy(res.user.id)
    storeToken(res.token)
    setToken(res.token)
    setUser(res.user)
    setLoading(false)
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
