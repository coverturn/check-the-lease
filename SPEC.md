# Check the Lease 2.0: SPEC

Status: approved by Ishmael, 29 November 2026.
Written from commit `f19e57c` of `coverturn/check-the-lease` (34 commits).

## 1. What we are building

A Python engine that reads a contract through an eight-step pipeline, checks it against a pack of statute-cited rules, and returns flags with quotes, citations, severity and confidence. Check the Lease is the first product on the engine. CheckTheOffer will be the second, built by swapping the pack.

It flags and explains. It never gives legal advice.

Not in scope for 2.0: accounts, payments, an MCP server, fine-tuning, Kubernetes, a front-end rewrite.

## 2. Where the code is today

Today the whole analysis is one model call. The front end posts a file to a Cloudflare Worker, the Worker pulls out the text, puts every rule for the chosen state into one prompt, and the model returns the full result as JSON. Code then removes any citation or quote it cannot verify.

| Step | Today | Where | Verdict |
|---|---|---|---|
| 1. Ingest | PDF (unpdf) and plain text. 25 MB cap. Checks the PDF magic number. No Word, no photos, no text recognition, no malware scan. Text is cut at 45,000 characters. | `worker/index.ts` `extractLeaseText`, `worker/prompts.ts` | Partial |
| 2. Plan | Nothing. The user picks the state and perspective on the upload form. A document that is not a lease is analysed anyway. | `worker/schema.ts` `IntakeSchema` | Missing |
| 3. Extract | Inside the single model call: 6 to 10 key terms, each with a quote. | `worker/prompts.ts` | Fused into one call |
| 4. Analyse | Same call. All rules for the state (4 to 11 of them) go into the prompt. No retrieval. | `worker/states.ts` `buildStateContext` | Fused, no retrieval |
| 5. Score | Same call. The model picks low, medium or high. No confidence level. | `worker/schema.ts` `SeveritySchema` | Partial |
| 6. Self-check | Code check only: a citation not on file for the state is removed, a quote not found in the lease is removed. No second model pass. | `worker/citations.ts` `groundAnalysis` | Partial. The strongest piece. Port it as it is. |
| 7. Escalate | Nothing. General disclaimers only. | none | Missing |
| 8. Output | Same call. JSON checked with zod. English and Spanish. | `worker/schema.ts`, `frontend/src/pages/results.tsx` | Fused |

Also today:
- Chat (`/api/chat`): streaming, with the state's rules and the scan result pasted into the prompt. No retrieval.
- Nothing is stored on the server. Results live in the browser's session storage. The API also returns the first 3,000 characters of the lease text to the browser.
- No rate limit or spending cap of our own. Groq's per-minute limit is the only brake.
- 53 tests (vitest) in GitHub Actions. Deploys are done by Cloudflare Workers Builds, not by the Actions workflow.
- The rule data is duplicated: `worker/data/state-previews.json` and `frontend/src/data/state-previews.json` are identical.
- `frontend/index.html` loads the Cloudflare Web Analytics beacon while `privacy.tsx` says "no analytics pixels" and "no third-party tracking scripts".
- `frontend/attached_assets/` holds stock photos in a public repo. Check their licence allows that.

### Facts about the rule data that shape this spec

- 527 rules, 56 jurisdictions, 526 with a citation. Confirmed by script.
- Each rule is two fields: `text` and `citation`. There is no rule ID, no category, no severity, and **no statute text**.
- 4 to 11 rules per jurisdiction. 283 help programmes sit in the same file.

Two consequences:
1. Every rule needs an ID and a clause type before it can be retrieved or scored.
2. With at most 11 rules per state, retrieval over the rules alone narrows very little. Retrieval becomes real, and honest to describe in an interview, once the statute text behind each citation is in the store. That text has to be collected from official state sources. It is the biggest data job in the build (step 3).

## 3. Target architecture

```
Browser
  |  React front end (Cloudflare, static)
  |  PostHog events (no document text, ever)
  v
Cloudflare Worker (thin): serves the site, forwards /api/* to the engine,
  applies edge rate limits. No model calls, no rules.
  v
Engine: Python 3.12, FastAPI, Docker image on Cloud Run
  |-- pipeline: ingest > plan > extract > analyse > score > self-check > escalate > output
  |-- model wrapper: Groq today, swappable
  |-- pack loader: sample pack (public) or full pack (private, by config)
  |-- tracing: every step and every model call
  v
Cloud SQL: PostgreSQL + pgvector (rules, statute text, scan metadata, traces, feedback)
Secret Manager (keys)   Cloud Logging and Cloud Trace
```

The Worker stays in front so the site and API share one origin, the engine address is not public, and the switch-over and roll-back are one deploy each.

## 4. Repo layout

```
engine/
  app/            FastAPI routes, settings, rate limits
  pipeline/       one module per step, plus the runner
  llm/            model wrapper
  retrieval/      embeddings, vector search
  packs/          pack loader and pack schema
  tracing/
  tests/
  Dockerfile
packs/sample/     one state, public
evals/            lease set, labels, runner, results
frontend/         existing React app, reorganised
worker/           thin proxy after switch-over
infra/            Cloud Run, Cloud SQL, IAM set-up scripts
.github/workflows/
SPEC.md  BUILD-LOG.md  PLAYBOOK.md  SECURITY.md  README.md  LICENSE
```

