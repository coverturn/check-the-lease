# Stage 7 task: see the false alarms, harder tests, then cut the false alarms

You are working in the repository `check-the-lease`. `SPEC.md` is the source of truth. If anything is unclear, stop and ask.

## Why
The first eval run caught 21 of 23 planted issues but also produced 18 findings that were not planted, including 6 on two leases written to be clean. An independent read of the 10 lease cases confirmed the answer keys are sound and the clean leases are clean, so those are false alarms. The results file records how many extra findings there were but not what they were, so nobody can diagnose them. The test leases are also too easy: the planted clauses nearly quote the rules.

## Ground rules
- Create your branch from the newest local back-end branch and name it `v2-precision`. Never commit to `main`. Do not push. Do not change `worker/` or `frontend/`.
- `.env` holds the keys. Never open, print, log or copy it. Load it silently in the same shell as each command that needs it.
- No more than 80 full scans in total. Do not loop on failures.
- Every lease you write is synthetic, with invented names, addresses and amounts.
- **Do not loosen a threshold, delete a case, or edit an answer key to improve a score.** If you believe an answer key is wrong, list it in your report with your reasoning and leave it alone.

## Do these, in order

### 1. A second outdated rule
- Rule `us-lease.CA.001` says the security deposit is capped at two months' rent for unfurnished units and three for furnished. The statute text already collected in `packs/sample/statutes/CA/civ-1950.5.md` says, in subdivision (c)(1), one month's rent, with a two-month exception for certain small landlords in (c)(5), and (c)(6) says this does not apply to security collected before July 1, 2024. Rule `us-lease.CA.006` already states the current cap.
- Do not rewrite the rule's meaning yourself. Add a correction entry that marks `us-lease.CA.001` as `superseded_by: us-lease.CA.006` with the reason, the evidence and the date, and make the pack loader, the retriever and the eval scorer treat a superseded rule as inactive: it is not retrieved and not cited. Keep it in the data so the totals stay 527, 56 and 526, and report the count of active rules separately.
- Update the two answer keys that list `us-lease.CA.001` only if the correction mechanism requires it, and say so in the report.

### 2. Record what was flagged
- For every finding, the eval results must record: the title, clause type, severity, confidence, the rule IDs cited, whether it matched an expected issue, and the quote. These leases are synthetic, so quotes may be stored in eval results. Add a guard so this detail is only ever written by the eval runner and never by the production scan path, with a test.
- Write `evals/results/false-alarms-<date>.md`: one table of every unmatched finding across the lease suite, grouped by clause type and by rule.

### 3. Harder cases
Add 12 synthetic California cases to a new suite, `leases-hard`, all `status: draft`, `labelled_by: model`:
- 4 where the problem clause is written in ordinary landlord wording that does not echo the rule (for example a deposit described as "first month, last month and a refundable holding amount").
- 3 long ones, at least 3,000 words, with 15 or more clauses, where 2 or 3 problems are buried among routine terms.
- 3 "looks risky but is lawful" cases: clauses that sound harsh but comply with every rule in the pack. Expected issues: none.
- 2 where the lease is silent on something the rules require, to test "missing protections" without inventing a clause.

### 4. Diagnose, then fix
- Run both lease suites. From the false-alarm table, name the causes. Likely candidates to test, not assume: findings raised for clauses that comply, findings about protections merely not mentioned, the same clause flagged under several rules, low-confidence findings not being filtered, severity defaulting to high.
- Fix causes in the engine, one at a time, each with a unit test using the fake model. Prefer changes in code (Score, Self-check, Escalate, thresholds in `pack.yaml`) over longer prompts. A finding about something the lease does not say belongs in `missing_protections`, not in `potential_issues`.
- After each fix, re-run and record the scores. Stop when the suites pass their thresholds or when two fixes in a row do not help, and say which.

## Done means
1. `us-lease.CA.001` is inactive, the totals are unchanged, and the active-rule count is reported.
2. Eval results show every finding, and the false-alarm table exists.
3. The hard suite exists with 12 cases and validated labels.
4. Before and after scores for both suites are in the report, on draft labels and marked as such.
5. `ruff check engine evals` and `pytest` pass with no network. `npm test` still passes. No key, no `.env`, nothing from `packs/full/` in git.

## Finish
Report: the causes you found with counts, each fix and its effect on precision, recall and clean-lease findings, any answer key you think is wrong, the money spent from measured tokens, and what you would do next. Do not claim the engine is accurate. Say what the numbers show and what they do not.
