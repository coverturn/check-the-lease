# Check the Lease

A free AI tool that reads a US residential lease and flags clauses that may break that state's law. Every finding quotes the lease and names the statute.

**Live:** [checkthelease.com](https://checkthelease.com). Version 2 relaunched on 4 December 2026.

I defined the product, set up the evals and review process, and made every launch decision. AI coding agents wrote the code.

## What it does

- Upload a lease (a PDF with selectable text, a Word file or a text file) and pick the state.
- You get a report: what to check, what is missing, and questions to ask.
- Each finding quotes the lease line and names the law, with the statute wording one tap away.
- Works for renters and landlords, before or after signing. English and Spanish.
- No account. The lease is not stored. Usage analytics only if the visitor opts in.
- A guide page for every state, with that state's confirmed rules and free legal help.

It gives legal information, not legal advice.

## The law

- 540 confirmed rules across 54 of 56 jurisdictions (50 states, DC and five territories).
- Each rule is built from the official statute text, collected by code, in the statute's own words.
- Each place had two blind AI audits, then two rounds of independent specialist review.
- Every import is recorded in an append-only audit trail with the approver and the date.
- New Hampshire and Wisconsin are shown as "still checking". Their official sites could not be reached, so their old rules were not shipped.
- The engine runs with `CONFIRMED_ONLY=true`, so only audited rules can be used. If that setting is missing, it fails closed.

The law text is not in this repository. The audited pack (`packs/full`, `packs/audited`) and the front-end exports (`frontend/data/audited/*.json`) are git-ignored. `packs/sample` holds a small California sample for tests.

## How a scan works

An eight-step pipeline in `engine/pipeline/`:

1. **Ingest:** read the PDF, Word or text file, with upload size and work caps. Scanned PDFs with no text layer are refused with a clear message.
2. **Plan:** identify the contract type and the state.
3. **Extract:** pull out the clauses (rent, deposit, fees, entry, repairs, ending the tenancy and more).
4. **Analyse:** retrieve that state's rules for each clause and compare the clause only against them.
5. **Score:** severity and confidence for each finding.
6. **Self-check:** a second pass re-verifies each finding against the quoted lease text.
7. **Escalate:** low-confidence or high-severity items point the reader to free legal help.
8. **Output:** plain-English summary, findings sorted by severity, questions to ask.

A prompt is a request, not a guarantee, so the output is checked in code before it is returned:

- A citation that is not on file for the state is removed.
- A quote that does not appear in the uploaded lease is removed.
- A free-text guard drops any sentence that names a statute not on file or reads as legal advice.

## Where to look first

- **Citation and quote verifier:** [`engine/pipeline/citations.py`](engine/pipeline/citations.py) (`ground_analysis`), with the free-text guard in [`engine/pipeline/text_guard.py`](engine/pipeline/text_guard.py).
- **Eval harness:**
  - [`evals/run.py`](evals/run.py) and [`evals/scoring.py`](evals/scoring.py) run and score the suites.
  - [`evals/thresholds.yaml`](evals/thresholds.yaml) sets the pass marks.
  - The test leases and their labels are in [`evals/leases/`](evals/leases) and [`evals/leases-hard/`](evals/leases-hard).
  - Dated results are in [`evals/results/`](evals/results).
- **Decision log:**
  - `Decision` in [`engine/pipeline/models.py`](engine/pipeline/models.py), filled in by [`engine/pipeline/runner.py`](engine/pipeline/runner.py).
  - Every clause and finding records where it was kept or dropped and why, with no lease text.
  - [`evals/scoring.py`](evals/scoring.py) uses it to say at which step each missed issue was lost.

## Stack

- **Engine:**
  - Python 3.12 with FastAPI and Pydantic, on Google Cloud Run (scales to zero, at most two instances).
  - LLM calls go through Groq.
  - Spend cap, rate limits and shared-key auth.
- **Retrieval:**
  - Postgres 16 with pgvector on Cloud SQL.
  - Local embeddings (BAAI/bge-small-en-v1.5), with no third-party embedding API.
  - 16,132 statute sections are indexed across 54 jurisdictions.
- **Front end:**
  - React, TypeScript, Vite and Tailwind.
  - State pages are pre-rendered to static HTML.
  - Served on Cloudflare Workers, with a small proxy worker to the engine.
  - Security headers include a CSP with script hashes and HSTS.
- **Ops:**
  - GitHub Actions CI: ruff, mypy, pytest, vitest, axe accessibility tests, a secret scan, npm audit and a performance budget.
  - Workload Identity, so there are no long-lived cloud keys.
  - Secret Manager, and OpenTelemetry tracing with no lease text in traces or logs.

## Repository layout

```
engine/        Python engine: pipeline, retrieval, database, API, CLI
evals/         Eval harness, test leases, labels, thresholds, dated results
frontend/      React app and the proxy worker
packs/sample/  Small California sample pack used by the tests
scripts/law/   Statute collection and rule verification toolkit
infra/         Google Cloud setup and deploy scripts
docs/          Runbook, export schemas, cost notes
worker/        Version 1 API (Hono on Cloudflare Workers), config in wrangler.v1.jsonc
```

## Run the tests

Engine (Python 3.12):

```bash
python3.12 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
ruff check engine evals scripts
mypy engine evals scripts
pytest -m "not db and not live"
```

Database tests need Postgres 16 with pgvector (`docker compose up -d db`):

```bash
export DATABASE_URL=postgresql://...
python -m engine db migrate
pytest -m db
```

Front end (Node 22):

```bash
cd frontend
npm install
npm test
npm run build
```

Evals:

```bash
python -m evals.run --suite leases --smoke   # offline wiring check with a fake model
python -m evals.run --suite leases           # real model, needs GROQ_API_KEY
python -m evals.run --suite leases-hard
```

A real-model run writes dated JSON and markdown reports to `evals/results/`. A score below the thresholds exits non-zero.

Deploys are manual. There is no root `wrangler.jsonc` on purpose, so a push can never deploy the site by accident.

More detail: [`engine/README.md`](engine/README.md), [`docs/runbook.md`](docs/runbook.md) and [`SPEC.md`](SPEC.md).

---

Built by [Ishmael McCalla](https://ishmaelmccalla.com).
