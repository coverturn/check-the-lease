# Stage 8 task: fix what the independent audit found

You are working in the repository `check-the-lease`. Read `docs/audit-2026-11-30.md` in full first (print it with `git show origin/v2:docs/audit-2026-11-30.md`). `SPEC.md` is the source of truth. If anything is unclear, stop and ask.

## Ground rules
- Create your branch from the newest local back-end branch and name it `v2-audit-fixes`. Never commit to `main`. Do not push. Do not change `worker/` or `frontend/`.
- `.env` holds the keys. Never open, print, log or copy it.
- No more than 30 full scans in total.
- One commit per finding, with the finding number in the message.
- **Every fix comes with a test that reproduces the auditor's scenario and fails without the fix.** Do not weaken, delete or skip an existing test to make something pass.

## Already done
During the usage-limit pause the reviewer fixed four findings on the branch `origin/v2-audit-fixes`, which sits on top of your first four cloud commits. Start by running `git fetch origin` and merging `origin/v2-audit-fixes` into your branch. Read `engine/tests/test_audit_fixes.py` to see the style of test expected.
- Finding 1, in part: `.docx` refused by declared uncompressed size, PDF page cap, document length cap. **Still open:** stream the upload with a byte cap before reading it, and parse in a subprocess with time and memory limits.
- Finding 6: provider error bodies are reduced to type and code.
- Finding 14: a citation is taken from the chosen rule in code.
- Finding 15: blank model output is skipped.
- Finding 4: `engine/pipeline/text_guard.py` removes sentences with unlisted citations or advice phrases from all free text. **Still open:** Spanish advice phrases, and a live check that it does not strip good explanations from real model output.
- Finding 7: confidence is a sum of evidence and runs after Self-check. The step order is now analyse, self-check, score. Update any pack you generate: the scoring keys are `rule_match_weight`, `retrieval_weight` and `verified_weight`. **Still open:** severity still comes from the model's own signal, not rule data.
- Finding 16: a finding the checker could not judge is kept as unverified. **Still open:** failed steps record zero tokens, so cost is under-counted.

## Reviewer notes on the first four cloud commits
Read during the pause. Fix these in this task, each with a test:
1. `engine/app/security.py` `extract_client_ip` trusts the leftmost `X-Forwarded-For` value, which the caller controls. Anyone can dodge the per-IP limit by changing that header. Only requests carrying the engine key are accepted, so trust one header set by our own proxy (for example `X-Client-IP`, which the Cloudflare Worker fills from `CF-Connecting-IP`) and ignore `X-Forwarded-For`.
2. `IPRateLimiter._buckets` never removes an IP, so memory grows with every new address. Prune empty buckets and cap the number tracked.
3. One limit of 20 requests a minute covers both routes. A scan costs real money and takes about 20 seconds. Give scans their own, much lower limit and keep the looser one for Ask.
4. The spending cap fails open twice: with `DAILY_SPEND_CAP_USD` unset there is no cap, and when the database read fails the request goes ahead. On Cloud Run both must fail closed: refuse to start without a cap, and return "busy" when spend cannot be read.
5. Spend is recorded only when a scan succeeds. Record the tokens of failed scans too.
6. `content_length_exceeds` returns False when the header is missing, so a chunked upload is still read whole. This is the open part of finding 1.
7. `create_scan` is still `async def` around a blocking pipeline, and `ask_question` has now become `async def` as well, so finding 2 got worse. Fix both.

## Also done by the reviewer (30 November, 18:10), branch `v2-hardening`

Start by merging `origin/v2-hardening` into `v2-cloud`. It sits on top of
stage 4 and passes 140 tests. Do not redo these; build on them:

- Finding 2: scans and questions run in a worker thread. A slot limit
  (`MAX_CONCURRENT_SCANS`, default 4) returns 429 `SERVER_BUSY`.
- Review notes 1 to 4 and 6: rate-limit address no longer trusts the left of
  X-Forwarded-For; optional `TRUSTED_CLIENT_IP_HEADER`; limiter memory is
  bounded; scans have their own limit (`SCAN_RATE_LIMIT_MAX_REQUESTS`,
  default 5 a minute); the spend cap fails closed on Cloud Run; request bodies
  are counted as they arrive by `BodySizeLimitMiddleware`.

Still yours from that list:
- Count the spend of scans that fail part-way (review note 5).
- When the front-end Worker proxies to the engine, it must send the visitor's
  address in one header, and the deploy scripts and workflow must set
  `TRUSTED_CLIENT_IP_HEADER` to that header's name. Add it to the infra README.
- Redeploy and repeat the cloud smoke test after merging, and confirm with a
  real request that `/health` answers while a scan is running.
- Pin the Workload Identity condition to `refs/heads/main` and `refs/heads/v2`.

## Order
1. Re-check findings 3 and 5 against the code as it now stands, because later commits may already address them. Report what is truly still open.
2. Fix the "Must fix" findings 2, 8 and 9, the open parts of 1, 4 and 7 listed above, and whatever remains of 3 and 5.
   - Finding 1: choose the caps (pages, characters, sections, clauses) and put them in configuration with the reason for each number. An over-limit document gets a clear message, never a silent cut.
   - Finding 8: rename the fake-model run to a smoke test everywhere it appears, set the injection threshold to 1.0, and record real-model responses so pull requests are gated on something that can fail.
   - Finding 9: run `pip-audit` and report what it says. Do not rely on memory for advisory numbers.
3. Then the "Should fix" findings 10 to 13, 17, 21, 22 and 24, and the open part of 16.
   - Finding 21: add a real PDF and a real Word version of a synthetic lease to the tests, generated by a script in the repo, and run a live scan on each.
4. Findings 13 and 14 change behaviour inherited from version 1. Make the change, keep the old behaviour's tests as documentation of what changed, and list both in the report.
5. Leave findings 18, 19, 20 and 23 for the next task, but write one line each on what you would do.

## Done means
1. Each fixed finding has a named test that fails on the old code.
2. `ruff check engine evals scripts` and `pytest` pass with no network. `npm test` still passes.
3. The auditor's probe for finding 1 (a small Word file that inflates to tens of megabytes) is rejected quickly with a clear message and low memory use.
4. A scan no longer blocks `/healthz`.
5. No key, no `.env`, nothing from `packs/full/` in git.

## Finish
Report: a table of every finding with status (fixed, already fixed, deferred, disputed), the test name for each, what `pip-audit` reported, any finding you believe is wrong and why, and the money spent from measured tokens.
