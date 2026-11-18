export default function Explainer({ summary = 'How is load calculated?', compact = false, open = false }) {
  return (
    <details className={`explainer ${compact ? 'compact' : ''}`} open={open || undefined}>
      <summary>{summary}</summary>
      <dl>
        <div>
          <dt>AU (arbitrary units)</dt>
          <dd>Totals add the available S-RPE values across sports. A period with missing effort ratings is marked as incomplete.</dd>
        </div>
        <div>
          <dt>S-RPE</dt>
          <dd>Session RPE is how hard the workout felt (1–10) multiplied by its duration in minutes.</dd>
        </div>
        <div>
          <dt>TRIMP</dt>
          <dd>A separate heart-rate metric for runs and rides. Needs average heart rate on the session and your resting and max heart rate in Profile.</dd>
        </div>
      </dl>
    </details>
  )
}
