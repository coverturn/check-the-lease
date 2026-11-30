import { useEffect, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import {
  getConsentStatus,
  setConsentStatus,
  subscribeConsent,
  type ConsentStatus,
} from "@/lib/analytics";
import { Button } from "./Button";

export function ConsentBanner() {
  const { lang } = useLanguage();
  const t = useT(lang);
  const [status, setStatus] = useState<ConsentStatus>(() => getConsentStatus());

  useEffect(() => subscribeConsent(setStatus), []);

  if (status !== "unset") {
    return null;
  }

  return (
    <aside
      role="region"
      aria-label={t("consent_title")}
      className="fixed inset-x-0 bottom-0 z-50 border-t-2 border-[var(--ink)] bg-[var(--paper)] shadow-[var(--shadow-card)] ctl-no-print"
    >
      <div className="ctl-container flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl">
          <div className="ctl-label mb-1 text-[var(--ink)]">{t("consent_title")}</div>
          <p className="ctl-small m-0 text-[var(--ink-2)]">{t("consent_body")}</p>
        </div>

        {/* Equal visual weight for Accept and Reject */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Button
            variant="secondary"
            size="md"
            onClick={() => setConsentStatus("rejected")}
            className="flex-1 sm:flex-initial"
          >
            {t("consent_reject")}
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => setConsentStatus("accepted")}
            className="flex-1 sm:flex-initial"
          >
            {t("consent_accept")}
          </Button>
        </div>
      </div>
    </aside>
  );
}
