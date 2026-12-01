import { SkipLink } from "@/components/SkipLink";
import { Button, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const PRIVACY_SECTIONS = [
  {
    n: "01",
    title: { en: "We do not keep your file", es: "No guardamos tu archivo" },
    body: {
      en: "We use your lease to make your report. We do not keep your file after the check.",
      es: "Usamos tu contrato para hacer tu reporte. No guardamos tu archivo después de la revisión.",
    },
  },
  {
    n: "02",
    title: { en: "Who helps us", es: "Quién nos ayuda" },
    body: {
      en: "We use service providers to read your lease and run this site.",
      es: "Usamos proveedores de servicios para leer tu contrato y operar este sitio.",
    },
  },
  {
    n: "03",
    title: { en: "Your report stays in your browser", es: "Tu reporte queda en tu navegador" },
    body: {
      en: "It goes away when you close the tab. Save a copy if you want to keep it.",
      es: "Se borra cuando cierras la pestaña. Guarda una copia si la quieres.",
    },
  },
  {
    n: "04",
    title: { en: "Usage counts are your choice", es: "Tú decides si contamos el uso" },
    body: {
      en: "Usage counts stay off unless you tap Allow. We do not include your lease text.",
      es: "El conteo de uso está apagado hasta que tocas Permitir. No incluimos el texto de tu contrato.",
    },
  },
  {
    n: "05",
    title: { en: "Mistake reports", es: "Reportes de error" },
    body: {
      en: "If you report a mistake and choose to send your report, we use it to fix errors. We delete it within 30 days.",
      es: "Si reportas un error y eliges enviar tu reporte, lo usamos para corregir fallas. Lo borramos en 30 días.",
    },
  },
] as const;

export default function Privacy() {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  usePageMeta(
    isEs
      ? "Política de privacidad (Borrador v2) · Check the Lease"
      : "Privacy Policy (Version 2 Draft) · Check the Lease",
    isEs
      ? "Qué hace Check the Lease con tu contrato. No guardamos tu archivo."
      : "What Check the Lease does with your lease. We do not keep your file.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* Bold full-bleed Navy header */}
        <section
          data-surface="dark"
          aria-labelledby="privacy-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-12 text-[var(--on-dark)] sm:py-16"
        >
          <div className="ctl-container">
            <div className="ctl-reading">
              <div className="ctl-label mb-2 text-[var(--sun)]">
                {isEs ? "Privacidad · Borrador versión 2" : "Privacy · Version 2 Draft"}
              </div>
              <h1 id="privacy-heading" className="ctl-display m-0 mb-4 text-[var(--on-dark)]">
                {isEs ? (
                  <>
                    Qué hacemos con tu <em className="italic text-[var(--sun)]">contrato.</em>
                  </>
                ) : (
                  <>
                    What we do with your <em className="italic text-[var(--sun)]">lease.</em>
                  </>
                )}
              </h1>
              <p className="ctl-lead m-0 text-[var(--on-dark-2)]">
                {isEs
                  ? "No guardamos tu archivo. Sin cuenta."
                  : "We do not keep your file. No account needed."}
              </p>
            </div>
          </div>
        </section>

        <article className="ctl-container py-12 sm:py-16">
          <div className="ctl-reading flex flex-col gap-8">
            {/* Prominent DRAFT banner for owner approval */}
            <div
              role="note"
              className="rounded-[var(--radius-md)] border-2 border-[var(--burgundy)] bg-[var(--tint-burgundy)] p-5 shadow-[var(--shadow-card)]"
            >
              <div className="ctl-label mb-1.5 text-[var(--burgundy)]">
                {isEs
                  ? "BORRADOR · NO ES FINAL"
                  : "DRAFT · NOT FINAL"}
              </div>
              <p className="ctl-body m-0 text-[var(--ink)]">
                {isEs
                  ? "Esta página es un borrador. Todavía no es final."
                  : "This page is a draft. It is not final."}
              </p>
            </div>

            <ol className="m-0 flex list-none flex-col gap-7 p-0">
              {PRIVACY_SECTIONS.map((sec) => (
                <li
                  key={sec.n}
                  className="border-b border-[var(--border-quiet)] pb-7 last:border-b-0 last:pb-0"
                >
                  <div className="ctl-label mb-1.5 text-[var(--action)]">{sec.n}</div>
                  <h2 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">{sec.title[lang]}</h2>
                  <p className="ctl-body m-0 text-[var(--ink-2)]">{sec.body[lang]}</p>
                </li>
              ))}
            </ol>

            <div className="flex flex-wrap gap-3">
              <Button href="/check" variant="primary">
                {isEs ? "Revisar mi contrato" : "Check my lease"}
              </Button>
              <Button href="/terms" variant="secondary">
                {isEs ? "Ver borrador de términos" : "Read draft terms"}
              </Button>
            </div>
          </div>
        </article>
      </main>

      <Footer />
    </div>
  );
}
