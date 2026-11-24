import { useEffect, useRef, useState } from 'react'
import { generatePlan, getCurrentPlan, updatePlanDay } from '../api/plans'
import { getProfile } from '../api/profile'
import { useAuth } from '../auth/AuthContext'
import { getStoredToken } from '../api/client'
import {
  clearPlanOffline, getPlanOfflineConsent, loadPlanOffline, savePlanOffline, usePlanOfflineConsent,
} from '../offline/offlineStore'
import { formatDay } from '../lib/format'
import { calendarDayInZone } from '../lib/planDates'
import { formatSavedAt } from '../offline/formatSavedAt'
import PlanDayEditor from './PlanDayEditor'
import PlanGenerator from './PlanGenerator'
import PlanProjection from './PlanProjection'

export default function WeeklyPlan({ onOpenProfile }) {
  const { token, user } = useAuth()
  const consent = usePlanOfflineConsent()
  const [onlinePlan, setPlan] = useState(null)
  const [offlineCopy, setOfflineCopy] = useState(null)
  const [offlineNotice, setOfflineNotice] = useState(null)
  const [offlineBusy, setOfflineBusy] = useState(false)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [editingDate, setEditingDate] = useState(null)
  const [requestId, setRequestId] = useState(0)
  const headingRef = useRef(null)

  useEffect(() => {
    let active = true
    async function load() {
      const consent = getPlanOfflineConsent()
      const [current, preferences] = await Promise.allSettled([getCurrentPlan(token), getProfile()])
      if (!active || token !== getStoredToken()) return
      if (current.status === 'fulfilled') {
        setPlan(current.value)
        setOfflineCopy(null)
        if (consent && current.value) savePlanOffline(token, user.id, current.value, { consent })
        else if (consent) clearPlanOffline(token, consent)
      } else if (current.reason?.network) {
        const copy = await loadPlanOffline(token, user.id, consent)
        if (!active) return
        setPlan(null)
        setOfflineCopy(copy && { ...copy, consent })
      } else if (current.reason?.status === 403) {
        setPlan(null)
        setOfflineCopy(null)
        if (consent) clearPlanOffline(token, consent)
      }
      if (preferences.status === 'fulfilled') setProfile(preferences.value)
      const error = current.status === 'rejected' ? current.reason
        : preferences.status === 'rejected' ? preferences.reason : null
      setFailure(error?.message ?? null)
      setLoading(false)
    }
    load()
    return () => { active = false }
  }, [requestId, token, user.id])

  const currentCopy = offlineCopy?.consent === consent ? offlineCopy : null
  const plan = onlinePlan ?? currentCopy?.plan
  const offlineSavedAt = currentCopy?.savedAt

  async function changeOfflineCopy() {
    setOfflineBusy(true)
    const success = consent
      ? await clearPlanOffline(token, consent)
      : await savePlanOffline(token, user.id, onlinePlan, { enable: true, consent })
    setOfflineNotice({
      hasConsent: success && !consent,
      text: success
        ? (consent ? 'Offline copy cleared.' : 'Plan saved for offline viewing.')
        : (consent ? 'Could not delete the local copy.' : 'Could not save the plan on this device.'),
    })
    setOfflineBusy(false)
  }

  function resetAction() {
    setGenerating(false)
    setEditingDate(null)
    setActionError(null)
    headingRef.current?.focus()
  }

  function editDay(date) {
    if (!plan || date <= calendarDayInZone(plan.timeZone)) return
    setMessage(null)
    setEditingDate(date)
  }

  async function save(request, successMessage) {
    if (offlineSavedAt || token !== getStoredToken()) return
    setBusy(true)
    setActionError(null)
    setMessage(null)
    try {
      const saved = await request()
      setPlan(saved)
      savePlanOffline(token, user.id, saved, { consent })
      resetAction()
      setMessage(successMessage)
    } catch (error) {
      setActionError(error.message)
    } finally {
      setBusy(false)
    }
  }

  const today = plan ? calendarDayInZone(plan.timeZone) : null
  const complete = plan && plan.days.at(-1).date < today
  const hasPreferences = Boolean(profile?.trainingGoal && profile?.trainingLevel)

  return (
    <section className="section weekly-plan" aria-labelledby="weekly-plan-heading">
      <div className="section-head">
        <h2 id="weekly-plan-heading" ref={headingRef} tabIndex={-1}>7-day plan</h2>
        {hasPreferences && !failure && !loading && !generating && !editingDate && (
          <button className="btn-secondary" type="button" onClick={() => {
            setMessage(null)
            setGenerating(true)
          }}>{plan ? 'Generate another plan' : 'Create a plan'}</button>
        )}
      </div>
      {loading && <p className="state-note" role="status">Loading your weekly plan…</p>}
      {failure && <div className="state-note error" role="alert">
        <span>{failure}</span>
        <button className="btn-secondary" type="button" disabled={loading} onClick={() => {
          setLoading(true)
          setFailure(null)
          setRequestId((current) => current + 1)
        }}>Try again</button>
      </div>}
      {!loading && !failure && !hasPreferences && (
        <div className="state-note">
          <span>Set your training goal and level in your profile to generate a plan.</span>
          <button type="button" className="btn-secondary" onClick={onOpenProfile}>Open profile</button>
        </div>
      )}
      {!loading && !failure && hasPreferences && !plan && !generating && (
        <p className="state-note">Choose the days you can train to create your first weekly plan.</p>
      )}
      {generating && actionError && <p className="form-error" role="alert">{actionError}</p>}
      {message && <p className="form-success" role="status">{message}</p>}
      {(consent || (onlinePlan && !failure)) && (
        <button className="btn-secondary" type="button" disabled={offlineBusy} onClick={changeOfflineCopy}>
          {consent ? 'Clear offline copy' : 'Save plan on this device'}
        </button>
      )}
      {offlineNotice?.hasConsent === Boolean(consent) && (
        <p className="section-note" role="status">{offlineNotice.text}</p>
      )}
      {generating && !failure && <PlanGenerator busy={busy} replacePlan={Boolean(plan && !complete)} onCancel={resetAction}
        onGenerate={(request) => save(() => generatePlan(request, token), 'Weekly plan saved.')} />}
      {plan && (
        <>
          <p className="section-note">
            {formatDay(plan.startDate)} – {formatDay(plan.days.at(-1).date)} · {plan.timeZone}
            {complete && ' · Completed'}
          </p>
          {offlineSavedAt && (
            <p className="section-note" role="status">
              Offline · plan saved {formatSavedAt(offlineSavedAt)}. Reconnect to edit.
            </p>
          )}
          <ul className="plan-days">
            {plan.days.map((day) => (
              <li key={day.date}>
                <div className="plan-day">
                  <time dateTime={day.date}>{formatDay(day.date)}{today === day.date && ' · Today'}</time>
                  <div>
                    <strong>{day.session?.title || 'Rest'}</strong>
                    {day.session && <p>{day.session.durationMin} min · Target RPE {day.session.targetRpe}</p>}
                  </div>
                  {day.session && !offlineSavedAt && day.date > today && !generating && !editingDate && (
                    <button type="button" className="btn-secondary" aria-label={`Edit plan for ${formatDay(day.date)}`}
                      onClick={() => editDay(day.date)}>Edit</button>
                  )}
                </div>
                {editingDate === day.date && !offlineSavedAt && <PlanDayEditor key={day.date} day={day} busy={busy} error={actionError}
                  onCancel={resetAction} onSave={(changes) => save(
                    () => updatePlanDay(plan.id, day.date, changes, token), 'Scheduled day updated.',
                  )} />}
              </li>
            ))}
          </ul>
          {!offlineSavedAt && <PlanProjection key={`${plan.id}:${plan.updatedAt}`} plan={plan}
            onEditDay={!generating && !editingDate ? editDay : null} />}
        </>
      )}
    </section>
  )
}
