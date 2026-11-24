import { useMemo, useState } from 'react'
import Explainer from '../components/Explainer'
import LoadChart from '../components/LoadChart'
import SessionsGate from '../components/SessionsGate'
import { useSessions } from '../sessions/SessionsContext'
import { SPORT_META, formatShort, formatSrpe, missingRpeText } from '../lib/format'
import { loadStatus, sportBreakdown, weeklySeries } from '../lib/load'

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
  const firstUsed = series.findIndex((w) => w.knownCount + w.missingCount > 0)
  const visible = series.slice(Math.min(Math.max(firstUsed, 0), Math.max(series.length - 4, 0)))
  const columns = visible.map((w, i) => {
    const newMonth = i === 0 || w.end.getMonth() !== visible[i - 1].end.getMonth()
    return {
      key: w.iso,
      label: newMonth ? formatShort(w.end) : String(w.end.getDate()),
      title: `7 days to ${formatShort(w.end)}`,
      total: w.total,
      byType: w.byType,
      missingCount: w.missingCount,
      current: i === visible.length - 1,
    }
  })
  const current = status.current
  const hasData = sessions.length > 0

  return (
    <div className="page">
      <header className="page-header row">
        <div>
          <h1>Trends</h1>
          <p className="page-sub">Compare logged S-RPE across weeks and sports.</p>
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
          <section className="section" aria-labelledby="recent-load">
            <div className="section-head">
              <h2 id="recent-load">Last 7 days</h2>
            </div>
            <p className="section-note">
              {current.knownCount + current.missingCount === 0 ? 'No sessions logged in this period.' : formatSrpe(current.total)}
              {current.total !== null && current.missingCount > 0 && ' (partial)'}
              {current.missingCount > 0 && ` · ${missingRpeText(current.missingCount)}`}
            </p>
            {status.missingCount > 0 && (
              <p className="state-note">Add missing effort ratings to compare recent weeks.</p>
            )}
          </section>

          <section className="section" aria-labelledby="weekly">
            <div className="section-head">
              <h2 id="weekly">Load per 7 days</h2>
            </div>
            <LoadChart
              columns={columns}
              caption={`Training load in the last ${weeks} windows of 7 days, each window ending on the date shown`}
              unitLabel="S-RPE per 7 days"
              reference={status.average}
              referenceLabel="Average of logged weeks over 28 days"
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
                        {s.share !== null && <span className="num">{Math.round(s.share * 100)}%</span>}
                      </div>
                      {s.share !== null && (
                        <div className="split-track" aria-hidden="true">
                          <span className={`sport-${cls}`} style={{ width: `${s.share * 100}%` }} />
                        </div>
                      )}
                      <div className="split-meta">
                        {s.count === 0
                          ? 'No sessions'
                          : [
                              `${s.count} ${s.count === 1 ? 'session' : 'sessions'}`,
                              formatSrpe(s.total) + (s.total !== null && s.missingCount ? ' (partial)' : ''),
                              s.missingCount ? missingRpeText(s.missingCount) : null,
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
