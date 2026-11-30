import { SkipLink } from "@/components/SkipLink";
import { Button, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const TERMS_SECTIONS = [
  {
    n: "01",
    title: { en: "Information, not legal advice", es: "Información, no asesoría legal" },
    body: {
      en: "Check the Lease flags risky lines and shows state renter rules. It is not a law firm and does not give legal advice. Talk to a lawyer or free legal aid before acting on your lease.",
      es: "Check the Lease marca líneas riesgosas y muestra reglas estatales. No somos abogados ni damos asesoría legal. Habla con un abogado o ayuda legal gratis antes de actuar.",
    },
  },
  {
    n: "02",
    title: { en: "Rule check labels", es: "Estado de revisión de reglas" },
    body: {
      en: "Every state page and report finding tells you if we checked that rule against state law or have not checked it yet.",
      es: "Cada página estatal y cada alerta del reporte te dice si ya revisamos esa regla contra la ley o todavía no.",
    },
  },
  {
    n: "03",
    title: { en: "Read your full lease", es: "Lee todo tu contrato" },
    body: {
      en: "Automated checks can make mistakes or miss lines. Always read every page of your lease before you sign.",
      es: "Las revisiones automáticas pueden equivocarse o pasar cosas por alto. Lee siempre cada página antes de firmar.",
    },
  },
  {
    n: "04",
    title: { en: "Free to use with fair limits", es: "Gratis y con límites justos" },
    body: {
      en: "You do not need an account. You can upload PDF, Word (.docx), or plain text files up to 25 MB. Rate limits help keep the site working for everyone.",
      es: "No necesitas cuenta. Puedes subir archivos PDF, Word (.docx) o de texto hasta 25 MB. Los límites de uso ayudan a mantener el sitio activo para todos.",
    },
  },
  {
    n: "05",
    title: { en: "Provided as-is", es: "Se ofrece tal cual" },
    body: {
      en: "Check the Lease is a free public tool provided as-is without legal guarantees. Please use it carefully and do not abuse the service.",
      es: "Check the Lease es una herramienta pública gratuita tal cual, sin garantías legales. Úsala con cuidado y sin abusar del servicio.",
    },
  },
] as const;

export default function Terms() {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  usePageMeta(
    isEs
      ? "Términos de uso (Borrador v2) · Check the Lease"
      : "Terms of Use (Version 2 Draft) · Check the Lease",
    isEs
      ? "Borrador de los términos de uso v2 de Check the Lease: solo información, no asesoría legal."
      : "Version 2 draft terms of use for Check the Lease: plain-word ground rules, information not legal advice.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* Bold full-bleed Navy header */}
        <section
          data-surface="dark"
          aria-labelledby="terms-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-12 text-[var(--on-dark)] sm:py-16"
        >
          <div className="ctl-container">
            <div className="ctl-reading">
              <div className="ctl-label mb-2 text-[var(--sun)]">
                {isEs ? "Términos · Borrador versión 2" : "Terms · Version 2 Draft"}
              </div>
              <h1 id="terms-heading" className="ctl-display m-0 mb-4 text-[var(--on-dark)]">
                {isEs ? (
                  <>
                    Reglas simples <em className="italic text-[var(--sun)]">en palabras claras.</em>
                  </>
                ) : (
                  <>
                    Simple rules <em className="italic text-[var(--sun)]">in plain words.</em>
                  </>
                )}
              </h1>
              <p className="ctl-lead m-0 text-[var(--on-dark-2)]">
                {isEs
                  ? "Información clara para ayudarte a leer tu contrato, no asesoría legal."
                  : "Clear information to help you read your lease, not legal advice."}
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
                  ? "Este es un borrador en palabras claras para la versión 2 de Check the Lease. Todavía no es final ni reemplaza los términos anteriores hasta que el dueño lo apruebe."
                  : "This is a plain-word draft for version 2 of Check the Lease. It is not final and must be reviewed and approved by the owner before launch."}
              </p>
            </div>

            <ol className="m-0 flex list-none flex-col gap-7 p-0">
              {TERMS_SECTIONS.map((sec) => (
                <li
                  key={sec.n}
                  className="border-b border-[var(--border-quiet)] pb-7 last:border-b-0 last:pb-0"
                >
                  <div className="ctl-label mb-1.5 text-[var(--navy)]">{sec.n}</div>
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
              <Button href="/privacy" variant="secondary">
                {isEs ? "Ver borrador de privacidad" : "Read draft privacy"}
              </Button>
            </div>
          </div>
        </article>
      </main>

      <Footer />
    </div>
  );
}
