import { describe, it, expect, afterEach, vi } from "vitest";
import { render } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { T } from "@/lib/translations";
import HomePage from "@/pages/home";
import CheckPage from "@/pages/check";
import StatesPage from "@/pages/states";
import StateDetailPage from "@/pages/state-detail";
import ResultsPage from "@/pages/results";
import HowItWorksPage from "@/pages/how-it-works";
import AboutPage from "@/pages/about";
import BuildLogPage from "@/pages/build-log";
import NotFoundPage from "@/pages/not-found";

vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-us-map">{children}</div>
  ),
  Geographies: () => null,
  Geography: () => null,
}));

const INTENTIONALLY_IDENTICAL_KEYS = new Set([
  "footer_col_legal",
  "footer_copyright",
]);

function extractPlaceholders(str: string): string[] {
  return [...str.matchAll(/\{[a-zA-Z0-9_]+\}/g)].map((m) => m[0]).sort();
}

/**
 * Extract rendered visible text excluding nodes explicitly tagged with the opposite
 * language (such as original English lease quotes or external US legal aid directory names)
 * and excluding the brand wordmark "Check the Lease".
 */
function extractLanguageScopedText(root: Element, excludeLang: "en" | "es"): string {
  const clone = root.cloneNode(true) as Element;
  clone.querySelectorAll(`script, style, svg, [lang="${excludeLang}"]`).forEach((el) => el.remove());
  return (clone.textContent ?? "")
    .replace(/Check the Lease/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function renderWithLang(lang: "en" | "es", ui: React.ReactElement) {
  window.localStorage.setItem("ctl-lang", lang);
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

const ENGLISH_ONLY_UI_PHRASES = [
  "Check my lease",
  "State rules",
  "Free legal help",
  "See the law",
  "Hide the law",
  "Things to check",
  "Key facts",
  "Questions to ask",
  "Show why",
  "Hide why",
  "Being checked",
  "Last checked",
  "We are still checking",
  "Step 1 of 3",
  "Step 2 of 3",
  "Step 3 of 3",
  "Pick your state",
  "Upload your lease",
  "High risk",
  "Medium risk",
  "Low risk",
  "Information, not legal advice",
  "Try again",
  "Dismiss",
  "Back home",
  "Page not found",
  "Sample report",
  "Save as PDF",
  "Report a mistake",
  "Show more",
  "Show less",
  "Not confirmed yet",
  "Skip to main content",
];

const SPANISH_ONLY_UI_PHRASES = [
  "Revisar mi contrato",
  "Reglas por estado",
  "Ayuda legal gratis",
  "Ver la ley",
  "Ocultar la ley",
  "Cosas por revisar",
  "Datos clave",
  "Preguntas para hacer",
  "Ver por qué",
  "Ocultar por qué",
  "En revisión",
  "Última revisión",
  "Todavía estamos revisando",
  "Paso 1 de 3",
  "Paso 2 de 3",
  "Paso 3 de 3",
  "Elige tu estado",
  "Sube tu contrato",
  "Riesgo alto",
  "Riesgo medio",
  "Riesgo bajo",
  "Información, no asesoría legal",
  "Intentar de nuevo",
  "Cerrar",
  "Ir al inicio",
  "Página no encontrada",
  "Reporte de ejemplo",
  "Guardar PDF",
  "Reportar error",
  "Ver más",
  "Ver menos",
  "Sin confirmar",
  "Ir al contenido",
];

describe("language parity (English and Spanish interface strings)", () => {
  afterEach(() => {
    window.localStorage.setItem("ctl-lang", "en");
  });

  it("ensures every string key in T has non-empty EN and ES values, matching placeholders, and no accidental untranslated copies", () => {
    const errors: string[] = [];

    for (const [key, entry] of Object.entries(T)) {
      if (typeof entry.en !== "string" || entry.en.trim().length === 0) {
        errors.push(`T.${key}.en is missing or empty`);
      }
      if (typeof entry.es !== "string" || entry.es.trim().length === 0) {
        errors.push(`T.${key}.es is missing or empty`);
      }
      if (
        !INTENTIONALLY_IDENTICAL_KEYS.has(key) &&
        entry.en.trim().toLowerCase() === entry.es.trim().toLowerCase()
      ) {
        errors.push(`T.${key} has identical EN and ES text: "${entry.en}"`);
      }
      const enVars = extractPlaceholders(entry.en);
      const esVars = extractPlaceholders(entry.es);
      if (JSON.stringify(enVars) !== JSON.stringify(esVars)) {
        errors.push(`T.${key} placeholder mismatch: EN=${enVars.join(",")} ES=${esVars.join(",")}`);
      }
    }

    expect(errors).toEqual([]);
  });

  it("renders zero leaked English UI text on Spanish pages and zero leaked Spanish UI text on English pages", () => {
    const routes: Array<{ name: string; url: string; ui: React.ReactElement }> = [
      { name: "Home", url: "/", ui: <HomePage /> },
      { name: "Check Step 1", url: "/check?step=1", ui: <CheckPage /> },
      { name: "Check Step 2", url: "/check?step=2&state=CA", ui: <CheckPage /> },
      { name: "Check Step 3", url: "/check?step=3&state=CA", ui: <CheckPage /> },
      { name: "Check Progress", url: "/check?step=progress&state=CA", ui: <CheckPage /> },
      { name: "States", url: "/states", ui: <StatesPage /> },
      { name: "State CA", url: "/states/ca", ui: <StateDetailPage /> },
      { name: "State TX", url: "/states/tx", ui: <StateDetailPage /> },
      { name: "State Not Found", url: "/states/zz", ui: <StateDetailPage /> },
      { name: "Results Demo", url: "/results/demo", ui: <ResultsPage id="demo" /> },
      { name: "Results Clean", url: "/results/demo?view=clean", ui: <ResultsPage id="demo" /> },
      { name: "Results Not Lease", url: "/results/demo?view=not-a-lease", ui: <ResultsPage id="demo" /> },
      { name: "Results Wrong State", url: "/results/demo?view=wrong-state", ui: <ResultsPage id="demo" /> },
      { name: "Results Unreadable", url: "/results/demo?view=unreadable", ui: <ResultsPage id="demo" /> },
      { name: "Results Error", url: "/results/demo?view=error", ui: <ResultsPage id="demo" /> },
      { name: "How it works", url: "/how-it-works", ui: <HowItWorksPage /> },
      { name: "About", url: "/about", ui: <AboutPage /> },
      { name: "Build log", url: "/build-log", ui: <BuildLogPage /> },
      { name: "Not found", url: "/nope", ui: <NotFoundPage /> },
    ];

    const leaks: string[] = [];

    for (const route of routes) {
      // Spanish page must contain zero leaked English UI phrases
      window.history.pushState({}, "", route.url);
      const esView = renderWithLang("es", route.ui);
      const esText = extractLanguageScopedText(esView.container, "en");
      for (const phrase of ENGLISH_ONLY_UI_PHRASES) {
        if (esText.toLowerCase().includes(phrase.toLowerCase())) {
          leaks.push(`ES ${route.name} leaked English phrase "${phrase}"`);
        }
      }
      esView.unmount();

      // English page must contain zero leaked Spanish UI phrases
      window.history.pushState({}, "", route.url);
      const enView = renderWithLang("en", route.ui);
      const enText = extractLanguageScopedText(enView.container, "es");
      for (const phrase of SPANISH_ONLY_UI_PHRASES) {
        if (enText.toLowerCase().includes(phrase.toLowerCase())) {
          leaks.push(`EN ${route.name} leaked Spanish phrase "${phrase}"`);
        }
      }
      enView.unmount();
    }

    expect(leaks).toEqual([]);
  });
});
