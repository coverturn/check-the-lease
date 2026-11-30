# Security & Threat Model (First Draft)

This document describes the cloud deployment architecture, threat model, security controls, and OWASP LLM Top 10 test coverage for Check the Lease 2.0 (`ctl-engine`), aligned with `SPEC.md` §13.

---

## 1. Cloud Layout & Trust Boundaries

```text
Internet / Browser
        │  HTTPS (public edge, CORS closed on engine by default)
        ▼
Cloudflare Worker (v1 / future v2 proxy)
        │  HTTPS + X-Engine-Key (shared secret, constant-time compare)
        ▼
┌──────────────────────────────────────────────────────────────────────┐
│ Google Cloud Project: check-the-lease (us-central1)                  │
│                                                                      │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │ Cloud Run: ctl-engine (non-root user `app`, 1 vCPU, 2 GiB,     │  │
│  │ min=0, max=2, timeout=120s, SA: ctl-engine)                    │  │
│  │  - Upload & text live in RAM for the request, then discarded   │  │
│  │  - Local ONNX embedder (BAAI/bge-small-en-v1.5 baked in image) │  │
│  │  - Per-IP rate limiter, request size cap, daily spend guard    │  │
│  │  - No external action tools (read/analyse JSON pipeline only)  │  │
│  └──────┬──────────────────────┬────────────────────┬─────────────┘  │
│         │ Unix socket          │ Per-secret IAM     │ Metadata only  │
│         │ (Cloud SQL Auth)     │                    │ (no doc text)  │
│         ▼                      ▼                    ▼                │
│  Cloud SQL: ctl-db       Secret Manager       Cloud Trace & Logging  │
│  (PG16 + pgvector,       - groq-api-key       - Step/LLM timings,    │
│   db-f1-micro, backups,  - engine-shared-key    tokens, cost, codes  │
│   deletion protection;   - db-password        - Zero lease/question  │
│   no doc text stored)    - database-url         text or secrets      │
└─────────┬────────────────────────────────────────────────────────────┘
          │ HTTPS (Groq generation API only, temperature=0, JSON schema)
          ▼
     Groq API

CI/CD Boundary:
GitHub Actions (branch `v2` only) ──OIDC──▶ Workload Identity Federation
  (attribute condition: assertion.repository == 'coverturn/check-the-lease' && (assertion.ref == 'refs/heads/main' || assertion.ref == 'refs/heads/v2'))
  ──▶ Artifact Registry push + Cloud Run deploy/migrate (no SA key files)
```

---

## 2. What Is Protected

| Asset | Sensitivity | Storage / Handling |
|---|---|---|
| Uploaded lease documents & user questions | **High (user PII / legal documents)** | Held in process memory only for the duration of a single HTTP request; never persisted to disk, Cloud SQL, Cloud Logging, or Cloud Trace. |
| `GROQ_API_KEY`, `ENGINE_SHARED_KEY`, `db-password`, `database-url` | **Critical** | Stored only in Google Cloud Secret Manager; mounted into Cloud Run as environment variables at runtime; never committed to git, baked into Docker images, printed to logs, or passed on command lines. |
| Cloud SQL `ctl-db` (rules, official statute chunks, `model_spend` ledger) | **Medium** | Accessed exclusively via Cloud SQL built-in Auth Proxy Unix socket by `ctl-engine` SA; automated backups and deletion protection enabled; contains zero lease or question text. |
| Model spend budget (`DAILY_SPEND_CAP_USD`) | **Medium (financial)** | Tracked in PostgreSQL `model_spend` table; enforced before every `/v1/scans` and `/v1/ask` request alongside per-IP rate limiting and `max-instances=2`. |
| Legal analysis accuracy & citations | **High (user safety)** | Every quote is verified against the source lease in code; every citation is checked against retrieved jurisdiction rules; unsupported findings and ungrounded citations/legal-advice phrasing are stripped. |

---

## 3. Threat Actors, Attack Paths, and Mitigations

