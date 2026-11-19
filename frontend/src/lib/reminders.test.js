import test from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPTY_STATE, buildReminders, dismissReminder, parseStored, pruneSnoozed, snoozeReminder, visibleReminders, zonedNow,
} from './reminders.js'

const plan = {
  id: 1,
  startDate: '2026-11-20',
  timeZone: 'Pacific/Auckland',
  days: [
    { date: '2026-11-20', session: { type: 'RUN', title: 'Easy run', durationMin: 40, targetRpe: 4 } },
    { date: '2026-11-21', session: null },
    { date: '2026-11-22', session: { type: 'CYCLE', title: 'Ride', durationMin: 60, targetRpe: 5 } },
  ],
}
// 2026-11-20 09:00 in Auckland (UTC+13) is 2026-11-19 20:00 UTC.
const nzMorning = new Date('2026-11-19T20:00:00Z')
const on = { enabled: true, hour: 8 }

test('zonedNow uses the plan zone, not the device zone', () => {
  assert.deepEqual(zonedNow('Pacific/Auckland', nzMorning), { date: '2026-11-20', hour: 9 })
  assert.deepEqual(zonedNow('UTC', nzMorning), { date: '2026-11-19', hour: 20 })
})

test('planned workout today with nothing logged', () => {
  const [item] = buildReminders({ plan, sessions: [], settings: on, now: nzMorning })
  assert.equal(item.id, 'training:2026-11-20')
  assert.match(item.detail, /Easy run · 40 min · target RPE 4 · Nothing logged yet/)
})

test('no workout reminder once something is logged today', () => {
  const sessions = [{ id: 1, date: '2026-11-20', srpeAu: 200 }]
  assert.deepEqual(buildReminders({ plan, sessions, settings: on, now: nzMorning }), [])
})

test('unknown history still shows the plan reminder without claiming nothing is logged', () => {
  const [item] = buildReminders({ plan, sessions: null, settings: on, now: nzMorning })
  assert.doesNotMatch(item.detail, /Nothing logged/)
})

test('rest day reminder', () => {
  const [item] = buildReminders({ plan, sessions: [], settings: on, now: new Date('2026-11-20T20:00:00Z') })
  assert.equal(item.kind, 'rest')
  assert.equal(item.id, 'rest:2026-11-21')
})

test('before the plan starts points at the next workout, after the end nothing', () => {
  const [item] = buildReminders({ plan, sessions: [], settings: on, now: new Date('2026-11-18T20:00:00Z') })
  assert.equal(item.kind, 'upcoming')
  assert.equal(item.date, '2026-11-20')
  assert.deepEqual(buildReminders({ plan, sessions: [], settings: on, now: new Date('2026-11-23T01:00:00Z') }), [])
})

test('respects the reminder hour and the enabled switch', () => {
  assert.deepEqual(buildReminders({ plan, sessions: [], settings: { enabled: true, hour: 10 }, now: nzMorning }), [])
  assert.deepEqual(buildReminders({ plan, sessions: [], settings: { enabled: false, hour: 8 }, now: nzMorning }), [])
})

test('missing RPE reminder only for recent Garmin imports, works without a plan', () => {
  const sessions = [
    { id: 5, date: '2026-11-19', source: 'GARMIN_CONNECT', srpeAu: null },
    { id: 4, date: '2026-11-18', source: 'GARMIN_CONNECT', srpeAu: 300 },
    { id: 3, date: '2026-11-18', source: 'MANUAL', srpeAu: null },
    { id: 2, date: '2026-10-01', source: 'GARMIN_CONNECT', srpeAu: null },
  ]
  const result = buildReminders({ plan: null, sessions, settings: on, now: new Date('2026-11-19T12:00:00Z') })
  assert.equal(result.length, 1)
  assert.equal(result[0].id, 'rpe:5')
  assert.equal(buildReminders({ plan: null, sessions: null, settings: on, now: nzMorning }).length, 0)
})

test('malformed plan produces no reminders', () => {
  assert.deepEqual(buildReminders({ plan: { days: [] }, sessions: [], settings: on, now: nzMorning }), [])
  assert.deepEqual(buildReminders({ plan: { timeZone: 'Nope/Zone', days: [] }, sessions: [], settings: on }), [])
})

test('dismiss and snooze hide a reminder; snooze expires', () => {
  const items = buildReminders({ plan, sessions: [], settings: on, now: nzMorning })
  const t = 1_000_000
  const snoozed = snoozeReminder(EMPTY_STATE, items[0].id, t)
  assert.equal(visibleReminders(items, snoozed, t + 1).length, 0)
  assert.equal(visibleReminders(items, snoozed, t + 3_600_001).length, 1)
  assert.equal(pruneSnoozed(snoozed, t + 3_600_001).snoozed[items[0].id], undefined)
  const dismissed = dismissReminder(snoozed, items[0].id)
  assert.equal(visibleReminders(items, dismissed, t + 3_600_001).length, 0)
  assert.deepEqual(dismissed.snoozed, {})
})

test('dismissing twice keeps one entry; new day gets a new id', () => {
  const once = dismissReminder(EMPTY_STATE, 'training:2026-11-20')
  assert.deepEqual(dismissReminder(once, 'training:2026-11-20').dismissed, ['training:2026-11-20'])
  const next = buildReminders({ plan, sessions: [], settings: on, now: new Date('2026-11-21T20:00:00Z') })
  assert.equal(visibleReminders(next, once).length, 1)
})

test('parseStored falls back to defaults on bad data', () => {
  assert.deepEqual(parseStored('not json').settings, { enabled: true, hour: 8 })
  const parsed = parseStored(JSON.stringify({ settings: { enabled: false, hour: 99 }, state: { dismissed: ['a', 1], snoozed: { a: 'x', b: 5 } } }))
  assert.deepEqual(parsed.settings, { enabled: false, hour: 8 })
  assert.deepEqual(parsed.state, { dismissed: ['a'], snoozed: { b: 5 } })
})
