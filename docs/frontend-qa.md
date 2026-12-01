# Frontend QA Report

Date: December 1, 2026
Branch: `v2-frontend`
Preview URL: `https://check-the-lease-v2.rough-bird-5bd7.workers.dev`

## Scope and constraints

Plumbing and interface strings only. No law text, no rule wording, and no `plain-rules.json` content was written, edited, or translated. Existing word-budget, Flesch-Kincaid reading-level (`<= 6.0`), no-em-dash, and `axe-core` tests remain intact and passing.

## 1. Language parity (EN and ES)

**What was tested**
- Automated parity test in `frontend/src/lib/__tests__/language-parity.test.tsx`:
  - Checks every translation key in `frontend/src/lib/translations.ts` has non-empty English and Spanish strings, matching `{placeholder}` variables, and no accidental untranslated copies.
  - Renders 19 user-facing routes and states (`/`, `/check` steps 1 to 3 + progress, `/states`, `/states/ca`, `/states/tx`, `/states/zz`, `/results/demo` and all failure views, `/how-it-works`, `/about`, `/build-log`, `/nope`) in both English and Spanish and asserts zero leaked opposite-language UI strings (excluding nodes explicitly marked `lang="en"` for original lease quotes or external US legal aid directory names).

**What was fixed**
- `frontend/src/pages/results.tsx`: switched state display names from `getStateName` to `getStateDisplayName(stateCode, lang)` so Spanish reports render Spanish place names, and localized severity labels in the copied summary text.
- `frontend/src/lib/mock-scan.ts`: switched mock report state names to `getStateDisplayName(stateCode, intake.language)`.
- `frontend/src/components/USStateMap.tsx`: localized `USFlag` `aria-label` for Spanish.
- `frontend/src/components/ds/StateFeedback.tsx` and `frontend/src/pages/state-detail.tsx`: moved inline `Dismiss` and place-not-found copy into `translations.ts`.

## 2. Accessibility (axe, keyboard, focus rings, screen reader)

**What was tested**
- Automated bilingual Vitest suite (`frontend/src/test/a11y-keyboard-and-i18n.test.tsx`): runs `axe-core` on 17 routes in both EN and ES (34 renders), verifies report tab keyboard controls (`ArrowLeft`/`ArrowRight`, `ArrowUp`/`ArrowDown`, `Home`, `End`, `Enter` focusing the target section heading), and verifies two-level rule disclosures (`aria-expanded`, `aria-controls`) on state pages and report cards.
- Real headless Chromium `axe-core` audit across 14 routes x 2 viewports (mobile 375 px and desktop 1280 px) x 2 languages (EN and ES) = 56 full-browser runs.

**What was fixed**
- Report tabs (`frontend/src/pages/results.tsx`): added `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls`, roving `tabIndex`, arrow/Home/End keyboard navigation, and Enter/Space focus transfer to target section headings.
- Two-level rule view (`frontend/src/pages/state-detail.tsx`, `frontend/src/components/ds/FlagCard.tsx`, `frontend/src/components/ds/CitationChip.tsx`): wired deterministic `useId()` panel IDs and `aria-controls` on every disclosure button.
- Fixed 5 real-Chromium `axe-core` violations surfaced during the browser audit:
  1. `region` on `/check` steps 1 to 3: added `role="region"` and `aria-label` to the top progress bar outside `<main>`.
  2. `color-contrast` on `/check` Step 1 and Step 2 `Next` buttons: removed `opacity-75` / `opacity-70` dimming that dropped button contrast to 3.6:1 on Sun Yellow.
  3. `label-content-name-mismatch` on `FileDrop` dropzone: removed redundant `aria-label` so visible prompt and hint text form the accessible name.
  4. `page-has-heading-one` on `/check` progress step: added an `sr-only` `<h1>`.
  5. `color-contrast` on desktop state page watermark monogram (`CA`, `TX`, etc.): rendered the decorative background monogram as an `aria-hidden="true"` `<svg>`.
- Re-ran all 56 real-Chromium `axe-core` checks: **0 violations**.

## 3. Mobile layout (320, 375, and 414 px)

