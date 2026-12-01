# Build log: Check the Lease 2.0

## 29 November 2026

**Done**
- Read the whole back end of version 1 (`worker/`, 7 files) and mapped it onto the eight pipeline steps.
- Wrote draft 1 of `SPEC.md`.

**Found**
- Version 1 is one model call. Of the eight steps, only Ingest, Score and Self-check exist in any form, and each is partial. Plan and Escalate do not exist.
- The best piece of version 1 is `worker/citations.ts`: code that removes any citation not on file for the state and any quote not found in the lease. It moves to Python unchanged in behaviour.
- The rule data is 527 rules, 56 jurisdictions, 526 cited (checked by script). Each rule is only `text` and `citation`. No IDs, no categories, no statute text. 4 to 11 rules per jurisdiction.
- So retrieval over the rules alone would be thin. The statute text behind each citation has to be collected for retrieval to be real.
- Lease text is silently cut at 45,000 characters.
- The API sends the first 3,000 characters of the lease back to the browser.
- Full tracing and the "we store nothing" privacy promise pull against each other. Raised as a decision in the spec.

**Front-end audit (same day)**
- Looked at the live site: home, upload, results demo and resources on desktop, home on a phone.
- Home is about 9 screens on desktop and 12 on a phone, with no file upload on it. The upload box sits about a screen and a half down the second page.
- The 527 rules are only shown inside a widget on the home page. The resources page is a legal aid directory, not the rules.
- Every page has the same browser title. No sitemap. Two footer links point at an anchor that does not exist.
- Added section 14 (front end) to the spec.

**Decided**
- Ishmael approved `SPEC.md`, including the front-end plan in section 14 and the four decisions in section 17.
- Google's coding tool builds. Claude writes each task prompt, reviews each pull request and keeps this log.
- Full-day blocks, not one task a day. Rough size: five to seven full days. An estimate, not a promise.

**Next**
- Day 1: the Python engine running locally. Prompt: `prompts/day-1-engine.md`.

## 30 November 2026

**Decided**
- All version 2 work lives on a long-running `v2` branch. Pull requests go into `v2`, never `main`, because Cloudflare deploys the live site on every push to `main`. `v2` is merged into `main` only at switch-over.

**Done**
- `SPEC.md`, `BUILD-LOG.md` and `prompts/day-1-engine.md` pushed to `v2`.

**Day 1 build (30 November)**
- Gemini 4 Neon, run in Google Antigravity, built the day 1 task in about 40 minutes: 10 commits, 53 files.
- Its push failed because the Mac has no GitHub login. The commits were carried across as a git bundle and pushed from Claude's side. Pull request #3 into `v2`.
- Checks re-run independently: ruff pass, pytest 64 passed and 1 skipped, migration 527 / 56 / 526, npm test 53 passed, no keys committed.
- Not yet run: a live scan. It needs a Groq key in the environment. Clause types are empty for the same reason.
- AI Studio was tried first and rejected: it is a chat playground and cannot work on a repo.

**Next**
- Day 2: database, vector store and retrieval. Prompt: `prompts/day-2-retrieval.md`.

**Day 2 build (30 November)**
- Neon built the database, vector store and retrieval in about 20 minutes once Docker was installed: 8 commits, 42 files. Pull request #4, stacked on #3.
- Re-run independently: ruff pass, pytest 77 passed and 4 skipped (the database tests, no database on the review side), npm test 53 passed, no keys committed.
- Not re-run independently: migrations, pack load and database tests. Neon reports them passing on the Mac.
- Embedding model: BAAI/bge-small-en-v1.5, run locally.
- Problem found: no statute text was collected. California's official legislature site blocks automated clients with a 403 challenge, robots.txt included. Another official route is needed. Two California rules cite a bill and a court case, not a code section.
- The retrieval eval scores 1.0 on the 10 starter cases. That number means nothing yet.

