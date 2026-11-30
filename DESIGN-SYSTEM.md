# Check the Lease: design system

Version 1, 30 November 2026. Written by Claude from an audit of the live site and the front-end code at commit `f19e57c`. The brand stays. This document turns it into a system.

The one-word brief is **simple**. Every page does one job. The product is the hero.

## 1. What the audit found

The look is distinctive and worth keeping: cream paper, ink outlines, a serif headline with an italic turn, hard offset shadows, mono labels. It does not look machine-made. The problem is that none of it is a system. It is applied by hand, page by page.

Measured in the code (pages and components, not the UI library):

| Measure | Found | Target |
|---|---|---|
| Inline `style` props | 1,004 | 0 for anything a token covers |
| Distinct hex colours | 53 | 9 named tokens plus tints |
| Distinct font sizes | 52 | 8 |
| Distinct corner radii | 23 | 3 |
| `!important` in the stylesheet | 92 | 0 |
| Text at 9, 10 or 11 pixels | 120 uses | none below 12 |

Contrast against the cream background (WCAG AA needs 4.5 for text, 3 for large text and controls):

| Colour | On cream | White on it | Verdict |
|---|---|---|---|
| Ink `#171717` | 16.9 | 17.9 | Pass |
| Navy `#1E3A5F` | 10.8 | 11.5 | Pass |
| Burgundy `#7A2C3D` | 8.8 | 9.3 | Pass |
| Deep sage `#3D5F50` | 6.7 | 7.1 | Pass |
| Plum `#7A5A8B` | 5.4 | 5.7 | Pass |
| Sage `#5A8B7A` | 3.7 | 3.9 | **Fails as text. The main button (white on sage) fails.** |
| Clay `#C97A4A` | 3.1 | 3.3 | **Fails as text** |
| Yellow `#F5C547` | 1.5 | 1.6 | **Never text, never behind white** |

Other findings:
- A global rule forces a 48 pixel minimum height and width on every link and button, then patches the exceptions. It distorts inline links and small controls.
- Headings are resized on phones with `!important` overrides instead of one fluid scale.
- The home hero puts text over a photograph, which costs legibility for no gain.
- Structure and usability findings are in `claude/ctl2-frontend-audit-2026-11-29.md` and `SPEC.md` section 14.

## 2. The reference

Wispr Flow's home page, looked at on 30 November 2026, as a reference for feel only. Nothing is copied from it. What it does well in its first screen:
- One serif headline, set very large, with the second line in italic.
- One sentence under it. One button. Nothing else competing.
- A warm paper background and one accent colour.
- A lot of empty space. Body text at 20 pixels.
- Six items in the navigation.

Check the Lease already has the same ingredients (cream, Fraunces with an italic turn). What it lacks is the restraint. The lesson is discipline in the first screen, not a new look.

## 3. Principles

1. **One job per page.** If a section does not help the page's job, it moves or goes.
2. **Show the product, not a description of it.** Real output from the tool is the main imagery: a clause, a flag, a statute.
3. **Say it plainly.** Short words. What it does, then how to start.
4. **One accent per screen.** Ink and cream carry the page. Colour means something or it is not used.
5. **Nothing that cannot be backed.** No number, speed or coverage claim unless the product measures up to it.
6. **Accessible by default.** WCAG 2.2 AA is the floor, checked, not assumed.

## 4. Tokens

All values live in one file, `frontend/src/styles/tokens.css`, as CSS variables, and are mapped into the Tailwind theme. No raw hex, pixel size or radius appears anywhere else. CI fails on a raw hex outside the token file.

### Colour

| Token | Value | Use |
|---|---|---|
| `--paper` | `#FBF8F1` | Page background |
| `--paper-2` | `#F2EDE2` | Sunken panels, alternating bands |
| `--ink` | `#171717` | Text, borders, shadows |
| `--ink-2` | `#5C5C5C` | Secondary text (6.3 on paper) |
| `--action` | `#3D5F50` | Primary button, links, focus. Text on it is `--paper`. |
| `--sage` | `#5A8B7A` | Decoration, shadows, large shapes. Not text. |
| `--navy` | `#1E3A5F` | Dark bands, "low" severity |
| `--clay` | `#C97A4A` | Shadows, "medium" severity fill with ink text. Not text. |
| `--sun` | `#F5C547` | Highlights and the logo plate, always with ink text |
| `--burgundy` | `#7A2C3D` | "High" severity, errors |
| `--plum` | `#7A5A8B` | Spare. Use only if a fourth meaning is needed. |

Severity is never shown by colour alone. Every flag has a word ("High", "Medium", "Low") and an icon.

### Type

Three families, already in use: **Fraunces** for display, **Inter** for text, **JetBrains Mono** for labels, citations and quoted lease text. Fonts are self-hosted, not loaded from Google, so no visitor data goes to a third party before consent.

