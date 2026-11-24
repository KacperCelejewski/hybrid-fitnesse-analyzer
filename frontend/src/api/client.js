// Thin fetch wrapper around the LoadPace backend API.
// The base URL can be overridden at build time via VITE_API_URL.
const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8080'

export const TOKEN_KEY = 'loadpace.token'

class ApiError extends Error {
  constructor(message, status, { network = false } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.network = network
  }
}

// Called when a protected request is rejected with 401 for the session that is still current.
let unauthorizedHandler = null

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function storeToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

/**
 * Perform an API request and return the parsed JSON body.
 * Throws an Error whose message is the backend ProblemDetail "detail"
 * (or a generic fallback) when the response is not successful.
 */
export async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  const authToken = token ?? getStoredToken()
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`
  }

  let response
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0, { network: true })
  }

  const text = await response.text()
  let data = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      // Non-JSON body (e.g. a container error page); keep the raw text for messaging.
      data = { detail: text }
    }
  }

  if (response.status === 401 && authToken && authToken === getStoredToken() && !path.startsWith('/api/auth/')) {
    unauthorizedHandler?.()
  }

  if (!response.ok) {
    const message = data?.detail || data?.message || `Request failed (${response.status})`
    throw new ApiError(message, response.status)
  }

  return data
}
