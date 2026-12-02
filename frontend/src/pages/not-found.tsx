import { SkipLink } from "@/components/SkipLink";
import { EmptyState, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";

export default function NotFound() {
  const { lang } = useLanguage();
  const t = useT(lang);

  usePageMeta(t("meta_not_found_title"), t("meta_not_found_desc"), {
    lang,
    pageType: "home",
  });

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />
      <main id="main" className="ctl-container flex flex-1 items-center justify-center py-16">
        <EmptyState
          headingLevel={1}
          title={t("not_found_title")}
          body={t("not_found_body")}
          actionLabel={t("not_found_back_home")}
          actionHref="/"
          secondaryLabel={t("nav_state_guides")}
          secondaryHref="/states"
        />
      </main>
      <Footer />
    </div>
  );
}
