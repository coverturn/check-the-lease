import { Link } from "wouter";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { Wordmark } from "./Nav";
import { Notice } from "./Notice";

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

  const colProduct = [
    { label: t("footer_check_lease"), href: "/check" },
    { label: t("footer_state_guides"), href: "/states" },
    { label: t("footer_sample_report"), href: "/results/demo" },
  ];

  const colProject = [
    { label: t("footer_how_it_works"), href: "/how-it-works" },
    { label: t("footer_how_its_built"), href: "/how-its-built" },
    { label: t("footer_build_log"), href: "/build-log" },
  ];

  const colLegal = [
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

      <div className="ctl-container py-12 sm:py-16">
        <div className="mb-10 flex flex-col gap-4 border-b border-[var(--on-dark-border)] pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-4">
              <Wordmark size="sm" />
            </div>
            <p className="ctl-small m-0 max-w-xl text-[var(--on-dark-2)]">
              {t("footer_tagline")}
            </p>
          </div>
        </div>

        {/* Three short columns */}
        <div className="mb-10 grid grid-cols-1 gap-8 sm:grid-cols-3">
          {[
            { heading: t("footer_col_product"), links: colProduct, dot: "bg-[var(--sage)]" },
            { heading: t("footer_col_project"), links: colProject, dot: "bg-[var(--clay)]" },
            { heading: t("footer_col_legal"), links: colLegal, dot: "bg-[var(--sun)]" },
          ].map(({ heading, links, dot }) => (
            <div key={heading}>
              <h2 className="ctl-label m-0 mb-3 text-[var(--on-dark-muted)]">{heading}</h2>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {links.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="inline-flex min-h-[44px] items-center gap-2.5 font-sans text-[length:var(--text-small)] text-[var(--on-dark-2)] no-underline hover:text-[var(--on-dark)] hover:underline underline-offset-4"
                    >
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <Notice compact onDark className="mb-8" />

        <p className="ctl-label m-0 text-[var(--on-dark-muted)]">{t("footer_copyright")}</p>
      </div>
    </footer>
  );
}
