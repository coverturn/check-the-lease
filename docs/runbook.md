# Check the Lease Engine Runbook

Operator guide with exact commands for running locally, auditing/importing a jurisdiction, exporting schema-validated front-end JSON, running the daily source check, and rolling back an import using the append-only audit table.

> **Important:** `packs/audited/` and `packs/full/` are gitignored and must never be committed to this public repository.

---

## 1. Run Locally

### Install dependencies

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
```

### Start local PostgreSQL + pgvector, migrate, and load a pack

```bash
docker compose up -d
export DATABASE_URL="postgresql://ctl:ctl@127.0.0.1:5432/check_the_lease"
python -m engine db migrate
PACK_PATH=packs/sample python -m engine db load-pack
```

### Run the local API server

```bash
PACK_PATH=packs/sample GROQ_API_KEY=... uvicorn engine.app.main:app --reload --port 8000
```

Verify health and DB-backed coverage:

```bash
curl -s http://127.0.0.1:8000/healthz
curl -s http://127.0.0.1:8000/v1/coverage | python3 -m json.tool
```

### Run the one-command throwaway preview on `packs/audited` (no cloud)

Creates a throwaway local database, runs `rules import-dir` (failing loudly on any refused rule), exports schema-validated JSON + `coverage.json`, prints coverage totals, and drops the throwaway database on exit:

```bash
scripts/audited_preview.sh /tmp/audited-preview-out owner 2026-12-01
```

### Run offline tests, evals, and cost/speed report

```bash
make lint
make test
make eval                  # runs scripts/run_evals.sh offline against fixtures
make cost-report           # regenerates docs/scan-cost.md from recorded fixtures
```

---

## 2. Import a Place

Audited rule files sit at `packs/audited/<ST>/final-rules.yaml` with collected statute files beside them at `packs/audited/<ST>/statutes/*.md`. A rule entry with `text: null` marks that rule retired.

### Step 1: Verify every quote matches its statute file (whitespace-collapsed)

```bash
python -m scripts.law quotes --rules-file packs/audited/TX/final-rules.yaml
```

### Step 2: Review rule-by-rule diff against the database (read-only, no writes)

```bash
python -m engine rules diff packs/audited/TX/final-rules.yaml --place TX
```

### Step 3: Run batch dry-run across `packs/audited` (validates every place, writes nothing)

```bash
python -m engine rules import-dir packs/audited --dry-run \
  --pack-path packs/full \
  --approved-by owner \
  --approved-on 2026-12-01
```

### Step 4: Import one place (defaults to `--approval-stage provisional`)

```bash
python -m engine rules import packs/audited/TX/final-rules.yaml \
  --place TX \
  --pack-path packs/full \
  --approved-by owner \
  --approved-on 2026-12-01 \
  --approval-stage provisional
```

Every real import appends one immutable row per affected rule to `rule_import_audit` (when `DATABASE_URL` or `--database-url` is set).

### Step 5: Load the updated pack into PostgreSQL

```bash
PACK_PATH=packs/full python -m engine db load-pack
```

### Step 6: Promote a place from `provisional` to `final` after review

```bash
python -m engine rules finalize \
  --place TX \
  --approved-by owner \
  --approved-on 2026-12-01 \
  --pack-path packs/full
```

`finalize` updates the pack YAML and PostgreSQL `rules.approval_stage` to `final` and appends immutable `action='finalize'` rows to `rule_import_audit`.

---

## 3. Export Per-Place JSON and `coverage.json`

Every export self-validates its output against `docs/schemas/place-rules.schema.json` and `docs/schemas/coverage.schema.json` and fails loudly before writing if any field violates the contract.

Export all places plus DB-computed `coverage.json`:

```bash
python -m engine rules export \
  --place ALL \
  --pack-path packs/full \
  --out-dir exports/ \
  --require-db
```

Export a single place:

```bash
python -m engine rules export \
  --place TX \
  --pack-path packs/full \
  --out-dir exports/ \
  --require-db
```

---

## 4. Run the Daily Source Check

### Report-only check (default — never modifies files)

Re-downloads each official source politely, compares SHA-256 fingerprints, and writes a Markdown summary listing unchanged, changed (with affected rule IDs), and unreachable sources:

```bash
python -m scripts.law daily \
  --pack packs/full \
  --report law-daily-report.md
```

Exit codes:
- `0` — all sources reachable and unchanged
- `1` — one or more sources changed
- `2` — one or more sources unreachable

### Explicitly apply Day-11 downgrades when changes are confirmed

Downgrading affected rules to `not_confirmed` runs **only** with `--apply`:

```bash
python -m scripts.law daily \
  --pack packs/full \
  --report law-daily-report.md \
  --apply
```

### Check upcoming/overdue `review_by` dates (within 60 days or past)

```bash
python -m scripts.law tracker --pack-path packs/full
```

> **GitHub Actions:** `.github/workflows/law-daily-check.yml` is manual-trigger only (`workflow_dispatch`, no cron schedule).

---

## 5. Roll Back an Import Using the Append-Only Audit Table

`rule_import_audit` is strictly **append-only**: a PostgreSQL trigger forbids `UPDATE` and `DELETE`. Rolling back an import never erases audit history — it identifies the prior approved rule file by `source_file_sha256`, re-imports it, and appends a new audit trail entry.

### Step 1: Inspect the append-only audit history for the place

```bash
python -m engine rules history --place TX
```

Note the `Source SHA-256`, `Approved On`, and `Old Hash` / `New Hash` columns for the good import you want to restore.

### Step 2: Confirm your prior audited rule file matches the recorded `source_file_sha256`

```bash
shasum -a 256 /path/to/archive/TX-2026-11-20-final-rules.yaml
```

### Step 3: Preview the exact rollback diff against the database (read-only)

```bash
python -m engine rules diff /path/to/archive/TX-2026-11-20-final-rules.yaml --place TX
```

### Step 4: Re-import the prior approved file (appends new immutable audit rows)

```bash
python -m engine rules import /path/to/archive/TX-2026-11-20-final-rules.yaml \
  --place TX \
  --pack-path packs/full \
  --approved-by owner \
  --approved-on 2026-12-02 \
  --approval-stage final
```

### Step 5: Reload PostgreSQL, re-export JSON, and verify the new audit rows

```bash
PACK_PATH=packs/full python -m engine db load-pack
python -m engine rules export --place ALL --pack-path packs/full --out-dir exports/ --require-db
python -m engine rules history --place TX --limit 20
```
