import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";

export function SkipLink() {
  const { lang } = useLanguage();
  const t = useT(lang);

  return (
    <a href="#main" className="ctl-skip-link">
      {t("nav_skip")}
    </a>
  );
}
