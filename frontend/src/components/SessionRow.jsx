import { useEffect, useRef, useState } from 'react'
import { Ellipsis, Pencil, Repeat2, Trash2 } from 'lucide-react'
import { SPORT_META, formatDay, methodLabel, sessionMeta } from '../lib/format'

export default function SessionRow({ session, onDelete, onRepeat, onEdit, weekNorm, showDate = true }) {
  const [confirming, setConfirming] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const menuRef = useRef(null)
  const triggerRef = useRef(null)
  const meta = SPORT_META[session.type] || SPORT_META.RUN
  const { Icon } = meta
  const dayLabel = formatDay(session.date)

  // Close the menu on outside click or Escape; Escape returns focus to the trigger.
  useEffect(() => {
    if (!menuOpen) return undefined
    function onPointer(event) {
      if (menuRef.current && !menuRef.current.contains(event.target) && !triggerRef.current?.contains(event.target)) {
        setMenuOpen(false)
      }
    }
    function onKey(event) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    menuRef.current?.querySelector('button')?.focus()
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  async function confirmDelete() {
    setBusy(true)
    setError(null)
    try {
      await onDelete(session.id)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <li className="session-row">
      <span className={`sport-chip sport-${meta.cls}`} aria-hidden="true">
        <Icon size={18} />
      </span>
      <div className="session-main">
        <div className="session-title">
          {meta.label}
          {showDate && <span className="session-date">{dayLabel}</span>}
        </div>
        <div className="session-meta">{sessionMeta(session)}</div>
        {session.notes && <div className="session-notes">{session.notes}</div>}
        {error && <div className="inline-error" role="alert">{error}</div>}
      </div>
      <div className="session-load">
        <span className="num">{Math.round(session.loadAu)}</span> AU
        <div className="session-method">{methodLabel(session.loadMethod)}</div>
        {weekNorm > 0 && (
          <span
            className="share"
            role="img"
            aria-label={`${Math.round((session.loadAu / weekNorm) * 100)}% of a normal week`}
          >
            <span style={{ width: `${Math.min(100, (session.loadAu / weekNorm) * 100)}%` }} />
          </span>
        )}
      </div>
      <div className="session-actions">
        {confirming ? (
          <>
            <button type="button" className="btn-text danger" onClick={confirmDelete} disabled={busy}>
              {busy ? 'Deleting…' : 'Delete'}
            </button>
            <button type="button" className="btn-text" onClick={() => setConfirming(false)} disabled={busy}>
              Keep
            </button>
          </>
        ) : (
          <>
            {onRepeat && (
              <button
                type="button"
                className="btn-secondary row-action"
                onClick={() => onRepeat(session)}
                aria-label={`Repeat ${meta.label.toLowerCase()} from ${dayLabel}`}
              >
                <Repeat2 size={16} aria-hidden="true" />
                Repeat
              </button>
            )}
            <div className="row-menu">
              <button
                ref={triggerRef}
                type="button"
                className="icon-btn"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label={`More actions for ${meta.label.toLowerCase()} from ${dayLabel}`}
                onClick={() => setMenuOpen((o) => !o)}
              >
                <Ellipsis size={18} aria-hidden="true" />
              </button>
              {menuOpen && (
                <div className="row-menu-list" role="menu" ref={menuRef}>
                  {onEdit && (
                    <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onEdit(session) }}>
                      <Pencil size={16} aria-hidden="true" />
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="danger"
                    onClick={() => { setMenuOpen(false); setConfirming(true) }}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    Delete…
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </li>
  )
}
