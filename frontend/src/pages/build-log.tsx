import { SkipLink } from "@/components/SkipLink";
import { Button, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const ENTRIES = [
  {
    hours: "Hour 0 to 4",
    heading: "Started simple.",
    body: "Built the first version from one prompt: make a free lease reader that shows state law. It worked but looked rough — a dropzone, a text field, plain text back. It proved the idea worked. Everything after was making it real.",
  },
  {
    hours: "Hour 4 to 10",
    heading: "Made it real.",
    body: "Redesigned from scratch with cream paper, ink outlines, sage, clay, and Fraunces italic so it felt careful and readable rather than like a generic template. Drew icons by hand so the visual voice matched the subject.",
  },
  {
    hours: "Hour 10 to 18",
    heading: "Built the results page.",
    body: "Iterated to make the report practical: key terms, flagged clauses grouped by severity, statute citations, missing protections, and questions you can actually bring into a conversation with a landlord.",
  },
  {
    hours: "Hour 18 to 24",
    heading: "Finished version 1.",
    body: "Added a legal aid directory across US states and territories because people facing lease trouble often do not have a local lawyer's number. Free, no account, nothing stored.",
  },
  {
    hours: "Version 2",
    heading: "Restructured on a design system and eight-step engine.",
    body: "Moved the upload directly onto the home page, unified the state guides and legal aid directory into 56 dedicated state pages, added self-hosted fonts and opt-in allow-listed analytics, and separated the contract engine from its rule packs.",
  },
];

export default function BuildLog() {
  const { lang } = useLanguage();

  usePageMeta(
    lang === "es" ? "Registro de construcción — Check the Lease" : "Build log — Check the Lease",
    "How Check the Lease was built from its initial 24-hour prototype to version 2.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="ctl-container flex-1 py-12 sm:py-16" role="main">
        <article className="ctl-reading flex flex-col gap-10">
          <header>
            <div className="ctl-label mb-2 text-[var(--action)]">Build log</div>
            <h1 className="ctl-display m-0 mb-4 text-[var(--ink)]">
              How Check the Lease <em className="italic text-[var(--navy)]">came together.</em>
            </h1>
            <p className="ctl-lead m-0 text-[var(--ink-2)]">
              Notes from Ishmael McCalla — from the May 2026 24-hour prototype to the version 2 architecture.
            </p>
          </header>

          <ol className="m-0 flex list-none flex-col gap-6 p-0">
            {ENTRIES.map((entry) => (
              <li
                key={entry.hours}
                className="border-b border-[var(--border-quiet)] pb-6 last:border-b-0 last:pb-0"
              >
                <div className="ctl-label mb-1 text-[var(--action)]">{entry.hours}</div>
                <h2 className="ctl-h3 m-0 mb-2 italic text-[var(--ink)]">{entry.heading}</h2>
                <p className="ctl-body m-0 text-[var(--ink-2)]">{entry.body}</p>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap gap-3 border-t border-[var(--border-quiet)] pt-6">
            <Button href="/" variant="primary">
              Check my lease
            </Button>
            <Button href="/how-its-built" variant="secondary">
              How it's built
            </Button>
          </div>
        </article>
      </main>

      <Footer />
    </div>
  );
}
