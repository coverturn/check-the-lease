# Stage 5 task: front end, restructured on a design system

You are working in the repository `check-the-lease`, in a separate git worktree so you do not collide with back-end work. Read `SPEC.md` section 14 and `DESIGN-SYSTEM.md` first. Where they and this file differ on how things look, this file wins.

## The brief in one line
**Restructure, do not redesign.** The current site looks good and is badly organised. Keep its look and its best pieces. Change the structure so every page does one job and the product is on the home page.

## Ground rules
- Work only in the worktree folder you were given, on the branch `v2-frontend`. Never commit to `main`. Do not push.
- Change only `frontend/` and the new preview files named below. Do not change `worker/`, `engine/`, `packs/` or `evals/`.
- **Never run plain `wrangler deploy`.** The default config deploys the live site. Previews use only the preview config described in item 9.
- `.env` holds keys. Never open, print or copy it.
- Do not invent facts, numbers, statistics, testimonials or claims. If a number is not in the list under "Claims", it does not go on the site.
- Do not add new photographs. Do not use emoji as icons. No new fonts. No gradient washes, glass blur or glow.
- Small commits. Components typed. The owner must be able to explain every file.

## What a visual review of the live site found
Keep, because these are what make the site distinctive:
1. **The USA map** (`USStateMap`, `StatePreviews`): a patchwork map in the brand colours that opens a state's rules. It is the best thing on the site.
2. **The hero example:** the dark card quoting a lease clause, pointing to the burgundy "High risk" card that explains it. It explains the product in five seconds.
3. **The colour blocks:** large rounded panels in navy, forest green and burgundy with cream text, and the navy footer with its stripe.
4. **The details:** the yellow logo plate, hard offset shadows in ink, clay and sage, mono labels, the serif headline with an italic second line, the hand-drawn illustrations.
5. **One photo band** ("Every move starts with a lease").

Fix or remove:
1. The home hero sets text over a washed-out photograph. Put the hero on the plain paper background.
2. The home page has eleven sections and no upload. Cut it to the five below.
3. Remove from the home page: the scrolling marquee, the four statistic cards, the three "clauses" cards, the "four parts" cards, the founder quote (it moves to About), and the repeated call-to-action panel.
4. Text at 9, 10 and 11 pixels. Nothing below 12.
5. The main button is white text on sage green, which fails contrast. Use the deep sage `#3D5F50` with cream text. Keep the shape and shadow.
6. The floating chat button on every page. Remove it. "Ask" lives on the results page and state pages.

## Build these, in order

### 1. Tokens
- `frontend/src/styles/tokens.css` with the colour, type, spacing, radius and shadow tokens from `DESIGN-SYSTEM.md`, plus the block colours the site already uses: navy `#1E3A5F`, forest `#33544A`, burgundy `#7A2C3D`, clay `#C97A4A`, sage `#5A8B7A`, sun `#F5C547`. One token named `--accent` set to sun.
- Map the tokens into the Tailwind theme. In every file you touch, replace raw hex and pixel sizes with tokens. Remove the global 48 pixel minimum on links and buttons and the `!important` heading overrides; set sizes on the components.

### 2. Components
In `frontend/src/components/ds/`: Button, Field, Select, FileDrop, AgentSteps, FlagCard, QuoteBlock, CitationChip, Card, ColorBlock, Notice, Nav, Footer, ConsentBanner, and empty, error and busy states. Each with hover, focus, pressed, disabled and loading states where they apply, keyboard reachable, with a visible focus ring. Build them to look like the existing site's versions of these things, not like a new design.

### 3. API client with a mock mode
- `frontend/src/lib/api.ts`: typed client for `POST /v1/scans`, `POST /v1/ask`, `POST /v1/feedback`. The result type keeps `key_terms`, `potential_issues`, `missing_protections`, `questions` and adds `summary`, `confidence`, `escalated`, `rule_ids`.
- `VITE_API_MODE=mock` returns a realistic result from a fixture and plays the eight steps with short delays. Real mode calls the API. Mock is the default until the engine is connected.

