# Front-end restructure (30 Nov, after owner review of the first preview)

Status: DRAFT. Do not start until the owner has approved it.

## Why

The owner opened the preview on his phone and was overwhelmed. His words: too
much text, hard to take in, not bold, not colourful, "it's my own website and I
am overwhelmed". He is right. The first pass kept every idea on the home page.
Measured at 375 wide: our first screen asks for seven decisions (headline,
sentence, upload box with two hint lines, dropdown, button, two links). The
reference site (Wispr Flow) asks for one: a four-word headline, one sentence,
one button. After that it gives one idea per screen with big type, one picture
and two lines at most, and its colour comes in full-width blocks.

This is a change of structure. Keep the brand (yellow tag logo, Fraunces,
hard shadows, the palette, the real USA map). Change where things live.

## The three rules (tests must enforce them)

1. One idea per screen. On a 375 by 812 screen, each section has one headline,
   at most two short lines of body text, one visual, and at most one button.
2. Word budgets. Home first screen: 25 words or fewer, not counting the nav.
   Whole home page: 150 words or fewer, not counting nav and footer. Each step
   of the check flow: 30 words or fewer. Add a test that counts visible words
   per route from the string files and fails over budget.
3. Sixth grade reading level. Every user-facing string in English scores
   Flesch-Kincaid grade 6.0 or lower, measured per page. Add a test. No legal
   or engineering words on user pages: no "statute", "jurisdiction",
   "citation", "pipeline", "deterministic", "fixture", "escalate". Say "law",
   "state", "the rule", "steps", "checked", "sample", "get help".
   `/how-its-built` is the one page allowed to be technical. It is for
   hiring managers and is exempt from rules 2 and 3.

## Home page: three screens on a phone, nothing else

Screen 1. Hero. A full-bleed block of one bold brand colour (navy with the sun
yellow accent, or sun yellow with ink text; pick the one that passes AA and
looks boldest, show both in screenshots). Contents, and only these:
- Headline: "Check your lease before you sign."
- One line: "We read it and show you what looks risky."
- One button: "Check my lease". It starts the check flow.
- One quiet line under the button: "Free. No account. Not stored."
No form. No upload box. No example card. No law.

Screen 2. How it works, in three steps, each a large icon or simple
illustration with a few words:
- "Pick your state"
- "Upload your lease"
- "See what's risky"
A different full-bleed colour from screen 1.

Screen 3. The map. Headline "Pick your state". The real interactive USA map,
large. Tapping a state goes to that state's page. Territories in one row that
scrolls sideways. No rules panel beside the map.

Then the footer. The footer keeps the "Information, not legal advice" line
and links to Sample report, How it works, How it's built, About, Privacy,
Terms.

Removed from home and where it goes:
- The lease-quote and law example card: to the sample report only.
- The state rules panel: to the state page.
- The eight agent steps: to `/how-it-works`, one step per screen.
- Renters and landlords cards: to `/how-it-works` as one short section.
- The photo band: optional single image on screen 2 if it helps; otherwise cut.
- Stats row: cut.

## Check flow: one question per screen

Route `/check`. A progress line at the top (1 of 3). Big type. One thing to do.
1. "Which state is the home in?" The map on desktop, a searchable list on
   phones. Skipped when the visitor came from a state page.
2. "Upload your lease." The drop zone, with all its states designed (default,
   drag over, file chosen with name and remove, wrong type, too large). One
   line: "PDF, Word or text. Up to 25 MB."
3. "Anything we should know?" Optional. Renter or landlord, before or after
   signing, the four check boxes. A clear "Skip" next to "Check my lease".
Then the progress screen: the steps tick through in plain words ("Reading your
lease", "Finding the rules for California", "Checking each clause",
"Double-checking"), no fake percentage, reduced motion respected.
Then the report.
Back works at every step and keeps answers. Errors appear next to the thing
that is wrong, in burgundy with an icon, and say what to do.

## State page: the portal

Each state page uses that state's own map colour as its full-bleed header.
- Screen 1: state name, one line ("See the main renter rules in California."),
  one button "Check a California lease".
- Then the rules as short cards, plain words first ("Your deposit can be up to
  one month's rent."), with the law reference tucked behind a small "See the
  law" link. Show five, then "Show all".
- Then "Free legal help" and "Housing help" as two short lists.
- "Ask about California's law" stays, lower down.

## Report page

Keep the content. Apply rule 1:
- Top: one big line ("We found 4 things to look at.") and the three counts as
  large numbers that jump to their sections.
- Each finding card shows the plain-word title and the severity first. The
  lease quote and the law open on tap ("Show why"). The first card is open.
- "Confidence" becomes "How sure we are", with a one-line explanation on tap.
- Sticky section tabs. Designed empty and failure states (clean lease, not a
  lease, wrong state, something went wrong, could not read the file).

## Colour

More of it, in big pieces. Full-bleed colour sections alternate with paper.
Paper is no longer the default for every section. Each state has its map
colour. Severity colours stay burgundy, clay and navy. Every text and
background pair must pass AA; run axe in a test and fail on any violation.

## Carry over from the earlier reviews (still apply)

- No placeholder text anywhere (`[EVAL NUMBERS]` is still visible).
- `/how-its-built` must only claim what the code does today.
- One filled primary button per screen.
- One shadow offset, two radii, visible focus rings on every background.
- Spanish checked on every page at 375.
- Unique page titles, no em dashes.
- Commit a package lockfile.
- Privacy page says "Last updated: May 2026" and describes v1. Leave the body
  for the owner, but flag it; do not present it as current.

## Deliver

Commit in small steps on `v2-frontend`. Do not push. Redeploy the preview with
the same command only. Report: screenshots at 375 of every home screen, each
check-flow step, one state page and the report; word counts and reading grade
per route against the budgets; axe violations; Lighthouse mobile scores for
home and report. Same rules as before: only `frontend/` and the preview files,
never plain `wrangler deploy`, never `main`.
