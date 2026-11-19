import { idbStorage } from './idbStorage'
import * as snapshot from './planSnapshot'

const supported = typeof indexedDB !== 'undefined' && Boolean(globalThis.crypto?.subtle)

async function safely(action, fallback) {
  if (!supported) return fallback
  try {
    return await action()
  } catch {
    return fallback
  }
}

export const savePlanOffline = (userId, plan) =>
  safely(() => snapshot.saveSnapshot(idbStorage, globalThis.crypto, userId, plan), false)

export const loadPlanOffline = (userId) =>
  safely(() => snapshot.loadSnapshot(idbStorage, globalThis.crypto, userId), null)

export const loadLastPlanOffline = () =>
  safely(() => snapshot.loadSnapshotOfLastUser(idbStorage, globalThis.crypto), null)

export const clearPlanOffline = () => safely(() => snapshot.clearSnapshot(idbStorage), undefined)

export const clearPlanOfflineUnlessOwnedBy = (userId) =>
  safely(() => snapshot.clearSnapshotUnlessOwnedBy(idbStorage, userId), undefined)
