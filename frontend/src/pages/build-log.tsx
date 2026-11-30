import { SkipLink } from "@/components/SkipLink";
import { Button, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const ENTRIES = [
  {
    hours: "Hours 0 to 4",
    heading: "Started small.",
    body: "Built the first draft in four hours: a file box, a state list, and plain text back. It proved the idea could work.",
  },
  {
    hours: "Hours 4 to 10",
    heading: "Made it warm.",
    body: "Picked cream paper, ink borders, sun yellow, and hand-drawn icons so it felt calm and easy to trust.",
  },
  {
    hours: "Hours 10 to 18",
    heading: "Built the report.",
    body: "Made the report a clear checklist: key numbers, risky lines, missing parts, and questions to ask.",
  },
  {
    hours: "Hours 18 to 24",
    heading: "Added free help.",
    body: "Added free legal help links for all 56 states and territories so renters know where to call if a lease goes wrong.",
  },
  {
    hours: "Version 2",
    heading: "Cut the clutter.",
    body: "Split the check into one question per screen, made home three bold screens, and gave each state page its own map colour.",
  },
];

export default function BuildLog() {
  const { lang } = useLanguage();

  usePageMeta(
    lang === "es" ? "Diario · Check the Lease" : "Build log · Check the Lease",
    "How Check the Lease was made, from its first 24 hours to version 2.",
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
              How it <em className="italic text-[var(--navy)]">came together.</em>
            </h1>
            <p className="ctl-lead m-0 text-[var(--ink-2)]">
              Notes from Ishmael McCalla. From May 2026 to version 2.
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
            <Button href="/check" variant="primary">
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
