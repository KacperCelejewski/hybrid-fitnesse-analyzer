import { useEffect, useId, useRef, useState } from 'react'
import { formatDay } from '../lib/format'
import { calendarDayInZone, shiftCalendarDay } from '../lib/planDates'

export default function PlanGenerator({ busy, replacePlan, onGenerate, onCancel }) {
  const [timeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
  const today = calendarDayInZone(timeZone)
  const first = shiftCalendarDay(today, 1)
  const last = shiftCalendarDay(today, 7)
  const [startDate, setStartDate] = useState(first)
  const [availableDates, setAvailableDates] = useState([])
  const id = useId()
  const startRef = useRef(null)
  const validStart = startDate >= first && startDate <= last
  const dates = validStart ? Array.from({ length: 7 }, (_, day) => shiftCalendarDay(startDate, day)) : []

  useEffect(() => {
    startRef.current?.focus()
  }, [])

  function toggle(date) {
    setAvailableDates((current) => current.includes(date)
      ? current.filter((day) => day !== date)
      : current.length < 4 ? [...current, date] : current)
  }

  function submit(event) {
    event.preventDefault()
    if (!validStart || availableDates.length < 2 || busy) return
    if (replacePlan && !window.confirm('Replace your current seven-day plan?')) return
    onGenerate({ startDate, timeZone, availableDates })
  }

  return (
    <form className="plan-generator" onSubmit={submit}>
      <div className="field">
        <label htmlFor={`${id}-start`}>Start date</label>
        <input
          id={`${id}-start`}
          ref={startRef}
          type="date"
          required
          min={first}
          max={last}
          value={startDate}
          disabled={busy}
          onChange={(event) => {
            setStartDate(event.target.value)
            setAvailableDates([])
          }}
        />
        <p className="hint">Time zone {timeZone}</p>
      </div>
      <fieldset className="field-group" disabled={busy || !validStart} aria-describedby={`${id}-days`}>
        <legend>Available training days</legend>
        <p id={`${id}-days`} className="hint" role="status">Choose 2 to 4 days. {availableDates.length} selected.</p>
        <div className="plan-availability">
          {dates.map((date) => {
            const checked = availableDates.includes(date)
            return (
              <label key={date}>
                <input type="checkbox" checked={checked} disabled={!checked && availableDates.length >= 4}
                  onChange={() => toggle(date)} />
                {formatDay(date)}
              </label>
            )
          })}
        </div>
      </fieldset>
      <div className="btn-group">
        <button className="btn-primary" type="submit" disabled={busy || !validStart || availableDates.length < 2}>
          {busy ? 'Generating…' : 'Generate plan'}
        </button>
        <button className="btn-secondary" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}