### 4. Home page, five sections
1. **Hero, on paper.** Left: the headline "Check your lease *before you sign.*", one sentence ("Upload it. See what's risky, and the state law that says so."), then the FileDrop with a state picker and the button "Check my lease", and a "See a sample report" link. Right: the existing example pair, the dark quote card and the burgundy risk card. On a phone the upload comes before the example.
2. **The map.** The existing map section, kept. Choosing a state does two things: fills the state picker in the hero, and shows that state's panel with a link to its guide.
3. **How the agent works.** One navy block that replaces "three steps", "four parts" and the clause cards: the AgentSteps component running on the sample lease, ending on a real FlagCard.
4. **Who it is for.** The existing navy "renters" and forest "landlords" cards, shortened to a headline, two lines and one link each.
5. **The photo band, then the footer.** No second call-to-action panel.
- A first scan needs only a file and a state. Renter or landlord, signing stage and the personal options sit behind "Add details (optional)" and default to renter, before signing.
- `/upload` redirects to `/`.

### 5. Results page
- Top: one-paragraph summary and the counts. The counts in the sentence and in the tiles must come from the same numbers.
- Then flags sorted by severity, each a FlagCard with the lease quote beside the law and a CitationChip.
- Then missing protections, then questions to ask.
- Copy, export to PDF through the browser's print with a print stylesheet, and "Report a wrong result".
- The Notice ("information, not legal advice") is always visible.

### 6. State pages
- `/states`: search and the list of 56, with the map.
- `/states/<code>`: that state's rules with citations, its help programmes and legal aid (from the existing data files), "Ask about this state's law", and "Check a lease from this state", which opens the home page with the state filled in.
- `/resources` redirects to `/states`.
- Read the state data from one place. Remove the duplicate.

### 7. Other pages
- **How it's built** (`/how-its-built`), for employers: the eight-step pipeline as a diagram made of placed elements, what is checked in code, a place for eval numbers marked "[EVAL NUMBERS]" until they exist, a security summary, and a link to the repository.
- How it works, About (with the founder quote), Build log, Privacy, Terms: reading width, plain, linked from the footer only. Do not rewrite the privacy or terms text in this task.
- Nav: logo, State guides, Check my lease, language switch. Nothing else.

### 8. Search engines, accessibility, analytics
- Every route sets its own title and description. Build-time generation of static HTML for the state pages, `sitemap.xml` and `robots.txt`. No framework change.
- Keep English and Spanish for every string you add.
- WCAG 2.2 AA: contrast, focus order, labels, headings in order, touch targets of 44 pixels on phones, reduced motion respected.
- PostHog through one wrapper, `frontend/src/lib/analytics.ts`: the events listed in `SPEC.md` section 13's standard (landed, upload started, upload succeeded, scan started, scan completed, results viewed, exported or copied, feedback given, wrong result reported, state page viewed), with metadata only. Never any document text, question text, file name, name, address, email or phone. Autocapture and session recording off in code. Nothing is sent until the ConsentBanner is accepted; "Reject" is as prominent as "Accept". The key is read from `VITE_POSTHOG_KEY` and the host from `VITE_POSTHOG_HOST`.
- Self-host the three fonts instead of loading them from Google.

### 9. Preview deploy
- Add `wrangler.preview.jsonc` with the name `check-the-lease-v2`, static assets only, serving the built front end in mock mode, with a response header that tells search engines not to index it. No custom domain and no route.
- Deploy only with `npx wrangler deploy -c wrangler.preview.jsonc`. Before running it, print the config's `name` and confirm it is `check-the-lease-v2`. If it is anything else, stop.
- Report the preview address.

### 10. Tests
- Component tests for FileDrop, AgentSteps, FlagCard and the consent logic, and a test that the analytics wrapper drops any property not on an allow-list.
- `npm run build` in `frontend/` passes with no type errors.

## Claims
Allowed on the site: 527 rules, 56 states and territories, every citation and quote checked in code, free, no account, English and Spanish. Not allowed until measured: any speed claim ("15 seconds", "under a minute"), "all 50 states" as a coverage promise for statute text, and the four statistics with outside sources.

## Done means
1. The home page has the upload in the first screen at 1280 wide and at 375 wide.
2. The map still works and fills the state picker.
3. A mock scan runs from the home page to the results page.
4. No text below 12 pixels, no raw hex outside `tokens.css` in the files you touched, no `!important` you added.
5. `npm run build` and the tests pass. Root `npm test` still passes.
6. The preview is live at a `check-the-lease-v2` address and the live site is untouched.

## Finish
Report: the preview address, what you kept, what you moved and where, what you removed, anything in the brief you could not do and why, and anything you were unsure about.
