import { SkipLink } from "@/components/SkipLink";
import { Button, Card, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";

const CASE_STUDY_ROWS = [
  {
    area: { en: "Rule checks", es: "Revisión de reglas" },
    found: {
      en: "About 1 in 3 draft rules did not match the state law text.",
      es: "Cerca de 1 de cada 3 reglas no coincidía con el texto de la ley.",
    },
    fix: {
      en: "Each rule now shows Confirmed or Not confirmed yet.",
      es: "Ahora cada regla dice Confirmada o Sin confirmar.",
    },
  },
  {
    area: { en: "California deposit rule", es: "Regla de depósito en California" },
    found: {
      en: "The old code number pointed to a waterbed rule by mistake.",
      es: "El número anterior apuntaba por error a una regla de camas de agua.",
    },
    fix: {
      en: "Fixed to Cal. Civ. Code § 1950.5 and checked in code.",
      es: "Corregido a Cal. Civ. Code § 1950.5 y revisado en código.",
    },
  },
  {
    area: { en: "Phone layout", es: "Vista en teléfono" },
    found: {
      en: "Home was too long and hard to read on a small screen.",
      es: "El inicio era muy largo y difícil de leer en teléfono.",
    },
    fix: {
      en: "Cut home to three screens and one question per step.",
      es: "Dejamos tres pantallas al inicio y una pregunta por paso.",
    },
  },
  {
    area: { en: "Report voice", es: "Tono del reporte" },
    found: {
      en: "Early draft lines judged landlords and gave too much detail.",
      es: "Los primeros textos juzgaban al dueño y daban datos de más.",
    },
    fix: {
      en: "Now it says what the lease says, then the rule, then stops.",
      es: "Ahora dice qué dice el contrato, luego la regla, y para.",
    },
  },
  {
    area: { en: "Harder test set", es: "Pruebas más difíciles" },
    found: {
      en: "Zero false alarms, but recall was 0.57 on hard leases.",
      es: "Cero falsas alarmas, pero detectó 0.57 en casos difíciles.",
    },
    fix: {
      en: "Left the test failing on purpose until recall passes 0.70.",
      es: "Dejamos la prueba fallando hasta pasar 0.70.",
    },
  },
] as const;

const DATED_ENTRIES = [
  {
    date: { en: "November 29, 2026", es: "29 de noviembre de 2026" },
    heading: { en: "Read version 1 and planned version 2.", es: "Leímos la versión 1 y planeamos la 2." },
    body: {
      en: "Version 1 used one model call and hid state rules inside a widget. We kept the quote check and planned eight clear steps plus pages for every state.",
      es: "La versión 1 hacía una sola llamada y escondía las reglas. Guardamos el chequeo de citas y planeamos ocho pasos claros y páginas para cada estado.",
    },
  },
  {
    date: { en: "November 30, 2026 · Morning", es: "30 de noviembre de 2026 · Mañana" },
    heading: { en: "Built the engine and caught a bad rule link.", es: "Creamos el motor y hallamos un error." },
    body: {
      en: "First live test ran in 37 seconds for about one cent. Pulling real California law text caught a wrong deposit code number right away.",
      es: "La primera prueba tardó 37 segundos y costó cerca de un centavo. Al leer el texto real de California vimos un número de ley mal puesto.",
    },
  },
  {
    date: { en: "November 30, 2026 · Afternoon", es: "30 de noviembre de 2026 · Tarde" },
    heading: { en: "Cut the clutter on phones and wrote plain rules.", es: "Quitamos ruido en teléfonos y aclaramos reglas." },
    body: {
      en: "Home dropped to three screens with a real US map. We wrote plain sixth-grade versions of our draft state rules and checked that no number changed.",
      es: "El inicio quedó en tres pantallas con el mapa real. Escribimos versiones claras de las reglas iniciales y revisamos que no cambiara ningún número.",
    },
  },
  {
    date: { en: "December 1, 2026 · Early morning", es: "1 de diciembre de 2026 · Madrugada" },
    heading: { en: "Three blind audits and a cleaner voice.", es: "Tres revisiones ciegas y una voz más clara." },
    body: {
      en: "Three outside reviews checked every screen and line of text. We cut extra words, used one name for each thing, and removed tool names from user pages.",
      es: "Tres revisiones externas leyeron cada pantalla y texto. Cortamos palabras extra, usamos un solo nombre por cosa y quitamos nombres técnicos.",
    },
  },
  {
    date: { en: "December 1, 2026 · Law check", es: "1 de diciembre de 2026 · Revisión legal" },
    heading: { en: "Checked rules word for word against state law.", es: "Comparamos reglas palabra por palabra." },
    body: {
      en: "A rule is marked Confirmed only when the exact words appear in the law text. About one in three checked rules did not match and went to review.",
      es: "Una regla se marca Confirmada solo cuando las palabras exactas salen en la ley. Cerca de una de cada tres no coincidió y pasó a revisión.",
    },
  },
] as const;

export default function BuildLog() {
  const { lang } = useLanguage();
  const t = useT(lang);
  const isEs = lang === "es";

  usePageMeta(t("meta_build_log_title"), t("meta_build_log_desc"), {
    path: "/build-log",
    lang,
    pageType: "home",
    breadcrumbs: [
      { name: "Check the Lease", path: "/" },
      { name: t("footer_build_log"), path: "/build-log" },
    ],
  });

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
                {isEs ? "Registro" : "Build log"}
              </div>
              <h1 id="buildlog-heading" className="ctl-display m-0 mb-4 text-[var(--on-dark)]">
                {isEs ? (
                  <>
                    Qué hicimos y qué <em className="italic text-[var(--sun)]">falló.</em>
                  </>
                ) : (
                  <>
                    What we built and what <em className="italic text-[var(--sun)]">broke.</em>
                  </>
                )}
              </h1>
              <p className="ctl-lead m-0 text-[var(--on-dark-2)]">
                {isEs
                  ? "Notas con fecha de Check the Lease 2.0, del 29 de noviembre al 1 de diciembre de 2026."
                  : "Dated notes from Check the Lease 2.0, November 29 to December 1, 2026."}
              </p>
            </div>
          </div>
        </section>

        <article className="ctl-container py-12 sm:py-16">
          <div className="mx-auto flex max-w-3xl flex-col gap-12">
            {/* Case-study table */}
            <section aria-labelledby="casestudy-heading">
              <h2 id="casestudy-heading" className="ctl-h2 m-0 mb-4 text-[var(--ink)]">
                {isEs ? "Lo que aprendimos" : "What we found and fixed"}
              </h2>
              <Card padding="sm" shadow="none" className="min-w-0 max-w-full overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b-2 border-[var(--ink)]">
                      <th className="ctl-label px-3 py-2.5 text-[var(--ink)]">
                        {isEs ? "Parte" : "Part"}
                      </th>
                      <th className="ctl-label px-3 py-2.5 text-[var(--ink)]">
                        {isEs ? "Qué falló" : "What broke"}
                      </th>
                      <th className="ctl-label px-3 py-2.5 text-[var(--ink)]">
                        {isEs ? "Qué hicimos" : "What we did"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-quiet)]">
                    {CASE_STUDY_ROWS.map((row) => (
                      <tr key={row.area.en}>
                        <td className="ctl-small px-3 py-3 font-semibold text-[var(--ink)]">
                          {row.area[lang]}
                        </td>
                        <td className="ctl-small px-3 py-3 text-[var(--ink-2)]">
                          {row.found[lang]}
                        </td>
                        <td className="ctl-small px-3 py-3 text-[var(--ink)]">
                          {row.fix[lang]}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </section>

            {/* Dated entries */}
            <section aria-labelledby="timeline-heading">
              <h2 id="timeline-heading" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
                {isEs ? "Notas por fecha" : "Dated notes"}
              </h2>
              <ol className="m-0 flex list-none flex-col gap-6 p-0">
                {DATED_ENTRIES.map((entry) => (
                  <li
                    key={entry.date.en}
                    className="border-b border-[var(--border-quiet)] pb-6 last:border-b-0 last:pb-0"
                  >
                    <div className="ctl-label mb-1 text-[var(--action)]">{entry.date[lang]}</div>
                    <h3 className="ctl-h3 m-0 mb-2 italic text-[var(--ink)]">{entry.heading[lang]}</h3>
                    <p className="ctl-body m-0 text-[var(--ink-2)]">{entry.body[lang]}</p>
                  </li>
                ))}
              </ol>
            </section>

            <div className="flex flex-wrap gap-3 border-t border-[var(--border-quiet)] pt-6">
              <Button href="/how-its-built" variant="secondary">
                {isEs ? "Para desarrolladores" : "For developers"}
              </Button>
              <Button href="/check" variant="primary">
                {isEs ? "Revisar mi contrato" : "Check my lease"}
              </Button>
            </div>
          </div>
        </article>
      </main>

      <Footer />
    </div>
  );
}
