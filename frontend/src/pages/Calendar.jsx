import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import SessionRow from '../components/SessionRow'
import SessionsGate from '../components/SessionsGate'
import WeeklyPlan from '../components/WeeklyPlan'
import { useSessions } from '../sessions/SessionsContext'
import { SPORT_META, formatDay, formatMonth, formatRange, formatSrpe, missingRpeText } from '../lib/format'
import { addDays, isoDay, loadSummary, parseDay, weekStart } from '../lib/load'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function monthCells(month) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0)
  const start = weekStart(first)
  const cells = []
  for (let d = start; d <= last || cells.length % 7 !== 0; d = addDays(d, 1)) {
    cells.push({ date: d, iso: isoDay(d), inMonth: d.getMonth() === month.getMonth() })
  }
  return cells
}

function weekCells(selectedIso) {
  const start = weekStart(parseDay(selectedIso))
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i)
    return { date, iso: isoDay(date), inMonth: true }
  })
}

function DayCell({ cell, list, selected, today, onSelect }) {
  const { total, missingCount } = loadSummary(list)
  const label = `${formatDay(cell.iso)}, ${list.length === 0 ? 'no sessions' : `${list.length} ${list.length === 1 ? 'session' : 'sessions'}, ${formatSrpe(total)}${missingCount ? `, ${missingRpeText(missingCount)}` : ''}`}`
  return (
    <button
      type="button"
      className={`cal-cell ${cell.inMonth ? '' : 'outside'} ${today ? 'today' : ''}`}
      aria-pressed={selected}
      aria-label={label}
      onClick={() => onSelect(cell.iso)}
    >
      <span className="cal-num">{cell.date.getDate()}</span>
      <span className="cal-dots" aria-hidden="true">
        {list.slice(0, 4).map((s) => (
          <span key={s.id} className={`dot sport-${(SPORT_META[s.type] || SPORT_META.RUN).cls}`} />
        ))}
      </span>
      {list.length > 0 && (
        <span className="cal-load num" aria-hidden="true">
          {total === null ? '—' : Math.round(total)}{missingCount > 0 && '*'}
        </span>
      )}
    </button>
  )
}

export default function Calendar({ onRepeat, onEdit, onOpenProfile }) {
  const { sessions, removeSession, reload } = useSessions()

  // Picks up activities imported in the background.
  useEffect(() => {
    reload()
  }, [reload])
  const [month, setMonth] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const [selected, setSelected] = useState(() => isoDay(new Date()))
  const todayIso = isoDay(new Date())

  const byDay = useMemo(() => {
    const map = new Map()
    for (const s of sessions) {
      if (!map.has(s.date)) map.set(s.date, [])
      map.get(s.date).push(s)
    }
    return map
  }, [sessions])

  const selectedSessions = byDay.get(selected) || []
  const selectedLoad = loadSummary(selectedSessions)

  function shiftMonth(delta) {
    setMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1))
  }

  function shiftWeek(delta) {
    const next = addDays(parseDay(selected), delta * 7)
    setSelected(isoDay(next))
    setMonth(new Date(next.getFullYear(), next.getMonth(), 1))
  }

  function goToday() {
    const now = new Date()
    setMonth(new Date(now.getFullYear(), now.getMonth(), 1))
    setSelected(isoDay(now))
  }

  const strip = weekCells(selected)
  const stripLabel = formatRange(strip[0].date, strip[6].date)

  return (
    <div className="page wide">
      <header className="page-header row">
        <div>
          <h1>Calendar</h1>
          <p className="page-sub" aria-live="polite">
            <span className="only-wide">{formatMonth(month)}</span>
            <span className="only-narrow">Week view · {formatMonth(parseDay(selected))}</span>
          </p>
        </div>
        <div className="btn-group cal-month-nav">
          <button type="button" className="btn-secondary" onClick={goToday}>Jump to today</button>
          <button type="button" className="icon-btn bordered" onClick={() => shiftMonth(-1)} aria-label="Previous month">
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn bordered" onClick={() => shiftMonth(1)} aria-label="Next month">
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </header>

      <WeeklyPlan onOpenProfile={onOpenProfile} />

      <SessionsGate>
        <div className="cal-layout">
          <div className="cal-month" role="group" aria-label={`Sessions in ${formatMonth(month)}`}>
            <div className="cal-weekdays" aria-hidden="true">
              {WEEKDAYS.map((d) => <div key={d}>{d}</div>)}
            </div>
            <div className="cal-grid">
              {monthCells(month).map((c) => (
                <DayCell
                  key={c.iso}
                  cell={c}
                  list={byDay.get(c.iso) || []}
                  selected={selected === c.iso}
                  today={c.iso === todayIso}
                  onSelect={setSelected}
                />
              ))}
            </div>
          </div>

          <div className="cal-week" role="group" aria-label={`Week of ${stripLabel}`}>
            <div className="cal-week-head">
              <button type="button" className="icon-btn bordered" onClick={() => shiftWeek(-1)} aria-label="Previous week">
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <span className="cal-week-label">{stripLabel}</span>
              <button type="button" className="icon-btn bordered" onClick={() => shiftWeek(1)} aria-label="Next week">
                <ChevronRight size={18} aria-hidden="true" />
              </button>
              <button type="button" className="btn-secondary" onClick={goToday}>Jump to today</button>
            </div>
            <div className="cal-weekdays" aria-hidden="true">
              {WEEKDAYS.map((d) => <div key={d}>{d}</div>)}
            </div>
            <div className="cal-grid">
              {strip.map((c) => (
                <DayCell
                  key={c.iso}
                  cell={c}
                  list={byDay.get(c.iso) || []}
                  selected={selected === c.iso}
                  today={c.iso === todayIso}
                  onSelect={setSelected}
                />
              ))}
            </div>
          </div>

          <p className="cal-key">Daily totals use S-RPE. * Missing effort ratings.</p>

          <section className="cal-detail" aria-labelledby="day-detail" aria-live="polite">
            <h2 id="day-detail">{formatDay(selected)}</h2>
            {selectedSessions.length === 0 ? (
              <p className="state-note">No sessions logged on this day.</p>
            ) : (
              <>
                <p className="section-note">
                  {formatSrpe(selectedLoad.total)}
                  {selectedLoad.total !== null && selectedLoad.missingCount > 0 && ' (partial)'}
                  {selectedLoad.missingCount > 0 && ` · ${missingRpeText(selectedLoad.missingCount)}`}
                </p>
                <ul className="session-list">
                  {selectedSessions.map((s) => (
                    <SessionRow
                      key={s.id}
                      session={s}
                      onDelete={removeSession}
                      onRepeat={onRepeat}
                      onEdit={onEdit}
                      showDate={false}
                    />
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      </SessionsGate>
    </div>
  )
}
