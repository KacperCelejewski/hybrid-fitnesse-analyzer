// Pure helpers that turn logged sessions into the numbers the UI shows.
// Everything here is derived from the user's own sessions; nothing is estimated
// when there is not enough history to support it.

const DAY_MS = 24 * 60 * 60 * 1000

// A session list needs this many full weeks before the acute:chronic ratio means anything.
export const MIN_BASELINE_WEEKS = 3
export const BASELINE_DAYS = MIN_BASELINE_WEEKS * 7

export const SPORTS = ['RUN', 'CYCLE', 'STRENGTH']

export function parseDay(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function isoDay(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function addDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n)
}

export function daysBetween(a, b) {
  return Math.round((startOfDay(b) - startOfDay(a)) / DAY_MS)
}

// Monday-based week start.
export function weekStart(date) {
  const day = (date.getDay() + 6) % 7
  return addDays(startOfDay(date), -day)
}

function emptyByType() {
  return { RUN: 0, CYCLE: 0, STRENGTH: 0 }
}

/** Load per calendar day over the last `days` days, oldest first, ending today. */
export function dailySeries(sessions, days, today = new Date()) {
  const end = startOfDay(today)
  const series = []
  const index = new Map()
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(end, -i)
    const entry = { date, iso: isoDay(date), total: 0, byType: emptyByType() }
    index.set(entry.iso, entry)
    series.push(entry)
  }
  for (const s of sessions) {
    const entry = index.get(s.date)
    if (!entry) continue
    const load = s.loadAu || 0
    entry.total += load
    entry.byType[s.type] = (entry.byType[s.type] || 0) + load
  }
  return series
}

/**
 * Load per rolling 7-day window for the last `weeks` windows, oldest first. The last window
 * ends today, so it is the same 7 days the ratio and the decision use.
 */
export function weeklySeries(sessions, weeks, today = new Date()) {
  const end = startOfDay(today)
  const series = []
  for (let i = weeks - 1; i >= 0; i--) {
    const windowEnd = addDays(end, -7 * i)
    const start = addDays(windowEnd, -6)
    series.push({ start, end: windowEnd, iso: isoDay(windowEnd), total: 0, byType: emptyByType() })
  }
  for (const s of sessions) {
    const d = parseDay(s.date)
    const entry = series.find((w) => d >= w.start && d <= w.end)
    if (!entry) continue
    const load = s.loadAu || 0
    entry.total += load
    entry.byType[s.type] = (entry.byType[s.type] || 0) + load
  }
  return series
}

function sumWindow(sessions, days, today) {
  const end = startOfDay(today)
  const from = addDays(end, -(days - 1))
  let total = 0
  for (const s of sessions) {
    const d = parseDay(s.date)
    if (d >= from && d <= end) total += s.loadAu || 0
  }
  return total
}

/** Load, session count and averages per sport over the last `days` days. */
export function sportBreakdown(sessions, days, today = new Date()) {
  const end = startOfDay(today)
  const from = addDays(end, -(days - 1))
  const out = {}
  for (const type of SPORTS) out[type] = { load: 0, count: 0, hrSum: 0, hrCount: 0, setsSum: 0, setsCount: 0 }
  for (const s of sessions) {
    const d = parseDay(s.date)
    if (d < from || d > end || !out[s.type]) continue
    const row = out[s.type]
    row.load += s.loadAu || 0
    row.count += 1
    if (s.avgHr) {
      row.hrSum += s.avgHr
      row.hrCount += 1
    }
    if (s.sets) {
      row.setsSum += s.sets
      row.setsCount += 1
    }
  }
  const total = SPORTS.reduce((sum, t) => sum + out[t].load, 0)
  return SPORTS.map((type) => ({
    type,
    load: Math.round(out[type].load),
    count: out[type].count,
    share: total > 0 ? out[type].load / total : 0,
    avgHr: out[type].hrCount ? Math.round(out[type].hrSum / out[type].hrCount) : null,
    avgSets: out[type].setsCount ? Math.round(out[type].setsSum / out[type].setsCount) : null,
  }))
}

// Before there is a baseline, a rough call from how hard the last few sessions felt.
// It uses only the athlete's own effort ratings, never a made-up load comparison.
function provisionalVerb(sessions, today) {
  const end = startOfDay(today)
  const recent = sessions.filter((s) => {
    const age = daysBetween(parseDay(s.date), end)
    return age >= 0 && age <= 2 && s.rpe
  })
  if (recent.length === 0) return null
  const hardDays = new Set(recent.filter((s) => s.rpe >= 7).map((s) => s.date))
  if (hardDays.size >= 3) return 'rest'
  const veryHardRecently = recent.some((s) => s.rpe >= 8 && daysBetween(parseDay(s.date), end) <= 1)
  return veryHardRecently ? 'easy' : 'steady'
}

