import { SkipLink } from "@/components/SkipLink";
import { Button, Card, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";

const PRINCIPLES = [
  {
    n: "01",
    title: { en: "Honest.", es: "Honestos." },
    body: {
      en: "We can be wrong. We tell you when we have not confirmed a rule.",
      es: "Podemos fallar. Te decimos cuando no hemos confirmado una regla.",
    },
  },
  {
    n: "02",
    title: { en: "Private.", es: "Privado." },
    body: {
      en: "We do not keep your file.",
      es: "No guardamos tu archivo.",
    },
  },
  {
    n: "03",
    title: { en: "Plain.", es: "Claro." },
    body: {
      en: "No legal talk.",
      es: "Sin palabras legales.",
    },
  },
] as const;

export default function About() {
  const { lang } = useLanguage();
  const t = useT(lang);
  const isEs = lang === "es";

  usePageMeta(t("meta_about_title"), t("meta_about_desc"), {
    path: "/about",
    lang,
    pageType: "home",
    includeOrganization: true,
    breadcrumbs: [
      { name: "Check the Lease", path: "/" },
      { name: t("footer_about"), path: "/about" },
    ],
  });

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
                    Entiende lo que <em className="italic text-[var(--sun)]">firmas.</em>
                  </>
                ) : (
                  <>
                    Know what you are <em className="italic text-[var(--sun)]">signing.</em>
                  </>
                )}
              </h1>
              <p className="ctl-lead m-0 text-[var(--on-dark-2)]">
                {isEs
                  ? "Una revisión de contratos gratis para inquilinos y propietarios. En inglés y español."
                  : "A free lease check for renters and landlords. In English and Spanish."}
              </p>
            </div>
          </div>
        </section>

        <article className="ctl-container py-12 sm:py-16">
          <div className="ctl-reading flex flex-col gap-10">
            <Card padding="lg" shadow="none" surface="paper-2">
              <blockquote className="m-0 font-display text-[length:var(--text-lead)] italic leading-relaxed text-[var(--ink)]">
                {isEs
                  ? "“Casi todos firmamos un contrato sin leerlo todo. Hice esto para que sepas lo que firmas.”"
                  : "“Most people sign a lease without reading all of it. I built this so you know what you are signing.”"}
              </blockquote>
              <p className="ctl-label m-0 mt-4 text-[var(--ink-2)]">
                {isEs
                  ? "Ishmael McCalla · creador de Check the Lease"
                  : "Ishmael McCalla · maker of Check the Lease"}
              </p>
            </Card>

            <section aria-labelledby="about-principles">
              <h2 id="about-principles" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
                {isEs ? "Cómo trabajamos" : "How we work"}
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

            <div className="flex flex-wrap gap-3">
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