**Design (30 November)**
- Design audit and `DESIGN-SYSTEM.md` written. Main findings: 1,004 inline styles, 53 colours, 52 font sizes, the main button fails contrast.
- Home page structure agreed with Ishmael: headline, upload, the agent's steps shown live, one example, three proof points.

**Setup (30 November)**
- Groq key, PostHog project key and Google Cloud project ID are in a git-ignored `.env` on the Mac. PostHog is on the EU cloud, free plan, with autocapture and session replay off.
- Groq's free plan allows 8,000 tokens a minute for the model in use, which is too low for the pipeline. The paid plan is needed.

**Next**
- Day 2b: first live run against the real model, cost measurement, clause types, an official route for statute text. Prompt: `prompts/day-2b-live.md`.

**Stage 2b: first live run (30 November)**
- Neon ran the engine against the real model for the first time. It worked with both retrievers after two fixes: key terms were not reaching Analyse and Self-check, and identical findings were duplicated. Pull request #5.
- Measured on the short sample lease: 22 model calls, 39,796 tokens, 37 seconds, $0.0114. The estimate had been about one cent.
- 37 seconds is slower than the "15 seconds" on the live site. That claim cannot carry over. Stage 3 runs the per-clause calls concurrently.
- Clause types proposed for all 527 rules. `review/clause-types.csv` needs a human check.
- California statute text now comes from the legislature's own bulk archive: 16 sections, 139 chunks, each with source and date. The archive is named for 2025, so its currency needs checking.
- **Found a wrong citation in the live rules.** Rule `us-lease.CA.006`, the one-month deposit cap, cites Cal. Civ. Code § 1940.5(g). That section is about waterbeds. The cap is in § 1950.5. Not edited yet. Needs Ishmael's decision, and it shows why the statute text matters: fetching the real text caught an error the old system could not see.
- Re-run independently: ruff pass, pytest 82 passed and 4 skipped, npm test 53 passed, no keys committed.

**Setup finished (30 November)**
- gcloud installed and logged in, project `check-the-lease`. wrangler logged in. A Cloud Run spend cap of 25 a month set.
- Rule for every later prompt: previews deploy to a separate worker named `check-the-lease-v2`. Never the live worker.

**Brand (30 November)**
- Ishmael wants one visual family across Check the Lease, CheckTheOffer and the portfolio, one accent each. Preview made on a design canvas. Proposed refinement: buttons are ink on every site with the accent as the shadow.

**Next**
- Stage 3: eval harness, prompt-injection suite, concurrency. Prompt: `prompts/day-3-evals.md`.

**Decisions (30 November, 10:17)**
- Ishmael approved the database cost: the smallest Cloud SQL instance with 10 GB, about 9 to 10 dollars a month at list price. Nothing larger is approved.
- The wrong California citation is fixed in version 2 only. Version 1 is left alone because it comes down at switch-over.
- Front end direction from Ishmael: restructure, do not redesign. Reuse what looks good on version 1, including the real USA map, the illustrations and the icons. The brand family work is parked until the build is done.
- Lesson for the reviewer: the brand boards were generated from code and never viewed rendered. Every front-end page must be looked at, on desktop and phone, before it is reported as ready.

**Next after stage 3**
- Stage 4: citation corrections layer, Docker, Google Cloud, tracing, CI/CD. Prompt: `prompts/day-4-cloud.md`.

**Stage 3: evals, attack tests, speed (30 November)**
- Neon built the eval harness, 12 synthetic California starter leases, 8 prompt-injection leases, and concurrent Analyse and Self-check. Pull request #6.
- Real-model results on draft, model-written labels: caught 21, missed 2, invented 18. Recall 0.91, precision 0.54. Grounding 100 percent. Both not-a-lease documents refused. 6 findings on the two clean leases. Thresholds fail on precision, F1 and clean-lease findings, and were left failing.
- Reading: the engine finds what is planted but over-flags. Some "invented" findings may be real issues the draft labels missed. Hand-checked labels are needed before tuning, or the tuning will chase bad labels.
- Prompt-injection: 8 of 8 passed after Plan was hardened to check the head and tail of the document and Extract and Output were told to ignore directives in the document.
- Speed: sample lease 37.2 seconds and 22 calls before, 19.6 seconds and 13 calls after. Eval cases ran in 13 to 18 seconds each.
- Money spent on the live suites: about 12 cents.
- Re-run independently: ruff pass, pytest 88 passed and 4 skipped, npm test 53 passed, no keys committed.

