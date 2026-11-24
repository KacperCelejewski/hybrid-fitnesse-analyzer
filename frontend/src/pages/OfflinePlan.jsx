import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import Logo from '../components/Logo'
import { formatDay } from '../lib/format'
import { formatSavedAt } from '../offline/formatSavedAt'
import { clearPlanOffline, loadPlanOffline, usePlanOfflineConsent } from '../offline/offlineStore'

export default function OfflinePlan() {
  const { token, retry, logout } = useAuth()
  const consent = usePlanOfflineConsent()
  const [loaded, setLoaded] = useState(null)
  const [clearError, setClearError] = useState(false)

  useEffect(() => {
    let active = true
    loadPlanOffline(token, undefined, consent).then((copy) => {
      if (active) setLoaded({ copy, consent })
    })
    return () => { active = false }
  }, [token, consent])

  useEffect(() => {
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [retry])

  const copy = !consent ? null : loaded?.consent === consent ? loaded.copy : undefined
  const plan = copy?.plan
  return (
    <div className="page">
      <header className="page-header">
        <Logo />
        <h1>Offline plan</h1>
        <p className="page-sub" role="status">
          You are offline. {copy ? `Showing your plan saved ${formatSavedAt(copy.savedAt)}. Editing needs a connection.`
            : copy === null ? 'No saved plan is available on this device.' : 'Loading saved plan…'}
        </p>
      </header>
      <div className="btn-group">
        <button type="button" className="btn-secondary" onClick={retry}>Try again</button>
        <button type="button" className="btn-secondary" onClick={logout}>Log out</button>
        {consent && <button type="button" className="btn-secondary" onClick={async () => {
          setClearError(!(await clearPlanOffline(token, consent)))
        }}>Clear offline copy</button>}
      </div>
      {clearError && <p className="form-error" role="alert">Could not delete the local copy.</p>}
      {plan && (
        <section className="section weekly-plan" aria-labelledby="offline-plan-heading">
          <h2 id="offline-plan-heading">7-day plan</h2>
          <p className="section-note">{formatDay(plan.startDate)} – {formatDay(plan.days.at(-1).date)} · {plan.timeZone}</p>
          <ul className="plan-days">
            {plan.days.map((day) => (
              <li key={day.date}>
                <div className="plan-day">
                  <time dateTime={day.date}>{formatDay(day.date)}</time>
                  <div>
                    <strong>{day.session?.title || 'Rest'}</strong>
                    {day.session && <p>{day.session.durationMin} min · Target RPE {day.session.targetRpe}</p>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
