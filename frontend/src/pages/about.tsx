import { SkipLink } from "@/components/SkipLink";
import { Button, Card, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const PRINCIPLES = [
  {
    n: "01",
    title: "Be right.",
    body: "Every flag is grounded in state rules on file. We would rather say less and verify it in code than say more and guess.",
  },
  {
    n: "02",
    title: "Your lease is yours.",
    body: "Files are processed in memory only and not stored on our servers. Results live in your browser session.",
  },
  {
    n: "03",
    title: "Both sides matter.",
    body: "Lease disputes are costly for renters and landlords alike. A clear, compliant lease protects everyone who signs it.",
  },
  {
    n: "04",
    title: "Plain English and Spanish.",
    body: "Legal wording and everyday wording serve different jobs. We translate between them without dropping the statute behind each rule.",
  },
];

export default function About() {
  const { lang } = useLanguage();

  usePageMeta(
    lang === "es" ? "Acerca de — Check the Lease" : "About — Check the Lease",
    "Why Check the Lease was built: free, no-account lease reading grounded in 527 rules across 56 states and territories.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="ctl-container flex-1 py-12 sm:py-16" role="main">
        <article className="ctl-reading flex flex-col gap-10">
          <header>
            <div className="ctl-label mb-2 text-[var(--action)]">
              {lang === "es" ? "Acerca de" : "About"}
            </div>
            <h1 className="ctl-display m-0 mb-4 text-[var(--ink)]">
              A free lease reader <em className="italic text-[var(--navy)]">for everyone who signs.</em>
            </h1>
            <p className="ctl-lead m-0 text-[var(--ink-2)]">
              Check the Lease flags and explains lease terms alongside 527 rules across 56 US states and territories — free, with no account required, in English and Spanish.
            </p>
          </header>

          {/* Founder quote moved here from Home */}
          <Card padding="lg" shadow="sun">
            <blockquote className="m-0 font-display text-[length:var(--text-lead)] italic leading-relaxed text-[var(--ink)]">
              “I built Check the Lease because no one should have to sign 35 pages of legal language without help. Renters and landlords both deserve a fair read — and the technology to deliver it has been here for years. Now it's free.”
            </blockquote>
            <p className="ctl-label m-0 mt-4 text-[var(--ink-2)]">
              — Ishmael McCalla · builder of Check the Lease
            </p>
          </Card>

          <section aria-labelledby="about-story">
            <h2 id="about-story" className="ctl-h2 m-0 mb-4 text-[var(--ink)]">
              Why it exists
            </h2>
            <p className="ctl-body m-0 mb-4 text-[var(--ink)]">
              Most leases are dense legal documents. Renters often sign without a lawyer, and small landlords often reuse old templates that contain outdated or unenforceable clauses.
            </p>
            <p className="ctl-body m-0 text-[var(--ink)]">
              Check the Lease started in May 2026 to give both sides a clear starting point: key terms pulled out, risky clauses paired with the state rules they touch, missing protections highlighted, and free legal aid directories for all 56 states and territories when you need a real lawyer.
            </p>
          </section>

          <section aria-labelledby="about-principles">
            <h2 id="about-principles" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
              Four principles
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
            <Button href="/" variant="primary">
              Check my lease
            </Button>
            <Button href="/states" variant="secondary">
              Browse state guides
            </Button>
            <Button href="/how-its-built" variant="link">
              How it's built →
            </Button>
          </div>
        </article>
      </main>

      <Footer />
    </div>
  );
}
