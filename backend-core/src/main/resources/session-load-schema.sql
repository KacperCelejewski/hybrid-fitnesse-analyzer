ALTER TABLE IF EXISTS training_sessions
    ALTER COLUMN load_au DROP NOT NULL,
    ALTER COLUMN load_method DROP NOT NULL,
    ALTER COLUMN rpe DROP NOT NULL;

ALTER TABLE IF EXISTS training_sessions ADD COLUMN IF NOT EXISTS trimp double precision;

UPDATE training_sessions
    SET srpe_au = load_au,
        trimp_au = COALESCE(trimp_au, trimp),
        load_method = 'S-RPE'
    WHERE load_method IS NULL AND srpe_au IS NULL AND load_au IS NOT NULL AND rpe IS NOT NULL;

UPDATE training_sessions SET source = 'MANUAL' WHERE source IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_training_sessions_import
    ON training_sessions (user_id, source, external_activity_id);
