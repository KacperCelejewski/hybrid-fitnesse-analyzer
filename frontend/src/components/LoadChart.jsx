import { useState } from 'react'
import { SPORTS } from '../lib/load'
import { SPORT_META, formatSrpe, missingRpeText } from '../lib/format'

export default function LoadChart({ columns, caption, unitLabel, reference = null, referenceLabel = 'Average' }) {
  const [picked, setPicked] = useState(null)
  const max = Math.max(1, reference ?? 0, ...columns.map((c) => c.total ?? 0))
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
          <span className="chart-ref" style={{ bottom: `${(reference / max) * 100}%` }} aria-hidden="true" />
        )}
        {columns.map((c, i) => (
          <button
            key={c.key}
            type="button"
            className={`chart-col ${c.current ? 'current' : ''} ${c.missingCount ? 'partial' : ''} ${i === index ? 'picked' : ''}`}
            aria-pressed={i === index}
            aria-label={`${c.title}: ${formatSrpe(c.total)}${c.missingCount ? `, ${missingRpeText(c.missingCount)}` : ''}`}
            onClick={() => setPicked(i)}
          >
            <span className="chart-stack" style={{ height: `${((c.total ?? 0) / max) * 100}%` }}>
              {SPORTS.map((t) =>
                c.byType[t] > 0 ? (
                  <span key={t} className={`seg sport-${SPORT_META[t].cls}`} style={{ flexGrow: c.byType[t] }} />
                ) : null,
              )}
            </span>
            {c.missingCount > 0 && <span className="chart-missing" aria-hidden="true">*</span>}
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
        <strong>{active.title}</strong>
        <span className="num">{formatSrpe(active.total)}{active.total !== null && active.missingCount > 0 ? ' (partial)' : ''}</span>
        {active.missingCount > 0 && <span>{missingRpeText(active.missingCount)}</span>}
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
            {referenceLabel} <span className="num">{formatSrpe(reference)}</span>
          </span>
        )}
        {columns.some((c) => c.missingCount > 0) && <span className="legend-item">* Missing effort ratings</span>}
        <span className="legend-unit">{unitLabel}</span>
      </figcaption>
    </figure>
  )
}
