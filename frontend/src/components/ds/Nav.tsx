import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { Button } from "./Button";
import { cn } from "@/lib/utils";

export function Wordmark({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const sizeClasses = {
    sm: "px-2.5 py-1 text-[14px]",
    md: "px-3.5 py-1.5 text-[18px]",
    lg: "px-4 py-2 text-[22px]",
  }[size];

  return (
    <span
      className={cn(
        "inline-block shrink-0 -rotate-1 border-2 border-[var(--ink)] bg-[var(--sun)] font-display font-semibold tracking-[-0.02em] text-[var(--ink)] shadow-[var(--shadow-control)]",
        sizeClasses,
      )}
    >
      Check the <em className="italic">Lease</em>
    </span>
  );
}

export interface NavProps {
  hideOnScrollDown?: boolean;
  onHiddenChange?: (hidden: boolean) => void;
}

export function Nav({ hideOnScrollDown = false, onHiddenChange }: NavProps = {}) {
  const [loc] = useLocation();
  const { lang, setLang } = useLanguage();
  const t = useT(lang);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const lastYRef = useRef(0);

  const isStatesActive = loc === "/states" || loc.startsWith("/states/");

  const toggleLang = () => {
    setLang(lang === "en" ? "es" : "en");
  };

  // Escape closes the phone menu
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  // Optional hide-on-scroll-down for dense reading pages like the report
  useEffect(() => {
    if (!hideOnScrollDown) {
      setHidden(false);
      onHiddenChange?.(false);
      return;
    }
    const onScroll = () => {
      const y = window.scrollY;
      const shouldHide = !menuOpen && y > 88 && y > lastYRef.current + 6;
      const shouldShow = y <= 64 || y < lastYRef.current - 6;
      if (shouldHide) {
        setHidden(true);
        onHiddenChange?.(true);
      } else if (shouldShow) {
        setHidden(false);
        onHiddenChange?.(false);
      }
      lastYRef.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [hideOnScrollDown, menuOpen, onHiddenChange]);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b-2 border-[var(--ink)] bg-[var(--paper)] transition-transform duration-200 motion-reduce:transition-none ctl-no-print",
        hidden && "-translate-y-full",
      )}
    >
      <nav
        aria-label={lang === "es" ? "Navegación principal" : "Main navigation"}
        className="ctl-container flex h-[var(--nav-height)] items-center justify-between gap-4"
      >
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center no-underline"
          aria-label="Check the Lease"
        >
          <Wordmark size="md" />
        </Link>

        {/* Desktop items: State guides, language toggle, Check my lease (secondary pill so page hero owns the single filled primary CTA) */}
        <div className="hidden items-center gap-4 md:flex">
          <Link
            href="/states"
            aria-current={isStatesActive ? "page" : undefined}
            className={cn(
              "inline-flex min-h-[44px] items-center px-3 font-sans text-[length:var(--text-small)] font-semibold no-underline transition-colors duration-150",
              isStatesActive
                ? "text-[var(--ink)] underline decoration-2 underline-offset-8 decoration-[var(--action)]"
                : "text-[var(--ink-2)] hover:text-[var(--ink)]",
            )}
          >
            {t("nav_state_guides")}
          </Link>

          <button
            type="button"
            onClick={toggleLang}
            aria-label={lang === "en" ? "ES · Switch language to Spanish" : "EN · Cambiar idioma a inglés"}
            className="min-h-[44px] rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-3 font-mono text-[length:var(--text-label)] font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--ink)] hover:bg-[var(--paper)] cursor-pointer"
          >
            {lang === "en" ? "ES" : "EN"}
          </button>

          <Button href="/check" variant="secondary" size="md">
            {t("nav_check_lease")}
          </Button>
        </div>

        {/* Mobile controls */}
        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={toggleLang}
            aria-label={lang === "en" ? "ES · Switch language to Spanish" : "EN · Cambiar idioma a inglés"}
            className="min-h-[44px] min-w-[44px] rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-2.5 font-mono text-[length:var(--text-label)] font-semibold uppercase text-[var(--ink)] cursor-pointer"
          >
            {lang === "en" ? "ES" : "EN"}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={menuOpen ? t("nav_close_menu") : t("nav_open_menu")}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper)] text-[var(--ink)] cursor-pointer"
          >
            {menuOpen ? (
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M4 4L16 16M16 4L4 16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M3 5H17M3 10H17M3 15H17" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            )}
          </button>
        </div>
      </nav>

      {menuOpen && (
        <div
          id="mobile-nav-drawer"
          className="border-t-2 border-[var(--ink)] bg-[var(--paper)] px-4 py-5 md:hidden"
        >
          <div className="flex flex-col gap-3">
            <Link
              href="/states"
              onClick={() => setMenuOpen(false)}
              aria-current={isStatesActive ? "page" : undefined}
              className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-4 font-sans text-[length:var(--text-body)] font-semibold text-[var(--ink)] no-underline"
            >
              {t("nav_state_guides")}
            </Link>

            <Link
              href="/how-it-works"
              onClick={() => setMenuOpen(false)}
              aria-current={loc === "/how-it-works" ? "page" : undefined}
              className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-4 font-sans text-[length:var(--text-body)] font-semibold text-[var(--ink)] no-underline"
            >
              {t("footer_how_it_works")}
            </Link>

            <Link
              href="/results/demo"
              onClick={() => setMenuOpen(false)}
              aria-current={loc === "/results/demo" ? "page" : undefined}
              className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-4 font-sans text-[length:var(--text-body)] font-semibold text-[var(--ink)] no-underline"
            >
              {t("footer_sample_report")}
            </Link>

            <Button
              href="/check"
              variant="secondary"
              size="lg"
              onClick={() => setMenuOpen(false)}
              className="w-full"
            >
              {t("nav_check_lease")}
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}
