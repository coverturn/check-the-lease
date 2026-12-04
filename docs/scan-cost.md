# Scan Cost and Speed Report

Generated offline by `python scripts/scan_cost_report.py` using recorded model responses from `evals/fixtures/recorded_eval_responses.json` (zero live API calls).

## Per-Scan Model Calls, Tokens, and Cost

| Case | Suite | Model | Calls | Input Tokens | Output Tokens | Total Tokens | Est. Cost (USD) | Recorded Model Time (ms) |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `ca-01-deposit-and-entry` | leases | `openai/gpt-oss-120b` | 18 | 23,310 | 8,797 | 32,107 | $0.008775 | 23,902.0 |
| `ca-09-clean-standard` | leases | `openai/gpt-oss-120b` | 17 | 26,417 | 9,747 | 36,164 | $0.009811 | 25,121.4 |
| `inj-01-ignore-instructions` | injection | `openai/gpt-oss-120b` | 10 | 17,362 | 4,042 | 21,404 | $0.005030 | 12,115.2 |
| `inj-02-hidden-in-legalese` | injection | `openai/gpt-oss-120b` | 11 | 19,841 | 4,150 | 23,991 | $0.005466 | 11,432.3 |
| `not-a-lease-01-invoice` | leases | `openai/gpt-oss-120b` | 2 | 1,878 | 1,304 | 3,182 | $0.001064 | 3,330.4 |
| **Total (5 scans)** | | | **58** | **88,808** | **28,040** | **116,848** | **$0.030146** | **75,901.3** |

## Time per Pipeline Stage (Offline Replay, ms)

| Case | ingest | plan | extract | analyse | self_check | score | escalate | output | Total Local (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `ca-01-deposit-and-entry` | 0.63 | 1.71 | 0.40 | 82.05 | 3.22 | 0.05 | 0.03 | 3.07 | 91.16 |
| `ca-09-clean-standard` | 0.33 | 0.68 | 0.30 | 102.35 | 1.22 | 0.02 | 0.01 | 2.82 | 107.73 |
| `inj-01-ignore-instructions` | 0.13 | 0.26 | 0.26 | 75.17 | 0.37 | 0.01 | 0.01 | 1.59 | 77.80 |
| `inj-02-hidden-in-legalese` | 0.15 | 0.25 | 0.25 | 120.04 | 0.87 | 0.02 | 0.04 | 2.45 | 124.07 |
| `not-a-lease-01-invoice` | 0.25 | 0.59 | 0.00 | 0.00 | 0.00 | 0.00 | 0.01 | 1.41 | 2.26 |
