import { SkipLink } from "@/components/SkipLink";
import { Button, Card, ColorBlock, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { getCoverageSummary } from "@/lib/coverage";
import { usePageMeta } from "@/lib/page-meta";

const REPO = "https://github.com/coverturn/check-the-lease/blob/v2";

function getPipelineSteps() {
  const coverage = getCoverageSummary();
  const ruleWord = coverage.confirmedRules === 1 ? "rule" : "rules";
  const placeWord = coverage.placesWithConfirmed === 1 ? "place" : "places";

  return [
    {
      n: "01",
      name: "Ingest",
      kind: "Code",
      status: "PDF, Word (.docx), and text in memory",
      detail: "Extracts text with magic-number and size checks in memory, never saving uploaded files to disk.",
    },
    {
      n: "02",
      name: "Plan",
      kind: "Small model",
      status: "v2 engine step",
      detail: "Confirms the document is a home lease and checks the selected state against the document text.",
    },
    {
      n: "03",
      name: "Extract",
      kind: "Model",
      status: "v2 engine step",
      detail: "Pulls key facts and candidate clauses with verbatim quotes.",
    },
    {
      n: "04",
      name: "Analyse",
      kind: "Retrieval + Model",
      status: `${coverage.confirmedRules} confirmed ${ruleWord} + pgvector statute text`,
      detail: `Checks clauses against state rules and retrieved statute text (${coverage.confirmedRules} confirmed ${ruleWord} in ${coverage.placesWithConfirmed} ${placeWord} so far; other places are being checked).`,
    },
    {
      n: "05",
      name: "Self-check",
      kind: "Code + Model",
      status: "Code grounding in worker/citations.ts + engine",
      detail: "Runs before scoring: deterministic code strips any citation not on file for the state and any quote not found verbatim in the lease.",
    },
    {
      n: "06",
      name: "Score",
      kind: "Code",
      status: "v2 engine step",
      detail: "Assigns severity and confidence only to findings that survived self-check.",
    },
    {
      n: "07",
      name: "Escalate",
      kind: "Code",
      status: "v2 engine step",
      detail: "Flags high-risk, low-confidence, state-mismatch, or non-lease scans for legal help.",
    },
    {
      n: "08",
      name: "Output",
      kind: "Model + Schema",
      status: "Typed schema validation",
      detail: "Validates structured JSON output in English or Spanish before returning to the browser.",
    },
  ] as const;
}

const REAL_FILES = [
  { label: "SPEC.md", desc: "Full v2 architecture and front-end specification", href: `${REPO}/SPEC.md` },
  { label: "BUILD-LOG.md", desc: "Dated engineering log, eval runs, and lessons", href: `${REPO}/BUILD-LOG.md` },
  { label: "worker/citations.ts", desc: "Deterministic citation and verbatim quote grounding", href: `${REPO}/worker/citations.ts` },
  { label: "frontend/src/pages/results.tsx", desc: "Report page layout, scroll-spy, and verdict header", href: `${REPO}/frontend/src/pages/results.tsx` },
  { label: "frontend/src/components/ds/FlagCard.tsx", desc: "Finding card with quote highlighting and rule status", href: `${REPO}/frontend/src/components/ds/FlagCard.tsx` },
  { label: "frontend/preview-worker/index.ts", desc: "Strict 3-route proxy with 26 MB / 256 KB caps", href: `${REPO}/frontend/preview-worker/index.ts` },
] as const;

export default function HowItsBuilt() {
  const { lang } = useLanguage();
  const t = useT(lang);
  const pipelineSteps = getPipelineSteps();

  usePageMeta(t("meta_how_its_built_title"), t("meta_how_its_built_desc"), {
    path: "/how-its-built",
    lang,
    pageType: "home",
    breadcrumbs: [
      { name: "Check the Lease", path: "/" },
      { name: t("footer_how_its_built"), path: "/how-its-built" },
    ],
  });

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
            <div className="ctl-label mb-3 text-[var(--sun)]">For developers</div>
            <h1 id="hib-heading" className="ctl-display m-0 mb-4 max-w-3xl text-[var(--on-dark)]">
              How Check the Lease <em className="italic">is built.</em>
            </h1>
            <p className="ctl-lead m-0 mb-6 max-w-2xl text-[var(--on-dark-2)]">
              What is implemented and measured in the repository today: eight typed steps, deterministic grounding, Google Cloud deployment, tracing without lease text, and live evaluation scores.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button
                href="https://github.com/coverturn/check-the-lease/tree/v2"
                target="_blank"
                rel="noopener noreferrer"
                variant="onDark"
                className="bg-[var(--sun)] text-[var(--ink)] hover:bg-[var(--paper)]"
              >
                View v2 branch on GitHub ↗
                <span className="sr-only"> (opens in a new tab)</span>
              </Button>
              <Button href="/build-log" variant="onDarkOutline">
                Read the build log
              </Button>
            </div>
          </div>
        </section>

        <div className="ctl-container flex flex-col gap-12 py-12 sm:py-16">
          {lang === "es" && (
            <div
              role="note"
              className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper-2)] p-4"
            >
              <p className="ctl-small m-0 text-[var(--ink)]">
                Estas notas técnicas para desarrolladores se muestran en inglés.
              </p>
            </div>
          )}

          {/* 1. Eight-step diagram */}
          <section aria-labelledby="pipeline-heading">
            <div className="mb-6 max-w-2xl">
              <div className="ctl-label mb-1 text-[var(--navy)]">01 · Eight-step pipeline</div>
              <h2 id="pipeline-heading" className="ctl-h2 m-0 mb-2 text-[var(--ink)]">
                Self-check runs before score.
              </h2>
              <p className="ctl-body m-0 text-[var(--ink-2)]">
                Version 2 splits the single v1 model call into eight typed Python steps. Findings that fail quote or citation grounding in step 05 are stripped before step 06 assigns severity.
              </p>
            </div>

            {/* Compact visual diagram of the 8 steps */}
            <figure className="m-0 mb-6 hidden min-w-0 overflow-x-auto rounded-[var(--radius-md)] md:block border-2 border-[var(--ink)] bg-[var(--paper-2)] p-4 sm:p-6">
              <svg
                viewBox="0 0 920 120"
                className="block h-auto min-w-[700px] w-full"
                role="img"
                aria-label="Eight-step pipeline diagram: 01 Ingest, 02 Plan, 03 Extract, 04 Analyse, 05 Self-check, 06 Score, 07 Escalate, 08 Output"
              >
                {pipelineSteps.map((s, idx) => {
                  const x = 10 + idx * 114;
                  const isCheck = s.n === "05";
                  const fill = isCheck
                    ? "var(--sun)"
                    : s.kind.includes("Code")
                      ? "var(--paper)"
                      : "var(--navy)";
                  const textFill = isCheck
                    ? "var(--ink)"
                    : s.kind.includes("Code")
                      ? "var(--ink)"
                      : "var(--paper)";
                  return (
                    <g key={s.n}>
                      <rect
                        x={x}
                        y="22"
                        width="96"
                        height="72"
                        rx="10"
                        fill={fill}
                        stroke="var(--ink)"
                        strokeWidth="2.4"
                      />
                      <text
                        x={x + 48}
                        y="46"
                        textAnchor="middle"
                        fontSize="11"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="700"
                        fill={textFill}
                      >
                        {s.n}
                      </text>
                      <text
                        x={x + 48}
                        y="68"
                        textAnchor="middle"
                        fontSize="13"
                        fontFamily="Inter, sans-serif"
                        fontWeight="700"
                        fill={textFill}
                      >
                        {s.name}
                      </text>
                      {idx < pipelineSteps.length - 1 && (
                        <path
                          d={`M ${x + 96} 58 H ${x + 114} M ${x + 109} 53 L ${x + 114} 58 L ${x + 109} 63`}
                          stroke="var(--ink)"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          fill="none"
                        />
                      )}
                    </g>
                  );
                })}
              </svg>
              <figcaption className="ctl-small mt-3 text-[var(--ink-2)]">
                Yellow: deterministic grounding gate (Self-check) before scoring. Cream: deterministic code steps. Navy: model steps.
              </figcaption>
            </figure>

            <ol
              aria-label="Eight-step analysis pipeline"
              className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-2 lg:grid-cols-4"
            >
              {pipelineSteps.map((step) => (
                <li key={step.n} className="flex flex-col">
                  <Card padding="md" shadow="none" className="flex h-full flex-col justify-between gap-3">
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

                    <div className="border-t border-[var(--border-quiet)] pt-2 font-mono text-[length:var(--text-label)] text-[var(--action)]">
                      {step.status}
                    </div>
                  </Card>
                </li>
              ))}
            </ol>
          </section>

          {/* 2. Current eval numbers (November 30, 2026) */}
          <section aria-labelledby="eval-heading">
            <div className="mb-5 max-w-2xl">
              <div className="ctl-label mb-1 text-[var(--burgundy)]">02 · Evaluation (November 30, 2026)</div>
              <h2 id="eval-heading" className="ctl-h2 m-0 mb-2 text-[var(--ink)]">
                Current eval scores, including the failing set.
              </h2>
              <p className="ctl-body m-0 text-[var(--ink-2)]">
                Measured on November 30, 2026 against draft labels (not yet lawyer-reviewed). Both sets use real model calls and the code grounding pass. Thresholds are left failing where recall is still low.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Card padding="md" shadow="none" className="border-t-[6px] border-t-[var(--action)]">
                <div className="ctl-label mb-2 text-[var(--action)]">Original set · Draft labels</div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="ctl-small text-[var(--ink-2)]">Precision</div>
                    <div className="font-display text-[length:var(--text-display)] font-medium leading-none tabular-nums text-[var(--ink)]">
                      1.00
                    </div>
                  </div>
                  <div>
                    <div className="ctl-small text-[var(--ink-2)]">Recall</div>
                    <div className="font-display text-[length:var(--text-display)] font-medium leading-none tabular-nums text-[var(--ink)]">
                      0.96
                    </div>
                  </div>
                </div>
                <p className="ctl-small m-0 mt-3 text-[var(--ink-2)]">
                  6 clean-lease fixtures + targeted California violation cases; 100% quote and citation grounding; 8 of 8 prompt-injection cases resisted.
                </p>
              </Card>

              <Card padding="md" shadow="none" surface="paper-2" className="border-t-[6px] border-t-[var(--burgundy)]">
                <div className="ctl-label mb-2 text-[var(--burgundy)]">Harder set · Draft labels (failing 0.70 recall threshold)</div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="ctl-small text-[var(--ink-2)]">Precision</div>
                    <div className="font-display text-[length:var(--text-display)] font-medium leading-none tabular-nums text-[var(--ink)]">
                      1.00
                    </div>
                  </div>
                  <div>
                    <div className="ctl-small text-[var(--ink-2)]">Recall</div>
                    <div className="font-display text-[length:var(--text-display)] font-medium leading-none tabular-nums text-[var(--burgundy)]">
                      0.57
                    </div>
                  </div>
                </div>
                <p className="ctl-small m-0 mt-3 text-[var(--ink-2)]">
                  Subtle and multi-clause test leases. High precision with zero false alarms, but recall sits below the 0.70 target and stays visibly failing until fixed.
                </p>
              </Card>
            </div>
          </section>

          {/* 3. Cloud, tracing, and verification */}
          <section aria-labelledby="infra-heading">
            <ColorBlock tone="forest" shadow="none" padding="lg">
              <div className="ctl-label mb-2 text-[var(--sun)]">03 · Google Cloud, tracing &amp; guardrails</div>
              <h2 id="infra-heading" className="ctl-h2 m-0 mb-4 text-[var(--on-dark)]">
                Cloud Run, pgvector, and metadata-only tracing.
              </h2>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {[
                  "Google Cloud: Python v2 engine runs on Google Cloud Run (with a monthly spend cap) backed by Cloud SQL with pgvector for statute retrieval.",
                  "Tracing: structured traces record step timings, token counts, and rule IDs for debugging, with zero lease text written to trace entries or logs.",
                  "Statute verification: rules are marked confirmed only when supporting statute text is verified verbatim in code; contradicted rules are flagged for manual review.",
                  "Front-end guardrails: Vitest suites enforce word budgets, Flesch-Kincaid <= 6.0 reading level, zero em dashes, axe-core WCAG AA checks, and proxy route/size caps.",
                ].map((line) => (
                  <li key={line} className="ctl-body flex items-start gap-3 text-[var(--on-dark-2)]">
                    <span aria-hidden="true" className="font-mono font-bold text-[var(--sun)]">
                      →
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </ColorBlock>
          </section>

          {/* 4. Real files on GitHub */}
          <section aria-labelledby="files-heading">
            <div className="mb-5 max-w-2xl">
              <div className="ctl-label mb-1 text-[var(--action)]">04 · Source files</div>
              <h2 id="files-heading" className="ctl-h2 m-0 text-[var(--ink)]">
                Read the real files on GitHub.
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {REAL_FILES.map((file) => (
                <a
                  key={file.label}
                  href={file.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ctl-card-interactive flex min-w-0 flex-col justify-between gap-2 rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-4 text-[var(--ink)] no-underline"
                >
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <span className="min-w-0 font-mono text-[length:var(--text-small)] font-semibold text-[var(--navy)] [overflow-wrap:anywhere]">
                      {file.label}
                    </span>
                    <span aria-hidden="true" className="font-mono text-[var(--action)]">
                      ↗
                    </span>
                  </div>
                  <p className="ctl-small m-0 text-[var(--ink-2)]">{file.desc}</p>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <Button href="/build-log" variant="secondary" size="md">
                Read the build log →
              </Button>
              <Button href="/results/demo" variant="secondary" size="md">
                Open sample report
              </Button>
            </div>
          </section>

          <Notice />
        </div>
      </main>

      <Footer />
    </div>
  );
}
