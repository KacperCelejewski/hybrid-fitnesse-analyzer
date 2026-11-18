// Acute:chronic ratio on a 0-2 scale. The marker position is the real ratio.
import { STATE_LABEL } from '../lib/format'

const STATE_TEXT = {
  rest: 'high, well above your usual range',
  easy: 'ramping, above your usual range',
  steady: 'usual, within your usual range',
  push: 'low, below your usual range',
}

const ZONES = [
  { key: 'under', state: 'push', width: 40 },
  { key: 'steady', state: 'steady', width: 25 },
  { key: 'easy', state: 'easy', width: 10 },
  { key: 'rest', state: 'rest', width: 25 },
]

export default function RatioScale({ status, wide = false }) {
  const ratio = status.ratio
  // Without a baseline there is no ratio: show the empty scale, never an invented marker.
  const marked = ratio != null
  const pos = marked ? Math.min(Math.max(ratio / 2, 0), 1) * 100 : 0
  return (
    <div className={`ratio-scale ${wide ? 'wide' : ''} ${marked ? '' : 'unmarked'}`}>
      <div
        className="ratio-track"
        role={marked ? 'img' : undefined}
        aria-hidden={marked ? undefined : true}
        aria-label={marked ? `Acute to chronic ratio ${ratio.toFixed(2)}, ${STATE_TEXT[status.state]}. Usual range is 0.8 to 1.3.` : undefined}
      >
        {ZONES.map((z) => (
          <span key={z.key} className={`zone zone-${z.key}`} style={{ width: `${z.width}%` }} />
        ))}
        {marked && <span className="ratio-marker" style={{ left: `${pos}%` }} />}
      </div>
      <div className="ratio-ticks" aria-hidden="true">
        {ZONES.map((z, i) => (
          <span key={z.key} className="ratio-zone-label" style={{ left: `${ZONES.slice(0, i).reduce((a, b) => a + b.width, 0)}%`, width: `${z.width}%` }}>
            {STATE_LABEL[z.state]}
          </span>
        ))}
      </div>
      <div className="ratio-values" aria-hidden="true">
        <span style={{ left: '40%' }}>0.8</span>
        <span style={{ left: '65%' }}>1.3</span>
        <span style={{ left: '75%' }}>1.5</span>
      </div>
      {marked && (
        <p className="ratio-readout num" aria-hidden="true">
          {ratio.toFixed(2)}× a normal week · {STATE_LABEL[status.state]}
        </p>
      )}
      {!marked && (
        <p className="ratio-readout muted">
          {status.state === 'baseline' ? 'A marker appears here on day 21.' : 'Once you have a baseline, a marker here shows where your week sits.'}
        </p>
      )}
    </div>
  )
}
