import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import { track } from "@/lib/analytics";

export type Lang = "en" | "es";

interface LanguageContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "en",
  setLang: () => {},
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      const param = new URLSearchParams(window.location.search).get("lang");
      if (param === "es" || param === "en") return param;
      const stored = localStorage.getItem("ctl-lang");
      if (stored === "es" || stored === "en") return stored;
    } catch { /* ignore */ }
    return "en";
  });

  const setLang = (next: Lang) => {
    const prev = lang;
    setLangState(next);
    try { localStorage.setItem("ctl-lang", next); } catch { /* ignore */ }
    document.documentElement.lang = next === "es" ? "es" : "en";
    if (next !== prev) {
      track("language_switched", { language: next, from_language: prev });
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang === "es" ? "es" : "en";
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
