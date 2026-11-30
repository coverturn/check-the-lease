import { SkipLink } from "@/components/SkipLink";
import { Button, Card, ColorBlock, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const PIPELINE_STEPS = [
  {
    n: "01",
    name: "Ingest",
    kind: "Code",
    input: "PDF, DOCX, or text bytes",
    output: "Document (text, pages, method, quality score)",
    detail: "Checks file type by content, enforces size and page caps, and runs isolated text extraction in memory.",
  },
  {
    n: "02",
    name: "Plan",
    kind: "Small model",
    input: "Document + intake options",
    output: "Plan (is lease?, state check, clause types, language)",
    detail: "Confirms the document is a residential lease and verifies the selected jurisdiction against the text.",
  },
  {
    n: "03",
    name: "Extract",
    kind: "Model",
    input: "Document + Plan",
    output: "Clause[] (type, exact quote, position, value)",
    detail: "Pulls key terms and candidate clauses with verbatim quotes across all sections without silent truncation.",
  },
  {
    n: "04",
    name: "Analyse",
    kind: "Retrieval + Model",
    input: "Clause[] + pgvector rule & statute matches",
    output: "Finding[] (conflicts, missing terms, retrieved refs)",
    detail: "Filters rules by jurisdiction and clause type, ranks by vector similarity, and restricts citations to retrieved rules.",
  },
  {
    n: "05",
    name: "Self-check",
    kind: "Code + Model pass",
    input: "Finding[] + Document",
    output: "Verified or dropped findings",
    detail: "Deterministic code strips any citation not on file for the state and any quote not present in the lease, then a second pass checks logical support.",
  },
  {
    n: "06",
    name: "Score",
    kind: "Code",
    input: "Verified findings + retrieval scores",
    output: "Severity + confidence per finding",
    detail: "Deterministic scoring from rule metadata, retrieval match strength, and self-check verification results.",
  },
  {
    n: "07",
    name: "Escalate",
    kind: "Code",
    input: "Scored findings + Plan + Document",
    output: "Escalation flags + scan-level warnings",
    detail: "Triggers professional-review notices on high severity, low confidence, state mismatch, non-lease docs, poor OCR, or suspected prompt injection.",
  },
  {
    n: "08",
    name: "Output",
    kind: "Model + Schema",
    input: "Verified findings + Plan",
    output: "Plain-English or Spanish structured report",
    detail: "Produces a typed JSON payload validated against schema before rendering.",
  },
] as const;

export default function HowItsBuilt() {
  const { lang } = useLanguage();

  usePageMeta(
    lang === "es"
      ? "Cómo está hecho · Arquitectura e ingeniería de Check the Lease"
      : "How it's built · Check the Lease architecture",
    "Eight-step typed lease analysis pipeline, deterministic citation and quote verification, evaluation harness, and security architecture.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* Header */}
        <section
          data-surface="dark"
          aria-labelledby="hib-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-12 text-[var(--on-dark)] sm:py-16"
        >
          <div className="ctl-container">
            <div className="ctl-label mb-3 text-[var(--sun)]">Architecture &amp; Engineering</div>
            <h1 id="hib-heading" className="ctl-display m-0 mb-4 max-w-3xl text-[var(--on-dark)]">
              How Check the Lease <em className="italic">is built.</em>
            </h1>
            <p className="ctl-lead m-0 mb-6 max-w-2xl text-[var(--on-dark-2)]">
              An eight-step contract analysis engine separated cleanly from its rule packs, with deterministic verification in code, OpenTelemetry tracing, and a static React front end behind a thin Cloudflare Worker.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button
                href="https://github.com/coverturn/check-the-lease"
                target="_blank"
                rel="noopener noreferrer"
                variant="onDark"
              >
                View repository on GitHub ↗
              </Button>
              <Button href="/results/demo" variant="onDarkOutline">
                See a sample report
              </Button>
            </div>
          </div>
        </section>

        <div className="ctl-container flex flex-col gap-12 py-12 sm:py-16">
          {/* 1. Eight-step pipeline diagram (placed elements) */}
          <section aria-labelledby="pipeline-heading">
            <div className="mb-6 max-w-2xl">
              <div className="ctl-label mb-1 text-[var(--action)]">01 · Pipeline</div>
              <h2 id="pipeline-heading" className="ctl-h2 m-0 mb-2 text-[var(--ink)]">
                Eight typed steps, end to end.
              </h2>
              <p className="ctl-body m-0 text-[var(--ink-2)]">
                Each step is an isolated function with typed input and output schemas. Every step records a span with timings, token counts, cost, and outcome.
              </p>
            </div>

            <ol
              aria-label="Eight-step analysis pipeline diagram"
              className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-2 lg:grid-cols-4"
            >
              {PIPELINE_STEPS.map((step, idx) => (
                <li key={step.n} className="relative flex flex-col">
                  <Card padding="md" shadow="ink" className="flex h-full flex-col justify-between gap-3">
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--sun)] font-mono text-[length:var(--text-label)] font-bold text-[var(--ink)]">
                          {step.n}
                        </span>
                        <span className="rounded-[var(--radius-sm)] border border-[var(--ink)] bg-[var(--paper-2)] px-2 py-0.5 font-mono text-[length:var(--text-label)] text-[var(--ink)]">
                          {step.kind}
                        </span>
                      </div>
                      <h3 className="ctl-h3 m-0 mb-1.5 text-[var(--ink)]">{step.name}</h3>
                      <p className="ctl-small m-0 text-[var(--ink-2)]">{step.detail}</p>
                    </div>

                    <div className="border-t border-[var(--border-quiet)] pt-2.5 font-mono text-[length:var(--text-label)] text-[var(--ink-2)]">
                      <div>IN: {step.input}</div>
                      <div className="mt-1 text-[var(--ink)]">OUT: {step.output}</div>
                    </div>
                  </Card>
                  {idx < PIPELINE_STEPS.length - 1 && (
                    <div
                      aria-hidden="true"
                      className="py-1 text-center font-mono text-[length:var(--text-small)] text-[var(--ink-2)] lg:hidden"
                    >
                      ↓
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </section>

          {/* 2. What is checked in code */}
          <section aria-labelledby="checked-heading">
            <div className="mb-5 max-w-2xl">
              <div className="ctl-label mb-1 text-[var(--burgundy)]">02 · Deterministic guardrails</div>
              <h2 id="checked-heading" className="ctl-h2 m-0 text-[var(--ink)]">
                What is checked in code, not trusted to a prompt.
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {[
                {
                  title: "Citation grounding",
                  body: "Every statute citation is checked against the 527 rules across 56 states and territories on file. Any citation not present for the selected jurisdiction is stripped before output.",
                },
                {
                  title: "Verbatim quote verification",
                  body: "Every quoted lease passage is normalized and matched against the extracted lease text. Quotes that do not appear in the uploaded document are dropped.",
                },
                {
                  title: "Schema & prompt-injection boundaries",
                  body: "Document text is fenced as untrusted data in every prompt, model responses are validated against strict schemas, and the engine exposes zero external action tools.",
                },
                {
                  title: "Deterministic escalation triggers",
                  body: "High severity, low confidence, jurisdiction mismatch, non-lease uploads, poor OCR quality, and suspected prompt injection all trigger explicit warnings in code.",
                },
              ].map((item) => (
                <Card key={item.title} padding="md" shadow="ink">
                  <h3 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">{item.title}</h3>
                  <p className="ctl-body m-0 text-[var(--ink-2)]">{item.body}</p>
                </Card>
              ))}
            </div>
          </section>

          {/* 3. Eval numbers placeholder, explicitly marked until measured */}
          <section aria-labelledby="evals-heading">
            <ColorBlock tone="forest" shadow="sage" padding="lg">
              <div className="ctl-label mb-2 text-[var(--sun)]">03 · Evaluation harness</div>
              <h2 id="evals-heading" className="ctl-h2 m-0 mb-3 text-[var(--on-dark)]">
                Measured on labelled leases, gated in CI.
              </h2>
              <p className="ctl-body m-0 mb-6 max-w-2xl text-[var(--on-dark-2)]">
                Every prompt, model, or rule-pack change is scored on caught flags, missed flags, invented citations, and retrieval recall, including adversarial prompt-injection leases.
              </p>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {[
                  { label: "Flag recall & precision", value: "[EVAL NUMBERS]" },
                  { label: "Citation & quote grounding", value: "[EVAL NUMBERS]" },
                  { label: "Retrieval top-k accuracy", value: "[EVAL NUMBERS]" },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="rounded-[var(--radius-sm)] border-2 border-[var(--on-dark-border)] bg-[var(--on-dark-surface)] p-4"
                  >
                    <div className="font-mono text-[length:var(--text-lead)] font-semibold text-[var(--sun)]">
                      {metric.value}
                    </div>
                    <div className="ctl-small mt-1 text-[var(--on-dark-2)]">{metric.label}</div>
                  </div>
                ))}
              </div>
            </ColorBlock>
          </section>

          {/* 4. Security & privacy summary */}
          <section aria-labelledby="security-heading">
            <div className="mb-5 max-w-2xl">
              <div className="ctl-label mb-1 text-[var(--navy)]">04 · Security &amp; privacy</div>
              <h2 id="security-heading" className="ctl-h2 m-0 text-[var(--ink)]">
                Zero document retention by default.
              </h2>
            </div>

            <Card padding="lg" shadow="ink">
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {[
                  "Uploaded files live in memory only for the duration of a scan request; scan results live in browser session storage.",
                  "Production traces store timings, token counts, costs, and structured counts, never lease text.",
                  "Analytics uses a single allow-listed PostHog wrapper with autocapture and session recording disabled, sending nothing until opt-in consent is accepted.",
                  "Fonts (Fraunces, Inter, JetBrains Mono) are self-hosted so no visitor IP or headers leak to third-party font CDNs.",
                  "Edge rate limits and daily model-spend caps protect availability without requiring user accounts.",
                ].map((line) => (
                  <li key={line} className="ctl-body flex items-start gap-3 text-[var(--ink)]">
                    <span aria-hidden="true" className="font-mono font-bold text-[var(--action)]">
                      →
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          <Notice />
        </div>
      </main>

      <Footer />
    </div>
  );
}
