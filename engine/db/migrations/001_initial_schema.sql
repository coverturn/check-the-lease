-- Initial Check the Lease 2.0 schema (SPEC.md section 8).
-- Note: scans and scan_steps deliberately contain NO column for document text.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pack_metadata (
    pack_id TEXT PRIMARY KEY,
    pack_version TEXT NOT NULL,
    contract_type TEXT NOT NULL,
    loaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS jurisdictions (
    code TEXT PRIMARY KEY,
    pack_id TEXT NOT NULL,
    name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rules (
    id TEXT PRIMARY KEY,
    pack_id TEXT NOT NULL,
    jurisdiction_code TEXT NOT NULL REFERENCES jurisdictions(code) ON DELETE CASCADE,
    text TEXT NOT NULL,
    citation TEXT,
    clause_types TEXT[] NOT NULL DEFAULT '{}',
    statute_refs TEXT[] NOT NULL DEFAULT '{}',
    applies_to TEXT[] NOT NULL DEFAULT '{}',
    embedding vector(384),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS statute_chunks (
    id TEXT PRIMARY KEY,
    pack_id TEXT NOT NULL,
    jurisdiction_code TEXT NOT NULL REFERENCES jurisdictions(code) ON DELETE CASCADE,
    statute_ref TEXT NOT NULL,
    citation TEXT NOT NULL,
    subsection TEXT NOT NULL DEFAULT '',
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    source_url TEXT NOT NULL,
    date_fetched DATE NOT NULL,
    embedding vector(384),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS programs (
    id TEXT PRIMARY KEY,
    pack_id TEXT NOT NULL,
    jurisdiction_code TEXT NOT NULL REFERENCES jurisdictions(code) ON DELETE CASCADE,
    name TEXT NOT NULL,
    org TEXT,
    who TEXT,
    what TEXT,
    category TEXT
);

CREATE TABLE IF NOT EXISTS scans (
    id UUID PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    jurisdiction_code TEXT,
    document_type TEXT,
    page_count INTEGER,
    flag_count INTEGER NOT NULL DEFAULT 0,
    confidence DOUBLE PRECISION,
    escalated BOOLEAN NOT NULL DEFAULT FALSE,
    duration_ms DOUBLE PRECISION,
    cost_usd DOUBLE PRECISION,
    model TEXT,
    pack_version TEXT,
    error_code TEXT
);

CREATE TABLE IF NOT EXISTS scan_steps (
    id BIGSERIAL PRIMARY KEY,
    scan_id UUID NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    step TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL,
    duration_ms DOUBLE PRECISION NOT NULL,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd DOUBLE PRECISION,
    status TEXT NOT NULL,
    model TEXT,
    error_code TEXT
);

CREATE TABLE IF NOT EXISTS feedback (
    id BIGSERIAL PRIMARY KEY,
    scan_id UUID REFERENCES scans(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    rating INTEGER,
    report_type TEXT NOT NULL,
    comment TEXT,
    user_shared_payload JSONB
);

CREATE INDEX IF NOT EXISTS idx_rules_jurisdiction
    ON rules (jurisdiction_code);

CREATE INDEX IF NOT EXISTS idx_rules_embedding_hnsw
    ON rules USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS idx_statute_chunks_jurisdiction
    ON statute_chunks (jurisdiction_code);

CREATE INDEX IF NOT EXISTS idx_statute_chunks_ref
    ON statute_chunks (statute_ref);

CREATE INDEX IF NOT EXISTS idx_statute_chunks_embedding_hnsw
    ON statute_chunks USING hnsw (embedding vector_cosine_ops);
