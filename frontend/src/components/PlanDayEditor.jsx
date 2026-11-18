import { useEffect, useId, useRef, useState } from 'react'
import { formatDay } from '../lib/format'

export default function PlanDayEditor({ day, busy, error, onSave, onCancel }) {
  const [durationMin, setDurationMin] = useState(day.session.durationMin)
  const [targetRpe, setTargetRpe] = useState(day.session.targetRpe)
  const id = useId()
  const durationRef = useRef(null)

  useEffect(() => {
    durationRef.current?.focus()
  }, [])

  function submit(event) {
    event.preventDefault()
    onSave({ durationMin: Number(durationMin), targetRpe: Number(targetRpe) })
  }

  return (
    <form className="plan-day-editor" onSubmit={submit} aria-label={`Edit plan for ${formatDay(day.date)}`}>
      <div className="field-row">
        <div className="field">
          <label htmlFor={`${id}-duration`}>Duration (min)</label>
          <input ref={durationRef} id={`${id}-duration`} type="number" required min="1" max="180" step="1"
            value={durationMin} onChange={(event) => setDurationMin(event.target.value)} disabled={busy} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-rpe`}>Target RPE</label>
          <input id={`${id}-rpe`} type="number" required min="1" max="10" step="1"
            value={targetRpe} onChange={(event) => setTargetRpe(event.target.value)} disabled={busy} />
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="btn-group">
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => {
          if (window.confirm(`Change ${formatDay(day.date)} to rest?`)) onSave({ session: null })
        }}>Change to rest</button>
      </div>
    </form>
  )
}
