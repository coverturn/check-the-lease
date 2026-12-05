-- Add approval_stage (provisional/final) and future-effective law review fields
-- (review_by, review_reason) to rules, plus action/approval_stage metadata to the
-- append-only rule_import_audit table.

ALTER TABLE rules
    ADD COLUMN IF NOT EXISTS approval_stage TEXT,
    ADD COLUMN IF NOT EXISTS review_by TEXT,
    ADD COLUMN IF NOT EXISTS review_reason TEXT;

ALTER TABLE rule_import_audit
    ADD COLUMN IF NOT EXISTS action TEXT NOT NULL DEFAULT 'import',
    ADD COLUMN IF NOT EXISTS approval_stage TEXT;
