import { shiftCalendarDay } from './planDates.js'

const LOW_TSB_TO_CTL_RATIO = -0.5

export function getRecoverySuggestion(projection, today) {
  if (!projection?.recoveryHistoryMature || projection.planOnly || projection.warnings.includes('MISSING_RPE')) return null

  const nextSession = projection.points.find((point) => point.phase === 'FORECAST'
    && point.quality === 'PLANNED_SESSION' && point.date > today)
  if (!Number.isFinite(nextSession?.tsb)) return null

  // The previous day's closing CTL is the session day's opening CTL.
  const previousDay = shiftCalendarDay(nextSession.date, -1)
  const morningCtl = projection.points.find((point) => point.date === previousDay)?.ctl
  if (Number.isFinite(morningCtl) && morningCtl > 0 && nextSession.tsb <= LOW_TSB_TO_CTL_RATIO * morningCtl) {
    return nextSession
  }

  return null
}
