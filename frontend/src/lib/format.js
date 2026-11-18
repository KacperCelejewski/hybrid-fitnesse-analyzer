import { Bike, Dumbbell, Footprints } from 'lucide-react'
import { parseDay } from './load'

export const SPORT_META = {
  RUN: { label: 'Run', Icon: Footprints, cls: 'run' },
  CYCLE: { label: 'Ride', Icon: Bike, cls: 'cycle' },
  STRENGTH: { label: 'Strength', Icon: Dumbbell, cls: 'strength' },
}

const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const shortFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const weekdayShort = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })
const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' })
const monthShort = new Intl.DateTimeFormat('en-GB', { month: 'short' })

export function formatDay(iso) {
  return dayFormat.format(parseDay(iso))
}

export function formatShort(date) {
  return shortFormat.format(date)
}

export function formatWeekdayShort(date) {
  return weekdayShort.format(date)
}

export function formatRange(start, end) {
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()
  if (sameMonth) return `${start.getDate()}–${end.getDate()} ${monthShort.format(end)}`
  return `${shortFormat.format(start)} – ${shortFormat.format(end)}`
}

export function formatMonth(date) {
  return monthFormat.format(date)
}

export function sessionMeta(s) {
  const parts = [`${s.durationMin} min`]
  if (s.distanceKm) parts.push(`${s.distanceKm} km`)
  const exerciseCount = s.exercises?.length
  if (exerciseCount) parts.push(`${exerciseCount} ${exerciseCount === 1 ? 'exercise' : 'exercises'}`)
  if (s.sets) parts.push(`${s.sets} sets`)
  if (s.avgHr) parts.push(`${s.avgHr} bpm`)
  return parts.join(' · ')
}

export const RPE_LABELS = {
  1: 'Very light',
  2: 'Light',
  3: 'Moderate',
  4: 'Somewhat hard',
  5: 'Hard',
  6: 'Hard',
  7: 'Very hard',
  8: 'Very hard',
  9: 'Almost max',
  10: 'Max effort',
}

const METHOD_LABELS = { TRIMP: 'By heart rate', 'S-RPE': 'By effort × time' }

export function methodLabel(method) {
  return METHOD_LABELS[method] || method
}

// One colour language for load state, shared by the decision, calendar and charts.
export const STATE_COLOR = {
  push: 'var(--state-low)',
  steady: 'var(--state-usual)',
  easy: 'var(--state-ramping)',
  rest: 'var(--state-high)',
}

export const STATE_LABEL = { push: 'Low', steady: 'Usual', easy: 'Ramping', rest: 'High' }

export const STATE_LETTER = { push: 'L', steady: 'U', easy: 'R', rest: 'H' }
