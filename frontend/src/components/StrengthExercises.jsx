import { useRef } from 'react'

const LIMIT = 30

export default function StrengthExercises({ id, exercises, onChange, addButtonRef }) {
  const nextKey = useRef(0)
  const newKey = () => `new-${nextKey.current++}`
  const newSet = () => ({ key: newKey(), reps: '', weightKg: '' })

  function changeExercise(key, update) {
    onChange(exercises.map((exercise) => exercise.key === key ? update(exercise) : exercise))
  }

  function changeSet(exerciseKey, setKey, field, value) {
    changeExercise(exerciseKey, (exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) => set.key === setKey ? { ...set, [field]: value } : set),
    }))
  }

  return (
    <fieldset className="field-group strength-exercises">
      <legend>Exercises</legend>
      {exercises.length === 0 && <p className="hint">Add an exercise and record its sets.</p>}
      {exercises.map((exercise, exerciseIndex) => (
        <fieldset className="field-group strength-exercise" key={exercise.key}>
          <legend>Exercise {exerciseIndex + 1}</legend>
          <div className="field">
            <label htmlFor={id(exercise.key)}>Exercise name</label>
            <input
              id={id(exercise.key)}
              type="text"
              maxLength={80}
              required
              placeholder="Squat"
              value={exercise.name}
              onChange={(event) => changeExercise(exercise.key, (item) => ({ ...item, name: event.target.value }))}
            />
          </div>
          {exercise.sets.map((set, setIndex) => {
            const setId = id(`${exercise.key}-${set.key}`)
            return (
              <fieldset className="field-group strength-set" key={set.key}>
                <legend>Set {setIndex + 1}</legend>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor={`${setId}-reps`}>Reps</label>
                    <input id={`${setId}-reps`} type="number" inputMode="numeric" min="1" max="300" required value={set.reps} onChange={(event) => changeSet(exercise.key, set.key, 'reps', event.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor={`${setId}-weight`}>Weight (kg)</label>
                    <input id={`${setId}-weight`} type="number" inputMode="decimal" min="0" max="1000" step="any" required value={set.weightKg} onChange={(event) => changeSet(exercise.key, set.key, 'weightKg', event.target.value)} />
                  </div>
                </div>
                {exercise.sets.length > 1 && (
                  <button
                    type="button"
                    className="btn-text"
                    aria-label={`Remove set ${setIndex + 1} from exercise ${exerciseIndex + 1}`}
                    onClick={() => changeExercise(exercise.key, (item) => ({
                      ...item, sets: item.sets.filter((row) => row.key !== set.key),
                    }))}
                  >Remove set</button>
                )}
              </fieldset>
            )
          })}
          <div className="strength-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={exercise.sets.length >= LIMIT}
              onClick={() => changeExercise(exercise.key, (item) => ({ ...item, sets: [...item.sets, newSet()] }))}
            >Add set</button>
            <button
              type="button"
              className="btn-text"
              aria-label={`Remove exercise ${exerciseIndex + 1}`}
              onClick={() => onChange(exercises.filter((item) => item.key !== exercise.key))}
            >Remove exercise</button>
          </div>
        </fieldset>
      ))}
      <button
        ref={addButtonRef}
        type="button"
        className="btn-secondary"
        disabled={exercises.length >= LIMIT}
        onClick={() => onChange([...exercises, { key: newKey(), name: '', sets: [newSet()] }])}
      >Add exercise</button>
    </fieldset>
  )
}
