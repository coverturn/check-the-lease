import { useEffect } from "react";
import { SkipLink } from "@/components/SkipLink";
import { Button } from "@/components/ds/Button";
import { FlagCardBase } from "@/components/ds/FlagCardBase";
import { Footer } from "@/components/ds/Footer";
import { Nav } from "@/components/ds/Nav";
import {
  IconCalendar,
  IconCheck,
  IconClock,
  IconDocumentSmall,
  IconHelp,
  IconHouseSmall,
  IconKey,
  IconLock,
  IconMapPin,
  IconScale,
  IconShield,
  IconUpload,
  IconUser,
} from "@/components/icons/Icon";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import { track } from "@/lib/analytics";
import { FEATURE_FLAGS } from "@/lib/feature-flags";

export default function Home() {
  const { lang } = useLanguage();
  const t = useT(lang);
  const isEs = lang === "es";

  usePageMeta(t("meta_home_title"), t("meta_home_desc"), {
    path: "/",
    lang,
    pageType: "home",
    includeWebSite: true,
    includeOrganization: true,
  });

  useEffect(() => {
    track("landed", { page: "/", language: lang });
  }, [lang]);

  const heroHeadline = isEs
    ? "Tu contrato pide $9,600 de depósito. El límite normal es un mes de renta."
    : "Your lease asks for a $9,600 deposit. The usual limit is one month's rent.";
  const heroLawLine = isEs
    ? "En California, la mayoría de los depósitos tienen un tope de un mes de renta."
    : "California limits most security deposits to one month's rent.";

  const lockHeadline = isEs
    ? "Tu contrato dice que el dueño puede cambiar las cerraduras si te atrasas. La regla de California pide ir a la corte primero."
    : "Your lease says the landlord can change the locks if rent is late. California rules require a court order first.";
  const lockLawLine = isEs
    ? "Las reglas de California piden una orden de la corte antes de sacar a un inquilino. Esta parte se salta ese paso."
    : "California rules call for a court order before a renter is removed. This line skips that step.";
  const lockAction = isEs
    ? "Pregunta: \"¿Puede quitar la parte sobre cambiar las cerraduras?\""
    : "Ask: \"Can we remove the line about changing locks?\"";

  const topics = [
    {
      key: "deposit",
      label: t("home_topic_deposit"),
      desc: t("home_topic_deposit_desc"),
      icon: <IconLock size={44} />,
    },
    {
      key: "entry",
      label: t("home_topic_entry"),
      desc: t("home_topic_entry_desc"),
      icon: <IconKey size={44} />,
    },
    {
      key: "repairs",
      label: t("home_topic_repairs"),
      desc: t("home_topic_repairs_desc"),
      icon: <IconHouseSmall size={44} />,
    },
    {
      key: "fees",
      label: t("home_topic_late_fees"),
      desc: t("home_topic_late_fees_desc"),
      icon: <IconClock size={44} />,
    },
    {
      key: "ending",
      label: t("home_topic_ending"),
      desc: t("home_topic_ending_desc"),
      icon: <IconCalendar size={44} />,
    },
    {
      key: "eviction",
      label: t("home_topic_eviction"),
      desc: t("home_topic_eviction_desc"),
      icon: <IconDocumentSmall size={44} />,
    },
  ];

  const trustFacts = [
    { key: "privacy", text: t("home_trust_1"), icon: <IconShield size={36} /> },
    { key: "law", text: t("home_trust_2"), icon: <IconScale size={36} /> },
    { key: "advice", text: t("home_trust_3"), icon: <IconHelp size={36} /> },
  ];

  const steps = [
    { n: "1", title: t("home_step1_title"), icon: <IconMapPin size={32} /> },
    { n: "2", title: t("home_step2_signed_title"), icon: <IconCheck size={32} /> },
    { n: "3", title: t("home_step3_role_title"), icon: <IconUser size={32} /> },
    { n: "4", title: t("home_step2_title"), icon: <IconUpload size={32} /> },
  ];

  const faqs = [
    { q: t("home_faq_1_q"), a: t("home_faq_1_a") },
    { q: t("home_faq_2_q"), a: t("home_faq_2_a") },
    { q: t("home_faq_3_q"), a: t("home_faq_3_a") },
    { q: t("home_faq_4_q"), a: t("home_faq_4_a") },
    { q: t("home_faq_5_q"), a: t("home_faq_5_a") },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* (1) HERO (YELLOW): Real product example built from FlagCard with 6s CSS-only loop */}
        <section
          aria-labelledby="hero-heading"
          data-surface="light"
          data-band="sun"
          className="border-b-2 border-[var(--ink)] bg-[var(--sun)] py-12 text-[var(--ink)] sm:py-20"
        >
          <div className="ctl-container grid grid-cols-1 items-center gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:gap-12">
            <div className="flex flex-col items-start">
              <h1 id="hero-heading" className="ctl-display m-0 text-[var(--ink)]">
                {t("home_h1_line1")}
              </h1>

              <p className="ctl-lead m-0 mt-4 max-w-md text-[var(--ink)]">
                {t("home_lead")}
              </p>

              <div className="mt-7">
                <Button
                  href="/check"
                  variant="primary"
                  size="lg"
                  className="px-9 py-4 text-[length:var(--text-lead)]"
                >
                  {t("home_cta")}
                </Button>
              </div>

              <p className="ctl-small m-0 mt-4 font-medium text-[var(--ink)]">
                {t("home_quiet")}
              </p>
            </div>

            {/* Product-in-action preview (always visible from first paint; 6s CSS loop, static on reduced motion) */}
            <div
              data-testid="home-hero-example"
              aria-label={t("home_example_label")}
              className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-white p-5 text-[var(--ink)] shadow-[var(--shadow-card)] sm:p-6"
            >
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-quiet)] pb-2.5">
                <span className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--ink)] bg-[var(--paper-2)] px-2 py-0.5 font-mono text-[length:var(--text-label)] font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--ink)]">
                  {t("home_example_label")}
                </span>
                <span className="font-mono text-[length:var(--text-label)] text-[var(--ink-2)]">
                  {isEs ? "Sección 3" : "Section 3"}
                </span>
              </div>

              <p lang="en" className="m-0 font-serif text-[length:var(--text-body)] italic text-[var(--ink)]">
                “Tenant pays{" "}
                <mark className="ctl-hero-demo-highlight px-0.5 py-0.5 text-[var(--ink)]">
                  $9,600 (three months&apos; rent)
                </mark>{" "}
                as a deposit.”
              </p>

              <div className="mt-4 border-t border-[var(--border-quiet)] pt-3">
                <div className="ctl-hero-demo-finding -mx-2 px-2 py-2">
                  <FlagCardBase
                    cardStyle="hero"
                    severity="high"
                    headingLevel="h2"
                    title={heroHeadline}
                    quote="Tenant pays $9,600 (three months' rent) as a deposit."
                    quoteLang={isEs ? "en" : undefined}
                    matchedPhrase="$9,600 (three months' rent)"
                    location={isEs ? "Sección 3" : "Section 3"}
                    shortRuleText={heroLawLine}
                    citationSlot={
                      <a
                        href="/states/ca"
                        className="inline-flex min-h-[44px] items-center font-sans text-[length:var(--text-small)] font-semibold text-[var(--action)] underline underline-offset-4"
                      >
                        {t("citation_read_law_prefix")} Cal. Civ. Code § 1950.5
                      </a>
                    }
                    stateCode="CA"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* (2) WHAT YOU GET (CREAM): Calm no-box editorial sample finding matching the report page */}
        <section
          aria-labelledby="what-you-get-heading"
          data-surface="light"
          data-band="paper"
          className="border-b-2 border-[var(--ink)] bg-[var(--paper)] py-14 sm:py-20"
        >
          <div className="mx-auto w-full max-w-[760px] px-4 sm:px-6">
            <h2 id="what-you-get-heading" className="ctl-h2 m-0 mb-8 text-[var(--ink)]">
              {t("home_what_you_get_heading")}
            </h2>

            <div
              data-testid="home-sample-finding"
              className="border-y border-[var(--ink)] py-7"
            >
              <FlagCardBase
                severity="high"
                exampleLabel={t("home_sample_tag")}
                title={lockHeadline}
                quote="If rent is 5 days late, Landlord may change the locks without going to court."
                quoteLang={isEs ? "en" : undefined}
                matchedPhrase="change the locks without going to court"
                location={isEs ? "Sección 5" : "Section 5"}
                shortRuleText={lockLawLine}
                citationSlot={
                  <a
                    href="/states/ca"
                    className="inline-flex min-h-[44px] items-center font-sans text-[length:var(--text-small)] font-semibold text-[var(--action)] underline underline-offset-4"
                  >
                    {t("citation_read_law_prefix")} Cal. Civ. Code § 789.3
                  </a>
                }
                whatYouCanDo={lockAction}
                stateCode="CA"
                showLegalHelpLink={true}
              />
            </div>

            <div className="mt-8">
              <Button href="/results/demo" variant="secondary" size="lg">
                {t("home_sample_link")}
              </Button>
            </div>

            {/* Flagged-off slot for a future walkthrough video (renders nothing when OFF) */}
            {FEATURE_FLAGS.homeSampleVideo ? (
              <div data-testid="home-sample-video-slot" className="mt-8" />
            ) : null}
          </div>
        </section>

        {/* (3) WHAT WE CHECK (FOREST GREEN): Six large tiles with brand icons and one plain line each */}
        <section
          aria-labelledby="what-we-check-heading"
          data-surface="dark"
          data-band="forest"
          className="border-b-2 border-[var(--ink)] bg-[var(--forest)] py-14 text-[var(--on-dark)] sm:py-20"
        >
          <div className="ctl-container max-w-5xl">
            <h2 id="what-we-check-heading" className="ctl-h2 m-0 mb-8 text-[var(--on-dark)]">
              {t("home_what_we_check_heading")}
            </h2>

            <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3 sm:gap-5">
              {topics.map((topic) => (
                <li
                  key={topic.key}
                  data-surface="light"
                  className="flex flex-col items-start gap-3 rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-5 text-[var(--ink)] shadow-[var(--shadow-card)] sm:p-6"
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)]">
                    {topic.icon}
                  </div>
                  <div>
                    <h3 className="ctl-h3 m-0 text-[var(--ink)]">{topic.label}</h3>
                    <p className="ctl-small m-0 mt-1.5 text-[var(--ink-2)]">{topic.desc}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* (4) WHO IT IS FOR (CREAM): Two big coloured cards (Renting in navy, Landlord in burgundy) */}
        <section
          aria-labelledby="who-heading"
          data-surface="light"
          data-band="paper"
          className="border-b-2 border-[var(--ink)] bg-[var(--paper)] py-14 sm:py-20"
        >
          <div className="ctl-container max-w-5xl">
            <h2 id="who-heading" className="ctl-h2 m-0 text-[var(--ink)]">
              {t("home_who_heading")}
            </h2>
            <p className="ctl-lead m-0 mt-2 mb-8 text-[var(--ink-2)]">
              {t("home_who_line")}
            </p>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div
                data-surface="dark"
                data-testid="home-who-renter-card"
                className="flex flex-col justify-between gap-6 rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--navy)] p-6 text-[var(--on-dark)] shadow-[var(--shadow-card)] sm:p-8"
              >
                <div>
                  <h3 className="ctl-h2 m-0 mb-3 text-[var(--on-dark)]">
                    {t("home_who_renter_title")}
                  </h3>
                  <p className="ctl-body m-0 text-[var(--on-dark-2)]">
                    {t("home_who_renter_body")}
                  </p>
                </div>
                <div>
                  <Button
                    href="/check?role=renter"
                    variant="onDark"
                    size="lg"
                    className="bg-[var(--sun)] text-[var(--ink)] hover:bg-[var(--paper)]"
                  >
                    {t("home_who_renter_cta")}
                  </Button>
                </div>
              </div>

              <div
                data-surface="light"
                data-testid="home-who-landlord-card"
                className="flex flex-col justify-between gap-6 rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-6 text-[var(--ink)] shadow-[var(--shadow-card)] sm:p-8"
              >
                <div>
                  <h3 className="ctl-h2 m-0 mb-3 text-[var(--ink)]">
                    {t("home_who_landlord_title")}
                  </h3>
                  <p className="ctl-body m-0 text-[var(--ink-2)]">
                    {t("home_who_landlord_body")}
                  </p>
                </div>
                <div>
                  <Button href="/check?role=landlord" variant="primary" size="lg">
                    {t("home_who_landlord_cta")}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* (5) WHY TRUST IT (NAVY): Three short factual statements, each with a brand icon */}
        <section
          aria-labelledby="trust-heading"
          data-surface="dark"
          data-band="navy"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-14 text-[var(--on-dark)] sm:py-20"
        >
          <div className="ctl-container max-w-5xl">
            <h2 id="trust-heading" className="ctl-h2 m-0 mb-8 text-[var(--on-dark)]">
              {t("home_trust_heading")}
            </h2>
            <ul className="m-0 grid list-none grid-cols-1 gap-5 p-0 sm:grid-cols-3 sm:gap-6">
              {trustFacts.map((fact) => (
                <li
                  key={fact.key}
                  className="flex flex-col items-start gap-4 rounded-[var(--radius-md)] border-2 border-[var(--on-dark-border)] bg-[var(--on-dark-surface)] p-5 sm:p-6"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper)]">
                    {fact.icon}
                  </div>
                  <span className="font-display text-[length:var(--text-h3)] leading-snug text-[var(--on-dark)]">
                    {fact.text}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* (6) HOW IT WORKS (YELLOW): Four numbered steps matching the 4-step /check flow */}
        <section
          aria-labelledby="how-heading"
          data-surface="light"
          data-band="sun"
          className="border-b-2 border-[var(--ink)] bg-[var(--sun)] py-14 text-[var(--ink)] sm:py-20"
        >
          <div className="ctl-container max-w-5xl">
            <h2 id="how-heading" className="ctl-h2 m-0 mb-8 text-[var(--ink)]">
              {t("home_how_heading")}
            </h2>
            <ol className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4 sm:gap-5">
              {steps.map((step) => (
                <li
                  key={step.n}
                  className="flex items-center gap-3.5 rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-4 shadow-[var(--shadow-card)] sm:p-5"
                >
                  <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)]">
                    {step.icon}
                    <span className="absolute -top-2.5 -left-2.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-[var(--ink)] bg-[var(--navy)] font-mono text-[length:var(--text-label)] font-bold text-[var(--paper)]">
                      {step.n}
                    </span>
                  </div>
                  <span className="font-display text-[length:var(--text-lead)] font-medium leading-snug text-[var(--ink)]">
                    {step.title}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* (7) FIND YOUR STATE (CREAM): Single link to /states (no map on Home) */}
        <section
          id="state-coverage"
          aria-labelledby="map-heading"
          data-surface="light"
          data-band="paper"
          className="border-b-2 border-[var(--ink)] bg-[var(--paper)] py-12 sm:py-16"
        >
          <div className="ctl-container flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center max-w-4xl">
            <h2 id="map-heading" className="ctl-h2 m-0 text-[var(--ink)]">
              {t("home_map_heading")}
            </h2>
            <Button href="/states" variant="secondary" size="lg">
              {t("home_map_heading")}
            </Button>
          </div>
        </section>

        {/* (8) COMMON QUESTIONS (BEIGE): Five crisp Q&As */}
        <section
          id="after-map"
          aria-labelledby="faq-heading"
          data-surface="light"
          data-band="paper-2"
          className="border-b-2 border-[var(--ink)] bg-[var(--paper-2)] py-14 sm:py-20"
        >
          <div className="ctl-container max-w-3xl">
            <h2 id="faq-heading" className="ctl-h2 m-0 mb-8 text-[var(--ink)]">
              {t("home_faq_heading")}
            </h2>
            <dl className="m-0 divide-y divide-[var(--border-quiet)] rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-white px-5 shadow-[var(--shadow-card)] sm:px-7">
              {faqs.map((item) => (
                <div key={item.q} className="py-5">
                  <dt className="ctl-h3 m-0 text-[var(--ink)]">{item.q}</dt>
                  <dd className="ctl-body m-0 mt-2 text-[var(--ink-2)]">{item.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* (9) CLOSING BAND (FOREST GREEN): White heading + main hard-shadow button */}
        <section
          aria-labelledby="closing-heading"
          data-surface="dark"
          data-band="forest"
          className="bg-[var(--forest)] py-14 text-center text-[var(--on-dark)] sm:py-20"
        >
          <div className="ctl-container max-w-xl">
            <h2 id="closing-heading" className="ctl-h2 m-0 mb-7 text-[var(--on-dark)]">
              {t("home_closing_heading")}
            </h2>
            <Button
              href="/check"
              variant="onDark"
              size="lg"
              className="bg-[var(--sun)] px-9 py-4 text-[length:var(--text-lead)] text-[var(--ink)] hover:bg-[var(--paper)]"
            >
              {t("home_cta")}
            </Button>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