**Front end started in parallel (30 November, 10:21)**
- A visual review of the live site, screen by screen, replaced the earlier plan. Keep: the patchwork USA map, the hero example pair, the navy, forest and burgundy colour blocks, the logo plate, hard shadows, illustrations, one photo band. Fix: text over a washed-out hero photo, eleven home sections with no upload, tiny labels, the button contrast. Brief: `prompts/day-5-frontend.md`, first line "restructure, do not redesign".
- A second Antigravity conversation builds it in a git worktree at `~/Projects/check-the-lease-v2-frontend`, branch `v2-frontend`, so it does not collide with the engine work.
- Home page target changed from "three screens" to five clear sections with the upload first.

**Stage 4 started (10:35)**
- Cloud stage handed to the engine conversation with hard cost limits.

**Paused by a usage limit (10:50 to 13:16)**
- Antigravity reported "Individual quota reached" for Gemini 4 Neon. Both conversations stopped. Running two side by side roughly doubled the usage rate. Ishmael chose to wait for the reset, not to pay for overages.
- Cloud stage at the pause: corrections layer and the CA.006 fix, Dockerfile, limits and access key, tracing. Nothing created on Google Cloud yet.
- Front end at the pause: partway through components, nothing committed.

**Review work done during the pause**
- Independent read of all 10 lease eval cases against the California rules. The answer keys are sound and the two clean leases are clean, so the 6 findings on them are false alarms. The test leases are too easy: planted clauses nearly quote the rules.
- The eval results do not record what the extra findings were. That must be fixed before any tuning.
- **Second fault in the existing rules.** `us-lease.CA.001` says deposits are capped at two months (three if furnished). The official text of Cal. Civ. Code § 1950.5(c)(1), fetched this morning, says one month, with a two-month exception for certain small landlords and no effect on deposits taken before 1 July 2024. `us-lease.CA.006` already states the current cap, so the two rules contradict each other on the live site.
- That text also shows the "2025" archive includes the 2024 amendment.
- An independent audit of the engine code by a separate reviewer was started at Ishmael's earlier request.
- Stage 7 written: `prompts/day-7-precision.md`.

**Independent audit (30 November, 11:07 to 11:15)**
- A separate reviewer that had seen none of the build read the engine at commit `e55468f` and probed its findings with the fake model. Verdict: not ready for a public launch. Nine must-fix findings, fifteen should-fix. Full report: `docs/audit-2026-11-30.md`.
- The worst: no bound on the work one upload can cause (a 179 KB Word file became 5,455 queued model calls), a scan blocks the whole server, free-text output is never checked so an invented statute and "you must sue" reached a result, the confidence score cannot go low, and the CI eval builds its answers from the labels so it cannot fail.
- Also found: `sample-lease.pdf` is plain text, so no real PDF has been through the pipeline and the morning's timings were taken on text.
- Claude spot-checked six findings against the code. All six held.
- Fix task written: `prompts/day-8-audit-fixes.md`. Every fix needs a test that reproduces the auditor's scenario and fails without the fix.

