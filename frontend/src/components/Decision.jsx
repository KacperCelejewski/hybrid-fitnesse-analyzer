import { BASELINE_DAYS, decisionCopy } from '../lib/load'
import RatioScale from './RatioScale'
import { STATE_COLOR } from '../lib/format'

export default function Decision({ status, onLog, children, help }) {
  const copy = decisionCopy(status)
  return (
    <section className="decision" aria-labelledby="decision-headline" style={{ '--state': STATE_COLOR[status.state] }}>
      <h2 id="decision-headline" className="decision-headline">
        {copy.headline.replace(/\.$/, '')}
        <span className="decision-dot">.</span>
      </h2>
      {children}
      <p className="decision-detail">{copy.detail}</p>
      {status.ratio != null && <RatioScale status={status} />}
      {status.ratio == null && (status.state === 'empty' || status.state === 'baseline') && <RatioScale status={status} />}
      {status.state === 'baseline' && (
        <div className="baseline-progress">
          <div
            className="baseline-bar"
            role="progressbar"
            aria-label="Baseline progress"
            aria-valuemin={0}
            aria-valuemax={BASELINE_DAYS}
            aria-valuenow={Math.min(status.historyDays, BASELINE_DAYS)}
            aria-valuetext={`Day ${Math.min(status.historyDays, BASELINE_DAYS)} of ${BASELINE_DAYS}`}
          >
            <span style={{ width: `${(Math.min(status.historyDays, BASELINE_DAYS) / BASELINE_DAYS) * 100}%` }} />
          </div>
          <p className="baseline-caption num">Day {Math.min(status.historyDays, BASELINE_DAYS)} of {BASELINE_DAYS}</p>
        </div>
      )}
      {status.state === 'empty' && (
        <>
          <ol className="first-steps">
            <li>
              <strong>Log a session.</strong> Sport, time and how hard it felt takes about 20 seconds.
            </li>
            <li>
              <strong>Keep going for three weeks.</strong> LoadPace learns what a normal week looks like for you.
            </li>
            <li>
              <strong>Get a call every time.</strong> Each save tells you whether tomorrow should be rest, easy or full effort.
            </li>
          </ol>
          {onLog && <button type="button" className="btn-primary" onClick={onLog}>Log your first workout</button>}
        </>
      )}
      {copy.note && <p className="decision-note">{copy.note}</p>}
      {help}
    </section>
  )
}
