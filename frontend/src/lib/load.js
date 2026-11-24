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

export function weekStart(date) {
  const day = (date.getDay() + 6) % 7
  return addDays(startOfDay(date), -day)
}

export function sessionSrpe(session) {
  return Number.isFinite(session.srpeAu) ? session.srpeAu : null
}

function loadBucket() {
  return { total: 0, knownCount: 0, missingCount: 0, byType: { RUN: 0, CYCLE: 0, STRENGTH: 0 } }
}

function addSessionLoad(bucket, session) {
  const load = sessionSrpe(session)
  if (load === null) {
    bucket.missingCount += 1
    return
  }
  bucket.knownCount += 1
  bucket.total += load
  bucket.byType[session.type] = (bucket.byType[session.type] || 0) + load
}

function completeLoad(bucket) {
  return {
    ...bucket,
    total: bucket.knownCount === 0 && bucket.missingCount > 0 ? null : bucket.total,
  }
}

export function loadSummary(sessions) {
  const bucket = loadBucket()
  for (const session of sessions) addSessionLoad(bucket, session)
  return completeLoad(bucket)
}

export function dailySeries(sessions, days, today = new Date()) {
  const end = startOfDay(today)
  const index = new Map()
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(end, -i)
    const iso = isoDay(date)
    index.set(iso, { date, iso, ...loadBucket() })
  }
  for (const session of sessions) {
    const bucket = index.get(session.date)
    if (bucket) addSessionLoad(bucket, session)
  }
  return Array.from(index.values(), completeLoad)
}

export function weeklySeries(sessions, weeks, today = new Date()) {
  const end = startOfDay(today)
  const series = []
  for (let i = weeks - 1; i >= 0; i--) {
    const windowEnd = addDays(end, -7 * i)
    series.push({ start: addDays(windowEnd, -6), end: windowEnd, iso: isoDay(windowEnd), ...loadBucket() })
  }
  for (const session of sessions) {
    const day = parseDay(session.date)
    const bucket = series.find((week) => day >= week.start && day <= week.end)
    if (bucket) addSessionLoad(bucket, session)
  }
  return series.map(completeLoad)
}

export function sportBreakdown(sessions, days, today = new Date()) {
  const end = isoDay(today)
  const start = isoDay(addDays(today, -(days - 1)))
  const rows = SPORTS.map((type) => {
    const list = sessions.filter((session) => session.type === type && session.date >= start && session.date <= end)
    const load = loadSummary(list)
    const avg = (key) => {
      const values = list.map((session) => session[key]).filter((value) => Number.isFinite(value))
      return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null
    }
    return { type, count: list.length, ...load, avgHr: avg('avgHr'), avgSets: avg('sets') }
  })
  const total = rows.reduce((sum, row) => sum + (row.total ?? 0), 0)
  return rows.map((row) => ({ ...row, share: total > 0 && row.total !== null ? row.total / total : null }))
}

export function loadStatus(sessions, today = new Date()) {
  const weeks = weeklySeries(sessions, 4, today)
  const current = weeks.at(-1)
  const history = weeks.filter((week) => week.knownCount > 0)
  const missingCount = weeks.reduce((sum, week) => sum + week.missingCount, 0)
  const average = history.length >= 3 && missingCount === 0
    ? history.reduce((sum, week) => sum + week.total, 0) / history.length
    : null
  return { current, average, missingCount }
}