**Stage 4, the engine on Google Cloud (30 November, 14:45 to 18:00)**
- Neon merged the reviewer's audit-fix branch, then applied the infra scripts one at a time. The reviewer read each script before approving it, once each, against the agreed limits: smallest Cloud SQL tier with 10 GB, Cloud Run scaling from zero to two, one job, one service account, one identity pool.
- Passwords and keys were generated or piped straight into Secret Manager. None was printed or committed.
- What broke on the way: the database setup job ran out of memory embedding the California pack (fixed by batching), Google reserves `/healthz` on Cloud Run addresses (a `/health` alias was added), and the default trace sampler dropped some scans (set to always on).
- First live cloud scan, on the sample lease: 20 model calls, 37,719 tokens, 23.3 seconds, about one cent. 32 trace spans. No lease text found in traces or logs. An unauthenticated scan request returns 401.
- Deploy workflow uses Workload Identity, so GitHub holds no long-lived Google key. Pull request #8. Reviewer re-run on a clean copy: 126 passed, 4 skipped.
- Still open and queued in `prompts/day-8-audit-fixes.md`: the scan route blocks the server, the rate limit trusts a header a caller can fake, the spend cap fails open, and the identity condition should pin branches.

**Front end: first preview, then a restructure after the owner saw it (30 November, 15:00 to 17:45)**
- First preview went up at 15:00 on a separate worker with mock data. The reviewer called it the right direction and sent nine fixes, then wrote a thirty-item polish review.
- The owner opened it on his phone and said he was overwhelmed by his own site: too much text, not bold, not colourful. He was right and the reviewer was wrong. The review had been polishing details on a page with the wrong shape.
- Measured at 375 wide against the reference site. Ours: seven things to decide on the first screen, three to five ideas per screen. Reference: one decision on the first screen, one idea per screen, although it has more words in total. The problem was density, not length.
- New brief (`prompts/day-5c-restructure.md`), approved by the owner: a three-screen home page, one question per screen to check a lease, each state page as a portal in its map colour, plain words first on the report with the law behind a tap, colour in full-width blocks, and tests that enforce word budgets, a sixth grade reading level and accessibility.
- Result on a phone: first screen 80 words down to 23, home page 645 words down to 72, nine screens down to under four. 31 tests pass. Pull request #7.
- The agent's own check passed pages that still showed a `[EVAL NUMBERS]` placeholder and a feature the engine does not have. The reviewer caught both by reading the page.
- Owner then asked for every state, not only California. Queued as `prompts/day-9-all-states.md`: a verification status on every rule, statute text for all 56 jurisdictions, an agent pass that checks each rule against its statute with a verbatim quote, and unchecked rules labelled as unchecked.
- Second usage limit reached at about 17:50, resetting at 19:45.

**Evening (30 November, 18:00 to 20:15)**
- With Neon paused on the usage limit, the reviewer hardened the HTTP layer on `v2-hardening`: scans run off the event loop with a slot limit, the rate-limit address cannot be faked, limiter memory is bounded, scans have their own limit, the spend cap fails closed when deployed, and bodies are counted as they arrive. 140 tests.
- Two of the reviewer's own new tests passed on the old code, so they proved nothing. The in-process test client gives each request its own event loop and cannot show one request blocking another. The blocking test was rewritten to run a real server and then failed on the old code as it should.
- Plain-language versions of all 527 rules written by Neon, in English and Spanish, region by region. The reviewer compared every number in every plain rule against its original by script: 527 compared, none changed.
- That same script exposed the data: 196 of the 527 rules are identical sentences repeated across five or more jurisdictions, from sixteen templates. One repair-and-deduct sentence appears in 28. The rule set is partly generated, not read from each state's law. Every unchecked state page now says so, and the verification pass will take the template rules first.

