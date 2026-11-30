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