The private repo holds the full pack: all rules, all statute text, tuned prompts. The engine loads whichever pack `PACK_PATH` points at.

## 5. Pack format

A pack is a folder. Nothing in the engine mentions leases.

```
pack.yaml            id, name, contract type, jurisdictions, clause types,
                     required disclaimers, output languages
rules/CA.yaml        one file per jurisdiction
statutes/CA/*.md     statute text, one file per section, with source URL and date fetched
prompts/*.md         one prompt per pipeline step
programs/CA.yaml     help programmes (optional)
```

A rule:

```yaml
- id: us-lease.CA.003          # stable, never reused
  text: "Security deposit must be returned within 21 days of move-out..."
  citation: "Cal. Civ. Code § 1950.5"
  clause_types: [deposit]
  statute_refs: [CA/civ-1950.5]
  applies_to: [renter, landlord]
```

Clause types for the lease pack: rent, deposit, fees, term, renewal, termination, entry, repairs, utilities, pets, disclosures, retaliation, eviction, other.

Migration: a script turns `state-previews.json` into this format and asserts the totals are still 527 rules, 56 jurisdictions, 526 cited. Clause types are proposed by a model and checked by Ishmael.

## 6. The pipeline

Each step is a function with typed input and output (Pydantic). Each can be run and tested on its own. The runner records a trace entry per step.

| Step | Input | Output | Model? |
|---|---|---|---|
| 1. Ingest | file bytes | `Document`: text, pages, method used (pdf text, docx, ocr), quality score | No |
| 2. Plan | `Document`, intake | `Plan`: is this the pack's contract type, jurisdiction (checked against the text), clause types to look for, perspective, language | Yes, small |
| 3. Extract | `Document`, `Plan` | `Clause[]`: type, exact quote, position, extracted value | Yes |
| 4. Analyse | `Clause[]`, `Plan` | `Finding[]`: clause, retrieved rules and statute passages with scores, what conflicts or is missing | Yes, one call per clause, after retrieval |
| 5. Score | `Finding[]` | severity and confidence per finding | Code, from rule data, retrieval score and self-check |
| 6. Self-check | `Finding[]`, `Document` | findings marked verified or dropped | Code first (ported `citations.ts`), then a second model pass |
| 7. Escalate | scored findings, `Plan`, `Document` | findings marked "get this checked by a professional", plus scan-level warnings | Code |
| 8. Output | everything | plain-English summary, sorted flags, missing protections, questions, next steps | Yes |

**Order of execution (changed 30 November after the audit):** Self-check runs before Score, so that whether the second pass agreed can count as evidence in the confidence score. The eight steps are the same. The order is ingest, plan, extract, analyse, self-check, score, escalate, output.

Rules that hold throughout:
- **Ingest:** PDF, Word (.docx), images and scanned PDFs. Text recognition runs inside the container (Tesseract), so no extra company sees the document. File type is checked by content, not by name. Size and page caps. Malware scan before parsing. Parsing runs in a separate process with a time limit.
- **Long documents:** no silent cut at 45,000 characters. Text is split by section, and nothing is dropped without telling the user.
- **Analyse:** retrieval is filtered by jurisdiction and clause type first, then ranked by vector similarity. The model sees only what was retrieved. A citation can only come from a retrieved rule.
- **Self-check:** the existing citation and quote checks move to Python with their tests. The second model pass answers one question per finding: does the quoted text support this flag under this rule?
- **Escalate triggers:** low confidence, high severity, unknown or mismatched state, not a lease, poor text recognition, suspected prompt injection.
- **Document text is data, never instructions.** It is fenced in every prompt, every model output must match a schema, and the engine has no tools that can act on the outside world.
- **Kept from version 1:** English and Spanish, renter, landlord or both, the parent option, missing protections, questions to ask.

## 7. Retrieval

- PostgreSQL with pgvector. Two tables carry vectors: `rules` and `statute_chunks`.
- Embeddings come from an open-weight model that runs inside the engine container. Groq is used for generation only. The exact model is chosen in step 3 after checking what is current.
- Analyse uses it per clause. "Ask about your lease or your state's law" uses it per question, and answers only from retrieved passages, with citations, or says it does not know.
- Retrieval is scored on its own in the evals: for each labelled clause, did the right rules come back in the top results?

## 8. Data model

| Table | Holds | Document text? |
|---|---|---|
| `jurisdictions`, `rules`, `statute_chunks`, `programs` | The loaded pack | No |
| `scans` | ID, time, state, document type, page count, flag counts, confidence, escalations, duration, cost, model, pack version, error code | No |
| `scan_steps` | One row per step and per model call: timings, tokens, cost, status | See decision 1 |
| `feedback` | Rating, "wrong result" reports | Only what the user chooses to send |

