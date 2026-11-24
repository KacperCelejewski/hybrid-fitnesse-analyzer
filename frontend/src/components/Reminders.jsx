import { useEffect, useState } from 'react'
import { getCurrentPlan } from '../api/plans'
import { useAuth } from '../auth/AuthContext'
import { getPlanOfflineConsent, loadPlanOffline, usePlanOfflineConsent } from '../offline/offlineStore'
import { useSessions } from '../sessions/SessionsContext'
import { loadReminderPrefs, saveReminderPrefs } from '../lib/reminderStorage'
import {
  buildReminders, dismissReminder, pruneSnoozed, snoozeReminder, visibleReminders,
} from '../lib/reminders'

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const TICK_MS = 60 * 1000

export default function Reminders({ onOpenCalendar }) {
  const { token, user } = useAuth()
  const consent = usePlanOfflineConsent()
  const { sessions, loading, error } = useSessions()
  const [plan, setPlan] = useState(null)
  const [offlineCopy, setOfflineCopy] = useState(null)
  const [prefs, setPrefs] = useState(() => loadReminderPrefs(user.id))
  const [now, setNow] = useState(() => new Date())
  const [showSettings, setShowSettings] = useState(false)

  useEffect(() => {
    let active = true
    async function loadPlan() {
      let next
      try {
        next = await getCurrentPlan(token)
      } catch (err) {
        if (err.network) {
          const consent = getPlanOfflineConsent()
          const copy = await loadPlanOffline(token, user.id, consent)
          if (active) {
            setPlan(null)
            setOfflineCopy(copy && { ...copy, consent })
          }
          return
        }
        else if (err.status === 403) next = null
        else return
      }
      if (active) {
        setPlan(next)
        setOfflineCopy(null)
      }
    }
    loadPlan()
    function refresh() {
      if (document.visibilityState === 'hidden') return
      setNow(new Date())
      loadPlan()
    }
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') setNow(new Date())
    }, TICK_MS)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [token, user.id])

  function update(next) {
    setPrefs(next)
    saveReminderPrefs(user.id, next)
  }

  const historyKnown = !error && !(loading && sessions.length === 0)
  const reminders = buildReminders({
    plan: plan ?? (offlineCopy?.consent === consent ? offlineCopy?.plan : null),
    sessions: historyKnown ? sessions : null,
    settings: prefs.settings,
    now,
  })
  const visible = visibleReminders(reminders, pruneSnoozed(prefs.state, now.getTime()), now.getTime())

  return (
    <section className="section reminders" aria-labelledby="reminders-title">
      <div className="section-head">
        <h2 id="reminders-title">Reminders</h2>
        <button
          type="button"
          className="btn-text"
          aria-expanded={showSettings}
          aria-controls="reminder-settings"
          onClick={() => setShowSettings((open) => !open)}
        >
          Reminder settings
        </button>
      </div>

      {showSettings && (
        <div id="reminder-settings" className="reminder-settings">
          <label className="reminder-check">
            <input
              type="checkbox"
              checked={prefs.settings.enabled}
              onChange={(e) => update({ ...prefs, settings: { ...prefs.settings, enabled: e.target.checked } })}
            />
            Show reminders in the app
          </label>
          <div className="field">
            <label htmlFor="reminder-hour">Show from</label>
            <select
              id="reminder-hour"
              value={prefs.settings.hour}
              disabled={!prefs.settings.enabled}
              onChange={(e) => update({ ...prefs, settings: { ...prefs.settings, hour: Number(e.target.value) } })}
            >
              {HOURS.map((hour) => (
                <option key={hour} value={hour}>{String(hour).padStart(2, '0')}:00</option>
              ))}
            </select>
          </div>
          <p className="hint">Reminders appear only while LoadPace is open. They are kept on this device.</p>
        </div>
      )}

      <div role="status">
        {!prefs.settings.enabled && <p className="state-note">Reminders are turned off.</p>}
        {prefs.settings.enabled && visible.length === 0 && <p className="state-note">Nothing to remind you of right now.</p>}
      </div>
      {visible.length > 0 && (
        <ul className="reminder-list">
          {visible.map((item) => (
            <li key={item.id} className={`reminder-item reminder-${item.kind}`}>
              <div className="reminder-text">
                <p className="reminder-title">{item.title}</p>
                <p className="reminder-detail">{item.detail}</p>
              </div>
              <div className="reminder-actions">
                <button type="button" className="btn-secondary" onClick={onOpenCalendar}>View in Calendar</button>
                <button type="button" className="btn-text" onClick={() => update({ ...prefs, state: snoozeReminder(prefs.state, item.id) })}>
                  Snooze 1 h
                </button>
                <button type="button" className="btn-text" onClick={() => update({ ...prefs, state: dismissReminder(prefs.state, item.id) })}>
                  Dismiss
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