/**
 * Acute (last 7 days) against chronic (average week over the baseline window).
 * Returns a state plus the copy-ready decision for tomorrow.
 */
export function loadStatus(sessions, today = new Date()) {
  if (sessions.length === 0) return { state: 'empty' }

  const end = startOfDay(today)
  const first = sessions.reduce((min, s) => {
    const d = parseDay(s.date)
    return d < min ? d : min
  }, end)
  const historyDays = Math.max(1, daysBetween(first, end) + 1)
  const acute = sumWindow(sessions, 7, end)

  const baselineWeeks = Math.min(4, Math.floor(historyDays / 7))
  if (baselineWeeks < MIN_BASELINE_WEEKS) {
    return { state: 'baseline', historyDays, acute: Math.round(acute), hint: provisionalVerb(sessions, end) }
  }

  const chronic = sumWindow(sessions, baselineWeeks * 7, end) / baselineWeeks
  if (chronic <= 0) return { state: 'baseline', historyDays, acute: Math.round(acute), hint: provisionalVerb(sessions, end) }

  const ratio = acute / chronic
  const base = { ratio, acute: Math.round(acute), chronic: Math.round(chronic), baselineWeeks, historyDays }

  if (ratio > 1.5) return { ...base, state: 'rest' }
  if (ratio > 1.3) return { ...base, state: 'easy' }
  if (ratio < 0.8) return { ...base, state: 'push' }
  return { ...base, state: 'steady' }
}

export function decisionCopy(status) {
  const ratio = status.ratio ? status.ratio.toFixed(2) : null
  switch (status.state) {
    case 'rest':
      return {
        headline: 'Rest tomorrow.',
        detail: `Your last 7 days (${status.acute} AU) are ${ratio}× a normal week for you (${status.chronic} AU). That is a steep ramp-up, so give your body a day to absorb it.`,
        note: 'Rest is part of the plan, not a day off from it.',
      }
    case 'easy':
      return {
        headline: 'Keep tomorrow easy.',
        detail: `Your last 7 days (${status.acute} AU) are ${ratio}× a normal week for you (${status.chronic} AU). A short, low-effort session is fine; skip anything hard.`,
        note: 'Easy days are what make the hard ones stick.',
      }
    case 'push':
      return {
        headline: 'Room to push tomorrow.',
        detail: `Your last 7 days (${status.acute} AU) are only ${ratio}× a normal week for you (${status.chronic} AU). You can add a harder or longer session.`,
        note: 'There is room. Use it on a day you feel good.',
      }
    case 'steady':
      return {
        headline: 'Train as planned tomorrow.',
        detail: `Your last 7 days (${status.acute} AU) are ${ratio}× a normal week for you (${status.chronic} AU), well within your usual range.`,
        note: 'Nothing to fix. Keep the rhythm.',
      }
    case 'baseline': {
      const left = Math.max(0, BASELINE_DAYS - status.historyDays)
      const wait = `Your own baseline is ${left} ${left === 1 ? 'day' : 'days'} away (day ${status.historyDays} of ${BASELINE_DAYS}).`
      const hints = {
        rest: { headline: 'Rest tomorrow.', why: 'You have rated three recent days as hard.' },
        easy: { headline: 'Keep tomorrow easy.', why: 'Your last session felt very hard.' },
        steady: { headline: 'Train as planned tomorrow.', why: 'Your recent sessions felt manageable.' },
      }
      const hint = hints[status.hint]
      if (!hint) {
        return {
          headline: 'Building your baseline.',
          detail: `LoadPace learns what a normal week looks like for you over ${MIN_BASELINE_WEEKS} weeks of sessions, so every session you log makes the recommendation more personal. ${wait}`,
          note: 'Every session you log counts toward day 21.',
        }
      }
      return {
        headline: hint.headline,
        detail: `Early guess: ${hint.why} It comes from your effort ratings only, not yet from a comparison with your normal week. ${wait}`,
        note: 'Every session you log counts toward day 21.',
      }
    }
    default:
      return {
        headline: 'Start with one workout.',
        detail: 'LoadPace turns running, cycling and strength into one load number (AU, load units), so you can see how hard your week really is.',
      }
  }
}