Default: the uploaded file and its text live in memory for the request and are then gone. Results stay in the browser, as now.

## 9. API

| Route | Does |
|---|---|
| `POST /v1/scans` | Upload plus intake. Streams step-by-step progress, then the result. |
| `POST /v1/ask` | Question plus state, and optionally the scan result. Streams an answer with citations. |
| `POST /v1/feedback` | Rating or wrong-result report. |
| `DELETE /v1/scans/{id}` | Deletes everything held for that scan. |
| `GET /healthz` | Health check. |

The result keeps the field names the results page already reads (`key_terms`, `potential_issues`, `missing_protections`, `questions`) and adds `confidence`, `escalated`, `rule_ids` and `summary`. Errors never contain provider messages.

Limits: per-IP rate limits at the edge and in the engine, a daily spending cap on model calls, and a clear "busy, try again" message when either is hit.

## 10. Tracing and monitoring

- Every scan has a trace: one span per step, one per model call, with model, tokens, cost, time and outcome.
- OpenTelemetry into Cloud Trace and Cloud Logging. No extra vendor.
- Alerts: error rate, slow scans, daily spend. Budget alert on the Google Cloud account from day one.

## 11. Evals

- 30 to 50 leases, public or synthetic only. Labels by Ishmael, by hand.
- Scores: caught, missed, invented. Retrieval scored separately. Prompt-injection documents included.
- A small set runs on every pull request. The full set runs on main and on any prompt, model or pack change. Results are committed to `evals/results/`.
- A drop below the agreed thresholds fails the build.

## 12. CI/CD

GitHub Actions on every change: lint (ruff), types, unit tests, evals, dependency audit, secret scan, code scan, Docker build. On merge to main: build the image, deploy to Cloud Run, smoke test. GitHub authenticates to Google Cloud without a stored key (Workload Identity Federation). Dependabot on.

## 13. Security, privacy, analytics

Built to `claude/data-and-security-standard.md`. The spec adds nothing to it and removes nothing. `SECURITY.md` carries the threat model and one test per OWASP LLM risk. PostHog events are sent from the front end and carry scan metadata only. The privacy page is rewritten to match what the code does, and the current beacon mismatch is fixed.

## 14. Front end

Audit of the live site on 29 November 2026: `claude/ctl2-frontend-audit-2026-11-29.md`. The visual design stays. The structure changes.

**Site map**

| Address | Job | Notes |
|---|---|---|
| `/` | Check a lease | Headline says what the tool does. File drop and state picker in the first screen. Sample report link. Three proof points. Short "how it works". Three screens at most on a phone. |
| `/results/{id}` | Read the result | One-paragraph summary first. Flags sorted by severity, each with the lease quote next to the law. Copy, export, "report a wrong result". Disclaimer. |
| `/states` | Find a state | Search plus list of 56. |
| `/states/{state}` | One state's rules and help | That state's rules with citations, its legal aid and help programmes, "ask about this state's law", and a "check a lease from this state" button. |
| Footer only | How it works, build log, about, privacy, terms | |

**Rules**
- Navigation is three items: logo, State guides, Check my lease. Plus the language switch.
- A first scan needs two things only: the file and the state. The Plan step reads the state from the lease and asks the user to confirm. Renter or landlord, signing stage and the four personal options are optional and default to renter, before signing.
- `/upload` goes away. Old links redirect to `/`.
- `/resources` goes away. Its content moves into the state pages, with national help on `/states`. Old links redirect.
- The floating chat button on every page is replaced by "ask" on the results page and the state pages.
- Every page has its own title and description. State pages are built as static HTML at build time so search engines can read them. `sitemap.xml` and `robots.txt` are generated. No framework change.
- One copy of the state data, served by the engine or built into the state pages. Not two copies.
- Phone first. Every page is checked at 375 pixels wide.
- PostHog events on every step, as in the standard.

## 15. Switch-over

Version 2 runs on a separate address until it passes the pre-launch checklist. The live site is not touched. Switch-over is one Worker deploy. Roll-back is redeploying the previous Worker version.

## 16. Build order

As in the brief: Python engine running locally on the existing rules, then the vector store and retrieval, then evals, then Docker and Google Cloud with CI/CD and tracing, then the site, then security and switch-over, then the playbook.

## 17. Decisions made (Ishmael, 29 November 2026)

1. **Traces and document text.** In production, traces hold timings, costs and structured results but no lease text. Full input and output is captured only on eval runs (synthetic leases) and when a user ticks "send this scan so it can be checked" on a wrong-result report, deleted after 30 days.
2. **Statute text.** Collect the text behind all 526 citations from official state sources, with the source link and date fetched on each.
3. **Licence for the public repo.** PolyForm Noncommercial 1.0.0.
4. **Sample state for the public pack.** California.

Also agreed: Google's coding tool writes the code from task prompts in `prompts/`. Claude writes the prompts, reviews every pull request against this spec and keeps `BUILD-LOG.md`. Work is done in full-day blocks.

Still open: the repo is at `coverturn/check-the-lease`. Chat 3 owns the move to the personal account.
