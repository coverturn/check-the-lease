# Day 2b task: first live run, clause types, statute route

You are working in the repository `check-the-lease`. `SPEC.md` is the source of truth. If anything is unclear, stop and ask.

## Goal
Until now the engine has only run against a fake model. Run it against the real one, fix what breaks, and measure what a scan costs.

## Ground rules
- Create the branch `v2-live` from your local `v2-retrieval`. Never commit to `main`. Do not push. Do not change `worker/` or `frontend/`.
- A file named `.env` in the repo folder holds the keys. Never open it, print it, log it or copy any value from it. Load it into the process environment in the same shell as the command, without displaying it. No command you run may echo a key.
- This task spends real money in small amounts. Do not loop. No more than 12 full scans in total across this task.
- Small commits. Type hints and docstrings as before.

## Do these, in order

### 1. Live scan
- Run the live test and `python -m engine scan frontend/public/sample-lease.pdf --state CA`, first with the in-memory retriever, then with the database running and the pgvector retriever.
- Fix every bug this exposes, each with a test that would have caught it.
- Handle provider rate limits properly: on HTTP 429, wait for the time the provider gives and retry, with a ceiling, and surface a clear "busy" error if the ceiling is hit.

### 2. Measure
- For one scan, record: number of model calls, input and output tokens per step and in total, wall-clock time per step and in total, and the cost at the provider's listed price for the model (read the price from one constant in the model wrapper, with a comment saying where it came from and the date).
- Add these to the trace entries and print a one-line summary at the end of the CLI scan.
- Save the measurements to `evals/results/first-live-scan.json`. No lease text in that file.

### 3. Clause types
- Run `scripts/migrate_rules.py` with the key loaded so clause types are proposed for all 527 rules. The totals must still be 527, 56 and 526.
- Regenerate `review/clause-types.csv` and commit it and the California sample pack. `packs/full/` stays out of git.
- Reload the sample pack into the database and re-run the retrieval eval. Report the scores.

### 4. Statute text: find an official route for California
- The website refuses automated clients. Look for an official bulk download of the California codes published by the California Legislature itself. Third-party legal sites are not allowed.
- If an official bulk download exists and its terms allow it, change the collector to use it for the California sections the sample pack cites, saving each with its source and date as before. Do not download more than is needed.
- If there is no such route, stop this item and report what you found. Do not work around the bot challenge.

## Done means
1. A live California scan completes with both retrievers and returns valid JSON in which every quote appears in the lease and every citation is one the pack holds.
2. `evals/results/first-live-scan.json` exists with calls, tokens, time and cost.
3. Clause types are filled for all 527 rules and the totals are unchanged.
4. `ruff check engine` and `pytest` pass with no network. `npm test` still passes.
5. `git status` shows no key, no `.env`, nothing from `packs/full/`.

## Finish
Report: every bug found and fixed, the measurements, the retrieval scores after clause types, what happened with the statute route, and anything you were unsure about. Describe the scan result in counts only (how many clauses, findings by severity, escalations). Do not paste lease text.
