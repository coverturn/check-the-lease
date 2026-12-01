# Stage 11: the rule set keeps itself current (owner request, 1 December)

Do this after stage 9 has statute text and a verification record for the
jurisdictions it reached. It builds on those files.

The owner's requirement: the rules for every state and territory stay accurate
without him watching. The honest version of that: the system notices when a
source changes, re-checks the affected rules, proposes the correction with
evidence, runs the evals, and a human approves before anything goes live.
Nothing changes what users see without that approval.

Same limits as before: no new cloud resource without the owner's yes (this
stage needs exactly one: a Cloud Scheduler job, which has a free tier of three
jobs; stop and ask before creating it), never open or print `.env`, no
wrangler, do not push.

## 1. A source register

`packs/full/sources.yaml`: for every statute section the rules rely on, the
official URL or bulk archive entry, the hash of the text last fetched, the date
fetched, and the rule ids that depend on it. Built from stage 9's statute
files. A test fails if any verified rule has no source in the register.

## 2. Change detection

`python -m engine sources check`: fetch each source politely (one at a time, a
real user agent, robots.txt obeyed, at most two retries, cached), compare the
normalised text hash, and write `sources-report.json`: unchanged, changed,
unreachable. Normalise before hashing so whitespace and markup changes do not
raise false alarms. A source that is unreachable three runs in a row is
reported, not ignored.

## 3. Re-verification of what changed

For each changed source, re-run the stage 9 verification step on the rules that
depend on it:
- still supported, with a verbatim quote from the new text: update the quote,
  hash and date. Status stays verified.
- no longer supported or contradicted: status becomes `unverified`
  immediately (this is the safe direction and needs no approval), and a
  proposed correction is drafted with the old sentence, the new sentence and
  the URL.
- new text the model cannot judge: `unverified`, flagged for a human.
Model spend per run capped at $1. Stop and report if a run would exceed it.

## 4. A pull request, not a silent change

The job opens one pull request per run that has changes: updated statute text,
updated `verification.yaml`, drafted entries for `corrections.yaml`, and a
plain summary at the top ("Texas: 1 rule no longer supported. Florida: 2
sources unreachable."). CI runs the full eval and test suite on it. A
correction is applied only when the owner merges. Downgrades to `unverified`
ship without waiting.

## 5. What users see

- Each state page and each report shows "Last checked: <date>" from the
  register, per state.
- A rule older than 120 days since its last successful check is shown as "Due
  for a re-check" and loses its high-confidence allowance until it is checked.
- New endpoint `GET /v1/coverage`: per jurisdiction, counts of verified,
  unverified, corrected, superseded, and the last check date. The front end
  reads this instead of a hand-kept file.

## 6. Schedule

Weekly, at a quiet hour. One Cloud Scheduler job triggering one Cloud Run job
(reuse the existing job image with a different command). Ask before creating
the scheduler job. Until it is approved, the command works when run by hand.

## 7. Tests

- A changed source downgrades the dependent rules and drafts a correction.
- An unchanged source changes nothing.
- A formatting-only change does not raise an alarm.
- An unreachable source is reported and nothing is marked verified.
- The spend cap stops the run.
- No path can raise a rule to `verified` without a verbatim quote from the
  current text.

## Report back

Sources registered, a first full `sources check` result, spend, and the exact
command the scheduler would run.
