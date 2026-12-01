# Launch checklist: Check the Lease 2.0

Status at 1 December 2026, 00:15. Kept by the reviewer. A line is ticked only
when it has been checked, not when someone said it was done.

Legend: [x] done and checked. [~] built, not yet checked end to end. [ ] not done.

## 1. The engine gives answers we can stand behind

- [x] Every citation in a result is on file for that state (checked in code).
- [x] Every lease quote in a result appears in the uploaded lease (checked in code).
- [x] Free text is filtered for advice phrases and unlisted statutes, English and Spanish.
- [x] Clean leases are not flagged (original eval set: 0 false alarms, precision 1.00).
- [ ] Harder leases: recall is 0.57 against a 0.70 threshold. Fails. Do not launch on this.
- [~] Each miss is now explained by a decision log. Needs one live eval run to read the reasons.
- [x] Prompt injection: 9 of 9 attack documents resisted, threshold 1.0.
- [x] Not-a-lease documents are refused.
- [x] One state's rules are never applied to another state's lease.
- [ ] Eval labels are still draft and model-written. The owner's spot check of 3 cases is outstanding.

## 2. The rules themselves

- [x] California: 7 of 10 active rules supported by a verbatim statute quote.
- [ ] California: 3 rules not checked (CA.004, CA.007, CA.008).
- [ ] The other 55 jurisdictions: no rule checked against statute text yet.
- [ ] 196 template rules (16 sentences copied across many states) checked state by state.
- [x] Unchecked rules are labelled as unchecked on state pages and in results, and cannot produce a high-confidence finding.
- [ ] Decision for the owner: launch with unchecked states labelled, or launch only the states that are checked.
- [ ] Self-updating: scheduled change detection on statute sources. Not started. After launch.

## 3. Safe to put on the internet

- [x] Upload limits: size, pages, characters, archive size. Parsing runs in an isolated process.
- [x] A scan no longer blocks the server. Concurrent scans are capped.
- [x] Rate limits that a caller cannot dodge by faking an address. Scans limited separately.
- [x] Daily model spend cap, failing closed when the spend cannot be read.
- [x] Engine refuses requests without the shared key. CORS closed.
- [x] No lease text in logs, traces or analytics (checked on a real cloud scan).
- [x] No long-lived cloud key in GitHub. Deploys use Workload Identity, pinned to two branches.
- [x] Dependencies audited, pypdf upgraded, lockfile committed.
- [~] The hardened engine is redeployed. The reviewer has not yet repeated the cloud smoke test after the hardening merge.
- [ ] Front-end proxy to the engine: built, locked to three routes, not deployed. Needs the owner to set one secret.
- [ ] Cloudflare-side rate limiting on the public site. Not set up.
- [ ] A budget alert that covers Cloud SQL, not only Cloud Run.

## 4. The website

- [x] Home is three screens on a phone, 23 words on the first screen.
- [x] The check is one question per screen and works end to end on a phone (mock data).
- [x] All 56 state pages in plain English and Spanish. No number changed in 527 rewrites (checked by script).
- [x] Reading level, word budgets and accessibility checks run in the test suite.
- [x] Failure states exist: clean lease, not a lease, wrong state, engine error, unreadable file.
- [ ] Three independent audits (design, AI product, plain language and accessibility) are running. Their findings are not yet acted on.
- [ ] End-to-end test of the website against the real engine. Never done.
- [ ] Privacy and Terms for version 2: drafted, behind a DRAFT banner. Need the owner's approval, and ideally a lawyer's read.
- [ ] Analytics consent checked on the real domain.
- [ ] Real-device check on an actual phone, not only an emulated one.

## 5. Switch-over

- [ ] Merge order agreed: #3 to #12 into `v2`, then `v2` into `main` only on the owner's yes.
- [ ] Old site's claims removed everywhere ("15 seconds" and any unverified numbers).
- [ ] Redirects from old URLs. Sitemap and robots for the real domain. Preview stays noindex.
- [ ] Rollback written down and tried once: redeploy the previous Worker version; previous Cloud Run revision.
- [ ] A way for a user to report a wrong result that reaches a human.
- [ ] Nothing goes on the owner's CV until it is live and he can explain it.

## The honest summary

The engine is safe to expose and does not cry wolf. It still misses too many
subtle problems, and most of the rule set has not been checked against the law.
The website is simple and works on a phone with sample data, and has not yet
talked to the real engine. A soft launch for California, labelled as early, is
close. A launch that claims 56 states is not.
