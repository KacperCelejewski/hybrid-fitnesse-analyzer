import { useEffect, useState } from 'react'
import { getProfile, updateProfile } from '../api/profile'
import GarminSync from '../components/GarminSync'

const FIELDS = [
  { key: 'displayName', label: 'Display name', type: 'text' },
  { key: 'age', label: 'Age (optional)', type: 'number', min: 10, max: 120 },
  { key: 'weightKg', label: 'Weight in kg (optional)', type: 'number', min: 20, max: 300, step: '0.1' },
  { key: 'restingHr', label: 'Resting heart rate (bpm)', type: 'number', min: 30, max: 120, hint: 'Measure first thing in the morning.' },
  { key: 'maxHr', label: 'Max heart rate (bpm)', type: 'number', min: 120, max: 230, hint: 'Your highest heart rate in a hard effort.' },
  { key: 'trainingGoal', label: 'Training goal', options: [
    ['BALANCED', 'Balanced running and strength'],
    ['RUN_FOCUS', 'Running focus'],
    ['STRENGTH_FOCUS', 'Strength focus'],
  ] },
  { key: 'trainingLevel', label: 'Training level', options: [
    ['BEGINNER', 'Beginner'],
    ['REGULAR', 'Regular'],
  ] },
]

function toForm(profile) {
  const form = {}
  for (const f of FIELDS) form[f.key] = profile[f.key] ?? ''
  return form
}

export default function Profile() {
  const [form, setForm] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    getProfile()
      .then((p) => active && setForm(toForm(p)))
      .catch((err) => active && setLoadError(err.message))
    return () => {
      active = false
    }
  }, [])

  function change(key, value) {
    setForm((f) => ({ ...f, [key]: value }))
    setSaved(false)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)
    setSaved(false)
    const rest = Number(form.restingHr)
    const max = Number(form.maxHr)
    if (form.restingHr !== '' && form.maxHr !== '' && max <= rest) {
      setError('Max heart rate must be higher than resting heart rate.')
      return
    }
    setSaving(true)
    try {
      const payload = {}
      for (const f of FIELDS) {
        const v = form[f.key]
        payload[f.key] = f.type === 'number' ? (v === '' ? null : Number(v)) : v.trim() || null
      }
      setForm(toForm(await updateProfile(payload)))
      setSaved(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page narrow">
      <header className="page-header">
        <h1>Profile</h1>
        <p className="page-sub">Set a training goal and level for your weekly plan. Resting and max heart rate enable a separate TRIMP estimate for runs and rides.</p>
      </header>

      {loadError && <div className="state-note error" role="alert">{loadError}</div>}
      {!form && !loadError && <p className="state-note" role="status">Loading profile…</p>}

      {form && (
        <form className="log-form" onSubmit={handleSubmit}>
          <div className="field-row">
            {FIELDS.map((f) => (
              <div key={f.key} className="field">
                <label htmlFor={`profile-${f.key}`}>{f.label}</label>
                {f.options ? (
                  <select id={`profile-${f.key}`} value={form[f.key]} onChange={(e) => change(f.key, e.target.value)}>
                    <option value="" disabled>Select an option</option>
                    {f.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                ) : (
                  <input
                    id={`profile-${f.key}`}
                    type={f.type}
                    inputMode={f.type === 'number' ? 'decimal' : undefined}
                    min={f.min}
                    max={f.max}
                    step={f.step}
                    value={form[f.key]}
                    onChange={(e) => change(f.key, e.target.value)}
                  />
                )}
                {f.hint && <p className="hint">{f.hint}</p>}
              </div>
            ))}
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
          {saved && <div className="form-success" role="status">Profile saved.</div>}
          <div className="form-footer">
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>
      )}

      <GarminSync />
    </div>
  )
}