| Token | Size | Family | Use |
|---|---|---|---|
| `--text-display` | clamp(44px, 8vw, 88px), line height 0.98 | Fraunces 400 | Page headline. Second line may be italic. |
| `--text-h2` | clamp(30px, 4.5vw, 48px) | Fraunces 400 | Section headline |
| `--text-h3` | 24px | Fraunces 500 | Card and flag titles |
| `--text-lead` | 20px, line height 1.4 | Inter 400 | The sentence under a headline |
| `--text-body` | 17px, line height 1.55 | Inter 400 | Body |
| `--text-small` | 14px | Inter 400 | Supporting text |
| `--text-label` | 12px, caps, tracking 0.08em | JetBrains Mono 500 | Eyebrows, tags, citations |
| `--text-quote` | 15px, line height 1.6 | JetBrains Mono 400 | Lease text |

Nothing is set below 12 pixels. Lines of body text run 60 to 68 characters.

### Space, shape, depth

- **Spacing:** 4, 8, 12, 16, 24, 32, 48, 64, 96, 128. Sections are 96 apart on desktop and 56 on phones.
- **Radius:** 8 (inputs, chips), 16 (cards), 999 (buttons and pills).
- **Border:** 2px ink on anything interactive or card-like. 1px `--paper-2` for quiet dividers.
- **Shadow:** hard offset, no blur. 4px for controls, 6px for cards. Ink by default. One coloured shadow at most per screen.
- **Layout:** content width 1120. Reading width 680. Twelve columns, 24 gutters. The first screen of every page is centred and holds one headline, one sentence and one action.

### Motion

- Hover and press: 120 to 150 ms. The control slides into its shadow, as now.
- Reveals: 300 ms, once, never tied to scroll position.
- One signature animation: the agent's steps ticking through during a scan.
- Everything respects reduced-motion settings.

## 5. Components

Built once in `frontend/src/components/ds/`, each with its states (default, hover, focus, pressed, disabled, loading, error). Pages are assembled from these and nothing else.

| Component | Notes |
|---|---|
| Button | Primary (`--action`), secondary (paper with ink border), text link. One primary per screen. |
| Field, Select | Label always visible above. Errors in words under the field. |
| File drop | The most important control on the site. Large, obvious, keyboard reachable, shows file name and a clear error. |
| Agent steps | The eight steps shown as they run, with the current one live. Collapses to a one-line summary when done. |
| Flag card | Severity word and icon, title, plain explanation, lease quote, statute chip, "get this checked" note when escalated. |
| Quote block | Lease text in mono on `--paper-2`, with the matched words highlighted. |
| Citation chip | Statute reference in mono. Opens the statute text. |
| Stat | A number and three or four words. Only real numbers. |
| Card | Paper, ink border, hard shadow. |
| Notice | The "information, not legal advice" line. Quiet, always present on results. |
| Nav | Logo, State guides, Check my lease, language switch. Nothing else. |
| Footer | Everything else, in three short columns. |
| Consent banner | Accept and reject given equal weight. |
| Empty, error, busy states | Written, not left to chance. |

## 6. Page templates

From `SPEC.md` section 14.

- **Home:** headline, file drop with state picker, sample report link. Then the agent steps on a real example. Then three proof points. Footer. Three screens on a phone.
- **Results:** one-paragraph summary and counts, then flags by severity with the quote beside the law, then missing protections and questions. Copy, export, report a wrong result.
- **State guide:** the state's rules with citations, where to get help, ask a question, check a lease from this state.
- **How it's built:** for employers. Pipeline diagram, eval numbers, security summary, link to the code.
- **Plain pages:** how it works, about, build log, privacy, terms. Reading width, no decoration.

## 7. Words

- Sentence case everywhere. No full stops in buttons.
- Buttons are verbs: "Check my lease", "See a sample report".
- Reading age around 12. Short sentences.
- Say "AI" once where it helps. No "AI-powered", "revolutionary" or "seamless".
- Always "flags and explains". Never "legal advice", "you should", "this is illegal".
- Spanish is a full translation of every string, not a partial one.

## 8. What keeps it from looking machine-made

Keep: the cream and ink, the italic turn in the headline, the hard shadows, the mono labels, the hand-drawn illustrations, real product output as imagery.

Avoid: purple gradients, glass blur, glowing cards, three-icon feature rows, emoji as icons, stock photos behind text, centred paragraphs of grey text, more than one accent on a screen, animation for its own sake.

## 9. Checks before anything ships

- Contrast checked for every text and control pair.
- Keyboard only: every action reachable, focus always visible (2px `--action` ring, 2px offset).
- Screen reader pass on home, results and one state page.
- 375, 768 and 1280 wide, in English and Spanish.
- Touch targets at least 44 by 44 on phones, set on the components, not by a global rule.
- Lighthouse accessibility and performance run in CI, with the scores recorded.
- No raw hex, no `!important`, no inline style where a token exists.
