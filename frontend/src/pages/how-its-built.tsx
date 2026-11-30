import { SkipLink } from "@/components/SkipLink";
import { Button, Card, ColorBlock, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const PIPELINE_STEPS = [
  {
    n: "01",
    name: "Ingest",
    kind: "Code",
    status: "PDF and text live in v1 Worker; Word (.docx) in v2 engine",
    detail: "Extracts text from PDF, Word (.docx), and plain text with magic-number and size checks in memory, never persisting uploaded files to disk.",
  },
  {
    n: "02",
    name: "Plan",
    kind: "Small model",
    status: "v2 engine step",
    detail: "Confirms the document is a residential lease and verifies the selected state against the document text.",
  },
  {
    n: "03",
    name: "Extract",
    kind: "Model",
    status: "Live in v1; split step in v2",
    detail: "Pulls key terms and candidate clauses with verbatim quotes.",
  },
  {
    n: "04",
    name: "Analyse",
    kind: "Retrieval + Model",
    status: "527 rules live; pgvector statute retrieval in v2",
    detail: "Checks clauses against state rules (527 rules across 56 states and territories).",
  },
  {
    n: "05",
    name: "Self-check",
    kind: "Code + Model pass",
    status: "Code grounding live in worker/citations.ts",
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
    detail: "Flags high-severity, low-confidence, state-mismatch, or non-lease scans for professional review.",
  },
  {
    n: "08",
    name: "Output",
    kind: "Model + Schema",
    status: "Zod schema live in worker/schema.ts",
    detail: "Validates structured JSON output in English or Spanish before returning to the browser.",
  },
] as const;

export default function HowItsBuilt() {
  const { lang } = useLanguage();

  usePageMeta(
    lang === "es"
      ? "Cómo está hecho · Arquitectura de Check the Lease"
      : "How it's built · Check the Lease architecture",
    "What is built and verified in the Check the Lease codebase today: architecture, deterministic grounding, privacy controls, and tests.",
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
            <div className="ctl-label mb-3 text-[var(--sun)]">Engineering Notes</div>
            <h1 id="hib-heading" className="ctl-display m-0 mb-4 max-w-3xl text-[var(--on-dark)]">
              How Check the Lease <em className="italic">is built.</em>
            </h1>
            <p className="ctl-lead m-0 mb-6 max-w-2xl text-[var(--on-dark-2)]">
              This page describes only what is implemented in the repository today and clearly separates what is already live from what is being built on the v2 backend branch.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button
                href="https://github.com/coverturn/check-the-lease"
                target="_blank"
                rel="noopener noreferrer"
                variant="onDark"
                className="bg-[var(--sun)] text-[var(--ink)] hover:bg-[var(--paper)]"
              >
                View repository on GitHub ↗
              </Button>
              <Button href="/results/demo" variant="onDarkOutline">
                Open sample report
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
                Estas notas técnicas de ingeniería se muestran en inglés.
              </p>
            </div>
          )}

          {/* 1. What is running in code today */}
          <section aria-labelledby="live-heading">
            <div className="mb-5 max-w-2xl">
              <div className="ctl-label mb-1 text-[var(--action)]">01 · Built today</div>
              <h2 id="live-heading" className="ctl-h2 m-0 text-[var(--ink)]">
                What the repository actually runs today.
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {[
                {
                  title: "Deterministic citation and quote grounding",
                  body: "worker/citations.ts checks every model citation against the state's rule list and checks every quoted lease passage against the extracted lease text, stripping anything unverified. Covered by 22 unit tests in worker/__tests__/citations.test.ts.",
                },
                {
                  title: "Single-source 527-rule dataset across 56 states & territories",
                  body: "Both the Cloudflare Worker and the React front end read worker/data/state-previews.json (527 rules, 56 jurisdictions). Frontend rule corrections (such as omitting superseded CA.001 and fixing CA.006 to Cal. Civ. Code § 1950.5) are applied via rule-corrections.json without mutating source data.",
                },
                {
                  title: "Static React front end with build-time prerendering",
                  body: "React 18, Vite 6, Tailwind v4 tokens, self-hosted fonts (@fontsource Fraunces, Inter, JetBrains Mono), and a post-build script generating static HTML for /states and all 56 /states/<code> pages plus sitemap.xml and robots.txt. This preview currently runs with VITE_API_MODE=mock.",
                },
                {
                  title: "Automated front-end guardrails",
                  body: "Vitest tests enforce word budgets, Flesch-Kincaid grade <= 6.0 and banned-jargon checks on user pages, zero em dashes, axe-core WCAG AA checks, FileDrop/FlagCard/AgentSteps behaviour, and strict PostHog property allow-listing behind equal-weight opt-in consent.",
                },
              ].map((item) => (
                <Card key={item.title} padding="md" shadow="ink">
                  <h3 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">{item.title}</h3>
                  <p className="ctl-small m-0 text-[var(--ink-2)]">{item.body}</p>
                </Card>
              ))}
            </div>
          </section>

          {/* 2. Target 8-step pipeline (self-check before score) */}
          <section aria-labelledby="pipeline-heading">
            <div className="mb-6 max-w-2xl">
              <div className="ctl-label mb-1 text-[var(--navy)]">02 · Eight-step design</div>
              <h2 id="pipeline-heading" className="ctl-h2 m-0 mb-2 text-[var(--ink)]">
                Self-check runs before score.
              </h2>
              <p className="ctl-body m-0 text-[var(--ink-2)]">
                Version 2 splits the single v1 Worker model call into eight typed Python steps. Each card notes what is live today versus in progress on the backend branch.
              </p>
            </div>

            <ol
              aria-label="Eight-step analysis pipeline"
              className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-2 lg:grid-cols-4"
            >
              {PIPELINE_STEPS.map((step) => (
                <li key={step.n} className="flex flex-col">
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

                    <div className="border-t border-[var(--border-quiet)] pt-2 font-mono text-[length:var(--text-label)] text-[var(--action)]">
                      {step.status}
                    </div>
                  </Card>
                </li>
              ))}
            </ol>
          </section>

          {/* 3. First live eval run (30 November 2026) */}
          <section aria-labelledby="eval-heading">
            <div className="mb-5 max-w-2xl">
              <div className="ctl-label mb-1 text-[var(--burgundy)]">03 · Evaluation (30 November 2026)</div>
              <h2 id="eval-heading" className="ctl-h2 m-0 mb-2 text-[var(--ink)]">
                First live eval numbers, including what failed.
              </h2>
              <p className="ctl-body m-0 text-[var(--ink-2)]">
                Recorded on 30 November 2026 against draft labels on the v2 engine. The suite was left failing on precision rather than loosened.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { label: "Recall", value: "0.91", note: "Draft labels", warn: false },
                { label: "Precision", value: "0.54", note: "Failing threshold", warn: true },
                { label: "Grounding", value: "100%", note: "Quotes & citations", warn: false },
                { label: "Clean leases", value: "6", note: "False alarms on 2 leases", warn: true },
              ].map((stat) => (
                <Card
                  key={stat.label}
                  padding="md"
                  shadow="ink"
                  surface={stat.warn ? "paper-2" : "paper"}
                  className={stat.warn ? "border-t-[6px] border-t-[var(--burgundy)]" : "border-t-[6px] border-t-[var(--action)]"}
                >
                  <div className="ctl-label mb-1 text-[var(--ink-2)]">{stat.label}</div>
                  <div className="font-display text-[length:var(--text-display)] font-medium leading-none tracking-[-0.03em] tabular-nums text-[var(--ink)]">
                    {stat.value}
                  </div>
                  <div className="ctl-small mt-2 font-medium text-[var(--ink-2)]">{stat.note}</div>
                </Card>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-5 py-4">
              <p className="ctl-small m-0 text-[var(--ink)]">
                Latency after concurrency: ~20 s (13 model calls, ~$0.01 per scan). All 8 prompt-injection tests resisted. Full notes and fixes live in the build log.
              </p>
              <Button href="/build-log" variant="secondary" size="md">
                Read the build log →
              </Button>
            </div>
          </section>

          {/* 4. Privacy & security implemented in the front end */}
          <section aria-labelledby="security-heading">
            <ColorBlock tone="forest" shadow="ink" padding="lg">
              <div className="ctl-label mb-2 text-[var(--sun)]">04 · Privacy &amp; security</div>
              <h2 id="security-heading" className="ctl-h2 m-0 mb-4 text-[var(--on-dark)]">
                Zero document retention by default.
              </h2>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {[
                  "Uploaded files live in memory only for the request; results live in browser sessionStorage.",
                  "PostHog runs through one wrapper (frontend/src/lib/analytics.ts) with autocapture and session recording disabled, strict metadata allow-listing, and zero events sent until opt-in consent is accepted.",
                  "Fonts are self-hosted via @fontsource with no Google Fonts requests and no Cloudflare analytics beacon.",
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

          <Notice />
        </div>
      </main>

      <Footer />
    </div>
  );
}
