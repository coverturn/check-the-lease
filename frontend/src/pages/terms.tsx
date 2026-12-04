import { SkipLink } from "@/components/SkipLink";
import { Button, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import { CONTACT_EMAIL, POLICY_UPDATED } from "@/lib/policy";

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
      en: "We check each rule against the official law, but laws change and this check can miss things. Read your whole lease and get free legal help before you act.",
      es: "Revisamos cada regla con la ley oficial, pero las leyes cambian y esta revisión puede pasar cosas por alto. Lee todo tu contrato y pide ayuda legal gratis antes de actuar.",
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
      en: "It is free and offered as it is. As far as the law allows, we are not responsible for decisions you make based on it.",
      es: "Es gratis y se ofrece tal como es. En la medida que la ley lo permita, no somos responsables de las decisiones que tomes basándote en ella.",
    },
  },
  {
    n: "05",
    title: { en: "Who runs this", es: "Quién está a cargo" },
    body: {
      en: "Check the Lease is run by Ishmael McCalla. Contact: info@checkthelease.com.",
      es: "Check the Lease está a cargo de Ishmael McCalla. Contacto: info@checkthelease.com.",
    },
  },
] as const;

export default function Terms() {
  const { lang } = useLanguage();
  const t = useT(lang);
  const isEs = lang === "es";

  usePageMeta(t("meta_terms_title"), t("meta_terms_desc"), {
    path: "/terms",
    lang,
    pageType: "home",
    breadcrumbs: [
      { name: "Check the Lease", path: "/" },
      { name: t("footer_terms"), path: "/terms" },
    ],
  });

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
                {isEs ? "Términos" : "Terms"}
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
            <ol className="m-0 flex list-none flex-col gap-7 p-0">
              {TERMS_SECTIONS.map((sec) => (
                <li
                  key={sec.n}
                  className="border-b border-[var(--border-quiet)] pb-7 last:border-b-0 last:pb-0"
                >
                  <div className="ctl-label mb-1.5 text-[var(--navy)]">{sec.n}</div>
                  <h2 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">{sec.title[lang]}</h2>
                  <p className="ctl-body m-0 text-[var(--ink-2)]">
                    {sec.n === "05" ? (
                      <>
                        {sec.body[lang].split(CONTACT_EMAIL)[0]}
                        <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-[var(--action)] underline underline-offset-4">
                          {CONTACT_EMAIL}
                        </a>
                        {sec.body[lang].split(CONTACT_EMAIL)[1]}
                      </>
                    ) : (
                      sec.body[lang]
                    )}
                  </p>
                </li>
              ))}
            </ol>

            <p data-testid="terms-updated" className="ctl-small m-0 text-[var(--ink-2)]">
              {isEs ? `Última actualización: ${POLICY_UPDATED.es}.` : `Last updated ${POLICY_UPDATED.en}.`}
            </p>

            <div className="flex flex-wrap gap-3">
              <Button href="/check" variant="primary">
                {isEs ? "Revisar mi contrato" : "Check my lease"}
              </Button>
              <Button href="/privacy" variant="secondary">
                {isEs ? "Ver la privacidad" : "Read the privacy page"}
              </Button>
            </div>
          </div>
        </article>
      </main>

      <Footer />
    </div>
  );
}
