import { useCallback, useEffect, useState } from 'react'
import { getGarminStatus, syncGarmin } from '../api/garmin'
import { useSessions } from '../sessions/SessionsContext'

const STATE_TEXT = {
  DISABLED: 'Automatic import is turned off.',
  IDLE: 'Waiting for the first sync.',
  RUNNING: 'Syncing…',
  SUCCESS: 'Up to date.',
  PARTIAL: 'Partly synced.',
  ERROR: 'The last sync did not finish.',
}

const PROBLEM_TEXT = {
  UNAUTHORIZED: 'Garmin rejected the access key. Check the server configuration and restart the backend.',
  RATE_LIMITED: 'Garmin asked LoadPace to wait before the next sync.',
  UPSTREAM_ERROR: 'Garmin is not responding. The next scheduled sync will try again.',
  TIMEOUT: 'Garmin took too long to respond. The next scheduled sync will try again.',
  NETWORK: 'Garmin could not be reached. The next scheduled sync will try again.',
  BAD_RESPONSE: 'Garmin returned an unexpected response.',
  REDIRECT_BLOCKED: 'Garmin returned an unexpected response.',
  PAGE_LIMIT: 'Only the newest activities were checked.',
  INVALID_RECORDS: 'Some activities could not be read and were skipped.',
  CONFIGURATION: 'The Garmin integration is not configured correctly on the server.',
}

const timeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

function summaryText(run) {
  if (!run) return null
  if (run.created > 0) return `Imported ${run.created} ${run.created === 1 ? 'run' : 'runs'}.`
  return 'No new activities.'
}

export default function GarminSync() {
  const { reload } = useSessions()
  const [status, setStatus] = useState(null)
  const [hidden, setHidden] = useState(false)
  const [message, setMessage] = useState(null)
  const [starting, setStarting] = useState(false)

  const load = useCallback(async () => {
    try {
      setStatus(await getGarminStatus())
      return true
    } catch (err) {
      if (err.status === 403 || err.status === 401) setHidden(true)
      else setMessage(err.message)
      return false
    }
  }, [])

  useEffect(() => {
    let active = true
    getGarminStatus()
      .then((s) => active && setStatus(s))
      .catch((err) => {
        if (!active) return
        if (err.status === 403 || err.status === 401) setHidden(true)
        else setMessage(err.message)
      })
    return () => {
      active = false
    }
  }, [])

  const running = status?.state === 'RUNNING'
  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(async () => {
      if ((await load()) !== false) reload()
    }, 3000)
    return () => clearInterval(timer)
  }, [running, load, reload])

  async function syncNow() {
    setMessage(null)
    setStarting(true)
    try {
      await syncGarmin()
      setStatus((s) => ({ ...s, state: 'RUNNING', problemCode: null }))
    } catch (err) {
      if (err.status === 429) setMessage('Garmin asked LoadPace to wait before the next sync.')
      else if (err.status !== 409) setMessage(err.message)
      await load()
    } finally {
      setStarting(false)
    }
  }

  if (hidden) return null

  const canSync = status && status.state !== 'DISABLED' && !running && !starting
  const problem = status?.problemCode ? PROBLEM_TEXT[status.problemCode] || 'The Garmin integration reported a problem.' : null

  return (
    <section className="integration" aria-labelledby="garmin-heading">
      <h2 id="garmin-heading">Garmin Connect</h2>
      {!status && !message && <p className="state-note" role="status">Loading Garmin status…</p>}
      {status && (
        <div role="status" className="integration-status">
          <p>{STATE_TEXT[status.state]}</p>
          {summaryText(status.lastRun) && <p className="hint">{summaryText(status.lastRun)}</p>}
          <p className="hint">
            {status.lastSuccessAt
              ? `Last successful sync: ${timeFormat.format(new Date(status.lastSuccessAt))}`
              : 'No successful sync since the server started.'}
          </p>
          {problem && <p className="hint">{problem}</p>}
        </div>
      )}
      {message && <div className="form-error" role="alert">{message}</div>}
      <div>
        <button type="button" className="btn-secondary" onClick={syncNow} disabled={!canSync}>
          {running || starting ? 'Syncing…' : 'Sync now'}
        </button>
      </div>
    </section>
  )
}
