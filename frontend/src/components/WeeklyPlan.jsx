import { useEffect, useRef, useState } from 'react'
import { generatePlan, getCurrentPlan, updatePlanDay } from '../api/plans'
import { getProfile } from '../api/profile'
import { useAuth } from '../auth/AuthContext'
import { clearPlanOffline, loadPlanOffline, savePlanOffline } from '../offline/offlineStore'
import { formatDay } from '../lib/format'
import { calendarDayInZone } from '../lib/planDates'
import { formatSavedAt } from '../offline/formatSavedAt'
import PlanDayEditor from './PlanDayEditor'
import PlanGenerator from './PlanGenerator'
import PlanProjection from './PlanProjection'

export default function WeeklyPlan({ onOpenProfile }) {
  const { user } = useAuth()
  const [plan, setPlan] = useState(null)
  const [offlineSavedAt, setOfflineSavedAt] = useState(null)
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
      const [current, preferences] = await Promise.allSettled([getCurrentPlan(), getProfile()])
      if (!active) return
      if (current.status === 'fulfilled') {
        setPlan(current.value)
        setOfflineSavedAt(null)
        if (current.value) savePlanOffline(user.id, current.value)
        else clearPlanOffline()
      } else if (current.reason?.network) {
        const copy = await loadPlanOffline(user.id)
        if (!active) return
        if (copy) {
          setPlan(copy.plan)
          setOfflineSavedAt(copy.savedAt)
        }
      } else if (current.reason?.status === 403) {
        clearPlanOffline()
      }
      if (preferences.status === 'fulfilled') setProfile(preferences.value)
      const error = current.status === 'rejected' ? current.reason
        : preferences.status === 'rejected' ? preferences.reason : null
      setFailure(error?.message ?? null)
      setLoading(false)
    }
    load()
    return () => { active = false }
  }, [requestId, user.id])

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
    setBusy(true)
    setActionError(null)
    setMessage(null)
    try {
      const saved = await request()
      setPlan(saved)
      savePlanOffline(user.id, saved)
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
      {generating && <PlanGenerator busy={busy} replacePlan={Boolean(plan && !complete)} onCancel={resetAction}
        onGenerate={(request) => save(() => generatePlan(request), 'Weekly plan saved.')} />}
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
                {editingDate === day.date && <PlanDayEditor key={day.date} day={day} busy={busy} error={actionError}
                  onCancel={resetAction} onSave={(changes) => save(
                    () => updatePlanDay(plan.id, day.date, changes), 'Scheduled day updated.',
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
