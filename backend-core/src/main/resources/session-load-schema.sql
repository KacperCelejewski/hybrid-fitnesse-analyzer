ALTER TABLE IF EXISTS training_sessions
    ALTER COLUMN load_au DROP NOT NULL,
    ALTER COLUMN load_method DROP NOT NULL;