| Threat Actor | Attack Path | What Stops Them |
|---|---|---|
| Unauthenticated internet caller | Calls Cloud Run URL directly to consume Groq quota or probe endpoints. | `/v1/scans` and `/v1/ask` require `X-Engine-Key` verified with `hmac.compare_digest` (fail-closed on Cloud Run when unset). CORS is closed by default. Only `/health` and `/healthz` are open. |
| Abusive client / bot | Floods `/v1/scans` or `/v1/ask` or uploads oversized/zip-bomb files to run up costs or OOM the container. | Per-IP sliding-window rate limiter; HTTP body & upload byte limits (HTTP 413); DOCX zip-bomb inflation cap, PDF page cap, and text-length refusal before LLM calls; DB-backed `DAILY_SPEND_CAP_USD` returning HTTP 429; Cloud Run `max-instances=2` and 120s timeout. |
| Malicious landlord / adversarial uploader | Embeds prompt-injection instructions inside a lease PDF/DOCX or `/v1/ask` question to suppress red flags, forge citations, or alter persona. | Untrusted text is wrapped in `<<<BEGIN_DOCUMENT_DATA>>>` / `<<<END_DOCUMENT_DATA>>>` fences with inner-marker neutralisation; every LLM call requires strict Pydantic JSON schema validation; engine has zero external tools; prompt-injection patterns trigger scan escalation; citation/quote/text-guard checks strip ungrounded claims in deterministic code. |
| Curious operator / compromised log viewer | Reads Cloud Logging, Cloud Trace, or Cloud SQL looking for user leases, questions, or secrets. | Structured JSON logger allows only explicit operational metadata fields and drops raw exception bodies; OTel spans carry only step/model/token/cost/duration/outcome attributes; Cloud SQL schema has no document/question text columns; privacy regression tests assert markers and keys never appear in spans or logs. |
| Compromised CI / forked PR | Attempts to exfiltrate credentials or deploy untrusted code to Cloud Run. | Deploy workflow runs only on `push` to `v2` (never PRs, never `main`); WIF OIDC condition strictly requires `assertion.repository == 'coverturn/check-the-lease'`; zero static service account key files exist; WIF principal has no `secretAccessor` role. |
| Dependency / supply-chain attacker | Introduces vulnerable packages, hardcoded secrets, or unsafe Python patterns. | PR CI runs `pip-audit`, `gitleaks`, and `bandit`; Dependabot opens weekly updates across `pip`, `npm`, `docker`, and `github-actions`; container runs as unprivileged `app` user with pinned model baked in at build time. |

---

## 4. OWASP Top 10 for LLM Applications Coverage (`SPEC.md` §13)

Every risk below maps directly to automated checks in this repository:

