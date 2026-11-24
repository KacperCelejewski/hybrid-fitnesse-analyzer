import { useEffect, useState } from 'react'
import { getPlanProjection } from '../api/plans'
import { formatDay } from '../lib/format'
import { calendarDayInZone, shiftCalendarDay } from '../lib/planDates'
import { getRecoverySuggestion } from '../lib/recoverySuggestion'

const SERIES = [
  { key: 'ctl', label: 'Long-term load (CTL)', color: 'var(--cycle)' },
  { key: 'atl', label: 'Short-term load (ATL)', color: 'var(--accent)' },
  { key: 'tsb', label: 'Training stress balance (TSB)', color: 'var(--run)' },
]

const QUALITY = {
  KNOWN: 'Logged',
  HISTORY_GAP: 'No workout logged, zero assumed',
  MISSING_RPE: 'Incomplete RPE',
  PLANNED_SESSION: 'Planned session',
  PLANNED_REST: 'Planned rest',
  UNSCHEDULED: 'Unscheduled, zero assumed',
}

function ProjectionChart({ points }) {
  const values = points.flatMap((point) => SERIES.map(({ key }) => point[key]).filter(Number.isFinite))
  const min = Math.min(0, ...values)
  const max = Math.max(1, ...values)
  const x = (index) => 16 + index * 568 / Math.max(1, points.length - 1)
  const y = (value) => 146 - (value - min) * 132 / (max - min)
  const split = points.findIndex((point) => point.phase === 'FORECAST')

  function path(series, forecast) {
    return points
      .map((point, index) => ({ value: point[series], index }))
      .filter(({ value, index }) => Number.isFinite(value) && (forecast ? index >= split - 1 : split < 0 || index < split))
      .map(({ value, index }) => `${x(index)},${y(value)}`)
      .join(' ')
  }

  return (
    <figure className="projection-chart">
      <svg viewBox="0 0 600 160" className="projection-plot" aria-hidden="true">
        <line x1="16" x2="584" y1={y(0)} y2={y(0)} stroke="var(--line-strong)" />
        {split !== -1 && (
          <line x1={x(split)} x2={x(split)} y1="14" y2="146" stroke="var(--line-strong)" strokeDasharray="2 4" />
        )}
        {SERIES.map(({ key, color }) => (
          <g key={key} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
            <polyline points={path(key, false)} />
            {split !== -1 && <polyline points={path(key, true)} strokeDasharray="6 4" />}
          </g>
        ))}
      </svg>
      <figcaption className="chart-legend">
        {SERIES.map(({ key, label, color }) => (
          <span key={key} className="legend-item">
            <span className="legend-swatch" style={{ background: color }} aria-hidden="true" />
            {label}
          </span>
        ))}
        {split !== -1 && <span>Solid: history · Dashed: forecast</span>}
      </figcaption>
    </figure>
  )
}

function ProjectionTable({ points, today }) {
  const number = (value) => value == null ? '—' : value.toFixed(1)
  return (
    <details className="projection-values">
      <summary>Daily projection values</summary>
      <div className="projection-table-wrap" tabIndex={0} role="region" aria-label="Daily projection values">
        <table className="projection-table">
          <thead>
            <tr><th scope="col">Day</th><th scope="col">Basis</th><th scope="col">S-RPE</th>
              <th scope="col">CTL</th><th scope="col">ATL</th><th scope="col">TSB</th></tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.date}>
                <th scope="row">{point.date === today ? 'Today, so far' : formatDay(point.date)}</th>
                <td>{point.phase === 'AFTER_PLAN' ? 'Morning after plan' : QUALITY[point.quality]}</td>
                <td className="num">{number(point.loadAu)}</td>
                <td className="num">{number(point.ctl)}</td>
                <td className="num">{number(point.atl)}</td>
                <td className="num">{number(point.tsb)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

export default function PlanProjection({ plan, onEditDay }) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  useEffect(() => {
    let active = true
    getPlanProjection(plan.id).then((projection) => {
      if (active) setResult(projection?.planUpdatedAt === plan.updatedAt
        ? { projection }
        : { error: 'The plan has changed. Reopen the calendar to load the latest version.' })
    }).catch(() => {
      if (active) setResult({ error: 'The projection is unavailable right now.' })
    })
    return () => { active = false }
  }, [plan.id, plan.updatedAt, attempt])

  const projection = result?.projection
  const today = projection && calendarDayInZone(projection.timeZone, new Date(projection.generatedAt))
  const tomorrow = today && shiftCalendarDay(today, 1)
  const tomorrowPoint = projection?.points.find((point) => point.date === tomorrow)
  const todayPoint = projection?.points.find((point) => point.date === today)
  const recovery = getRecoverySuggestion(projection, today)
  return (
    <section className="plan-projection" aria-label="Load projection">
      <h3>Load projection</h3>
      {!result && <p className="state-note" role="status">Calculating the projection…</p>}
      {result?.error && (
        <div className="state-note error" role="alert">
          <span>{result.error}</span>
          <button className="btn-secondary" type="button" onClick={() => {
            setResult(null)
            setAttempt((current) => current + 1)
          }}>Try again</button>
        </div>
      )}
      {projection && (
        <>
          <p className="section-note">
            {projection.planOnly ? 'Plan-only scenario. ' : ''}
            CTL and ATL reflect end-of-day load. TSB shows the balance at the start of each day.
          </p>
          {projection.warnings.includes('HISTORY_GAPS') && (
            <p className="hint">The model assumes zero load for days with no logged workout.</p>
          )}
          {projection.warnings.includes('MISSING_RPE') && (
            <p className="hint">Some workouts are missing RPE. The projection uses the recorded portion of their daily load.</p>
          )}
          {tomorrowPoint?.quality === 'PLANNED_REST' && <p className="state-note">Recovery day in your plan.</p>}
          {recovery ? (
            <div className="state-note">
              <p role="status">
                <strong>Indicative recovery suggestion for {formatDay(recovery.date)}.</strong>{' '}
                Forecast morning TSB is {recovery.tsb.toFixed(1)}. Consider shortening the session,
                lowering its target RPE, or taking a rest day.
              </p>
              {onEditDay && <button className="btn-secondary" type="button" onClick={() => onEditDay(recovery.date)}>
                Review planned session
              </button>}
            </div>
          ) : !projection.planOnly && !projection.warnings.includes('MISSING_RPE')
            && tomorrowPoint?.quality === 'PLANNED_SESSION' && tomorrowPoint.atl > todayPoint?.atl && (
            <p className="state-note">Tomorrow’s session raises the projected short-term load. Edit its duration to compare a shorter session.</p>
          )}
          <ProjectionChart points={projection.points} />
          <ProjectionTable points={projection.points} today={today} />
        </>
      )}
    </section>
  )
}
