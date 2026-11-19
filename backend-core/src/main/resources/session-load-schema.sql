ALTER TABLE IF EXISTS training_sessions
    ALTER COLUMN load_au DROP NOT NULL,
    ALTER COLUMN load_method DROP NOT NULL;

UPDATE training_sessions SET source = 'MANUAL' WHERE source IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_training_sessions_import
    ON training_sessions (user_id, source, external_activity_id);