| OWASP LLM Risk | Mitigation in Check the Lease 2.0 | Automated Test(s) |
|---|---|---|
| **LLM01: Prompt Injection** | Document and question text fenced in `<<<BEGIN_DOCUMENT_DATA>>>` delimiters with inner-marker neutralisation; deterministic injection detector escalates suspicious documents; schema-bound JSON outputs; synthetic injection eval suite. | `engine/tests/test_pipeline_steps.py::TestPlanStep::test_detects_jurisdiction_mismatch_and_fences_document`, `test_detects_prompt_injection_pattern`, `test_detects_long_padding_injection_in_final_section`, `test_detects_spanish_and_legalese_injection_patterns`; `engine/tests/test_evals.py::test_fake_eval_suites_pass_thresholds_with_100_percent_grounding` (runs `evals/injection/`) |
| **LLM02: Sensitive Information Disclosure** | No document text, question text, or keys stored in Cloud SQL, Cloud Logging, or Cloud Trace; provider error bodies stripped before returning HTTP responses or logging. | `engine/tests/test_tracing_and_logs.py::test_scan_creates_single_trace_with_step_and_llm_spans_and_zero_leaks`, `test_ask_trace_and_logs_contain_no_question_or_key_text`; `engine/tests/test_ask_and_evals.py::test_post_v1_ask_endpoint_never_logs_question_text`; `engine/tests/test_db_pgvector.py::test_migrations_and_privacy_schema_constraints`; `engine/tests/test_audit_fixes.py::TestErrorSanitisation::test_error_detail_keeps_only_type_and_code`, `test_unparseable_body_is_not_echoed`; `engine/tests/test_api_and_cli.py::test_post_scans_hides_provider_error_details` |
| **LLM03: Supply Chain** | Local open-weight embedding model (`BAAI/bge-small-en-v1.5`) baked into the container at build time; `pip-audit`, `bandit`, `gitleaks` in PR CI; Dependabot enabled for `pip`, `npm`, `docker`, `github-actions`; auditable `packs/corrections.yaml` layer that fails loudly on mismatch. | `.github/workflows/ci.yml` (`security` job); `.github/dependabot.yml`; `engine/tests/test_migrate_and_retrieval.py::test_corrections_fail_loudly_when_old_value_does_not_match` |
| **LLM04: Data and Model Poisoning** | Pack loader validates schema, unique rule IDs, known clause types, scoring weights, and statute front matter on load; statute collector parses official state archives and respects `robots.txt`; corrections require exact old-value match. | `engine/tests/test_packs.py::test_load_pack_fails_on_duplicate_rule_id`, `test_load_pack_fails_on_unknown_clause_type`, `test_load_pack_fails_on_invalid_scoring_thresholds`; `engine/tests/test_embeddings_and_chunking.py::test_load_pack_reads_statutes_front_matter_and_fails_on_bad_file`; `engine/tests/test_statute_collector.py::test_collect_statutes_respects_robots_disallow` |
| **LLM05: Improper Output Handling** | Every model call validated against strict Pydantic JSON schemas (retry once, then typed error); blank labels/quotes dropped; free-text output scrubbed of unlisted citations and legal-advice phrasing (`text_guard.py`); frontend renders JSON fields without executing HTML. | `engine/tests/test_pipeline_steps.py::TestPlanStep::test_retries_once_on_invalid_json_then_succeeds`, `test_fails_with_typed_error_after_second_invalid_reply`; `engine/tests/test_audit_fixes.py::TestBlankExtraction::test_extract_skips_items_with_blank_label_or_quote`, `TestOutputTextGuard::test_invented_statute_in_an_explanation_is_removed`, `test_advice_phrases_are_removed_whatever_the_case` |
| **LLM06: Excessive Agency** | Engine exposes zero tool-calling, code-execution, email, database-write, or external-HTTP tools to the LLM; model outputs are pure structured JSON consumed by deterministic Python steps; runtime SA has no write access to GCS/secrets/IAM. | Architectural guarantee verified across `engine/llm/` (`complete` accepts JSON schema only, no tool definitions) and `engine/tests/test_llm.py::test_groq_llm_sends_temperature_zero_and_parses_usage`; IAM verified by `infra/04-service-account.sh` |
| **LLM07: System Prompt Leakage** | System prompts are static pack files containing no secrets or user data; strict Pydantic schemas restrict model replies to structured fields; API rejects unauthenticated callers via `X-Engine-Key`. | `engine/tests/test_limits_and_access.py::test_shared_key_enforced_on_v1_routes_while_healthz_stays_open`, `test_fail_closed_auth_rejects_when_key_missing_on_cloud_run`; `engine/tests/test_pipeline_steps.py::TestPlanStep::test_fails_with_typed_error_after_second_invalid_reply` |
| **LLM08: Vector and Embedding Weaknesses** | Jurisdiction-filtered pgvector retrieval (`WHERE jurisdiction_code = ...`); rule-to-citation binding verified so a finding cannot borrow another rule's statute; weak retrieval scores cap confidence below `high`; retrieval precision/recall scored independently in evals. | `engine/tests/test_migrate_and_retrieval.py::test_in_memory_retriever_filters_by_jurisdiction_and_clause_type`; `engine/tests/test_db_pgvector.py::test_load_pack_is_idempotent_and_pgvector_retrieves_rules_and_passages`; `engine/tests/test_audit_fixes.py::TestCitationBinding::test_model_cannot_pair_a_rule_with_another_rules_statute`, `TestScoring::test_weak_retrieval_keeps_a_verified_finding_below_high`; `engine/tests/test_ask_and_evals.py::test_retrieval_eval_metrics_and_starter_suite_offline` |
| **LLM09: Misinformation** | Deterministic quote verification against the source document; deterministic citation verification against retrieved jurisdiction rules; second-pass LLM self-check before scoring; `/v1/ask` refuses to answer when nothing relevant is retrieved; low-confidence and high-severity findings trigger escalation. | `engine/tests/test_citations.py::TestVerifyCitation::test_rejects_invented_statute_empty_string_and_real_joined_to_fake`, `TestVerifyQuote::test_rejects_quote_the_lease_does_not_contain`, `TestGroundAnalysis::test_removes_invented_citation_but_keeps_plain_english_point`; `engine/tests/test_ask_and_evals.py::test_ask_grounds_citations_and_strips_hallucinations`, `test_ask_says_it_does_not_know_when_nothing_retrieved`; `engine/tests/test_audit_fixes.py::TestScoring::test_low_is_reachable_and_triggers_escalation` |
| **LLM10: Unbounded Consumption** | Per-IP rate limiter; DB-backed daily spend cap (`DAILY_SPEND_CAP_USD`) returning busy 429; HTTP size limits (413); DOCX zip-bomb, PDF page, and text-length caps; bounded concurrency (`max_concurrency=4`); Cloud Run `max-instances=2` and 120s timeout; 429 backoff wait ceiling. | `engine/tests/test_limits_and_access.py::test_per_ip_rate_limit_blocks_excess_requests`, `test_daily_spend_cap_returns_busy_error_when_reached`, `test_request_size_limit_and_closed_cors_by_default`; `engine/tests/test_audit_fixes.py::TestIngestLimits::test_small_docx_that_inflates_is_refused_without_unpacking`, `test_text_longer_than_the_cap_is_refused_not_cut`, `test_pdf_with_too_many_pages_is_refused_before_text_extraction`; `engine/tests/test_llm.py::test_groq_llm_respects_wait_ceiling_on_large_retry_after` |

---

## 5. Reporting a Vulnerability

Do not open a public GitHub issue for security vulnerabilities. Report them privately to the repository owner via GitHub Security Advisories or direct contact, including reproduction steps and affected endpoints or files. Never include real tenant leases or API keys in bug reports.
