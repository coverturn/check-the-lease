import { SkipLink } from "@/components/SkipLink";
import { Button, Card, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const PRINCIPLES = [
  {
    n: "01",
    title: { en: "Be right.", es: "Ser exactos." },
    body: {
      en: "Every flag comes from real state rules. We check each quote and law in code.",
      es: "Cada alerta viene de reglas reales de tu estado. El código confirma cada cita y ley.",
    },
  },
  {
    n: "02",
    title: { en: "Keep it private.", es: "Cuidar tu privacidad." },
    body: {
      en: "We read your file in memory and do not store it. When you close the tab, it is gone.",
      es: "Leemos tu archivo en memoria y no lo guardamos. Al cerrar la pestaña, desaparece.",
    },
  },
  {
    n: "03",
    title: { en: "Help both sides.", es: "Ayudar a ambos lados." },
    body: {
      en: "A clear lease helps both renters and landlords avoid fights later.",
      es: "Un contrato claro ayuda a inquilinos y dueños a evitar problemas después.",
    },
  },
  {
    n: "04",
    title: { en: "Use plain words.", es: "Usar palabras claras." },
    body: {
      en: "You should not need a law degree to know what your lease says.",
      es: "No necesitas estudiar leyes para entender qué dice tu contrato.",
    },
  },
] as const;

export default function About() {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  usePageMeta(
    isEs ? "Acerca de · Check the Lease" : "About · Check the Lease",
    isEs
      ? "Por qué hicimos Check the Lease: un lector de contratos gratis con 527 reglas en 56 estados y territorios."
      : "Why Check the Lease was made: a free lease reader with 527 rules in 56 states and territories.",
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
                {isEs ? "Acerca de" : "About"}
              </div>
              <h1 id="about-heading" className="ctl-display m-0 mb-4 text-[var(--on-dark)]">
                {isEs ? (
                  <>
                    Un lector de contratos gratis{" "}
                    <em className="italic text-[var(--sun)]">para todos.</em>
                  </>
                ) : (
                  <>
                    A free lease reader <em className="italic text-[var(--sun)]">for all of us.</em>
                  </>
                )}
              </h1>
              <p className="ctl-lead m-0 text-[var(--on-dark-2)]">
                {isEs
                  ? "Mostramos partes riesgosas y reglas estatales. Gratis, sin cuenta, en inglés y español."
                  : "We flag risky parts and show state rules. Free, no account, in English and Spanish."}
              </p>
            </div>
          </div>
        </section>

        <article className="ctl-container py-12 sm:py-16">
          <div className="ctl-reading flex flex-col gap-10">
            <Card padding="lg" shadow="sun">
              <blockquote className="m-0 font-display text-[length:var(--text-lead)] italic leading-relaxed text-[var(--ink)]">
                {isEs
                  ? "“Hice Check the Lease porque nadie debería firmar 35 páginas de texto legal sin ayuda. Tanto inquilinos como dueños merecen una lectura justa. Ahora es gratis.”"
                  : "“I built Check the Lease because no one should have to sign 35 pages of legal talk without help. Both renters and landlords deserve a fair read. Now it is free.”"}
              </blockquote>
              <p className="ctl-label m-0 mt-4 text-[var(--ink-2)]">
                {isEs
                  ? "Ishmael McCalla · creador de Check the Lease"
                  : "Ishmael McCalla · maker of Check the Lease"}
              </p>
            </Card>

            <section aria-labelledby="about-story">
              <h2 id="about-story" className="ctl-h2 m-0 mb-3 text-[var(--ink)]">
                {isEs ? "Por qué lo hicimos" : "Why we made it"}
              </h2>
              <p className="ctl-body m-0 mb-4 text-[var(--ink)]">
                {isEs
                  ? "Casi todos los contratos son largos y difíciles de leer. Los inquilinos firman sin abogado. Los dueños pequeños usan formatos viejos que chocan con leyes nuevas."
                  : "Most leases are long and hard to read. Renters sign without a lawyer. Small landlords reuse old forms that break new state rules."}
              </p>
              <p className="ctl-body m-0 text-[var(--ink)]">
                {isEs
                  ? "Check the Lease da a ambos lados un inicio claro. Sacamos datos clave, marcamos líneas riesgosas y enlazamos ayuda legal gratis en los 56 estados y territorios."
                  : "Check the Lease gives both sides a clear start. We pull out key facts, flag risky lines, and link you to free legal help in all 56 states and territories."}
              </p>
            </section>

            <section aria-labelledby="about-principles">
              <h2 id="about-principles" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
                {isEs ? "Cuatro reglas que seguimos" : "Four rules we stick to"}
              </h2>
              <ol className="m-0 flex list-none flex-col gap-5 p-0">
                {PRINCIPLES.map((item) => (
                  <li
                    key={item.n}
                    className="border-b border-[var(--border-quiet)] pb-5 last:border-b-0 last:pb-0"
                  >
                    <div className="ctl-label mb-1 text-[var(--action)]">{item.n}</div>
                    <h3 className="ctl-h3 m-0 mb-1.5 text-[var(--ink)]">{item.title[lang]}</h3>
                    <p className="ctl-body m-0 text-[var(--ink-2)]">{item.body[lang]}</p>
                  </li>
                ))}
              </ol>
            </section>

            <Notice />

            <div className="flex flex-wrap gap-3">
              <Button href="/check" variant="primary">
                {isEs ? "Revisar mi contrato" : "Check my lease"}
              </Button>
              <Button href="/states" variant="secondary">
                {isEs ? "Guías por estado" : "State guides"}
              </Button>
            </div>
          </div>
        </article>
      </main>

      <Footer />
    </div>
  );
}
