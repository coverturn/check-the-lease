import { SkipLink } from "@/components/SkipLink";
import { Button, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const STEPS = [
  {
    n: "01",
    title: "Upload your lease and pick your state",
    body: "Drop your PDF, Word document, text file, or photo on the home page and choose the state or territory where the property is located. Optional details like renter or landlord perspective default to renter, before signing.",
  },
  {
    n: "02",
    title: "Read and verify the document",
    body: "The engine extracts the text safely in memory and checks that the file is a lease and matches the state you selected. Long leases are split by section instead of silently cut off.",
  },
  {
    n: "03",
    title: "Pull clauses and compare to state rules",
    body: "Key terms and notable clauses are extracted with exact quotes, then compared against the 527 rules on file across 56 US states and territories.",
  },
  {
    n: "04",
    title: "Check every citation and quote in code",
    body: "Before anything is shown, deterministic code checks that every cited statute exists in the state's rule pack and that every quoted clause appears verbatim in your lease. Anything unverified is removed.",
  },
  {
    n: "05",
    title: "Read a plain-language report",
    body: "You get a summary, flags sorted by severity with your lease quote beside the rule, missing protections, and questions to ask. High-severity or uncertain flags are marked for review by a qualified attorney or legal aid.",
  },
];

const LIMITATIONS = [
  {
    title: "Information, not legal advice",
    body: "Check the Lease flags and explains lease clauses alongside state rules. It is not a law firm and cannot advise you on what to sign or how to handle a dispute.",
  },
  {
    title: "AI can miss things",
    body: "Language models are imperfect and can miss unusual wording or local city ordinances. Always read your lease directly.",
  },
  {
    title: "Laws change",
    body: "State legislatures and local governments update housing rules. Verify current statutes and deadlines with official state sources or local legal aid.",
  },
];

export default function HowItWorks() {
  const { lang } = useLanguage();

  usePageMeta(
    lang === "es" ? "Cómo funciona — Check the Lease" : "How it works — Check the Lease",
    "How Check the Lease reads your lease, checks citations and quotes in code, and produces a plain-language report.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="ctl-container flex-1 py-12 sm:py-16" role="main">
        <article className="ctl-reading flex flex-col gap-10">
          <header>
            <div className="ctl-label mb-2 text-[var(--action)]">
              {lang === "es" ? "Cómo funciona" : "How it works"}
            </div>
            <h1 className="ctl-display m-0 mb-4 text-[var(--ink)]">
              The read <em className="italic text-[var(--navy)]">behind the read.</em>
            </h1>
            <p className="ctl-lead m-0 text-[var(--ink-2)]">
              How Check the Lease goes from an uploaded file to a plain-language report with every citation and quote checked in code.
            </p>
          </header>

          <section aria-labelledby="hiw-steps">
            <h2 id="hiw-steps" className="ctl-h2 m-0 mb-6 text-[var(--ink)]">
              Step by step
            </h2>
            <ol className="m-0 flex list-none flex-col gap-6 p-0">
              {STEPS.map((step) => (
                <li
                  key={step.n}
                  className="border-b border-[var(--border-quiet)] pb-6 last:border-b-0 last:pb-0"
                >
                  <div className="ctl-label mb-1 text-[var(--action)]">Step {step.n}</div>
                  <h3 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">{step.title}</h3>
                  <p className="ctl-body m-0 text-[var(--ink-2)]">{step.body}</p>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="hiw-limits">
            <h2 id="hiw-limits" className="ctl-h2 m-0 mb-4 text-[var(--ink)]">
              Honest limitations
            </h2>
            <div className="flex flex-col gap-5">
              {LIMITATIONS.map((item) => (
                <div key={item.title} className="border-l-4 border-[var(--burgundy)] pl-4">
                  <h3 className="ctl-h3 m-0 mb-1 text-[var(--ink)]">{item.title}</h3>
                  <p className="ctl-body m-0 text-[var(--ink-2)]">{item.body}</p>
                </div>
              ))}
            </div>
          </section>

          <Notice />

          <div className="flex flex-wrap gap-3 pt-2">
            <Button href="/" variant="primary">
              Check my lease
            </Button>
            <Button href="/how-its-built" variant="secondary">
              See technical architecture
            </Button>
          </div>
        </article>
      </main>

      <Footer />
    </div>
  );
}
