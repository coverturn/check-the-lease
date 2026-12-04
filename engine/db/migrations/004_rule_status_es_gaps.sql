-- Track audited rule status, last_checked date, Spanish text (plain_es/full_es),
-- free-text gaps notes, and retired rule rows so coverage counts can be computed
-- directly from PostgreSQL without altering active-rule vector retrieval.

ALTER TABLE rules
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'not_confirmed',
    ADD COLUMN IF NOT EXISTS last_checked TEXT,
    ADD COLUMN IF NOT EXISTS plain TEXT,
    ADD COLUMN IF NOT EXISTS plain_es TEXT,
    ADD COLUMN IF NOT EXISTS full_es TEXT,
    ADD COLUMN IF NOT EXISTS gaps TEXT[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS retired_rules (
    id TEXT PRIMARY KEY,
    pack_id TEXT NOT NULL,
    jurisdiction_code TEXT NOT NULL REFERENCES jurisdictions(code) ON DELETE CASCADE,
    verification_status TEXT NOT NULL DEFAULT 'superseded',
    superseded_by TEXT,
    last_checked TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_retired_rules_jurisdiction
    ON retired_rules (jurisdiction_code);
