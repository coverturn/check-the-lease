# Stage 10: fixes from three independent audits (1 December)

Three reviewers who had seen none of the build, and none of each other's
reports, audited the live preview on a phone and on desktop: a design
director, an AI product lead, and a plain-language and accessibility
specialist. This is their findings merged, in order of weight. Where two or
three of them said the same thing, it is marked (2) or (3).

Their scores: clarity 8, visual design 7, mobile 7, desktop 5, the report 6,
usefulness of the report 6, trust 5, plain language 7, cognitive load 6,
accessibility 6.5, Spanish 5, honesty of wording 5, hiring-manager showcase 4,
launch readiness 3.

Keep, all three agreed: the home hero, the one-question check flow, the flag
card's quote-next-to-rule idea, the brand (Fraunces, ink outlines, hard
shadows, the palette, the yellow label logo), the honest labels.

## Already done by the reviewer on `v2-frontend-claude` (merge it first)

- "See the law" showed the wrong rule on the deposit flag. Lookup is now by rule id.
- Per-rule "Checked" / "Not yet checked" on every state page. California says "7 of 10".
- Unchecked states get a yellow "Not checked yet" notice.
- Housing programme lists hidden until fact-checked.
- Footer no longer boasts a rule count.
- "See a sample report" link under the hero button.
- No footer inside the check flow. File name on the progress screen.

Same rules as always: only `frontend/` and the preview files, one agent, commit
each group, do not push, redeploy the mock preview with
`npx wrangler deploy -c wrangler.preview.jsonc` only, never a secret command.

## A. The report (3): it is the product, and it is the weakest screen

1. One word for the thing. Today it is flags, risks, "things to look at" and
   "things to check". Use "risks" ("riesgos") everywhere: headline, tile, tab,
   section.
2. First screen on a phone: one line ("We found 4 risks. 2 are serious."), then
   the worst risk card already open. Nothing else above it. Move the three
   count tiles, Copy and Save PDF to the end. One short disclaimer line under
   the headline; the full box once at the bottom. No disclaimer three times.
3. Every risk headline follows one pattern: what the lease says, then the rule.
   Not "Your landlord cannot lock you out." but "Your lease says the landlord
   can change the locks if rent is late. California law says a landlord has to
   go to court first." Never a verdict about this landlord. Never "tries to".
4. Card order: headline, "What this means" (one sentence), "What you can do"
   (the matching question to ask, plus a link to that state's free legal help),
   then the lease quote, then the rule and the law behind a tap. Add
   `what_this_means` and `what_you_can_do` to the mock data and the types; the
   engine will supply them later.
5. Severity and confidence must not both say HIGH. Badge: "Big risk", "Worth
   asking", "Small". Show confidence only when it is not high: "We are less
   sure about this one." High-risk cards get real colour (a burgundy header
   band or a thick bar and tint), not the same cream box.
6. One action at the end: "Copy a message to my landlord", built from the risks
   and the questions, polite, editable, using the native share sheet on phones.
7. "Get help" must be a link to the state's legal aid list.
8. The section bar must track the scroll position (IntersectionObserver,
   `aria-current`, scroll the active pill into view), all five labels must fit
   or show a fade, and the main header hides on scroll down on this page.
9. The "Ask" box: in mock mode the suggested questions return unrelated rules.
   In the preview, give the three suggested questions correct fixed answers and
   disable free typing with "Live answers switch on at launch." Build the
   suggested questions from rules that exist for that state.
10. Desktop: two columns. Left, a sticky summary and section list. Right, the
    cards at 720px text width.

## B. Honesty (3)

11. Unchecked rules must not read as settled fact. On unchecked states, the
    plain rule text is prefixed in the data layer, not rewritten: show a small
    "Not checked yet" tag on every card (done) and soften the page intro.
    Do not rewrite 527 rules again.
12. After a visitor picks an unchecked state in `/check`, show one calm line
    before upload: "We have not checked [State]'s rules yet. Use the report as
    a rough guide."
13. `/about`: "Be right. Every flag comes from real state rules." becomes "We
    try hard to be right, and we tell you when we have not checked."
14. "Checked" always says by whom: "Checked by us against the statute text on
    November 30, 2026. Not reviewed by a lawyer."
15. "Made for both sides": the report speaks only to renters. Either remove the
    landlord claim or say "Landlord view coming".
