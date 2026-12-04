# Per-place audited rules

Drop one JSON file per state or territory here using its two-letter code, for example `CA.json` or `NY.json`.

When a file exists for a place, the app and prerender script load that place's rules from here automatically instead of the legacy fallback dataset.

## File shape

Either a top-level array of rules or an object with a `rules` array:

```json
{
  "state": "CA",
  "last_checked": "2026-12-01",
  "rules": [
    {
      "id": "us-lease.CA.006",
      "plain": {
        "en": "Optional short plain line in English.",
        "es": "Optional short plain line in Spanish."
      },
      "full": "Full rule close to the law. First sentence is shown automatically if plain is omitted.",
      "citation": "Cal. Civ. Code § 1950.5",
      "quotes": [
        {
          "section": "§ 1950.5(c)",
          "text": "Exact quote from the law."
        }
      ],
      "source_url": "https://leginfo.legislature.ca.gov/...",
      "last_checked": "2026-12-01",
      "status": "confirmed"
    }
  ]
}
```

### Fields
- `id` (string, required): Stable rule ID.
- `plain` (string | `{ en, es }` | null, optional): Short plain line. If omitted, the UI shows the first sentence of `full`.
- `full` (string, required): Full rule text.
- `citation` (string, optional): Primary citation shown on the chip and details panel.
- `quotes` (array of `{ section?, text }`, optional): 1 to 3 exact quotes from the law.
- `source_url` (`https://` URL, optional): Official government or legislature link.
- `last_checked` (string, optional): ISO date (`YYYY-MM-DD`) or formatted date.
- `status` (`"confirmed"` | `"not_confirmed"` | `"not confirmed"` | `"retired"`): Rule verification status.

## Build flag

Set `SHOW_UNCONFIRMED=false` at build time to hide `not_confirmed` and `retired` rules. Default is `true` for preview builds.
