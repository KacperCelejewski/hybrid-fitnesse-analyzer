import { useState } from 'react'
import { SPORTS } from '../lib/load'
import { SPORT_META } from '../lib/format'

// Stacked columns, one per period. `columns` is
// [{ key, label, title, total, byType, current, partial }].
// `reference` is the load of a normal period (drawn as a line); each column is a button
// so the exact numbers are reachable by keyboard and touch.
export default function LoadChart({ columns, caption, unitLabel, reference = null, referenceLabel = 'Normal' }) {
  const [picked, setPicked] = useState(null)
  const max = Math.max(1, reference || 0, ...columns.map((c) => c.total))
  const fallback = Math.max(0, columns.findIndex((c) => c.current))
  const index = picked !== null && picked < columns.length ? picked : fallback
  const active = columns[index]
  const dense = columns.length > 10
  // On narrow charts only every Nth label (counted back from the latest) is shown.
  const labelStep = Math.ceil(columns.length / 4)

  return (
    <figure className="load-chart">
      <div className="chart-plot" role="group" aria-label={caption}>
        <span className="chart-max num" aria-hidden="true">{Math.round(max)}</span>
        {reference > 0 && (
          <>
            <span
              className="chart-band"
              style={{ bottom: `${((reference * 0.8) / max) * 100}%`, height: `${((reference * 0.5) / max) * 100}%` }}
              aria-hidden="true"
            />
            <span className="chart-ref" style={{ bottom: `${(reference / max) * 100}%` }} aria-hidden="true" />
          </>
        )}
        {columns.map((c, i) => (
          <button
            key={c.key}
            type="button"
            className={`chart-col ${c.current ? 'current' : ''} ${c.partial ? 'partial' : ''} ${i === index ? 'picked' : ''}`}
            aria-pressed={i === index}
            aria-label={`${c.title}${c.partial ? ' (in progress)' : ''}: ${Math.round(c.total)} AU`}
            onClick={() => setPicked(i)}
          >
            <span className="chart-stack" style={{ height: `${(c.total / max) * 100}%` }}>
              {SPORTS.map((t) =>
                c.byType[t] > 0 ? (
                  <span key={t} className={`seg sport-${SPORT_META[t].cls}`} style={{ flexGrow: c.byType[t] }} />
                ) : null,
              )}
            </span>
          </button>
        ))}
      </div>
      <div className={`chart-axis ${dense ? 'dense' : ''}`} aria-hidden="true">
        {columns.map((c, i) => (
          <span key={c.key} className={`${c.current ? 'current' : ''} ${(columns.length - 1 - i) % labelStep === 0 ? 'keep' : ''}`}>
            {c.label}
          </span>
        ))}
      </div>
      <p className="chart-readout" aria-live="polite">
        <strong>{active.title}{active.partial ? ' (in progress)' : ''}</strong>
        <span className="num">{Math.round(active.total)} AU</span>
        {SPORTS.filter((t) => active.byType[t] > 0).map((t) => (
          <span key={t} className="readout-sport num">
            <span className={`legend-swatch sport-${SPORT_META[t].cls}`} aria-hidden="true" />
            {SPORT_META[t].label} {Math.round(active.byType[t])}
          </span>
        ))}
      </p>
      <figcaption className="chart-legend">
        {SPORTS.map((t) => (
          <span key={t} className="legend-item">
            <span className={`legend-swatch sport-${SPORT_META[t].cls}`} aria-hidden="true" />
            {SPORT_META[t].label}
          </span>
        ))}
        {reference > 0 && (
          <span className="legend-item">
            <span className="legend-line" aria-hidden="true" />
            {referenceLabel} <span className="num">{Math.round(reference)} AU</span>, shaded = usual range
          </span>
        )}
        <span className="legend-unit">{unitLabel}</span>
      </figcaption>
    </figure>
  )
}
