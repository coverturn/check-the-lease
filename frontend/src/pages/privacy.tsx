import { SkipLink } from "@/components/SkipLink";
import { Button, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import { CONTACT_EMAIL, POLICY_UPDATED } from "@/lib/policy";


const PRIVACY_SECTIONS = [
  {
    n: "01",
    title: { en: "We do not keep your file", es: "No guardamos tu archivo" },
    body: {
      en: "We read your lease to make your report, then delete it. Your lease text is never written to our logs.",
      es: "Leemos tu contrato para hacer tu reporte y luego lo borramos. El texto de tu contrato nunca se guarda en nuestros registros.",
    },
  },
  {
    n: "02",
    title: { en: "Who reads it", es: "Quién lo lee" },
    body: {
      en: "Your lease goes to our servers in the United States and to the AI service we use to read it. They use it only to make your report.",
      es: "Tu contrato va a nuestros servidores en Estados Unidos y al servicio de IA que usamos para leerlo. Solo lo usan para hacer tu reporte.",
    },
  },
  {
    n: "03",
    title: { en: "Your report stays with you", es: "Tu reporte se queda contigo" },
    body: {
      en: "It lives in this browser tab. Close the tab and it is gone. Save a PDF to keep it.",
      es: "Vive en esta pestaña del navegador. Si cierras la pestaña, se borra. Guárdalo como PDF si lo quieres.",
    },
  },
  {
    n: "04",
    title: { en: "Usage counts are your choice", es: "Tú decides si contamos el uso" },
    body: {
      en: "They are off unless you tap Allow, and never include your lease text.",
      es: "Están apagados hasta que tocas Permitir y nunca incluyen el texto de tu contrato.",
    },
  },
  {
    n: "05",
    title: { en: "Who runs this", es: "Quién está a cargo" },
    body: {
      en: "Check the Lease is run by Ishmael McCalla. Questions or requests: info@checkthelease.com.",
      es: "Check the Lease está a cargo de Ishmael McCalla. Preguntas o solicitudes: info@checkthelease.com.",
    },
  },
] as const;

export default function Privacy() {
  const { lang } = useLanguage();
  const t = useT(lang);
  const isEs = lang === "es";

  usePageMeta(t("meta_privacy_title"), t("meta_privacy_desc"), {
    path: "/privacy",
    lang,
    pageType: "home",
    breadcrumbs: [
      { name: "Check the Lease", path: "/" },
      { name: t("footer_privacy"), path: "/privacy" },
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
          aria-labelledby="privacy-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-12 text-[var(--on-dark)] sm:py-16"
        >
          <div className="ctl-container">
            <div className="ctl-reading">
              <div className="ctl-label mb-2 text-[var(--sun)]">
                {isEs ? "Privacidad" : "Privacy"}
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
            <ol className="m-0 flex list-none flex-col gap-7 p-0">
              {PRIVACY_SECTIONS.map((sec) => (
                <li
                  key={sec.n}
                  className="border-b border-[var(--border-quiet)] pb-7 last:border-b-0 last:pb-0"
                >
                  <div className="ctl-label mb-1.5 text-[var(--action)]">{sec.n}</div>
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

            <p data-testid="privacy-updated" className="ctl-small m-0 text-[var(--ink-2)]">
              {isEs ? `Última actualización: ${POLICY_UPDATED.es}.` : `Last updated ${POLICY_UPDATED.en}.`}
            </p>

            <div className="flex flex-wrap gap-3">
              <Button href="/check" variant="primary">
                {isEs ? "Revisar mi contrato" : "Check my lease"}
              </Button>
              <Button href="/terms" variant="secondary">
                {isEs ? "Ver los términos" : "Read the terms"}
              </Button>
            </div>
          </div>
        </article>
      </main>

      <Footer />
    </div>
  );
}
