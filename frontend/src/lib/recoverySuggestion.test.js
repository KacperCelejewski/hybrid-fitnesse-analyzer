import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shiftCalendarDay } from './planDates.js'
import { getRecoverySuggestion } from './recoverySuggestion.js'

const today = '2026-11-24'

function point(offset, phase, quality, tsb, ctl) {
  return { date: shiftCalendarDay(today, offset), phase, quality, tsb, ctl }
}

function forecast(offset, tsb, quality = 'PLANNED_SESSION', ctl = 120) {
  return point(offset, 'FORECAST', quality, tsb, ctl)
}

function projection(future, closingCtl = 120) {
  return {
    planOnly: false,
    recoveryHistoryMature: true,
    warnings: ['HISTORY_GAPS'],
    points: [point(0, 'ACTUAL', 'KNOWN', 0, closingCtl), ...future],
  }
}

test('uses morning CTL at the inclusive threshold for the closest session after rest', () => {
  const nextSession = forecast(3, -50, 'PLANNED_SESSION', 150)
  const data = projection([forecast(1, -85, 'PLANNED_REST'), forecast(2, -65, 'PLANNED_REST', 100),
    nextSession, forecast(4, -90)])

  assert.equal(getRecoverySuggestion(data, today), nextSession)
})

test('does not look past the closest session when it is just above the threshold', () => {
  assert.equal(getRecoverySuggestion(projection([forecast(1, -59.99), forecast(2, -90)]), today), null)
})

test('allows a stable cycle that would cross the old fixed threshold', () => {
  assert.equal(getRecoverySuggestion(projection([forecast(1, -29.8)], 115.7), today), null)
})

test('suggests recovery after a load spike on a mature baseline', () => {
  const nextSession = forecast(1, -89.9)
  assert.equal(getRecoverySuggestion(projection([nextSession], 127.4), today), nextSession)
})

test('does not suggest recovery for rest or the morning after the plan', () => {
  const data = projection([forecast(1, -90, 'PLANNED_REST'), point(2, 'AFTER_PLAN', null, -80)])
  assert.equal(getRecoverySuggestion(data, today), null)
})

test('does not suggest recovery in a plan-only scenario', () => {
  const data = { ...projection([forecast(1, -90)]), planOnly: true }
  assert.equal(getRecoverySuggestion(data, today), null)
})

test('does not suggest recovery if the projection reports missing RPE outside the visible history', () => {
  const data = projection([forecast(1, -90)])
  data.warnings.push('MISSING_RPE')
  assert.equal(getRecoverySuggestion(data, today), null)
})

test('requires confirmed history maturity even when cold-start TSB is very negative', () => {
  const data = projection([forecast(1, -80.5)], 26.2)
  data.recoveryHistoryMature = false
  assert.equal(getRecoverySuggestion(data, today), null)
  delete data.recoveryHistoryMature
  assert.equal(getRecoverySuggestion(data, today), null)
})

test('requires a positive morning CTL', () => {
  assert.equal(getRecoverySuggestion(projection([forecast(1, -90)], 0), today), null)
})
