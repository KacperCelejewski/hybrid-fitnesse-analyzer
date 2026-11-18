import { useEffect, useId, useRef, useState } from 'react'
import { SPORT_META, RPE_LABELS, formatDay, methodLabel } from '../lib/format'
import { addDays, isoDay, loadStatus } from '../lib/load'
import { getProfile } from '../api/profile'
import { useSessions } from '../sessions/SessionsContext'
import Decision from '../components/Decision'

const SPORT_ORDER = ['RUN', 'CYCLE', 'STRENGTH']

export default function LogWorkout({ onOpenToday, onOpenProfile, prefill, editing = false }) {
  const { sessions, error: historyError, addSession, removeSession } = useSessions()
  const uid = useId()
  const headingRef = useRef(null)
  const [type, setType] = useState(() => prefill?.type || sessions[0]?.type || 'RUN')
  const [date, setDate] = useState(() => (editing && prefill?.date ? prefill.date : isoDay(new Date())))
  const [duration, setDuration] = useState(() => (prefill?.durationMin ? String(prefill.durationMin) : ''))
  const [rpe, setRpe] = useState(() => prefill?.rpe ?? null)
  const [distance, setDistance] = useState(() => (prefill?.distanceKm ? String(prefill.distanceKm) : ''))
  const [avgHr, setAvgHr] = useState(() => (prefill?.avgHr ? String(prefill.avgHr) : ''))
  const [sets, setSets] = useState(() => (prefill?.sets ? String(prefill.sets) : ''))
  const [notes, setNotes] = useState(() => (editing && prefill?.notes ? prefill.notes : ''))
  const [hasHrSettings, setHasHrSettings] = useState(null)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(null)
  const [saving, setSaving] = useState(false)
  const [leftoverId, setLeftoverId] = useState(null)
  const [removingLeftover, setRemovingLeftover] = useState(false)

  const isEndurance = type === 'RUN' || type === 'CYCLE'
  const id = (name) => `${uid}-${name}`

  useEffect(() => {
    if (saved) headingRef.current?.focus()
  }, [saved])

  useEffect(() => {
    let active = true
    getProfile()
      .then((p) => active && setHasHrSettings(Boolean(p.restingHr && p.maxHr)))
      .catch(() => active && setHasHrSettings(null))
    return () => {
      active = false
    }
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const created = await addSession({
        date,
        type,
        durationMin: Number(duration),
        rpe,
        avgHr: isEndurance && avgHr ? Number(avgHr) : undefined,
        distanceKm: isEndurance && distance ? Number(distance) : undefined,
        sets: type === 'STRENGTH' && sets ? Number(sets) : undefined,
        notes: notes.trim() || undefined,
      })
      // The API has no update endpoint, so an edit saves the new version and then removes the old one.
      if (editing && prefill?.id) {
        try {
          await removeSession(prefill.id)
        } catch {
          setLeftoverId(prefill.id)
          setError('The new version was saved, but the old entry is still there.')
        }
      }
      setSaved(created)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  // Sport and date stay put so a second session in a row is quick to log.
  function logAnother() {
    setSaved(null)
    setDuration('')
    setRpe(null)
    setDistance('')
    setAvgHr('')
    setSets('')
    setNotes('')
  }

  const last = sessions[0]

  async function removeLeftover() {
    setRemovingLeftover(true)
    try {
      await removeSession(leftoverId)
      setLeftoverId(null)
      setError(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setRemovingLeftover(false)
    }
  }

  function applyLast() {
    setType(last.type)
    setDuration(String(last.durationMin))
    setRpe(last.rpe ?? null)
    setDistance(last.distanceKm ? String(last.distanceKm) : '')
    setAvgHr(last.avgHr ? String(last.avgHr) : '')
    setSets(last.sets ? String(last.sets) : '')
  }

  if (saved) {
    const status = loadStatus(sessions)
    return (
      <div className="page narrow">
        <header className="page-header">
          <h1 ref={headingRef} tabIndex={-1} className="saved-title">{editing ? 'Changes saved' : 'Workout saved'}</h1>
          <p className="page-sub" role="status">
            <span className="num">+{Math.round(saved.loadAu)} AU</span> from this {SPORT_META[saved.type].label.toLowerCase()}, scored {methodLabel(saved.loadMethod).toLowerCase()}
          </p>
        </header>
        {error && (
          <div className="state-note error" role="alert">
            <span>{error}</span>
            {leftoverId && (
              <button type="button" className="btn-secondary" onClick={removeLeftover} disabled={removingLeftover}>
                {removingLeftover ? 'Deleting…' : 'Delete old entry'}
              </button>
            )}
          </div>
        )}
        {historyError ? (
          <p className="state-note error" role="alert">
            Your history couldn’t be loaded, so tomorrow’s recommendation isn’t available right now.
          </p>
        ) : (
          <Decision status={status} />
        )}
        <div className="saved-actions">
          <button type="button" className="btn-primary" onClick={onOpenToday}>Back to Today</button>
          {!editing && <button type="button" className="btn-secondary" onClick={logAnother}>Log another</button>}
        </div>
      </div>
    )
  }

  return (
    <div className="page narrow">
      <header className="page-header">
        <h1>{editing ? 'Edit workout' : 'Log workout'}</h1>
        <p className="page-sub">
          {editing ? 'Change what you need and save.' : 'Sport, time and effort are enough. Add detail if you have it.'}
        </p>
      </header>

      <form className="log-form" onSubmit={handleSubmit}>
        {last && !editing && (
          <button type="button" className="btn-secondary same-as-last" onClick={applyLast}>
            Same as last time
            <span className="same-as-last-detail num">
              {SPORT_META[last.type].label}, {last.durationMin} min{last.rpe ? `, RPE ${last.rpe}` : ''}
            </span>
          </button>
        )}

        <fieldset className="field-group">
          <legend>Sport</legend>
          <div className="segmented">
            {SPORT_ORDER.map((t) => {
              const { Icon, label } = SPORT_META[t]
              return (
                <label key={t} className="segment">
                  <input type="radio" name={id('sport')} value={t} checked={type === t} onChange={() => setType(t)} />
                  <span><Icon size={18} aria-hidden="true" />{label}</span>
                </label>
              )
            })}
          </div>
        </fieldset>

        <div className="field-row">
          <div className="field">
            <label htmlFor={id('duration')}>Duration (min)</label>
            <input
              id={id('duration')}
              type="number"
              inputMode="numeric"
              min="1"
              max="1440"
              required
              placeholder="45"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={id('date')}>
              Date{date && <span className="field-aside">{formatDay(date)}</span>}
            </label>
            <input id={id('date')} type="date" required value={date} max={isoDay(new Date())} onChange={(e) => setDate(e.target.value)} />
            <div className="chips">
              {[['Today', 0], ['Yesterday', -1]].map(([label, offset]) => {
                const iso = isoDay(addDays(new Date(), offset))
                return (
                  <button key={label} type="button" className="chip" aria-pressed={date === iso} onClick={() => setDate(iso)}>
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <fieldset className="field-group">
          <legend>How hard did it feel?</legend>
          <div className="rpe-scale">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <label key={n} className="rpe-option">
                <input type="radio" name={id('rpe')} value={n} required checked={rpe === n} onChange={() => setRpe(n)} />
                <span>{n}</span>
              </label>
            ))}
          </div>
          <div className="rpe-anchors" aria-hidden="true">
            <span>Very light</span>
            <span>Max effort</span>
          </div>
          <div className="rpe-readout" aria-live="polite">
            {rpe ? `${rpe}/10 · ${RPE_LABELS[rpe]}` : 'Pick the number that matches how it felt.'}
          </div>
        </fieldset>

        <details className="more">
          <summary>{isEndurance ? 'More details: distance, heart rate, notes' : 'More details: sets, notes'}</summary>
          <div className="field-row">
            {isEndurance && (
              <>
                <div className="field">
                  <label htmlFor={id('distance')}>Distance (km)</label>
                  <input
                    id={id('distance')}
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="0"
                    placeholder="10.0"
                    value={distance}
                    onChange={(e) => setDistance(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor={id('hr')}>Average heart rate (bpm)</label>
                  <input
                    id={id('hr')}
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="250"
                    placeholder="152"
                    value={avgHr}
                    onChange={(e) => setAvgHr(e.target.value)}
                  />
                  {hasHrSettings === false ? (
                    <p className="hint">
                      Heart rate only counts once your resting and max heart rate are set.{' '}
                      <button type="button" className="btn-text inline" onClick={onOpenProfile}>Set them in Profile</button>
                    </p>
                  ) : (
                    <p className="hint">With heart rate, load is scored from your heart-rate zones. Without it, from effort × time.</p>
                  )}
                </div>
              </>
            )}
            {type === 'STRENGTH' && (
              <div className="field">
                <label htmlFor={id('sets')}>Total sets</label>
                <input
                  id={id('sets')}
                  type="number"
                  inputMode="numeric"
                  min="1"
                  placeholder="16"
                  value={sets}
                  onChange={(e) => setSets(e.target.value)}
                />
              </div>
            )}
          </div>
          <div className="field">
            <label htmlFor={id('notes')}>Notes</label>
            <textarea
              id={id('notes')}
              rows={3}
              maxLength={1000}
              placeholder="How did it feel? Any niggles?"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </details>

        {error && !saved && <div className="form-error" role="alert">{error}</div>}

        <div className="form-footer">
          {editing && (
            <button type="button" className="btn-secondary" onClick={onOpenToday} disabled={saving}>Cancel</button>
          )}
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Save workout'}
          </button>
        </div>
      </form>

    </div>
  )
}
