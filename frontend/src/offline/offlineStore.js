import { useSyncExternalStore } from 'react'
import { getStoredToken } from '../api/client'
import { idbStorage } from './idbStorage'
import * as snapshot from './planSnapshot'

const CONSENT_KEY = 'loadpace.offline-plan'
export const getPlanOfflineConsent = () => localStorage.getItem(CONSENT_KEY)

function subscribe(notify) {
  function onStorage(event) {
    if (event.key === CONSENT_KEY || event.key === null) notify()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener(CONSENT_KEY, notify)
  window.addEventListener('pageshow', notify)
  document.addEventListener('visibilitychange', notify)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(CONSENT_KEY, notify)
    window.removeEventListener('pageshow', notify)
    document.removeEventListener('visibilitychange', notify)
  }
}

export function usePlanOfflineConsent() {
  return useSyncExternalStore(subscribe, getPlanOfflineConsent)
}

function setConsent(value) {
  if (value) localStorage.setItem(CONSENT_KEY, value)
  else localStorage.removeItem(CONSENT_KEY)
  window.dispatchEvent(new Event(CONSENT_KEY))
}

async function safely(action, fallback) {
  try {
    return await action()
  } catch {
    return fallback
  }
}

async function binding(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
}

function allowed(token, consent) {
  return Boolean(token) && token === getStoredToken() && consent === getPlanOfflineConsent()
}

async function consentFor(token, consent) {
  if (!consent || !allowed(token, consent)) return null
  const [savedBinding, id] = consent.split(':')
  return savedBinding === await binding(token) && allowed(token, consent) ? id : null
}

export function savePlanOffline(token, userId, plan, { enable = false, consent = getPlanOfflineConsent() } = {}) {
  return safely(async () => {
    if (!allowed(token, consent)) return false
    if (enable) {
      const sessionBinding = await binding(token)
      if (!allowed(token, consent)) return false
      consent = `${sessionBinding}:${crypto.randomUUID()}`
      setConsent(consent)
    }
    const id = await consentFor(token, consent)
    if (!id) return false
    const saved = await safely(() => snapshot.saveSnapshot({
      put: (record) => idbStorage.put(record, () => allowed(token, consent)),
    }, crypto, userId, id, plan), false)
    if (enable && !saved) await clearPlanOffline(token, consent)
    return saved && allowed(token, consent)
  }, false)
}

export function loadPlanOffline(token, userId, consent = getPlanOfflineConsent()) {
  return safely(async () => {
    const id = await consentFor(token, consent)
    if (!id) return null
    const copy = await snapshot.loadSnapshot(idbStorage, crypto, id, userId)
    return allowed(token, consent) ? copy : null
  }, null)
}

export function purgeUnconsentedPlan() {
  return safely(() => snapshot.clearSnapshot({
    clear: () => idbStorage.clear((record) => {
      const consent = getPlanOfflineConsent()
      return Boolean(consent) && consent.split(':')[1] === record.consentId
    }),
  }).then(() => true), false)
}

export function clearPlanOffline(token, consent = getPlanOfflineConsent()) {
  if (token !== getStoredToken() || consent !== getPlanOfflineConsent()) return Promise.resolve(false)
  setConsent(null)
  return purgeUnconsentedPlan()
}
