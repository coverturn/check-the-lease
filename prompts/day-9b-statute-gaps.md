# Day 9b: the statute gaps are not done (reviewer note, 1 Dec 02:10)

Status found by the reviewer on `v2-all-states` at 01:35:
- Statute text found for 142 of 526 citations. 384 not found.
- 65 rules confirmed, 1 corrected, 1 retired, 39 contradicted (in `packs/full/REVIEW.md`).
- 41 jurisdictions were written off in `scripts/statute_sources/registry_gaps.py` in about six
  minutes, most after one request that timed out. Commit message said "56/56". It is 15 of 56.

That is not the goal. The goal is zero unconfirmed rules. A gap is only a gap after real effort.

## Do not deploy the full pack yet

Do not run `infra/05-deploy.sh` with `PACK_DIR=packs/full` until at least the ten largest states
have statute text and a verification pass. The deploy is the last step, not the next one.

## Rules for calling something a gap

A jurisdiction may be recorded as a gap only when all of these were tried and logged
(URL, status, date) in `packs/full/statutes/GAPS.md`:
1. The official site with a 30 second timeout, three tries, a few seconds apart, one site at a
   time (the first pass probed about 40 hosts at once and most "timeouts" were that).
2. The official bulk or download route: bulk XML, ZIP, PDF of the chapter, or an official API.
   Examples the reviewer checked or knows exist: Texas offers statute downloads per code and the
   new site loads its text from a data endpoint (open the network tab once and find it); Iowa
   serves the whole chapter as a PDF (`legis.iowa.gov/docs/code/562A.pdf` returned 200, 150 KB);
   New York has a free Open Legislation API (needs a key from the owner; list it under owner
   actions, do not sign up yourself); Colorado, Kentucky, Louisiana, Utah, Arkansas, Mississippi,
   Alabama, Delaware, Montana, South Dakota, Pennsylvania all returned 200 to a plain request.
3. Your browser tool, for sites that return 403 to scripts or render with JavaScript
   (NY, NC, NV, HI, NH, VI, TX, IN, SD, NM, AL). Open the official page, read the rendered text,
   save it to the statute cache with the URL and date. Same politeness: one page at a time.
4. For states whose official code is only on a publisher's free public-access site linked from
   the legislature's own page (GA, TN, MS, AR): that linked site counts as official. Record the
   legislature page that links to it.

Never use an unofficial aggregator. Never write statute text from memory.

## Order

Largest first, one at a time, commit after each: TX, NY, PA, IL, OH, GA, NC, MI, NJ, then the rest.
After each state: run the verifier for that state only, update `verification.yaml`, `REVIEW.md`
and `COVERAGE.md`, commit. Model cap stays $3 total (spent so far: about $0.09).

## Contradicted rules

39 so far, about one in three. Do not auto-correct. For each, add to `REVIEW.md` a proposed
replacement sentence built only from the quoted statute text, so the owner can approve with a yes.
