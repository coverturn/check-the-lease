# Front-end review, round 2 (30 Nov, after the first preview)

Reviewer looked at the live preview at desktop width and 375 wide: home, form
validation, optional details, sample report top to bottom, /states, a state
page, /how-its-built. The direction is right. This list is what stands between
"right direction" and "brilliant". Do round 1 (the nine notes already sent)
first, then this, in the order given. Commit each group. Redeploy the preview
with the same command only. Same rules as before: only frontend/ and the
preview files, never plain wrangler deploy, never main, do not push.

## A. Things that are false or broken (fix first)

1. `/how-its-built` shows the literal text `[EVAL NUMBERS]` three times.
   Replace with the real figures from `evals/results/` on the engine branch,
   with the run date, including the ones that fail their threshold (precision
   is 0.54 and fails; say so). If you cannot read the figures, remove the three
   tiles and say "First results are in the build log". Never show a placeholder.
2. `/how-its-built` claims things the engine does not do yet. Remove or mark as
   planned: Tesseract OCR and image input, "isolated parsing", "edge rate
   limits" (say "rate limits and a daily spend cap"), "OCR quality" escalation,
   and "without silent truncation". Every sentence on this page must be true of
   the code on the v2 branches today. Step order is ingest, plan, extract,
   analyse, self-check, score, escalate, output.
3. The file input accepts .png, .jpg, .jpeg. Remove them, and the word "image"
   from every hint and error.
4. Hero example caption says "Real output". It is an illustration. Say
   "Example of a flag".
5. The state select shows two arrows (a black triangle and a chevron). One only.
6. Selected option pills ("Renter", "Before signing") show dark text on navy.
   Selected state must be cream text on navy, with a visible check mark so
   colour is not the only signal.
7. The contrast figures in your token check passed, but run axe (or
   equivalent) against the built pages in a test and fail the build on any
   AA contrast, label, or landmark violation. Report the count before and after.

## B. The first screen (this is what a visitor judges in five seconds)

8. Form errors are plain black text under the field and they push the button
   out of line with the select. Make errors burgundy with an icon, tied to the
   field with aria-describedby, and reserve the space so nothing jumps.
9. Put the three trust facts directly under the button in one quiet line:
   "Free. No account. Your lease is not stored." Remove "stays in memory only"
   from the drop zone (it reads as jargon).
10. "Preview mode: runs the 8-step flow on a sample fixture" is developer
    language. On the preview only, show a small sun-coloured tag "Preview. Uses
    a sample lease." near the button. It must not exist in a production build.
11. On a phone the example card sits 1,185px down, below the whole form. Keep
    the form first, but add one line of proof above the fold on mobile: a
    single compact flag row (severity tag, one-line title, citation chip) that
    links to the sample report.
12. The drop zone needs its states designed, not just default: hover, drag
    over (sage border and fill), file chosen (file name, size, a remove
    button), wrong type, too large. Show each in a test story or screenshot.
13. The scan in progress: show the eight steps ticking through with the real
    step names, a plain sentence under the current one, and no fake percentage.
    Respect prefers-reduced-motion. Test at 375.

## C. Home page length and rhythm

14. Mobile home is 9.6 screens. Target six or fewer. Cut: the territory tiles
    become one horizontally scrolling row; the state panel shows three rules
    then "Open full state guide"; the agent block shows the eight steps as a
    compact two-column list on mobile, not eight cards; drop the repeated
    finding card in the navy block on mobile (the hero already shows one).
15. The stats row ("527", "100%", "Free") in the navy block: "100%" of what?
    Replace with claims that are literally true: "527 rules", "56 states and
    territories", "Every citation checked in code".
16. One primary action per screen. "Check my lease" is the only filled sage
    button. Everything else is outline or text link. Audit every page for this.

## D. The report (this is the product)

17. Top summary tiles: the number is the large element (Fraunces, 40px or
    more), label small beneath. Tiles are links that scroll to their section.
18. Order findings by severity, and give the section a one-line legend of what
    High, Medium, Low mean in plain words.
19. "Confidence: high" needs a tap or hover explanation in one sentence of how
    it is worked out (rule matched, retrieval strength, double-check passed).
20. The quote box and rule box have unequal visual weight and the quote box
    leaves dead space. Size the two to content, quote first on mobile, and put
    the escalation line inside the card footer, not as a third bordered box.
21. Sticky section nav on desktop (Flagged, Key terms, Missing, Questions,
    Ask), a "back to top" on mobile. The report is 7.7 screens.
22. "Questions to ask" check boxes: ticking one must persist for the session
    and "Copy summary" must include the ticked questions. If the boxes do
    nothing, make it a plain list.
23. Print and "Export PDF" stylesheet: no nav, no buttons, citations expanded,
    disclaimer on the last page. Test it.
24. Empty and failure states designed and reachable in mock mode: no findings
    (a clean lease), not a lease, state mismatch, engine error, file unreadable.
    Each has a plain sentence and one next action.

## E. System and polish

25. Shadows: hard offset shadows are the brand. Use one offset (4px) and one
    colour (ink) everywhere. Today cards, buttons and the map differ.
26. Radii: two values only (cards and pills). Check every component.
27. Focus rings: 2px ink ring with 2px offset on every interactive element,
    visible on paper, navy and burgundy backgrounds. Tab through each page.
28. Spanish: switch to ES and check every page at 375 for overflow and
    untranslated strings. List what is still English.
29. Page titles: every route has its own title and meta description, no em
    dashes. `/how-its-built` briefly shows the home title on load; fix it.
30. Performance: report Lighthouse mobile scores for home and the report page.
    Map and photo must not block first paint. Target 90 or higher for
    performance and 100 for accessibility.

## Report back

For each numbered item: done, not done, or disagreed with a reason. Then the
before and after numbers for: mobile home length in screens, axe violations,
Lighthouse scores, bundle size.
