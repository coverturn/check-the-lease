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