**What was tested**
- Real headless Chromium geometry audit at **320 px**, **375 px**, and **414 px** widths across 12 routes (`/`, `/check` steps 1 to 3 + progress, `/states`, `/states/ca`, `/states/tx`, `/results/demo`, `/how-it-works`, `/about`, `/build-log`), checking:
  - Horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`)
  - Clipped text inside hidden-overflow containers
  - Interactive tap target heights (`>= 44 px`)

**Result**
- **0 horizontal overflow issues**, **0 clipped text issues**, and **0 tap targets under 44 px** across all 36 viewport x route combinations.

## 4. Empty, error, slow-scan, and unsupported-place states

**What was tested**
- Automated bilingual suite in `frontend/src/pages/__tests__/empty-error-print.test.tsx` covering all 7 states in both English and Spanish:
  1. No file (`Add your lease first.` / `Sube tu contrato primero.`)
  2. Wrong file type (`We can't read that file type...` / `No podemos leer ese tipo de archivo...`)
  3. File too large (`That file is too big. The limit is 25 MB.` / `Ese archivo es muy grande...`)
  4. Engine unreachable (`We could not connect...` / `No pudimos conectar...` with working Retry action)
  5. Engine slow (progress steps + slow-engine notice after 8 s or `?slow=1` + working `Cancel` / `Cancelar` button backed by `AbortController`)
  6. Zero findings (`We did not flag anything.` / `No marcamos nada.`)
  7. Place not supported (`/check?state=ZZ`, unmatched Step 1 search, `/states/zz`, and `/results/demo?view=unsupported-place`)

**What was fixed**
- Added `AbortSignal` cancellation to `runScan` in `frontend/src/lib/api.ts` (mock and live modes) and wired a slow-scan notice + `Cancel` / `Cancelar` button on the `/check` progress screen.
- Added unsupported-place handling on `/check?state=ZZ`, empty Step 1 search results, and `/results/demo?view=unsupported-place`, plus a direct `Try again` retry button on `/check` Step 3 network errors.

## 5. Print (A4 and US Letter)

**What was tested**
- Real headless Chromium print media emulation (`Emulation.setEmulatedMedia({ media: 'print' })` + `beforeprint`) on `/results/demo` at both **A4** (688 px printable width) and **US Letter** (710 px printable width), plus automated assertions in `empty-error-print.test.tsx`.

**What was fixed**
- Updated `@media print` in `frontend/src/index.css` to use universal `@page { margin: 14mm; }` (no hard-coded A4 or Letter lock), hide header/nav/footer/buttons/checkboxes/consent banners, print crisp ink on white with no dark hero fills or box shadows, collapse the desktop two-column grid to single column, avoid splitting cards or headings, and print link URLs inline (`content: " (" attr(href) ")"`).
- Added `beforeprint` / `afterprint` handling in `results.tsx` and `FlagCard.tsx` (`forceOpen`) so all findings, key facts, missing protections, and questions expand automatically when printing.
- Chromium print check verified **0 visible headers/navs/footers/buttons**, **all 4 finding cards expanded**, inline link URLs rendered, and **0 horizontal overflow** on both A4 and US Letter.

## 6. Lighthouse mobile

Measured with Lighthouse mobile (`--form-factor=mobile`) against the deployed preview (`PREVIEW_NOINDEX=1`, which intentionally emits `X-Robots-Tag: noindex, nofollow` and `robots.txt: Disallow: /` so search engines do not index the preview subdomain):

| Page | Performance | Accessibility | Best Practices | SEO (preview with `noindex`) | SEO (production build without `noindex`) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home (`/`) | 95 | 100 | 100 | 63 | 100 |
| State guides (`/states/`) | 97 | 100 | 100 | 66 | 100 |
| Place page (`/states/ca/`) | 97 | 100 | 100 | 66 | 100 |
| Sample report (`/results/demo/`) | 97 | 100 | 100 | 66 | 100 |

**What was fixed**
- Added `<link rel="canonical" href="https://checkthelease.com/" />` to root `index.html` in `frontend/scripts/prerender.mjs` (previously only subpages had a canonical link).
- Verified production-mode build (without `PREVIEW_NOINDEX=1`) scores **100 SEO**, **100 Accessibility**, and **100 Best Practices** across all 4 pages, while preview Performance is **95 to 97** on Cloudflare Workers.

## Test suite summary

- `npm --prefix frontend test`: **21 test files, 78 tests passed**.
- `PREVIEW_NOINDEX=1 npm --prefix frontend run build`: passed (`tsc --noEmit`, Vite build, prerender).
