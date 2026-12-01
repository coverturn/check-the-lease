import { Link } from "wouter";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { Wordmark } from "./Nav";
import { Notice } from "./Notice";
import { reopenConsentBanner } from "./ConsentBanner";

const SWATCH_CLASSES = [
  "bg-[var(--burgundy)]",
  "bg-[var(--clay)]",
  "bg-[var(--sun)]",
  "bg-[var(--sage)]",
  "bg-[var(--navy)]",
  "bg-[var(--plum)]",
];

export function Footer() {
  const { lang } = useLanguage();
  const t = useT(lang);

  const links = [
    { label: t("footer_check_lease"), href: "/check" },
    { label: t("footer_state_guides"), href: "/states" },
    { label: t("footer_sample_report"), href: "/results/demo" },
    { label: t("footer_how_it_works"), href: "/how-it-works" },
    { label: t("footer_about"), href: "/about" },
    { label: t("footer_privacy"), href: "/privacy" },
    { label: t("footer_terms"), href: "/terms" },
  ];

  return (
    <footer
      data-surface="dark"
      className="bg-[var(--navy)] text-[var(--on-dark)] ctl-no-print"
    >
      {/* Signature 6-colour brand stripe */}
      <div className="flex h-1.5" aria-hidden="true">
        {SWATCH_CLASSES.map((bg) => (
          <div key={bg} className={`flex-1 ${bg}`} />
        ))}
      </div>

      <div className="ctl-container py-8 sm:py-12">
        <div className="mb-5 flex flex-col gap-3 border-b border-[var(--on-dark-border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2.5">
              <Wordmark size="sm" />
            </div>
            <p className="ctl-small m-0 max-w-xl text-[var(--on-dark-2)]">
              {t("footer_tagline")}
            </p>
          </div>
        </div>

        {/* One short row of links + Usage counts choice reopener */}
        <ul className="m-0 mb-5 flex list-none flex-wrap gap-x-5 gap-y-0.5 p-0">
          {links.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="inline-flex min-h-[44px] items-center font-sans text-[length:var(--text-small)] text-[var(--on-dark-2)] no-underline hover:text-[var(--on-dark)] hover:underline underline-offset-4"
              >
                {item.label}
              </Link>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={reopenConsentBanner}
              className="inline-flex min-h-[44px] cursor-pointer items-center border-0 bg-transparent p-0 font-sans text-[length:var(--text-small)] text-[var(--on-dark-2)] hover:text-[var(--on-dark)] hover:underline underline-offset-4"
            >
              {t("footer_usage_counts")}
            </button>
          </li>
        </ul>

        <Notice compact onDark className="mb-4" />

        <p className="ctl-label m-0 text-[var(--on-dark-muted)]">{t("footer_copyright")}</p>
      </div>
    </footer>
  );
}
