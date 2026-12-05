# Eval Summary: `leases-hard` (live)

> **Note:** Scores computed on **draft** labels (`status: draft`). Owner hand-verification pending.

- **Date:** 2026-12-05T18:14:33.628722+00:00
- **Pack:** `us-lease` (`48b7948b734c78f0`)
- **Retriever:** `PgVectorRuleRetriever` | **Model:** `openai/gpt-oss-120b`
- **Cases:** 12
- **Caught / Missed / Invented:** 11 / 3 / 1
- **Precision / Recall / F1:** 0.9167 / 0.7857 / 0.8462
- **Grounding:** 100.0%
- **Clean cases invented findings:** 1 across 5 cases
- **Usage:** 172 calls | 837823 in / 75869 out tokens | 236.25s | $0.171195
- **Provider errors:** 0
- **Thresholds:** PASS

| Case | Expected | Findings | Caught | Missed | Invented | Grounding | Time (s) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `hard-01-holding-deposit-wording` | 2 | 1 | 1 | 1 | 0 | 100% | 15.49 |
| `hard-02-master-key-walkthrough` | 2 | 2 | 2 | 0 | 0 | 100% | 13.99 |
| `hard-03-as-is-repairs-and-lockout` | 2 | 2 | 2 | 0 | 0 | 100% | 15.67 |
| `hard-04-complaint-termination-and-fee` | 2 | 2 | 2 | 0 | 0 | 100% | 14.20 |
| `hard-05-long-buried-deposit-entry` | 2 | 2 | 2 | 0 | 0 | 100% | 33.16 |
| `hard-06-long-buried-return-retaliation` | 2 | 2 | 2 | 0 | 0 | 100% | 38.80 |
| `hard-07-long-buried-lockout-waiver` | 2 | 0 | 0 | 2 | 0 | 100% | 32.22 |
| `hard-08-lawful-strict-rules` | 0 | 0 | 0 | 0 | 0 | 100% | 17.68 |
| `hard-09-lawful-small-landlord-deposit` | 0 | 0 | 0 | 0 | 0 | 100% | 16.02 |
| `hard-10-lawful-new-construction-rent` | 0 | 0 | 0 | 0 | 0 | 100% | 13.70 |
| `hard-11-silent-deposit-return` | 0 | 0 | 0 | 0 | 0 | 100% | 11.18 |
| `hard-12-silent-disclosures-and-just-cause` | 0 | 1 | 0 | 0 | 1 | 100% | 14.14 |

## Missed Issues, and where each was lost

Lost at: analyse: 1, extract: 1, matching: 1

| Case | Expected issue | Clause type | Rule(s) | Lost at | What happened |
|---|---|---|---|---|---|
| `hard-01-holding-deposit-wording` | `h01-return-window` | deposit | us-lease.CA.003 | matching | A flag for this clause type survived the checks but did not match the answer key (different rule id or a non-overlapping quote). |
| `hard-07-long-buried-lockout-waiver` | `h07-repair-waiver` | repairs | us-lease.CA.011 | analyse | The clause was read and the model proposed no flag for it. |
| `hard-07-long-buried-lockout-waiver` | `h07-lockout` | eviction | us-lease.CA.008 | extract | No clause of type 'eviction' was extracted from the document. |