16. Owner's rule, 1 December: the copy overshares. Reveal as little as is
    needed. No vendor or provider names, no tool names, no storage mechanics,
    no explaining internals on user pages. Remove "sessionStorage", "PostHog",
    "in memory", "rate limits" and any provider name from Privacy, Terms, About
    and the check flow. Do NOT invent the replacement privacy wording: three
    copywriting audits are running and their approved lines will follow as a
    copy deck. Until then leave a short neutral placeholder in the DRAFT pages.
17. US spelling and US dates everywhere ("itemized", "program", "November 30,
    2026"). "Month-to-month", not "month-by-month".

## C. Spanish (the lowest score)

18. Replace "Tu dueño" with "el dueño" (first use: "el dueño de la casa").
19. Translate what is still English on Spanish pages: law summaries, legal help
    descriptions, place names in the state list (search must match both
    languages), "/mo" to "/mes", map labels. Keep the lease quote in its
    original language and mark it `lang="en"`.
20. "Mora" becomes "pago tarde". "Lista del estado al entrar" becomes "Lista de
    daños al mudarte".
21. No flash of English before Spanish: read the saved language before first paint.

## D. Accessibility failures to fix (measured)

22. The yellow "All 56 states" link fails contrast on 11 state pages (3.70:1
    and 4.01:1). Use the off-white. Rename it "All states and territories".
23. Map: visible focus ring on states (it has `outline: none`), a "Skip the
    map" link, and on phones put search and the list first with the map below.
    Tiny states (Rhode Island is 5 by 7 pixels) must have an equal control on
    the same page. Wrap the territory chips; they are cut off.
24. Mark English text inside Spanish pages with `lang="en"`.
25. Tie the state error to the field (`aria-invalid`, `aria-describedby`).
    Progress semantics on "1 of 3", written as "Step 2 of 3: Upload". Escape
    closes the phone menu. Warn on links that open a new tab.

## E. Check flow and upload

26. Upload button text on phones: "Choose your lease file". Under it: "PDF or
    Word. We do not keep it." and "Only have paper? Scan it to PDF with your
    phone's Notes or Files app." "Next" looks muted until a file is chosen.
27. "No lease handy? Try our sample lease" on the upload step.
28. Step 1: the state list must not be a clipped scroll box, an error must not
    push "Next" off screen or shift the list under the finger, and territories
    go in their own group at the end.
29. `/check` must not show a blank screen for a second on first load. Prerender
    a shell.

## F. Other pages

30. `/how-it-works`: three steps to match the home page, not eight full
    screens. The eight internal steps become one compact timeline, or move to
    `/how-its-built`.
31. Footer link "How it's built" becomes "For developers". On that page: update
    the eval numbers to the current ones with the date (original set precision
    1.00, recall 0.96; harder set precision 1.00, recall 0.57, failing a 0.70
    threshold), say how many cases and that labels are draft, mention tracing
    and Google Cloud, add one diagram of the eight steps, and link to the real
    files on GitHub.
32. `/build-log` promises "full notes and fixes" and has five early entries.
    Render the real `BUILD-LOG.md` case-study table and the dated entries.
33. Phone footer is over 1,000px tall. Two rows of links and a one-line
    disclaimer, under 400px.
34. Phone menu has two items and the footer nine. Add "How it works" and
    "Sample report" to the menu.
35. Reserve the hard shadow for things you can tap. Information cards go flat
    with a thin border.
36. Desktop home hero: two columns, headline and button left, a large example
    risk card right.
37. "Show all rules (10)" when five are showing becomes "Show 5 more".

## G. Three bigger moves, after A to F

38. A highlighter as the brand's signature: on the home hero, a lease card
    where one line gets swept by a yellow highlighter and a tag pops in ("Too
    high. The limit is one month."). Reuse the sweep when a risk card opens.
    Respect reduced motion.
39. The report as a verdict then a stack: the first screen's colour reflects
    the result (burgundy if any big risk, clay if only medium, sage if clean),
    and each section below gets its own full-width colour band like the home
    page.
40. State identity as a system: the state's map colour and a giant two-letter
    monogram on its page, carried into the check flow's progress bar and the
    report header for that state. Fix the dark green button on sage on the
    California page (about 1.8:1); use the cream or yellow button.

## Report back

For each numbered item: done, not done, or disagreed with a reason. Screenshots
at 375 of the report's first screen in English and Spanish, one unchecked state
page, the upload step, and the home hero. Axe violations and Lighthouse mobile
scores for home and the report, before and after.
