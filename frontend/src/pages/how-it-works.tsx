import { SkipLink } from "@/components/SkipLink";
import {
  IconDocumentSmall,
  IconScale,
  IconSearchSmall,
  IconUpload,
} from "@/components/icons/Icon";
import { Button, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";

const STEPS = [
  {
    n: "1",
    bg: "bg-[var(--paper)] text-[var(--ink)]",
    iconBg: "bg-[var(--sun)]",
    dark: false,
    Icon: IconUpload,
    title: { en: "You add your lease", es: "Subes tu contrato" },
    body: {
      en: "We read it once. We do not keep your file.",
      es: "Lo leemos una vez. No guardamos tu archivo.",
    },
  },
  {
    n: "2",
    bg: "bg-[var(--forest)] text-[var(--on-dark)]",
    iconBg: "bg-[var(--paper)]",
    dark: true,
    Icon: IconScale,
    title: { en: "We compare it to your state's rules", es: "Lo comparamos con las reglas de tu estado" },
    body: {
      en: "Deposits, fees, entry, repairs, and more.",
      es: "Depósitos, cargos, entrada, arreglos y más.",
    },
  },
  {
    n: "3",
    bg: "bg-[var(--sun)] text-[var(--ink)]",
    iconBg: "bg-[var(--paper)]",
    dark: false,
    Icon: IconSearchSmall,
    title: { en: "We show our work", es: "Te mostramos por qué" },
    body: {
      en: "Each thing to check shows the exact words from your lease.",
      es: "Cada cosa por revisar muestra las palabras exactas de tu contrato.",
    },
  },
  {
    n: "4",
    bg: "bg-[var(--navy)] text-[var(--on-dark)]",
    iconBg: "bg-[var(--sun)]",
    dark: true,
    Icon: IconDocumentSmall,
    title: { en: "You get a short report", es: "Recibes un reporte corto" },
    body: {
      en: "What looks risky, what is missing, and what to ask.",
      es: "Qué se ve riesgoso, qué falta y qué preguntar.",
    },
  },
] as const;

export default function HowItWorks() {
  const { lang } = useLanguage();
  const t = useT(lang);
  const isEs = lang === "es";

  usePageMeta(t("meta_how_it_works_title"), t("meta_how_it_works_desc"), {
    path: "/how-it-works",
    lang,
    pageType: "home",
    breadcrumbs: [
      { name: "Check the Lease", path: "/" },
      { name: t("footer_how_it_works"), path: "/how-it-works" },
    ],
  });

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* Intro screen: one idea, single primary CTA sits at the end */}
        <section
          data-surface="dark"
          aria-labelledby="hiw-heading"
          className="flex min-h-[calc(100svh-var(--nav-height))] items-center border-b-2 border-[var(--ink)] bg-[var(--navy)] py-16 text-[var(--on-dark)]"
        >
          <div className="ctl-container max-w-2xl text-center">
            <h1 id="hiw-heading" className="ctl-display m-0 mb-5 text-[var(--on-dark)]">
              {isEs ? (
                <>
                  Cómo <em className="italic text-[var(--sun)]">funciona.</em>
                </>
              ) : (
                <>
                  How it <em className="italic text-[var(--sun)]">works.</em>
                </>
              )}
            </h1>
            <p className="ctl-lead mx-auto m-0 max-w-lg text-[var(--on-dark-2)]">
              {isEs
                ? "De tu contrato a un reporte claro."
                : "From your lease to a clear report."}
            </p>
          </div>
        </section>

        {/* Four steps: one step per full screen, large 96px icon each, alternating full-width colour */}
        {STEPS.map(({ n, bg, iconBg, dark, Icon, title, body }) => (
          <section
            key={n}
            data-surface={dark ? "dark" : "light"}
            aria-labelledby={`step-${n}`}
            className={`flex min-h-[calc(100svh-var(--nav-height))] items-center border-b-2 border-[var(--ink)] py-14 sm:py-20 ${bg}`}
          >
            <div className="ctl-container flex max-w-2xl flex-col items-center text-center">
              <div
                className={
                  dark
                    ? "ctl-label mb-6 text-[var(--sun)]"
                    : "ctl-label mb-6 text-[var(--ink)]"
                }
              >
                {isEs ? `Paso ${n} de 4` : `Step ${n} of 4`}
              </div>

              <div
                className={`mb-8 flex h-32 w-32 items-center justify-center rounded-[var(--radius-md)] border-2 border-[var(--ink)] shadow-[var(--shadow-card)] ${iconBg}`}
              >
                <Icon size={96} aria-hidden={true} />
              </div>

              <h2 id={`step-${n}`} className="ctl-display m-0 mb-4">
                {title[lang]}
              </h2>

              <p
                className={
                  dark
                    ? "ctl-lead mx-auto m-0 max-w-md text-[var(--on-dark-2)]"
                    : "ctl-lead mx-auto m-0 max-w-md text-[var(--ink)]"
                }
              >
                {body[lang]}
              </p>
            </div>
          </section>
        ))}

        {/* Closing full-width CTA screen: ONE "Check my lease" button */}
        <section
          data-surface="light"
          aria-labelledby="hiw-cta-heading"
          className="bg-[var(--sun)] py-16 text-[var(--ink)] sm:py-20"
        >
          <div className="ctl-container flex max-w-xl flex-col items-center text-center">
            <h2 id="hiw-cta-heading" className="ctl-display m-0 mb-4 text-[var(--ink)]">
              {isEs ? "¿Listo para revisar?" : "Ready to check yours?"}
            </h2>
            <p className="ctl-lead m-0 mb-8 text-[var(--ink)]">
              {isEs ? "Gratis. Sin cuenta. No guardamos tu archivo." : "Free. No account. We do not keep your file."}
            </p>
            <Button href="/check" variant="primary" size="lg" className="px-9 py-4 text-[length:var(--text-lead)]">
              {isEs ? "Revisar mi contrato" : "Check my lease"}
            </Button>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
