import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import Logo from '../components/Logo'
import { formatDay } from '../lib/format'
import { formatSavedAt } from '../offline/formatSavedAt'
import { loadLastPlanOffline } from '../offline/offlineStore'

export default function OfflinePlan() {
  const { retry, logout } = useAuth()
  const [copy, setCopy] = useState(undefined)

  useEffect(() => {
    let active = true
    loadLastPlanOffline().then((found) => {
      if (active) setCopy(found)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [retry])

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
      </div>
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
