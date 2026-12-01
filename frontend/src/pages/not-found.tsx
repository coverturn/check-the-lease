import { SkipLink } from "@/components/SkipLink";
import { EmptyState, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";

export default function NotFound() {
  const { lang } = useLanguage();
  const t = useT(lang);

  usePageMeta(
    lang === "es" ? "Página no encontrada · Check the Lease" : "Page not found · Check the Lease",
    lang === "es"
      ? "No pudimos encontrar esa página en Check the Lease."
      : "We could not find that page on Check the Lease.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />
      <main id="main" className="ctl-container flex flex-1 items-center justify-center py-16">
        <EmptyState
          title={lang === "es" ? "Página no encontrada." : "Page not found."}
          body={
            lang === "es"
              ? "Vuelve al inicio o revisa un contrato."
              : "Go back home or start a lease check."
          }
          actionLabel={lang === "es" ? "Ir al inicio" : "Back home"}
          actionHref="/"
          secondaryLabel={t("nav_state_guides")}
          secondaryHref="/states"
        />
      </main>
      <Footer />
    </div>
  );
}
