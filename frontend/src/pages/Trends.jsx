import { useMemo, useState } from 'react'
import Explainer from '../components/Explainer'
import LoadChart from '../components/LoadChart'
import RatioScale from '../components/RatioScale'
import SessionsGate from '../components/SessionsGate'
import { useSessions } from '../sessions/SessionsContext'
import { SPORT_META, formatShort } from '../lib/format'
import { decisionCopy, loadStatus, sportBreakdown, weeklySeries } from '../lib/load'

const RANGES = [4, 8, 12]

export default function Trends() {
  const { sessions } = useSessions()
  const [weeks, setWeeks] = useState(8)

  const { series, status, sports } = useMemo(
    () => ({
      series: weeklySeries(sessions, weeks),
      status: loadStatus(sessions),
      sports: sportBreakdown(sessions, weeks * 7),
    }),
    [sessions, weeks],
  )

  // Drop empty windows before the first logged one so a short history is not mostly dead space.
  const firstUsed = series.findIndex((w) => w.total > 0)
  const visible = series.slice(Math.min(Math.max(firstUsed, 0), Math.max(series.length - 4, 0)))
  const columns = visible.map((w, i) => {
    const newMonth = i === 0 || w.end.getMonth() !== visible[i - 1].end.getMonth()
    return {
      key: w.iso,
      label: newMonth ? formatShort(w.end) : String(w.end.getDate()),
      title: `7 days to ${formatShort(w.end)}`,
      total: w.total,
      byType: w.byType,
      current: i === visible.length - 1,
    }
  })
  const lastWindow = series[series.length - 1]
  const copy = decisionCopy(status)
  const hasData = sessions.length > 0

  return (
    <div className="page">
      <header className="page-header row">
        <div>
          <h1>Trends</h1>
          <p className="page-sub">The last 7 days against your normal week, and how load builds across sports.</p>
        </div>
        <div className="btn-group" role="group" aria-label="Time range">
          {RANGES.map((w) => (
            <button
              key={w}
              type="button"
              className="btn-secondary toggle"
              aria-pressed={weeks === w}
              onClick={() => setWeeks(w)}
            >
              {w}W
            </button>
          ))}
        </div>
      </header>

      <SessionsGate>
      {!hasData ? (
        <p className="state-note">Nothing to chart yet. Log a workout and your weekly load will show up here.</p>
      ) : (
        <>
          <section className="section" aria-labelledby="ratio">
            <div className="section-head">
              <h2 id="ratio">Last 7 days against your norm</h2>
            </div>
            {status.ratio != null ? (
              <>
                <RatioScale status={status} wide />
                <p className="section-note">
                  {formatShort(lastWindow.start)} – {formatShort(lastWindow.end)}: <span className="num">{status.acute} AU</span> against a normal week of <span className="num">{status.chronic} AU</span>.
                </p>
              </>
            ) : (
              <p className="state-note">{copy.detail}</p>
            )}
          </section>

          <section className="section" aria-labelledby="weekly">
            <div className="section-head">
              <h2 id="weekly">Load per 7 days</h2>
            </div>
            <LoadChart
              columns={columns}
              caption={`Training load in the last ${weeks} windows of 7 days, each window ending on the date shown`}
              unitLabel="AU per 7 days"
              reference={status.chronic || null}
              referenceLabel="Normal 7 days"
            />
          </section>

          <section className="section" aria-labelledby="split">
            <div className="section-head">
              <h2 id="split">Load by sport, last {weeks} weeks</h2>
            </div>
            <ul className="split-list">
              {sports.map((s) => {
                const { label, Icon, cls } = SPORT_META[s.type]
                return (
                  <li key={s.type} className="split-row">
                    <span className={`sport-chip sport-${cls}`} aria-hidden="true"><Icon size={18} /></span>
                    <div className="split-main">
                      <div className="split-head">
                        <span>{label}</span>
                        <span className="num">{Math.round(s.share * 100)}%</span>
                      </div>
                      <div className="split-track" aria-hidden="true">
                        <span className={`sport-${cls}`} style={{ width: `${s.share * 100}%` }} />
                      </div>
                      <div className="split-meta">
                        {s.count === 0
                          ? 'No sessions'
                          : [
                              `${s.count} ${s.count === 1 ? 'session' : 'sessions'}`,
                              `${s.load} AU`,
                              s.avgHr ? `avg ${s.avgHr} bpm` : null,
                              s.avgSets ? `avg ${s.avgSets} sets` : null,
                            ].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        </>
      )}
      </SessionsGate>

      <Explainer />
    </div>
  )
}
