import { SkipLink } from "@/components/SkipLink";
import { EmptyState, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

export default function NotFound() {
  const { lang } = useLanguage();

  usePageMeta(
    lang === "es" ? "Página no encontrada · Check the Lease" : "Page not found · Check the Lease",
    "We could not find that page on Check the Lease.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />
      <main id="main" className="ctl-container flex flex-1 items-center justify-center py-16">
        <EmptyState
          title={lang === "es" ? "Página no encontrada" : "Page not found"}
          body={
            lang === "es"
              ? "No encontramos esa dirección. Vuelve al inicio para revisar un contrato o explorar las guías estatales."
              : "We could not find that address. Head back home to check a lease or browse state guides."
          }
          actionLabel={lang === "es" ? "Ir al inicio" : "Back home"}
          actionHref="/"
          secondaryLabel={lang === "es" ? "Guías estatales" : "State guides"}
          secondaryHref="/states"
        />
      </main>
      <Footer />
    </div>
  );
}
