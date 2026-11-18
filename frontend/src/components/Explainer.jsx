export default function Explainer({ summary = 'How is load calculated?', compact = false, open = false }) {
  return (
    <details className={`explainer ${compact ? 'compact' : ''}`} open={open || undefined}>
      <summary>{summary}</summary>
      <dl>
        <div>
          <dt>AU (arbitrary units)</dt>
          <dd>One number for every session, whatever the sport, so a run and a lifting session can be added together.</dd>
        </div>
        <div>
          <dt>S-RPE</dt>
          <dd>Session RPE: how hard it felt (1–10) × minutes. Used for strength, and for endurance sessions without heart rate.</dd>
        </div>
        <div>
          <dt>TRIMP</dt>
          <dd>Heart-rate based load for runs and rides. Needs average heart rate on the session and your resting and max heart rate in Profile.</dd>
        </div>
        <div>
          <dt>Acute : chronic ratio</dt>
          <dd>Load of the last 7 days divided by your average week over the last 3–4 weeks. Around 0.8–1.3 is your usual range; higher means a faster ramp-up than you are used to.</dd>
        </div>
      </dl>
    </details>
  )
}