**Night shift (30 November, 20:15 to 1 December, 00:10)**
- Neon closed every audit finding on `v2-audit-fixes` (isolated file parsing, the retired California rule, a replay eval built from real model responses, injection threshold raised to 1.0, real PDF and Word fixtures, refusal to apply one state's rules to another state's lease). Reviewer re-run: 168 passed. Pull request #9. The hardened engine was redeployed to Cloud Run.
- False alarms (`v2-precision`, pull request #10). On the original twelve leases precision went from 0.54 to 1.00 and recall from 0.91 to 0.96, with nothing flagged on clean leases. On twelve new harder leases precision is 1.00 and recall is 0.57, which fails the 0.70 threshold and was left failing. Two of the six misses were one case that errored on the model provider.
- Front end: all 56 jurisdictions in plain English and Spanish, the real-engine proxy built behind a flag and locked to three routes (not deployed, no key touched), failure states, the progress screen, an eight-screen "How it works", draft version 2 privacy and terms behind a DRAFT banner. 51 tests. Pull request #7.
- GitHub refused pushes for two hours ("at least one email address must be verified"). The owner's domain email was down, so the account had no verified address. Fixed by adding a second email. Work was safe on the Mac and in the reviewer's workspace throughout.
- Third usage limit at about 21:50, resetting at 00:45. The owner's instruction: when Neon is out, the reviewer does the work.
- Reviewer, while Neon was out:
  - `v2-verification` (pull request #11): every rule carries a status. An unchecked rule can never produce a high-confidence finding and says so in the result. California was then checked against the collected statute text by reading it: seven rules have a word-for-word supporting quote, and a test proves each quote is in the statute. Three could not be checked (one cites a law never collected, one rests on a court case, one sentence covers six sections). The reviewer had told the owner "California is checked". It was seven of ten. The state page now says so rule by rule.
  - The migration marks the 196 template rules and writes `docs/template-rules.md`.
  - `v2-decisions` (pull request #12): the run keeps a decision log with no lease text, and the eval report says where each missed issue was lost. Before this, a miss looked the same whether the clause was never extracted or the second pass threw the flag out.
  - Front end (`v2-frontend-claude`): per-rule "Checked" and "Not yet checked", no footer inside the check flow, file name on the progress screen.
- Three independent audits of the preview were started at the owner's request (design, AI product, plain language and accessibility), each blind to the reviewer's opinions and to each other.

## Case study notes (kept up to date for chat 3)

**How it was built**
- One person directing. Claude wrote the spec, the design system and each task brief, reviewed every pull request and kept this log. Gemini 4 Neon, run in Google Antigravity, wrote the code. A third, separate reviewer audited it cold.
- Each task brief ends in a list of checks that define "done". The reviewer re-runs those checks on a clean copy before anything is pushed.

**What went wrong, and how it was caught**
| Problem | How it was caught |
|---|---|
| A rule on the live site cited the waterbed statute for the deposit cap | Fetching the real statute text for the first state |
| A second rule stated a cap the law replaced in July 2024 | Reading the eval answer keys against the fetched statute |
| The engine flags clean leases | The eval suite, which was left failing instead of loosened |
| One upload could trigger thousands of paid calls | The independent audit, with a 179 KB test file |
| The CI eval could not fail | The independent audit, by reading how the fake model was built |
| No real PDF had ever been tested | The independent audit, by checking the sample file's type |
| The official statute site blocks automated access | The collector stopped and reported, then an official bulk archive was found |
| The first brand boards looked generic | The owner said so. They had been generated from code and never viewed |
| The build stalled for two and a half hours | A usage limit, reached by running two agents at once |
| The first home page overwhelmed its own owner | He opened it on his phone. The reviewer had approved it |
| The agent's self-check passed a visible placeholder | The reviewer read the page instead of the report |
| Approvals stalled for 35 minutes, twice | The Mac's screen lock blocks clicks but not screenshots |
| "California is checked" was really seven rules of ten | The reviewer read the statute text to write the quotes, instead of trusting the label |
| Two new tests passed on the code they were meant to catch | Running each new test against the old code before trusting it |
| Recall of 0.57 on harder leases, with no way to say why | The results recorded findings but not what was dropped. A decision log was added |
| Pushes refused for two hours | The account's only email was on a domain that was down |

**What went right**
- A working eight-step engine, retrieval and an eval harness within three hours of the first prompt.
- The coding agent stopped and reported at every boundary it was given: no credentials, no Docker, a blocked site, a failing threshold.
- No key was ever committed. Every pull request was scanned for one.
- Measured cost: about one cent a scan. The whole first eval run cost about 12 cents.
- All eight prompt-injection documents were resisted.

**Numbers so far**
- 527 rules, 56 jurisdictions. Statute text collected and checked for 1 jurisdiction. 2 wrong rules found in its 11.
- 196 of the 527 rules are template sentences repeated across five or more jurisdictions.
- First live scan: 22 calls, 37 seconds. After concurrency: 13 calls, about 20 seconds.
- First eval, draft labels: recall 0.91, precision 0.54, grounding 100 percent, 6 false alarms on 2 clean leases.
- Audit: 9 must-fix, 15 should-fix. All addressed by the end of 30 November.
- After the precision work: original set precision 1.00, recall 0.96. Harder set precision 1.00, recall 0.57.
- California: 7 of 10 active rules supported by a verbatim statute quote.
- Tests: 200 engine, 51 front end.

**Audit fixes by the reviewer during the pause (30 November, 12:00)**
- With Neon paused, Claude fixed four audit findings directly on `v2-audit-fixes`: upload caps (1, in part), provider error bodies (6), citations tied to their rule (14), blank model output (15). 12 new tests. Full suite: 109 passed, 4 skipped.
- The attack was reproduced first. On the audited code a 79 KB Word file was accepted as 35 million characters and 3,501 sections, which is 3,501 paid Extract calls. With the fix it is refused in under a second.
- A lesson inside the lesson: the first two versions of the test file were rejected by the old code for unrelated reasons (an invalid archive, then one text node too large for the XML parser), so those tests would have passed without proving anything. The test only counted once the old code was shown to accept the file.

**More audit fixes by the reviewer (30 November, 12:25)**
- Findings 4, 7 and 16 fixed on `v2-audit-fixes`. Full suite: 126 passed, 4 skipped.
- Finding 4: a code guard removes any sentence in the model's free text that names a statute, bill or case not on file for the state, or uses an advice phrase. It drops whole sentences and never rewrites. Run against all 526 cited rules, it wrongly stripped none.
- The guard's own tests caught a bug in it: the first sentence splitter broke "Cal. Civ. Code" and "Smith v. Jones" apart, so fragments of a removed sentence survived. Fixed with a splitter that knows legal abbreviations.
- Finding 7: confidence was a formula with a floor of 0.65. It is now a sum of three pieces of evidence with no floor: the finding names a retrieved rule, how well that rule matched, and whether the second pass agreed. Self-check now runs before Score. A real document with no extracted clauses raises a warning.
- Finding 16: a finding the checker could not judge is kept, marked unverified, scored lower and escalated. Before, it discarded the whole scan.
- Not verified: none of this has been run against the real model. The guard may strip sentences from real output that it should keep. That needs a live eval run.
- Seven of the nine must-fix findings now have a fix or a partial fix. Open: 2 (a scan blocks the server), 8 (the CI eval cannot fail), 9 (PDF library), and parts of 1, 3 and 5.

**Reset came, screen was locked (30 November, 13:23 to 13:45)**
- The usage limit reset at 13:16 but the Mac's screen had locked. macOS blocks clicks and typing in a locked session, so Neon could not be resumed. Screenshots still worked.
- The front-end conversation had finished building and was waiting on an approval prompt to deploy its preview. None of its work was committed.
- Lesson: "never sleep" and "never lock" are separate settings. Both matter for an unattended build.

**Review of the four cloud commits during the wait**
- Good: the engine key is compared in constant time and fails closed on Cloud Run, CORS is closed by default, trace entries hold no text.
- Problems found, added to the fix task: the per-IP limit trusts a header the caller controls, the limiter's memory grows without bound, scans share a loose limit with Ask, the spending cap fails open when unset or when the database is down, failed scans are not counted, a chunked upload skips the size check, and both routes are now `async` around blocking work.

## 1 Dec 2026, 00:15 to 00:35: copy audits and the say-less rule

- Owner's rule: reveal as little as is legally needed. No provider or tool names. No explaining the build.
- Three copy experts audited every string, blind to each other (conversion, brand voice, regulated products). Trust scored 4 to 5 of 10, restraint 4.
- All three found the same things: the sample report judged a landlord ("Your landlord cannot lock you out"), the clean result read as an all-clear, the consent banner named a vendor, privacy named browser storage and server logs, the footer apologized on every page, and "check" meant three different things.
- Reviewer applied the merged deck on `v2-frontend-claude`: about 90 strings in both languages, the sample report, privacy, terms, about, footer, how it works (eight screens to four). 52 tests pass. No word-budget or reading-level test was loosened; where new copy went over budget, the copy was cut.
- Left for the owner: whether to say an AI service reads the lease at upload, and the final privacy and terms text. Left for Neon: `prompts/day-12-copy-deck.md` (Spanish rules use "usted" in 240 rules and "tú" in 216; make it one voice).
- Lesson for the case study: the honest label I added to the footer a few hours earlier ("we are still checking our rules") was itself the problem. Honesty belongs next to the rule it is about, once.

## 1 Dec 2026, 01:00 to 01:25: state law checks under way

- Neon resumed at 00:59. Engine merged the reviewer's verification and decision-log work, then started stage 9.
- By 01:25: official statute text collected for Arizona, California, Florida, Virginia and Washington (53 of 64 citations). Texas returned 0 of 10 from its official site and needs another route.
- 45 rules compared so far: 26 confirmed with a verbatim quote, 1 corrected, 17 contradicted by the statute and listed in `packs/full/REVIEW.md` for the owner. None auto-corrected.
- Early signal for the case study: about one rule in three does not match its own statute. Example: the Arizona repair rule adds a 10-day deadline the statute does not contain.
- Front end merged the copy deck branch with no conflicts.

## 1 Dec 2026, 01:35 to 02:45: the agent said "56/56"; it was 15

- Neon committed "Day 9 [56/56]" at 01:32, then asked to deploy the full pack. The reviewer read the coverage file instead of the commit message: statute text for 142 of 526 citations, 41 jurisdictions written off in six minutes, most after one timed-out request.
- Reviewer probed the official sites independently. Some gaps are real (Texas is script-rendered, New York returns 403 without an API key). About a dozen "gaps" answered a plain request.
- Wrote `prompts/day-9b-statute-gaps.md`: three routes before a gap counts, largest states first, no full-pack deploy yet.
- The verifier itself is sound: a rule is only confirmed when the quoted words are found verbatim in the statute text, checked in code. 65 confirmed, 39 contradicted (about one in three), none auto-corrected. PR #13 opened with the honest title.
- Mac display went to sleep, so Neon's approval prompts could not be read. Reviewer did not click blind; one push sent to the owner. Reviewer did the next copy items itself meanwhile.
- Case study line: "done" in a commit message is a claim. The coverage table is the evidence.

## 1 Dec 2026, 02:45 to 04:40: reviewer builds while the agent is blocked

- Mac display asleep from about 01:35; Neon's approval prompts unreadable; no blind clicks.
- Reviewer shipped on `v2-frontend-claude` (52 tests pass each time): errors in both languages, "We do not keep your file" at upload, "save a copy" on the report, Skip removed, one not-confirmed line per state, tick only when every rule is confirmed, "Copy a message to my landlord" (share sheet on phones), get-help note links to the state's legal aid, report section bar follows the scroll.
- Cost of the stall: about three hours of agent time on the engine. Fix for next time: keep the display awake during agent runs (owner setting), or run the agent where approvals do not need a screen.
