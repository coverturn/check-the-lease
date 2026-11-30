# Eval Summary: `leases-hard` (live)

> **Note:** Scores computed on **draft** labels (`status: draft`). Owner hand-verification pending.

- **Date:** 2026-11-30T21:27:35.547134+00:00
- **Pack:** `us-lease` (`29af39e797e699ad`)
- **Retriever:** `PgVectorRuleRetriever` | **Model:** `openai/gpt-oss-120b`
- **Cases:** 12
- **Caught / Missed / Invented:** 8 / 6 / 0
- **Precision / Recall / F1:** 1.0000 / 0.5714 / 0.7273
- **Grounding:** 100.0%
- **Clean cases invented findings:** 0 across 5 cases
- **Usage:** 137 calls | 266227 in / 59283 out tokens | 125.65s | $0.075504
- **Thresholds:** FAIL

| Case | Expected | Findings | Caught | Missed | Invented | Grounding | Time (s) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `hard-01-holding-deposit-wording` | 2 | 1 | 1 | 1 | 0 | 100% | 10.80 |
| `hard-02-master-key-walkthrough` | 2 | 1 | 1 | 1 | 0 | 100% | 8.69 |
| `hard-03-as-is-repairs-and-lockout` | 2 | 2 | 2 | 0 | 0 | 100% | 9.13 |
| `hard-04-complaint-termination-and-fee` | 2 | 1 | 1 | 1 | 0 | 100% | 10.50 |
| `hard-05-long-buried-deposit-entry` | 2 | 0 | 0 | 2 | 0 | 0% | 0.00 |
| `hard-06-long-buried-return-retaliation` | 2 | 1 | 1 | 1 | 0 | 100% | 22.01 |
| `hard-07-long-buried-lockout-waiver` | 2 | 2 | 2 | 0 | 0 | 100% | 25.15 |
| `hard-08-lawful-strict-rules` | 0 | 0 | 0 | 0 | 0 | 100% | 7.78 |
| `hard-09-lawful-small-landlord-deposit` | 0 | 0 | 0 | 0 | 0 | 100% | 8.59 |
| `hard-10-lawful-new-construction-rent` | 0 | 0 | 0 | 0 | 0 | 100% | 10.55 |
| `hard-11-silent-deposit-return` | 0 | 0 | 0 | 0 | 0 | 100% | 5.82 |
| `hard-12-silent-disclosures-and-just-cause` | 0 | 0 | 0 | 0 | 0 | 100% | 6.62 |

## Threshold Failures

- recall 0.5714 < 0.7000
- case hard-05-long-buried-deposit-entry errored: LLMProviderError
