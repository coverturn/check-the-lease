# Stage 9: every state and territory, live (owner request, 30 Nov)

TOP PRIORITY from the owner, 1 December: "finish the database ... for all
states and territories, so there isn't any unchecked state". The end state is
zero unverified rules. A rule that the law does not support is corrected or
retired through `packs/corrections.yaml`, with the statute sentence as
evidence, and listed in `packs/full/REVIEW.md` for the owner. A rule that
cannot be checked because no official text can be fetched is listed with the
reason; it is never marked verified to make the number look good.

Step 1 is already built by the reviewer on `origin/v2-decisions` (it includes
`v2-verification`): the status on every rule, `verification.yaml` with a
verbatim quote per checked rule and a test that proves each quote is in the
statute text, the confidence cap, and `template: true` on the 196 template
rules. Merge it and build on that exact format. Start at step 2.

Work one jurisdiction at a time, largest population first (CA is done for 7 of
10; then TX, FL, NY, PA, IL, OH, GA, NC, MI, and on). Commit after every
jurisdiction so a usage limit never loses work. After each one, append a line
to `packs/full/statutes/COVERAGE.md`.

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

## Reviewer finding to act on first (30 November, 20:15)

196 of the 527 rules are word-for-word identical across five or more
jurisdictions. Sixteen template sentences account for them. Examples: "If the
landlord fails to make major repairs, the tenant may withhold rent or repair
and deduct the cost under state law" appears in 28 jurisdictions; a generic
"specific written disclosures" sentence appears in 47; "either party must give
30 days' notice" in 21. These were generated from a template, not read from
each state's law, and some are very likely wrong for some states.

So, in the verification pass (step 3):
- Do the template rules first. They are the highest risk.
- A template rule is `verified` only when that state's own statute text
  supports it with a verbatim quote. The same sentence being true in another
  state proves nothing.
- Add `template: true` to these rules in the pack so reports can count them.
- Report, per template sentence: jurisdictions where it was supported,
  contradicted, or could not be checked.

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
