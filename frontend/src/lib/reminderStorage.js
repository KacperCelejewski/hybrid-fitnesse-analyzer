import { DEFAULT_SETTINGS, EMPTY_STATE, parseStored } from './reminders.js'

const PREFIX = 'loadpace.reminders.'

export function loadReminderPrefs(userId) {
  try {
    const raw = localStorage.getItem(PREFIX + userId)
    if (raw) return parseStored(raw)
  } catch {
    // Storage unavailable; defaults apply.
  }
  return { settings: DEFAULT_SETTINGS, state: EMPTY_STATE }
}

export function saveReminderPrefs(userId, prefs) {
  try {
    localStorage.setItem(PREFIX + userId, JSON.stringify(prefs))
  } catch {
    // Preferences simply do not persist.
  }
}

function removeWhere(keep) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX) && !keep(key)) localStorage.removeItem(key)
    }
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

export const clearReminderPrefs = () => removeWhere(() => false)

export const clearReminderPrefsUnlessOwnedBy = (userId) => removeWhere((key) => key === PREFIX + userId)
