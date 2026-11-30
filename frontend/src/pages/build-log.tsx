import { SkipLink } from "@/components/SkipLink";
import { Button, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const ENTRIES = [
  {
    hours: { en: "Hours 0 to 4", es: "Horas 0 a 4" },
    heading: { en: "Started small.", es: "Empezamos pequeño." },
    body: {
      en: "Built the first draft in four hours: a file box, a state list, and plain text back. It proved the idea could work.",
      es: "Hicimos el primer borrador en cuatro horas: subir archivo, elegir estado y devolver texto claro. Probó que la idea funciona.",
    },
  },
  {
    hours: { en: "Hours 4 to 10", es: "Horas 4 a 10" },
    heading: { en: "Made it warm.", es: "Lo hicimos cálido." },
    body: {
      en: "Picked cream paper, ink borders, sun yellow, and hand-drawn icons so it felt calm and easy to trust.",
      es: "Elegimos fondo crema, bordes de tinta, amarillo sol e íconos claros para que se sienta tranquilo y confiable.",
    },
  },
  {
    hours: { en: "Hours 10 to 18", es: "Horas 10 a 18" },
    heading: { en: "Built the report.", es: "Creamos el reporte." },
    body: {
      en: "Made the report a clear checklist: key numbers, risky lines, missing parts, and questions to ask.",
      es: "Convertimos el reporte en una lista clara: datos clave, líneas riesgosas, lo que falta y preguntas para hacer.",
    },
  },
  {
    hours: { en: "Hours 18 to 24", es: "Horas 18 a 24" },
    heading: { en: "Added free help.", es: "Agregamos ayuda gratis." },
    body: {
      en: "Added free legal help links for all 56 states and territories so renters know where to call if a lease goes wrong.",
      es: "Agregamos enlaces de ayuda legal gratis para los 56 estados y territorios para que sepas a dónde llamar.",
    },
  },
  {
    hours: { en: "Version 2", es: "Versión 2" },
    heading: { en: "Cut the clutter.", es: "Quitamos el ruido." },
    body: {
      en: "Split the check into one question per screen, made home three bold screens, and gave each state page its own map colour.",
      es: "Dividimos la revisión en una pregunta por pantalla, hicimos el inicio en tres bloques y dimos a cada estado su color del mapa.",
    },
  },
] as const;

export default function BuildLog() {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  usePageMeta(
    isEs ? "Diario · Check the Lease" : "Build log · Check the Lease",
    isEs
      ? "Cómo se hizo Check the Lease, desde sus primeras 24 horas hasta la versión 2."
      : "How Check the Lease was made, from its first 24 hours to version 2.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        <section
          data-surface="dark"
          aria-labelledby="buildlog-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-12 text-[var(--on-dark)] sm:py-16"
        >
          <div className="ctl-container">
            <div className="ctl-reading">
              <div className="ctl-label mb-2 text-[var(--sun)]">
                {isEs ? "Diario" : "Build log"}
              </div>
              <h1 id="buildlog-heading" className="ctl-display m-0 mb-4 text-[var(--on-dark)]">
                {isEs ? (
                  <>
                    Cómo <em className="italic text-[var(--sun)]">tomó forma.</em>
                  </>
                ) : (
                  <>
                    How it <em className="italic text-[var(--sun)]">came together.</em>
                  </>
                )}
              </h1>
              <p className="ctl-lead m-0 text-[var(--on-dark-2)]">
                {isEs
                  ? "Notas de Ishmael McCalla. De mayo de 2026 a la versión 2."
                  : "Notes from Ishmael McCalla. From May 2026 to version 2."}
              </p>
            </div>
          </div>
        </section>

        <article className="ctl-container py-12 sm:py-16">
          <div className="ctl-reading flex flex-col gap-10">
            <ol className="m-0 flex list-none flex-col gap-6 p-0">
              {ENTRIES.map((entry) => (
                <li
                  key={entry.hours.en}
                  className="border-b border-[var(--border-quiet)] pb-6 last:border-b-0 last:pb-0"
                >
                  <div className="ctl-label mb-1 text-[var(--action)]">{entry.hours[lang]}</div>
                  <h2 className="ctl-h3 m-0 mb-2 italic text-[var(--ink)]">{entry.heading[lang]}</h2>
                  <p className="ctl-body m-0 text-[var(--ink-2)]">{entry.body[lang]}</p>
                </li>
              ))}
            </ol>

            <div className="flex flex-wrap gap-3 border-t border-[var(--border-quiet)] pt-6">
              <Button href="/check" variant="primary">
                {isEs ? "Revisar mi contrato" : "Check my lease"}
              </Button>
              <Button href="/how-its-built" variant="secondary">
                {isEs ? "Cómo está hecho" : "How it's built"}
              </Button>
            </div>
          </div>
        </article>
      </main>

      <Footer />
    </div>
  );
}
