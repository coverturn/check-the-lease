# Stage 9: every state and territory, live (owner request, 30 Nov)

Do this after stage 4 is finished and committed, and after
`prompts/day-8-audit-fixes.md` and `prompts/day-7-precision.md`.

The owner wants every jurisdiction working in the deployed engine, not only
California. Today the cloud service loads `packs/sample` (California). The
full pack (527 rules, 56 jurisdictions, 526 cited) exists locally in
`packs/full` and is git-ignored on purpose.

## Hard facts to respect

- Two of California's eleven rules were wrong when checked against the
  statute. Assume the same error rate elsewhere until proven otherwise. A rule
  nobody has checked must say so. Never present an unchecked rule as verified.
- Do not invent rules, citations or statute text. If a source cannot be
  fetched, record that; do not fill the gap from memory.
- Totals must stay 527 / 56 / 526 unless a correction changes them, and every
  change goes through `packs/corrections.yaml` with a reason and a source URL.
- Same cost limits as stage 4. No new cloud resources. Stop on any price
  prompt. Never open, print or copy `.env`. Never push. Do not run wrangler.

## 1. Verification status on every rule

Add `verification` to the rule schema: `status` (`verified`, `unverified`,
`corrected`, `superseded`), `checked_on`, `source_url`, `checked_by`
(`human`, `agent`). Default `unverified`. California's nine checked rules are
`verified`, CA.006 is `corrected`, CA.001 is `superseded`. The API returns the
status with every finding and every rule. Findings built on an `unverified`
rule carry a plain note ("We have not yet checked this rule against the
law.") and can never have high confidence: cap the confidence and add an
escalation reason. Tests for all of it.

## 2. Statute text for every jurisdiction

Extend the statute collector beyond California. For each of the 56
jurisdictions, in this order: official legislature bulk download, official
legislature site, then an official state or territory code publisher. No
commercial aggregators. Be polite: one request at a time, a real user agent,
obey robots.txt, cache to disk, never retry more than twice. For each of the
526 citations record: found or not, source URL, fetch date, section text,
hash. Write `packs/full/statutes/COVERAGE.md` with a table per jurisdiction:
citations, found, not found, source. It is fine to finish with gaps as long as
they are listed.

## 3. Agent verification pass

For every rule whose statute text was found, run a verification step with the
model: given the rule summary and the statute text, answer `supports`,
`contradicts`, or `cannot_tell`, with the exact supporting sentence quoted from
the statute. Check the quote exists in the statute text in code (same
verbatim check the pipeline uses). `supports` with a real quote becomes
`verified` with `checked_by: agent`. `contradicts` goes to a review file
`packs/full/REVIEW.md` with the rule, the statute sentence and the URL; do not
auto-correct. `cannot_tell` stays `unverified`. Watch spend: estimate tokens
first, stay under $3 total, stop and report if it would exceed that.

## 4. Deploy the full pack

Build the image with the full pack and set `PACK_PATH` accordingly, without
committing `packs/full` to the public repository (build context only; confirm
`.dockerignore` and `.gitignore` do the right thing and say how). Run the
migrate job to load all 56 jurisdictions and their statute chunks. Watch
memory: the first job ran out of memory on California alone, so batch the
embedding work and report peak memory. Smoke test a scan for five states in
different regions (CA, TX, NY, FL, IL) and one territory (PR).

## 5. Evals beyond California

Add twelve synthetic lease cases across at least six other states, using only
rules that ended step 3 as `verified`. Same format as `evals/leases`. Run the
full eval. Do not loosen thresholds, delete cases or edit answer keys.

## Report back

Per jurisdiction: rules, citations found, verified, contradicted, unverified.
Total spend. Peak memory of the migrate job. Smoke test results. Eval numbers
before and after. Every file in `REVIEW.md` is for the owner to decide.
