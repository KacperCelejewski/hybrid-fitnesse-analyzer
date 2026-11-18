import { useMemo } from 'react'
import Decision from '../components/Decision'
import LoadChart from '../components/LoadChart'
import Explainer from '../components/Explainer'
import SessionRow from '../components/SessionRow'
import SessionsGate from '../components/SessionsGate'
import { useSessions } from '../sessions/SessionsContext'
import { dailySeries, loadStatus } from '../lib/load'
import { formatDay, formatWeekdayShort } from '../lib/format'
import { isoDay } from '../lib/load'

export default function Today({ onLog, onOpenCalendar, onRepeat, onEdit }) {
  const { sessions, removeSession } = useSessions()

  const { status, days, weekLoad, weekCount } = useMemo(() => {
    const series = dailySeries(sessions, 14)
    const last7 = series.slice(-7)
    const iso = new Set(last7.map((d) => d.iso))
    return {
      status: loadStatus(sessions),
      days: series,
      weekLoad: Math.round(last7.reduce((sum, d) => sum + d.total, 0)),
      weekCount: sessions.filter((s) => iso.has(s.date)).length,
    }
  }, [sessions])

  const todayIso = isoDay(new Date())
  const columns = days.map((d) => ({
    key: d.iso,
    label: formatWeekdayShort(d.date),
    title: formatDay(d.iso),
    total: d.total,
    byType: d.byType,
    current: d.iso === todayIso,
  }))
  const recent = sessions.slice(0, 3)

  return (
    <div className="page wide">
      <header className="page-header">
        <h1>Today</h1>
        <p className="page-sub">{formatDay(todayIso)}</p>
      </header>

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
              <span className="num">{weekLoad}</span> load units (AU) in the last 7 days · <span className="num">{weekCount}</span>{' '}
              {weekCount === 1 ? 'session' : 'sessions'}
            </p>
          </div>
          <LoadChart
            columns={columns}
            caption="Daily training load for the last 14 days"
            unitLabel="AU per day"
            reference={status.chronic ? status.chronic / 7 : null}
            referenceLabel="Normal day"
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
          {status.chronic > 0 && <p className="section-note key-note">The thin bar under each load shows its share of your normal week.</p>}
          <ul className="session-list">
            {recent.map((s) => (
              <SessionRow key={s.id} session={s} onDelete={removeSession} onRepeat={onRepeat} onEdit={onEdit} weekNorm={status.chronic} />
            ))}
          </ul>
        </section>
      )}
      </SessionsGate>
    </div>
  )
}
