import { SkipLink } from "@/components/SkipLink";
import { Button, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const TERMS_SECTIONS = [
  {
    n: "01",
    title: { en: "Information, not legal advice", es: "Información, no asesoría legal" },
    body: {
      en: "Check the Lease is a free information tool. We are not a law firm and do not give legal advice. For advice, talk to a lawyer or free legal aid.",
      es: "Check the Lease es una herramienta de información gratis. No somos un bufete de abogados ni damos asesoría legal. Para asesoría, habla con un abogado o con ayuda legal gratis.",
    },
  },
  {
    n: "02",
    title: { en: "Results can be wrong", es: "Los resultados pueden fallar" },
    body: {
      en: "This check can be wrong or miss things. We label rules we have not confirmed yet. Read your full lease before you sign.",
      es: "Esta revisión puede fallar o pasar cosas por alto. Marcamos las reglas que aún no confirmamos. Lee todo tu contrato antes de firmar.",
    },
  },
  {
    n: "03",
    title: { en: "Fair use", es: "Uso justo" },
    body: {
      en: "Use it for leases you have a right to share. We may limit use to keep the site working.",
      es: "Úsala con contratos que tienes derecho a compartir. Podemos limitar el uso para que el sitio siga funcionando.",
    },
  },
  {
    n: "04",
    title: { en: "Free, with no promises", es: "Gratis y sin promesas" },
    body: {
      en: "Check the Lease is free. We offer it as it is.",
      es: "Check the Lease es gratis. Lo ofrecemos tal como es.",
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
