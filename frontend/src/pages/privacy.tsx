import { SkipLink } from "@/components/SkipLink";
import { Button, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const PRIVACY_SECTIONS = [
  {
    n: "01",
    title: { en: "Your lease file is not stored", es: "Tu archivo no se guarda" },
    body: {
      en: "We read your PDF, Word (.docx), or text file in memory to run your check. We do not save your file to a disk or database.",
      es: "Leemos tu archivo PDF, Word (.docx) o de texto en memoria para hacer la revisión. No guardamos tu archivo en disco ni en base de datos.",
    },
  },
  {
    n: "02",
    title: { en: "No lease text in logs or counts", es: "Sin texto del contrato en registros" },
    body: {
      en: "Server logs keep only basic technical checks, like rate limits and error codes. They never keep your lease text, quotes, or file names.",
      es: "Los registros del servidor solo guardan datos técnicos básicos, como límites de uso y códigos de error. Nunca guardan tu contrato, citas ni nombres de archivo.",
    },
  },
  {
    n: "03",
    title: { en: "Your report stays in your browser", es: "Tu reporte queda en tu navegador" },
    body: {
      en: "Your scan results live only in your browser session (sessionStorage). When you close the tab, they go away.",
      es: "Tus resultados viven solo en la sesión de tu navegador (sessionStorage). Cuando cierras la pestaña, desaparecen.",
    },
  },
  {
    n: "04",
    title: { en: "Site counts only after you tap Allow", es: "Conteo de visitas solo si das permiso" },
    body: {
      en: "Site counts (PostHog) stay off until you tap Allow. Even then, we only count basic page visits and totals from a short safe list. We never send lease text, file names, questions, or personal details. Fonts load from our own site, with no ad trackers.",
      es: "El conteo de visitas (PostHog) está apagado hasta que tocas Permitir. Aun así, solo contamos visitas básicas de una lista segura. Nunca enviamos tu contrato, nombres de archivo, preguntas ni datos personales.",
    },
  },
  {
    n: "05",
    title: { en: "Optional mistake reports", es: "Reportes de error opcionales" },
    body: {
      en: "If you tap Report a mistake and choose to include your check, we use it only to fix errors and delete it within 30 days.",
      es: "Si tocas Reportar error y eliges enviar tu revisión, la usamos solo para corregir fallas y se borra en 30 días.",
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
      ? "Borrador de la política de privacidad v2 de Check the Lease: lectura en memoria, sin guardar archivos, conteo solo con permiso."
      : "Version 2 draft privacy policy for Check the Lease: read in memory, not stored, no lease text in logs, analytics only after consent.",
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
                    Tu contrato queda <em className="italic text-[var(--sun)]">contigo.</em>
                  </>
                ) : (
                  <>
                    Your lease stays <em className="italic text-[var(--sun)]">private.</em>
                  </>
                )}
              </h1>
              <p className="ctl-lead m-0 text-[var(--on-dark-2)]">
                {isEs
                  ? "Leemos tu archivo en memoria y no lo guardamos. Sin cuenta."
                  : "We read your file in memory and do not store it. No account needed."}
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
                  ? "BORRADOR · NO FINAL · PENDIENTE DE APROBACIÓN DEL DUEÑO"
                  : "DRAFT · NOT FINAL · FOR OWNER APPROVAL"}
              </div>
              <p className="ctl-body m-0 text-[var(--ink)]">
                {isEs
                  ? "Este es un borrador en palabras claras para la versión 2 de Check the Lease. Todavía no es final ni reemplaza el texto anterior hasta que el dueño lo apruebe."
                  : "This is a plain-word draft for version 2 of Check the Lease. It is not final and must be reviewed and approved by the owner before launch."}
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

            <Notice />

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
