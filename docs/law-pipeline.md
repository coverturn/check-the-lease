# The law pipeline: one place, seven steps, done 56 times

Owner rule (1 Dec 2026): nothing about the law is ever made up. Every place gets the same
scrutiny. The reviewer (Claude) owns this pipeline. The coding agent writes download code only.

## A rule is only "confirmed" when all of these exist

1. The plain sentence.
2. The citation.
3. The official link.
4. The exact words of the law that the sentence rests on.
5. The date checked, and a fingerprint (SHA-256) of the law text on that date.
6. Two independent audit verdicts of SUPPORTED, plus the reviewer's own.
7. The owner's yes, if the sentence was changed.

## The seven steps for each place

1. **Find the official source.** The legislature's own site, or the public-access site the
   legislature links to. Never an aggregator. Record the route (script, bulk file, browser).
2. **Collect the text.** Every cited section, plus every section those sections point to
   (exceptions, definitions, the duty itself). Texas showed why: 6 pointed-to sections were missing.
3. **Integrity check, by code.** Download the official page again by a separate route and check
   that every saved paragraph appears there word for word. No AI in this step.
4. **Reviewer's read.** Each rule split into claims. Verdict written down before any audit is seen.
5. **Two blind audits.** Two reviewers who see only the law text and the rules, not each other
   and not the reviewer's verdict. One reads for support, one tries to disprove.
6. **Resolve.** All three agree SUPPORTED: confirmed. Anything else: the rule is rewritten using
   only the quoted words, then steps 4 and 5 run again on the new sentence. Disagreements that
   remain go to the owner. A wrong citation retires the rule until the right section is found.
7. **Owner sign-off, then publish.** The owner sees old sentence, the law's words, new sentence.
   Nothing changes without a yes.

## Keeping it accurate (after a place is done)

- A daily job, plain code with no AI, downloads each official page and compares its fingerprint
  with the saved one.
- No change: nothing happens.
- Change: every rule resting on that section drops to "not confirmed" at once, and the place
  goes back through steps 3 to 7 for those rules.
- Each state page shows "Last checked" with the date.
- A weekly report lists: places checked, changes found, rules re-opened.

## First result (Texas, 1 Dec 2026)

Text integrity 12 of 12. Rules: 1 correct as written, 8 overstated or missing something that
matters, 1 wrong citation. Both blind audits agreed on all 10. The coding agent's own checker had
marked 4 of those as confirmed; all 4 failed. Its "confirmed" counts are not used.

## Order

Largest places first. One place fully through all seven steps before the next starts being
published. Progress is reported in `docs/state-law-tracker.md`.
