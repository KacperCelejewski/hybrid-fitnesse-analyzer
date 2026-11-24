import { formatSrpe, missingRpeText } from '../lib/format'

export default function Decision({ status, onLog, help }) {
  const { current, average } = status
  const hasSessions = current.knownCount + current.missingCount > 0

  return (
    <section className="decision" aria-labelledby="decision-headline">
      <h2 id="decision-headline" className="decision-headline">
        Last 7 days<span className="decision-dot">.</span>
      </h2>
      <p className="decision-detail">
        {hasSessions ? formatSrpe(current.total) : 'No sessions logged in this period.'}
        {current.total !== null && current.missingCount > 0 && ' (partial)'}
        {current.missingCount > 0 && ` · ${missingRpeText(current.missingCount)}`}
      </p>
      {average !== null && (
        <p className="decision-note">Average of weeks with logged sessions in the last 28 days: {formatSrpe(average)}.</p>
      )}
      {status.missingCount > 0 && (
        <p className="decision-note">Add missing effort ratings to compare recent weeks.</p>
      )}
      {!hasSessions && onLog && <button type="button" className="btn-primary" onClick={onLog}>Log a workout</button>}
      {help}
    </section>
  )
}
