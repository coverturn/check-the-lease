import { useEffect, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import {
  getConsentStatus,
  setConsentStatus,
  subscribeConsent,
  type ConsentStatus,
} from "@/lib/analytics";

export const CONSENT_REOPEN_EVENT = "ctl-reopen-consent";

export function reopenConsentBanner(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CONSENT_REOPEN_EVENT));
  }
}

export function ConsentBanner() {
  const { lang } = useLanguage();
  const t = useT(lang);
  const [status, setStatus] = useState<ConsentStatus>(() => getConsentStatus());
  const [forcedOpen, setForcedOpen] = useState(false);

  useEffect(() => subscribeConsent(setStatus), []);

  useEffect(() => {
    const onReopen = () => setForcedOpen(true);
    window.addEventListener(CONSENT_REOPEN_EVENT, onReopen);
    return () => window.removeEventListener(CONSENT_REOPEN_EVENT, onReopen);
  }, []);

  if (status !== "unset" && !forcedOpen) {
    return null;
  }

  const choose = (next: "accepted" | "rejected") => {
    setConsentStatus(next);
    setForcedOpen(false);
  };

  return (
    <aside
      role="region"
      aria-label={t("consent_title")}
      data-testid="consent-banner"
      className="fixed inset-x-0 bottom-0 z-50 max-h-[80px] border-t-2 border-[var(--ink)] bg-[var(--paper)] shadow-none sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-h-none sm:w-80 sm:rounded-[var(--radius-md)] sm:border-2 sm:border-[var(--ink)] ctl-no-print"
    >
      <div className="flex flex-row items-center justify-between gap-2 px-3 py-2 sm:flex-col sm:items-stretch sm:gap-3 sm:p-4">
        <p className="m-0 min-w-0 font-sans text-[13px] font-medium leading-tight text-[var(--ink)] sm:hidden">
          {t("consent_mobile_body")}
        </p>

        <div className="hidden sm:block">
          <div className="ctl-label mb-1 text-[var(--ink)]">{t("consent_title")}</div>
          <p className="ctl-small m-0 text-[var(--ink-2)]">{t("consent_body")}</p>
        </div>

        {/* Equal visual weight for Accept and Reject, flat without hard shadow */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => choose("rejected")}
            className="min-h-[44px] whitespace-nowrap rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--paper)] px-3 py-1.5 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] hover:bg-[var(--paper-2)] cursor-pointer sm:flex-1"
          >
            {t("consent_reject")}
          </button>
          <button
            type="button"
            onClick={() => choose("accepted")}
            className="min-h-[44px] whitespace-nowrap rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--paper)] px-3 py-1.5 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] hover:bg-[var(--paper-2)] cursor-pointer sm:flex-1"
          >
            {t("consent_accept")}
          </button>
        </div>
      </div>
    </aside>
  );
}
