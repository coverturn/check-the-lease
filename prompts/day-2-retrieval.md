# Day 2 task: database, vector store and retrieval

You are working in the repository `check-the-lease`. Read `SPEC.md` in full first, especially sections 5, 7, 8 and 17. It is the source of truth. If this task and the spec disagree, or anything is unclear, stop and ask. Do not guess.

## Goal
Replace the in-memory retriever with real retrieval: PostgreSQL with pgvector, running locally in Docker, holding the rules and statute text as embeddings. The engine from day 1 keeps working exactly as before from the outside.

## Ground rules
- Start from the local branch `v2-engine`. Create a new branch called `v2-retrieval` from it. Never commit or push to `main`.
- Do not change anything in `worker/` or `frontend/`.
- Do not deploy anything. No cloud today.
- Never ask for, print or write an API key or a database password into a committed file. Local database settings come from environment variables with safe local defaults, and `.env` stays git-ignored.
- Do not install system software. If Docker is not installed or not running on this machine, stop and report that. Do not try another route.
- Small commits, one per numbered item. Type hints and a short docstring on every module.
- Simple, readable code. The owner must be able to explain every line.

## Build these, in this order

### 1. Local database
- `docker-compose.yml` at the repo root with one service: PostgreSQL with the pgvector extension. Named volume. Port bound to localhost only.
- `engine/db/`: connection handling and plain SQL migrations in numbered files, plus a tiny runner (`python -m engine db migrate`). No heavy ORM.
- Tables from `SPEC.md` section 8: `jurisdictions`, `rules`, `statute_chunks`, `programs`, `scans`, `scan_steps`, `feedback`. `rules` and `statute_chunks` have a vector column and a suitable index. `scans` and `scan_steps` have no column that can hold document text.

### 2. Embeddings
- `engine/retrieval/embeddings.py`: an interface with one method that turns a list of texts into vectors, plus one implementation using a small open-weight sentence-embedding model that runs locally in the Python process. No embedding API calls to any outside company.
- Choose the model yourself. In the pull request say which one, its licence, its vector size, its download size, and why you chose it.
- A `FakeEmbedder` for tests that is deterministic and needs no download.

### 3. Pack loading into the database
- `python -m engine db load-pack` reads the pack at `PACK_PATH`, embeds every rule and statute chunk, and upserts them. Running it twice must not create duplicates. It records the pack version.
- It prints how many jurisdictions, rules and statute chunks were loaded.

### 4. Statute text collector, California only
- `scripts/collect_statutes.py --jurisdiction CA` reads the California rules, and for each cited section fetches the statute text from the official California legislature website only. No third-party legal sites.
- Each section is saved under the pack's `statutes/CA/` as a markdown file with front matter: citation, source URL, date fetched. The file body is the statute text only, unchanged.
- Be polite: one request at a time, a pause between requests, a clear user agent, and respect robots.txt. If the site refuses or a section cannot be found, record it in `review/statutes-missing.csv` and carry on. Never invent or paraphrase statute text.
- Fill `statute_refs` on the California rules to point at the saved files.
- Split statute text into chunks by subsection for embedding, keeping the citation on every chunk.
- Design the script so other states can be added later as small per-state source modules. Do not build the other states today.

### 5. The pgvector retriever
- `engine/retrieval/pgvector.py` implements the existing retriever interface from day 1. Nothing outside `engine/retrieval/` changes its imports.
- It filters by jurisdiction first, then by clause type when the rule has clause types, then ranks by vector similarity. It returns rules with scores, and the best matching statute passages for each rule.
- The retriever used is chosen by configuration: in-memory when no database is configured, pgvector when one is.
- Analyse passes the retrieved statute passages to the model along with the rules. A citation may still only come from a retrieved rule.

### 6. Ask
- `POST /v1/ask`: a question, a state, and optionally a scan result. It retrieves rules and statute passages, then answers only from them, with citations, in the same "legal information, never legal advice" voice. If nothing relevant is retrieved it says it does not know. Streaming is not needed today.
- The question text is never logged and never stored.

### 7. Retrieval evaluation harness
- `evals/retrieval/`: a small file format for cases (clause text, jurisdiction, expected rule IDs) and a runner that reports recall at 3 and at 5 and the mean reciprocal rank, and writes the results to `evals/results/`.
- Add 10 California cases written from the existing California rules so the harness can be shown working. Mark them clearly as starter cases. The real labelled set comes later from the owner.

### 8. Tests and CI
- Unit tests for everything above using `FakeEmbedder`. Tests that need a real database are marked and run against a PostgreSQL service container in CI.
- Extend the engine job in `.github/workflows/ci.yml` to start that service and run the database tests. Leave the existing worker job alone.

## Not today
No cloud. No Dockerfile for the engine itself. No statute text for states other than California. No front-end changes. No analytics. No text recognition. No malware scan.

## Done means
1. `ruff check engine` and `pytest` pass with no network and no database.
2. With `docker compose up -d`: `python -m engine db migrate` then `PACK_PATH=packs/sample python -m engine db load-pack` succeed, and a second `load-pack` creates no duplicates.
3. The marked database tests pass against the local database.
4. `python scripts/collect_statutes.py --jurisdiction CA` saves statute files with source URLs and dates, and anything it could not fetch is listed in `review/statutes-missing.csv`.
5. The retrieval eval runs on the 10 starter cases and prints recall at 3, recall at 5 and mean reciprocal rank.
6. `npm test` at the repo root still shows 53 tests passing.
7. `git status` shows no key, no `.env`, nothing from `packs/full/`.

## Finish
Do not try to push. Commit everything on `v2-retrieval` and finish with a short report: what was built, what was left out and why, every departure from `SPEC.md`, the embedding model choice, the output of each Done check, and anything you were unsure about.
