# Day 12: copy deck (from three independent copy audits, 1 Dec 2026)

Owner's rule: say as little as is legally needed. No vendor or tool names on user pages.
No explaining how it is built. 6th grade reading level. Word budgets stay.

Three auditors (conversion, brand voice, regulated-product writer) read every string, blind to
each other. Scores out of 10: clarity 7 to 8, brevity 5 to 6, trust 4 to 5, restraint 4,
Spanish voice 4. All three named the same top problems.

## Voice (the whole guide)

A friend who knows renting rules, sitting next to you. Plain. Calm. Straight.
Describe what the lease says, then what the rule says, then stop. Never judge a landlord.
Never explain the machine. Never name a tool. Say "not confirmed" once, at the right spot.
"We" and "you". Spanish is always "tú", "dueño", "renta", "casa".

## One name per thing

| Thing | English | Spanish |
|---|---|---|
| A finding | thing to check | cosa por revisar |
| The result | report | reporte |
| A state rule | rule ("the law" only for the citation) | regla |
| Rule status | Confirmed / Not confirmed yet | Confirmada / Sin confirmar |
| Facts from the lease | Key facts | Datos clave |
| Risk label | High risk / Medium risk / Low risk | Riesgo alto / medio / bajo |
| How sure | Match: Exact / Close / Not sure | Coincidencia: Exacta / Parecida / Dudosa |
| Nav label | State rules | Reglas por estado |

## Already applied by the reviewer on `v2-frontend-claude` (commit 494aca9 and the one after)

- `translations.ts`: about 90 strings changed to the deck above (both languages).
- Sample report (`mock-scan.ts`): titles describe the lease ("This lease lets the landlord change
  the locks."), no verdicts. Other states no longer pair a title with an unrelated rule or show
  an "Exact" match on an unconfirmed rule.
- Clean result: "We did not flag anything." plus "We can miss things, so read it all before you sign."
- Consent banner, privacy, terms, about: vendor names and mechanics removed. Privacy and terms are
  still marked draft. Final wording needs the owner's approval.
- How it works: eight screens cut to four. Both-sides block removed.
- Footer: one row of seven links. "How it's built" moved to a button on About. Build log unlinked.
- Rule and state counts removed as boasts. US date format. Error messages in the site's voice.
- The legal notice now shows once on the report, not twice. Removed from About, How it works,
  Privacy and Terms (it is in the footer of every page).
- Tests updated for the new words. No budget or reading-level test was loosened. 52 pass.

## Still to do (Neon, after day-10 report work; one agent, commit per item)

1. **Spanish rules, one voice.** In `plain-rules.json`, 240 Spanish rules use "usted" and 216 use
   "tú", split by state (AL, AR, CT, DC, DE, FL, GA, KY, LA, MA, MD, ME, MS, NC, NH, NJ, NY, OK,
   PA, RI, SC, TN, TX, VA, VT, WV are "usted"). Make all of them "tú". Also "propietario" (244
   rules) and "arrendador" (80) become "dueño"; "alquiler" (74) becomes "renta"; "hogar" and
   "vivienda" become "casa"; "mora" becomes "pago tarde"; "represalia" becomes "castigarte por
   quejarte". Do not change any number. Re-run the number check and the reading-level tests.
2. **Check step 3.** Preselect Renter and Not signed. Show the two group labels ("I am the",
   "The lease is"). One button, "Check my lease". Remove Skip. Keep the 30-word budget.
3. **Upload step.** One quiet line under the file box: "We do not keep your file." Do not add
   any other privacy wording there until the owner decides item A below.
4. **Report.** Next to Copy and Save as PDF: "We do not save this report. Save a copy before you
   leave." A card on an unconfirmed rule must never show Match: Exact. "Not confirmed" once at the
   top of a report that used such rules, a two-word tag on each card.
5. **State pages.** Merge the three "not confirmed" lines into a title and one line. Drop the
   tick on the "x of y rules confirmed" line unless all are confirmed.
6. **Errors.** Route the English-only messages in `api.ts`, the not-found meta and the
   state-detail aria-label through `translations.ts` so Spanish users never see English.
   `check.tsx` and `AskPanel.tsx` show `err.message` directly; never show a raw server message.
7. **Consent.** A "Usage counts" link in the footer or Privacy that reopens the choice.
8. **Home.** One more "Check my lease" button under the map. Waiting screen: show the true
   typical wait ("About a minute. Keep this page open.") only if it is true.
9. Delete the unused `step_*` and `steps_*` strings if nothing but /how-its-built uses them;
   otherwise move them next to that page.
10. /build-log: not linked from user pages. Keep it reachable from /how-its-built only.

## Owner decisions (do not write these without his yes)

A. **Say an AI service reads the lease, at the upload step?** All three auditors: saying nothing
   while promising "we do not keep your file" is the one place where saying less is a risk.
   Proposed line, no names: "An AI service we use reads your lease. We do not keep your file."
B. **"We do not keep your file" must be true for the whole chain**: host logs, error tracking,
   and the terms of the model provider. Owner confirms before launch.
C. **Privacy and Terms final text.** Minimal outline is on the pages now, still marked draft.
   Missing and needed: who runs the site and a contact address. A lawyer should read both,
   including which privacy laws apply to a UK-run site with US users.
D. **Mistake reports**: confirm what a sent report contains and that it is really deleted in 30 days.
E. **"Confirmed"** means a rule was compared with the statute text on the date shown. Keep that true.
