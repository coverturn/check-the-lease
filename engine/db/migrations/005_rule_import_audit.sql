-- Append-only audit trail for every real rule import.
-- Nothing in this table is ever updated or deleted (enforced by trigger).

CREATE TABLE IF NOT EXISTS rule_import_audit (
    id BIGSERIAL PRIMARY KEY,
    rule_id TEXT NOT NULL,
    place TEXT NOT NULL,
    old_text_hash TEXT,
    new_text_hash TEXT,
    approved_by TEXT NOT NULL,
    approved_on DATE NOT NULL,
    source_file_sha256 TEXT NOT NULL,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rule_import_audit_place_time
    ON rule_import_audit (place, imported_at DESC, id DESC);

CREATE OR REPLACE FUNCTION forbid_rule_import_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'rule_import_audit is append-only; % is forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_rule_import_audit_no_update_delete ON rule_import_audit;
CREATE TRIGGER trg_rule_import_audit_no_update_delete
BEFORE UPDATE OR DELETE ON rule_import_audit
FOR EACH ROW
EXECUTE FUNCTION forbid_rule_import_audit_mutation();
