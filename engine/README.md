# Check the Lease 2.0 Engine

Local Python 3.12 engine that runs the eight-step contract analysis pipeline against a rule pack.

## Requirements

- Python 3.12+
- A `GROQ_API_KEY` environment variable for live scans (never commit keys or `.env` files)

## Install

From the repository root:

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
```

## Migrate rules

Generate `packs/full/` (gitignored) and `packs/sample/` (California, committed) from `worker/data/state-previews.json`:

```bash
python scripts/migrate_rules.py
```

When `GROQ_API_KEY` is set, the script proposes `clause_types` via Groq, caches them so repeat runs do not re-call the model, and writes `review/clause-types.csv` for human review. Without `GROQ_API_KEY`, `clause_types` is left empty.

## Test and lint

Offline unit tests (no network required; live tests are skipped unless `GROQ_API_KEY` is set):

```bash
ruff check engine
pytest
```

To run the live Groq test against the sample California lease:

```bash
GROQ_API_KEY=... pytest -m live
```

## Run the CLI

```bash
PACK_PATH=packs/sample GROQ_API_KEY=... python -m engine scan frontend/public/sample-lease.pdf --state CA
```

Optional flags: `--perspective renter|landlord|both`, `--stage before|already`, `--language en|es`.

## Run the API server

```bash
PACK_PATH=packs/sample GROQ_API_KEY=... uvicorn engine.app.main:app --reload --port 8000
```

Endpoints:

- `GET /healthz` — health check
- `POST /v1/scans` — multipart form upload (`file` + intake fields) returning JSON scan results
- `POST /v1/ask` — grounded Q&A over retrieved rules and statute passages (question text is never logged or stored)

## Local pgvector database

Start PostgreSQL with pgvector locally (bound to `127.0.0.1` only):

```bash
docker compose up -d
python -m engine db migrate
PACK_PATH=packs/sample python -m engine db load-pack
```

Set `DATABASE_URL=postgresql://ctl@127.0.0.1:5432/check_the_lease` to switch the engine from the in-memory retriever to `PgVectorRuleRetriever` and to run the marked database tests:

```bash
DATABASE_URL=postgresql://ctl@127.0.0.1:5432/check_the_lease pytest -m db
```

## Collect California statute texts and run retrieval evals

```bash
python scripts/collect_statutes.py --jurisdiction CA
DATABASE_URL=postgresql://ctl@127.0.0.1:5432/check_the_lease python -m evals.retrieval.runner
```

## Law toolkit (`scripts/law`) and audited rule workflow

All official-law collection and checks share one polite HTTP client (`scripts/law/http.py`: clear `User-Agent`, timeout, bounded retries, same-host redirects, and `robots.txt` compliance).

```bash
# 1) Collect official statute text (one section page, whole chapter HTML, or official PDF via pdftotext)
python -m scripts.law collect page --url <URL> --out packs/full/statutes/TX/prop-92.103.md \
  --citation "Tex. Prop. Code § 92.103" --collected-by owner
python -m scripts.law collect chapter --url <CHAPTER_URL> --out-dir packs/full/statutes/TX \
  --section-regex '^Sec\.\s+(\d+\.\d+)\.' --citation-prefix "Tex. Prop. Code §" --slug-prefix prop- --collected-by owner
python -m scripts.law collect pdf --url <PDF_URL> --out-dir packs/full/statutes/ND \
  --section-regex '^(\d+-\d+-\d+\.\d+)\.' --citation-prefix "N.D. Cent. Code §" --slug-prefix ndcc- --collected-by owner

# 2) Check collected statute integrity, completeness, and rule quotes
python -m scripts.law integrity --statutes-dir packs/full/statutes --report-out integrity.json
python -m scripts.law completeness --statutes-dir packs/full/statutes
python -m scripts.law quotes --rules-file rewrite/TX-final-rules.yaml --statutes-dir packs/full/statutes/TX
python -m scripts.law tracker --pack-path packs/full --integrity-report integrity.json

# 3) Daily check runner (report-only by default; exit 0=unchanged, 1=changed, 2=unreachable)
#    Downgrading stays in the Day-11 path and runs only with an explicit --apply flag.
python -m scripts.law daily --pack packs/sample --report law-daily-report.md

# 4) Review before import, batch dry-run, audited import, finalize, audit trail, and JSON export
#    Supports both packs/audited/<ST>/final-rules.yaml (with beside statutes/*.md) and flat files.
python -m scripts.law quotes --rules-file packs/audited/TX/final-rules.yaml
python -m engine rules diff packs/audited/TX/final-rules.yaml --place TX
python -m engine rules import-dir packs/audited --dry-run --approved-by owner --approved-on 2026-12-01
python -m engine rules import packs/audited/TX/final-rules.yaml --place TX --approved-by owner --approved-on 2026-12-01 --approval-stage provisional
python -m engine rules finalize --place TX --approved-by owner --approved-on 2026-12-01
python -m engine rules history --place TX
python -m engine rules export --place ALL --pack-path packs/full --out-dir exports/

# 5) Local end-to-end preview on packs/audited with a throwaway local DB (no cloud)
scripts/audited_preview.sh /tmp/audited-preview-out owner 2026-12-01
```

Notes:
- In `packs/audited/<ST>/final-rules.yaml`, `text: null` marks a rule retired, and quotes are matched after collapsing whitespace against `packs/audited/<ST>/statutes/*.md`.
- Rules carry `approval_stage` (`provisional` by default on import, promoted to `final` via `rules finalize`), optional `review_by` / `review_reason` for future-effective laws (surfaced in `scripts.law tracker` and `coverage.json` whenever within 60 days or past), optional Spanish text (`plain_es`, `full_es`), and free-text `gaps` notes.
- Exported `<PLACE>.json` and `coverage.json` files self-validate against [docs/schemas/place-rules.schema.json](../docs/schemas/place-rules.schema.json) and [docs/schemas/coverage.schema.json](../docs/schemas/coverage.schema.json) and fail loudly on any contract violation.
- Every real rule import and `finalize` appends immutable rows to `rule_import_audit` (enforced append-only by a PostgreSQL trigger; view via `python -m engine rules history --place <ST>`).
- `GET /v1/coverage` and `coverage.json` compute totals directly from PostgreSQL when `DATABASE_URL` / `--database-url` is configured (`places_with_confirmed_rules`, `confirmed`, `not_confirmed`, `retired`, per-place counts plus `last_checked`, and `review_due`).
- With `CONFIRMED_ONLY=true`, both `provisional` and `final` confirmed rules are included (labeled with `approval_stage`), while unconfirmed, retired, and mid-way fingerprint-downgraded rules are blocked across retrieval, analysis, citation grounding, and output.
- The GitHub Actions workflow `.github/workflows/law-daily-check.yml` is manual-trigger only (`workflow_dispatch`, no schedule).
