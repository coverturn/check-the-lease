# Eval Summary: `leases-hard` (live)

> **Note:** Scores computed on **draft** labels (`status: draft`). Owner hand-verification pending.

- **Date:** 2026-12-01T07:38:30.017320+00:00
- **Pack:** `us-lease` (`c3a57b687e5fa1b9`)
- **Retriever:** `PgVectorRuleRetriever` | **Model:** `openai/gpt-oss-120b`
- **Cases:** 12
- **Caught / Missed / Invented:** 12 / 2 / 0
- **Precision / Recall / F1:** 1.0000 / 0.8571 / 0.9231
- **Grounding:** 100.0%
- **Clean cases invented findings:** 0 across 5 cases
- **Usage:** 163 calls | 279362 in / 68524 out tokens | 142.12s | $0.083019
- **Provider errors:** 0
- **Thresholds:** PASS

| Case | Expected | Findings | Caught | Missed | Invented | Grounding | Time (s) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `hard-01-holding-deposit-wording` | 2 | 1 | 1 | 1 | 0 | 100% | 9.25 |
| `hard-02-master-key-walkthrough` | 2 | 2 | 2 | 0 | 0 | 100% | 9.67 |
| `hard-03-as-is-repairs-and-lockout` | 2 | 2 | 2 | 0 | 0 | 100% | 8.28 |
| `hard-04-complaint-termination-and-fee` | 2 | 2 | 2 | 0 | 0 | 100% | 11.03 |
| `hard-05-long-buried-deposit-entry` | 2 | 2 | 2 | 0 | 0 | 100% | 20.86 |
| `hard-06-long-buried-return-retaliation` | 2 | 2 | 2 | 0 | 0 | 100% | 20.41 |
| `hard-07-long-buried-lockout-waiver` | 2 | 1 | 1 | 1 | 0 | 100% | 22.93 |
| `hard-08-lawful-strict-rules` | 0 | 0 | 0 | 0 | 0 | 100% | 9.41 |
| `hard-09-lawful-small-landlord-deposit` | 0 | 0 | 0 | 0 | 0 | 100% | 7.83 |
| `hard-10-lawful-new-construction-rent` | 0 | 0 | 0 | 0 | 0 | 100% | 10.16 |
| `hard-11-silent-deposit-return` | 0 | 0 | 0 | 0 | 0 | 100% | 5.66 |
| `hard-12-silent-disclosures-and-just-cause` | 0 | 0 | 0 | 0 | 0 | 100% | 6.62 |

## Missed Issues, and where each was lost

Lost at: extract: 1, matching: 1

| Case | Expected issue | Clause type | Rule(s) | Lost at | What happened |
|---|---|---|---|---|---|
| `hard-01-holding-deposit-wording` | `h01-deposit-cap` | deposit | us-lease.CA.006 | matching | A flag for this clause type survived the checks but did not match the answer key (different rule id or a non-overlapping quote). |
| `hard-07-long-buried-lockout-waiver` | `h07-lockout` | eviction | us-lease.CA.008 | extract | No clause of type 'eviction' was extracted from the document. |
