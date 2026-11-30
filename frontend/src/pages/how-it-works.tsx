import { SkipLink } from "@/components/SkipLink";
import {
  IconDocumentSmall,
  IconFlag,
  IconHouseSmall,
  IconMapPin,
  IconScale,
  IconSearchSmall,
  IconShield,
  IconUpload,
  IconUser,
  IconWarning,
} from "@/components/icons/Icon";
import { Button, ColorBlock, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const EIGHT_STEPS = [
  {
    n: "01",
    bg: "bg-[var(--paper)] text-[var(--ink)]",
    iconBg: "bg-[var(--sun)]",
    dark: false,
    Icon: IconUpload,
    title: { en: "Read your file", es: "Leer tu archivo" },
    body: {
      en: "We pull out the text in memory. We do not save your file.",
      es: "Sacamos el texto en memoria. No guardamos tu archivo.",
    },
  },
  {
    n: "02",
    bg: "bg-[var(--sun)] text-[var(--ink)]",
    iconBg: "bg-[var(--paper)]",
    dark: false,
    Icon: IconMapPin,
    title: { en: "Check the state", es: "Confirmar el estado" },
    body: {
      en: "We make sure it is a lease and check which state it names.",
      es: "Confirmamos que es un contrato y revisamos qué estado menciona.",
    },
  },
  {
    n: "03",
    bg: "bg-[var(--navy)] text-[var(--on-dark)]",
    iconBg: "bg-[var(--sun)]",
    dark: true,
    Icon: IconSearchSmall,
    title: { en: "Find key parts", es: "Buscar partes clave" },
    body: {
      en: "We pull out rent, deposit, fees, entry rules, and exact quotes.",
      es: "Sacamos renta, depósito, cargos, reglas de entrada y citas exactas.",
    },
  },
  {
    n: "04",
    bg: "bg-[var(--forest)] text-[var(--on-dark)]",
    iconBg: "bg-[var(--paper)]",
    dark: true,
    Icon: IconScale,
    title: { en: "Match state rules", es: "Comparar reglas estatales" },
    body: {
      en: "We check each part against the rules on file for your state.",
      es: "Comparamos cada parte con las reglas de tu estado.",
    },
  },
  {
    n: "05",
    bg: "bg-[var(--paper)] text-[var(--ink)]",
    iconBg: "bg-[var(--sun)]",
    dark: false,
    Icon: IconShield,
    title: { en: "Double-check in code", es: "Revisar dos veces en código" },
    body: {
      en: "Code checks every quote and law. Anything we cannot prove gets dropped.",
      es: "El código confirma cada cita y ley. Lo que no podemos probar se quita.",
    },
  },
  {
    n: "06",
    bg: "bg-[var(--burgundy)] text-[var(--on-dark)]",
    iconBg: "bg-[var(--paper)]",
    dark: true,
    Icon: IconFlag,
    title: { en: "Rank the risk", es: "Medir el riesgo" },
    body: {
      en: "Each item gets a clear tag: high, medium, or low.",
      es: "Cada punto recibe una etiqueta clara: alto, medio o bajo.",
    },
  },
  {
    n: "07",
    bg: "bg-[var(--sun)] text-[var(--ink)]",
    iconBg: "bg-[var(--paper)]",
    dark: false,
    Icon: IconWarning,
    title: { en: "Flag big issues for help", es: "Marcar temas graves" },
    body: {
      en: "Big risks get a clear note to talk to a lawyer or free legal aid.",
      es: "Los riesgos graves llevan un aviso claro para hablar con ayuda legal gratis.",
    },
  },
  {
    n: "08",
    bg: "bg-[var(--navy)] text-[var(--on-dark)]",
    iconBg: "bg-[var(--sun)]",
    dark: true,
    Icon: IconDocumentSmall,
    title: { en: "Write your report", es: "Crear tu reporte" },
    body: {
      en: "You get plain words first, with the quote and law one tap away.",
      es: "Ves palabras claras primero, con la cita y la ley a un toque.",
    },
  },
] as const;

export default function HowItWorks() {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  usePageMeta(
    isEs ? "Cómo funciona · Check the Lease" : "How it works · Check the Lease",
    isEs
      ? "Mira los 8 pasos simples con los que Check the Lease lee tu contrato y muestra qué parece riesgoso."
      : "See the 8 simple steps Check the Lease uses to read your lease and show what looks risky.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* Intro screen (one idea, no competing primary button — the single CTA sits at the end) */}
        <section
          data-surface="dark"
          aria-labelledby="hiw-heading"
          className="flex min-h-[calc(100svh-var(--nav-height))] items-center border-b-2 border-[var(--ink)] bg-[var(--navy)] py-16 text-[var(--on-dark)]"
        >
          <div className="ctl-container max-w-2xl text-center">
            <div className="ctl-label mb-3 text-[var(--sun)]">
              {isEs ? "Ocho pasos claros" : "Eight simple steps"}
            </div>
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
                ? "Un paso por pantalla, de tu archivo a un reporte claro."
                : "One step at a time, from your file to a clear report."}
            </p>
          </div>
        </section>

        {/* Eight steps: one step per full screen, large 96px icon each, alternating full-width colour */}
        {EIGHT_STEPS.map(({ n, bg, iconBg, dark, Icon, title, body }) => (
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
                {isEs ? `Paso ${n} de 08` : `Step ${n} of 08`}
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

        {/* Short Renters and Landlords section */}
        <section
          data-surface="light"
          aria-labelledby="who-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--paper-2)] py-14 sm:py-20"
        >
          <div className="ctl-container">
            <h2 id="who-heading" className="ctl-h2 m-0 mb-8 text-center text-[var(--ink)]">
              {isEs ? "Hecho para ambos lados." : "Made for both sides."}
            </h2>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <ColorBlock tone="navy" shadow="ink" padding="lg">
                <div className="mb-4">
                  <IconUser size={56} aria-hidden={true} />
                </div>
                <h3 className="ctl-h3 m-0 mb-2 text-[var(--on-dark)]">
                  {isEs ? "Para inquilinos" : "For renters"}
                </h3>
                <p className="ctl-body m-0 text-[var(--on-dark-2)]">
                  {isEs
                    ? "Encuentra líneas riesgosas y ve qué preguntar antes de firmar."
                    : "Spot risky lines and see what to ask before you sign."}
                </p>
              </ColorBlock>

              <ColorBlock tone="forest" shadow="ink" padding="lg">
                <div className="mb-4">
                  <IconHouseSmall size={56} aria-hidden={true} />
                </div>
                <h3 className="ctl-h3 m-0 mb-2 text-[var(--on-dark)]">
                  {isEs ? "Para dueños" : "For landlords"}
                </h3>
                <p className="ctl-body m-0 text-[var(--on-dark-2)]">
                  {isEs
                    ? "Detecta cláusulas viejas y reglas faltantes antes de enviar un contrato."
                    : "Catch old lines and missing rules before you send a lease."}
                </p>
              </ColorBlock>
            </div>
          </div>
        </section>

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
              {isEs ? "Gratis. Sin cuenta. No se guarda." : "Free. No account. Not stored."}
            </p>
            <Button href="/check" variant="primary" size="lg" className="px-9 py-4 text-[length:var(--text-lead)]">
              {isEs ? "Revisar mi contrato" : "Check my lease"}
            </Button>

            <div className="mt-10 w-full text-left">
              <Notice />
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
