import { useEffect, useMemo } from 'react'
import Decision from '../components/Decision'
import LoadChart from '../components/LoadChart'
import Explainer from '../components/Explainer'
import SessionRow from '../components/SessionRow'
import Reminders from '../components/Reminders'
import SessionsGate from '../components/SessionsGate'
import { useSessions } from '../sessions/SessionsContext'
import { dailySeries, isoDay, loadStatus } from '../lib/load'
import { formatDay, formatSrpe, formatWeekdayShort, missingRpeText } from '../lib/format'

export default function Today({ onLog, onOpenCalendar, onRepeat, onEdit }) {
  const { sessions, removeSession, reload } = useSessions()

  // Picks up activities imported in the background.
  useEffect(() => {
    reload()
  }, [reload])

  const { status, days } = useMemo(() => ({
    status: loadStatus(sessions),
    days: dailySeries(sessions, 14),
  }), [sessions])
  const current = status.current
  const weekCount = current.knownCount + current.missingCount
  const todayIso = isoDay(new Date())
  const columns = days.map((d) => ({
    key: d.iso,
    label: formatWeekdayShort(d.date),
    title: formatDay(d.iso),
    total: d.total,
    byType: d.byType,
    missingCount: d.missingCount,
    current: d.iso === todayIso,
  }))
  const recent = sessions.slice(0, 3)

  return (
    <div className="page wide">
      <header className="page-header">
        <h1>Today</h1>
        <p className="page-sub">{formatDay(todayIso)}</p>
      </header>

      <Reminders onOpenCalendar={onOpenCalendar} />

      <SessionsGate>
        <div className="today-top">
          <div className="today-main">
            <Decision
              status={status}
              onLog={onLog}
              help={<Explainer summary="What do these numbers mean?" compact open={sessions.length === 0} />}
            />
          </div>
          {sessions.length > 0 && (
        <section className="section today-side" aria-labelledby="last14">
          <div className="section-head">
            <h2 id="last14">Last 14 days</h2>
            <p className="section-note">
              <span className="num">{formatSrpe(current.total)}</span> in the last 7 days · <span className="num">{weekCount}</span>{' '}
              {weekCount === 1 ? 'session' : 'sessions'}
              {current.total !== null && current.missingCount > 0 && ' · Partial'}
              {current.missingCount > 0 && ` · ${missingRpeText(current.missingCount)}`}
            </p>
          </div>
          <LoadChart
            columns={columns}
            caption="Daily training load for the last 14 days"
            unitLabel="S-RPE per day"
          />
        </section>
          )}
        </div>

      {recent.length > 0 && (
        <section className="section" aria-labelledby="recent">
          <div className="section-head">
            <h2 id="recent">Recent sessions</h2>
            <button type="button" className="btn-text" onClick={onOpenCalendar}>See all in Calendar</button>
          </div>
          <ul className="session-list">
            {recent.map((s) => (
              <SessionRow key={s.id} session={s} onDelete={removeSession} onRepeat={onRepeat} onEdit={onEdit} />
            ))}
          </ul>
        </section>
      )}
      </SessionsGate>
    </div>
  )
}
