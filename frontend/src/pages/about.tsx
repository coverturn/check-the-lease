import { SkipLink } from "@/components/SkipLink";
import { Button, Card, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const PRINCIPLES = [
  {
    n: "01",
    title: "Be right.",
    body: "Every flag comes from real state rules. We check each quote and law in code.",
  },
  {
    n: "02",
    title: "Keep it private.",
    body: "We read your file in memory and do not store it. When you close the tab, it is gone.",
  },
  {
    n: "03",
    title: "Help both sides.",
    body: "A clear lease helps both renters and landlords avoid fights later.",
  },
  {
    n: "04",
    title: "Use plain words.",
    body: "You should not need a law degree to know what your lease says.",
  },
];

export default function About() {
  const { lang } = useLanguage();

  usePageMeta(
    lang === "es" ? "Acerca de · Check the Lease" : "About · Check the Lease",
    "Why Check the Lease was made: a free lease reader with 527 rules in 56 states and territories.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        <section
          data-surface="dark"
          aria-labelledby="about-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-12 text-[var(--on-dark)] sm:py-16"
        >
          <div className="ctl-container">
            <div className="ctl-reading">
              <div className="ctl-label mb-2 text-[var(--sun)]">
                {lang === "es" ? "Acerca de" : "About"}
              </div>
              <h1 id="about-heading" className="ctl-display m-0 mb-4 text-[var(--on-dark)]">
                A free lease reader <em className="italic text-[var(--sun)]">for all of us.</em>
              </h1>
              <p className="ctl-lead m-0 text-[var(--on-dark-2)]">
                We flag risky parts and show state rules. Free, no account, in English and Spanish.
              </p>
            </div>
          </div>
        </section>

        <article className="ctl-container py-12 sm:py-16">
          <div className="ctl-reading flex flex-col gap-10">
            <Card padding="lg" shadow="sun">
              <blockquote className="m-0 font-display text-[length:var(--text-lead)] italic leading-relaxed text-[var(--ink)]">
                “I built Check the Lease because no one should have to sign 35 pages of legal talk without help. Both renters and landlords deserve a fair read. Now it is free.”
              </blockquote>
              <p className="ctl-label m-0 mt-4 text-[var(--ink-2)]">
                Ishmael McCalla · maker of Check the Lease
              </p>
            </Card>

            <section aria-labelledby="about-story">
              <h2 id="about-story" className="ctl-h2 m-0 mb-3 text-[var(--ink)]">
                Why we made it
              </h2>
              <p className="ctl-body m-0 mb-4 text-[var(--ink)]">
                Most leases are long and hard to read. Renters sign without a lawyer. Small landlords reuse old forms that break new state rules.
              </p>
              <p className="ctl-body m-0 text-[var(--ink)]">
                Check the Lease gives both sides a clear start. We pull out key facts, flag risky lines, and link you to free legal help in all 56 states and territories.
              </p>
            </section>

            <section aria-labelledby="about-principles">
              <h2 id="about-principles" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
                Four rules we stick to
              </h2>
              <ol className="m-0 flex list-none flex-col gap-5 p-0">
                {PRINCIPLES.map((item) => (
                  <li
                    key={item.n}
                    className="border-b border-[var(--border-quiet)] pb-5 last:border-b-0 last:pb-0"
                  >
                    <div className="ctl-label mb-1 text-[var(--action)]">{item.n}</div>
                    <h3 className="ctl-h3 m-0 mb-1.5 text-[var(--ink)]">{item.title}</h3>
                    <p className="ctl-body m-0 text-[var(--ink-2)]">{item.body}</p>
                  </li>
                ))}
              </ol>
            </section>

            <Notice />

            <div className="flex flex-wrap gap-3">
              <Button href="/check" variant="primary">
                Check my lease
              </Button>
              <Button href="/states" variant="secondary">
                State guides
              </Button>
            </div>
          </div>
        </article>
      </main>

      <Footer />
    </div>
  );
}
