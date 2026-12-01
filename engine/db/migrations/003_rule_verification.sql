-- Store rule verification metadata and template flag; drop approximate HNSW
-- index on the small rules table (~527 rows across 56 jurisdictions) so exact
-- cosine scan guarantees 100% recall per jurisdiction and lowers migrate RAM.

ALTER TABLE rules
    ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'unverified',
    ADD COLUMN IF NOT EXISTS checked_on TEXT,
    ADD COLUMN IF NOT EXISTS source_url TEXT,
    ADD COLUMN IF NOT EXISTS checked_by TEXT,
    ADD COLUMN IF NOT EXISTS template BOOLEAN NOT NULL DEFAULT FALSE;

DROP INDEX IF EXISTS idx_rules_embedding_hnsw;
