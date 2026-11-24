import { shiftCalendarDay } from './planDates.js'

export const DEFAULT_SETTINGS = { enabled: true, hour: 8 }
export const SNOOZE_MS = 60 * 60 * 1000
const MAX_DISMISSED = 60
const RPE_WINDOW_DAYS = 14

// Calendar day and hour of an instant as seen in an IANA zone.
export function zonedNow(timeZone, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const part = (type) => parts.find((item) => item.type === type).value
  return { date: `${part('year')}-${part('month')}-${part('day')}`, hour: Number(part('hour')) }
}

function validZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone })
    return timeZone
  } catch {
    return undefined
  }
}

function describeSession(session) {
  const parts = [session.title || session.type, `${session.durationMin} min`]
  if (session.targetRpe) parts.push(`target RPE ${session.targetRpe}`)
  return parts.join(' · ')
}

function planReminders(plan, today, hour, settings, loggedToday) {
  if (!plan || !Array.isArray(plan.days) || plan.days.length === 0) return []
  const days = [...plan.days].sort((a, b) => a.date.localeCompare(b.date))
  if (today > days.at(-1).date) return []
  if (today < days[0].date) {
    const next = days.find((day) => day.session)
    if (!next) return []
    return [{ id: `upcoming:${next.date}`, kind: 'upcoming', date: next.date, title: 'Next planned workout', detail: describeSession(next.session) }]
  }
  if (hour < settings.hour) return []
  const day = days.find((item) => item.date === today)
  if (!day) return []
  if (!day.session) {
    return [{ id: `rest:${today}`, kind: 'rest', date: today, title: 'Rest day', detail: 'Your plan has no workout today.' }]
  }
  if (loggedToday === true) return []
  return [{
    id: `training:${today}`,
    kind: 'training',
    date: today,
    title: 'Workout planned today',
    detail: describeSession(day.session) + (loggedToday === false ? ' · Nothing logged yet' : ''),
  }]
}

function rpeReminders(sessions, today, hour, settings) {
  if (!sessions || hour < settings.hour) return []
  const since = shiftCalendarDay(today, -(RPE_WINDOW_DAYS - 1))
  const missing = sessions
    .filter((s) => s.source === 'GARMIN_CONNECT' && !Number.isFinite(s.srpeAu) && s.date >= since && s.date <= today)
    .map((s) => s.id)
    .sort((a, b) => a - b)
  if (missing.length === 0) return []
  return [{
    id: `rpe:${missing.join(',')}`,
    kind: 'rpe',
    title: 'Add RPE to imported sessions',
    detail: `${missing.length} Garmin ${missing.length === 1 ? 'session is' : 'sessions are'} missing an effort rating.`,
  }]
}

// plan: current plan or null; sessions: logged sessions or null when unknown.
export function buildReminders({ plan, sessions, settings = DEFAULT_SETTINGS, now = new Date() }) {
  if (!settings.enabled) return []
  const zone = validZone(plan?.timeZone)
  const { date: today, hour } = zonedNow(zone, now)
  const loggedToday = sessions ? sessions.some((s) => s.date === today) : null
  const all = [...planReminders(plan, today, hour, settings, loggedToday), ...rpeReminders(sessions, today, hour, settings)]
  const seen = new Set()
  return all.filter((item) => !seen.has(item.id) && seen.add(item.id))
}

export const EMPTY_STATE = { dismissed: [], snoozed: {} }

export function visibleReminders(reminders, state, nowMs = Date.now()) {
  return reminders.filter((item) => !state.dismissed.includes(item.id) && !(state.snoozed[item.id] > nowMs))
}

export function dismissReminder(state, id) {
  const snoozed = { ...state.snoozed }
  delete snoozed[id]
  const dismissed = [...state.dismissed.filter((item) => item !== id), id].slice(-MAX_DISMISSED)
  return { dismissed, snoozed }
}

export function snoozeReminder(state, id, nowMs = Date.now()) {
  return { ...state, snoozed: { ...state.snoozed, [id]: nowMs + SNOOZE_MS } }
}

export function pruneSnoozed(state, nowMs = Date.now()) {
  const entries = Object.entries(state.snoozed).filter(([, until]) => until > nowMs)
  return entries.length === Object.keys(state.snoozed).length ? state : { ...state, snoozed: Object.fromEntries(entries) }
}

export function parseStored(raw) {
  try {
    const data = JSON.parse(raw)
    const hour = Number.isInteger(data?.settings?.hour) && data.settings.hour >= 0 && data.settings.hour <= 23
      ? data.settings.hour : DEFAULT_SETTINGS.hour
    const snoozed = {}
    for (const [id, until] of Object.entries(data?.state?.snoozed ?? {})) {
      if (Number.isFinite(until)) snoozed[id] = until
    }
    return {
      settings: { enabled: data?.settings?.enabled !== false, hour },
      state: {
        dismissed: Array.isArray(data?.state?.dismissed) ? data.state.dismissed.filter((id) => typeof id === 'string') : [],
        snoozed,
      },
    }
  } catch {
    return { settings: DEFAULT_SETTINGS, state: EMPTY_STATE }
  }
}
