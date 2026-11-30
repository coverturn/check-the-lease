import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { T } from "@/lib/translations";
import { getAllStates } from "@/lib/states";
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

const FRONTEND_ROOT = path.resolve(__dirname, "../../..");

/** Standard English syllable estimator for Flesch-Kincaid Grade Level. */
export function countSyllables(rawWord: string): number {
  const word = rawWord.toLowerCase().replace(/[^a-z]/g, "");
  if (!word) return 0;
  if (word.length <= 3) return 1;

  const trimmed = word
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "")
    .replace(/^y/, "");
  const vowelGroups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, vowelGroups ? vowelGroups.length : 1);
}

/**
 * Compute Flesch-Kincaid Grade Level on visible prose extracted from a rendered page.
 * Each block element (heading, paragraph, list item, button, link) is treated as at
 * least one sentence unit when it ends without punctuation, matching how UI text is read.
 */
export function extractReadableText(root: Element): string {
  const clone = root.cloneNode(true) as Element;
  // Remove hidden/technical elements, citations (legal references like "Cal. Civ. Code § 1950.5"),
  // and raw state-name lists that are proper nouns rather than prose.
  clone.querySelectorAll("script, style, svg, [aria-hidden='true']").forEach((el) => el.remove());

  const blocks: string[] = [];
  const blockSelector = "h1, h2, h3, h4, p, li, label, button, a, dd, dt, blockquote";
  const nodes = clone.querySelectorAll(blockSelector);

  nodes.forEach((node) => {
    // Only take leaf-ish blocks so parent containers don't double-count children
    if (node.querySelector(blockSelector)) return;
    const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!text) return;
    // Skip pure numbers, state codes (2 uppercase letters), or legal code citations
    if (/^[0-9%$.,+\- ]+$/.test(text)) return;
    if (/^[A-Z]{2}$/.test(text)) return;
    if (/§|U\.S\.C\.|Civ\. Code|Rev\. Stat/i.test(text)) return;
    const ended = /[.!?]$/.test(text) ? text : `${text}.`;
    blocks.push(ended);
  });

  return blocks.join(" ");
}

export function fleschKincaidGrade(text: string): {
  grade: number;
  words: number;
  sentences: number;
  syllables: number;
} {
  const sentences = text
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => /[A-Za-z]/.test(s));
  const wordMatches = text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) ?? [];

  if (sentences.length === 0 || wordMatches.length === 0) {
    return { grade: 0, words: 0, sentences: 0, syllables: 0 };
  }

  const totalSyllables = wordMatches.reduce((sum, w) => sum + countSyllables(w), 0);
  const wordsPerSentence = wordMatches.length / sentences.length;
  const syllablesPerWord = totalSyllables / wordMatches.length;
  const grade = 0.39 * wordsPerSentence + 11.8 * syllablesPerWord - 15.59;

  return {
    grade: Math.round(grade * 100) / 100,
    words: wordMatches.length,
    sentences: sentences.length,
    syllables: totalSyllables,
  };
}

function measureRoute(url: string, ui: React.ReactElement, excludeSelector?: string) {
  window.history.pushState({}, "", url);
  const { container, unmount } = render(<LanguageProvider>{ui}</LanguageProvider>);
  const main = container.querySelector("main")!;
  if (excludeSelector) {
    main.querySelectorAll(excludeSelector).forEach((el) => el.remove());
  }
  const text = extractReadableText(main);
  const metrics = fleschKincaidGrade(text);
  unmount();
  return { text, ...metrics };
}

const BANNED_WORDS = [
  "statute",
  "statutes",
  "jurisdiction",
  "jurisdictions",
  "citation",
  "citations",
  "pipeline",
  "deterministic",
  "fixture",
  "fixtures",
  "escalate",
  "escalated",
  "escalation",
];

describe("reading level & plain-language rules (Rule 3 from day-5c-restructure)", () => {
  it("scores Flesch-Kincaid Grade 6.0 or lower on every user-facing English page", () => {
    const pages: Array<{ name: string; url: string; ui: React.ReactElement; exclude?: string }> = [
      { name: "Home (/)", url: "/", ui: <HomePage /> },
      { name: "Check Step 1 (/check?step=1)", url: "/check?step=1", ui: <CheckPage />, exclude: "ul" },
      { name: "Check Step 2 (/check?step=2&state=CA)", url: "/check?step=2&state=CA", ui: <CheckPage /> },
      { name: "Check Step 3 (/check?step=3&state=CA)", url: "/check?step=3&state=CA", ui: <CheckPage /> },
      { name: "Check Progress (/check?step=progress&state=CA)", url: "/check?step=progress&state=CA", ui: <CheckPage /> },
      // On /states and /states/ca we exclude the 56 state proper-noun directory & raw worker data summaries
      { name: "States (/states)", url: "/states", ui: <StatesPage />, exclude: "[data-testid='states-grid'], ul" },
      { name: "State portal (/states/ca)", url: "/states/ca", ui: <StateDetailPage />, exclude: "ul, ol" },
      { name: "Report (/results/demo)", url: "/results/demo", ui: <ResultsPage id="demo" /> },
      { name: "How it works (/how-it-works)", url: "/how-it-works", ui: <HowItWorksPage /> },
      { name: "About (/about)", url: "/about", ui: <AboutPage /> },
      { name: "Build log (/build-log)", url: "/build-log", ui: <BuildLogPage /> },
      { name: "Not found (/404)", url: "/nope", ui: <NotFoundPage /> },
    ];

    const failures: string[] = [];
    for (const p of pages) {
      const result = measureRoute(p.url, p.ui, p.exclude);
      if (result.grade > 6.0) {
        failures.push(`${p.name}: FK Grade ${result.grade} (words=${result.words}, sentences=${result.sentences})`);
      }
    }

    expect(failures).toEqual([]);
  });

  it("scores Flesch-Kincaid Grade 6.0 or lower on EVERY one of the 56 state pages and across all plain rules", () => {
    const states = getAllStates();
    expect(states).toHaveLength(56);

    const failures: string[] = [];
    const bannedRegex = new RegExp(`\\b(${BANNED_WORDS.join("|")})\\b`, "i");

    for (const st of states) {
      // 1. Measure rendered state portal page (showing initial 5 plain rules + chrome, excluding external org lists)
      const rendered = measureRoute(`/states/${st.code.toLowerCase()}`, <StateDetailPage />, "ul, ol");
      if (rendered.grade > 6.0) {
        failures.push(`/states/${st.code.toLowerCase()} rendered page: FK Grade ${rendered.grade}`);
      }
      if (bannedRegex.test(rendered.text)) {
        failures.push(`/states/${st.code.toLowerCase()} rendered page contains banned jargon`);
      }

      // 2. Measure ALL plain rules of the state (including rules beyond the first 5)
      const allRulesText = st.rights.map((r) => r.plain?.en ?? r.text).join(" ");
      const rulesMetrics = fleschKincaidGrade(allRulesText);
      if (rulesMetrics.grade > 6.0) {
        failures.push(`${st.code} (${st.name}) all ${st.rights.length} rules: FK Grade ${rulesMetrics.grade}`);
      }
      if (bannedRegex.test(allRulesText)) {
        failures.push(`${st.code} (${st.name}) rules contain banned jargon`);
      }
    }

    expect(failures).toEqual([]);
  }, 30000);

  it("contains zero banned legal or engineering jargon in English translation strings", () => {
    const violations: string[] = [];
    const regex = new RegExp(`\\b(${BANNED_WORDS.join("|")})\\b`, "i");

    for (const [key, entry] of Object.entries(T)) {
      if (regex.test(entry.en)) {
        violations.push(`T.${key}.en: "${entry.en}"`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("contains zero banned jargon in user-facing page components (exempting /how-its-built, /privacy, /terms)", () => {
    const userPages = [
      "src/pages/home.tsx",
      "src/pages/check.tsx",
      "src/pages/states.tsx",
      "src/pages/state-detail.tsx",
      "src/pages/results.tsx",
      "src/pages/how-it-works.tsx",
      "src/pages/about.tsx",
      "src/pages/build-log.tsx",
      "src/pages/not-found.tsx",
      "src/lib/mock-scan.ts",
    ];

    // Check rendered text (not JS variable identifiers like `citation` or `escalated`)
    const renderedRoutes: Array<{ name: string; url: string; ui: React.ReactElement }> = [
      { name: "Home", url: "/", ui: <HomePage /> },
      { name: "Check 1", url: "/check?step=1", ui: <CheckPage /> },
      { name: "Check 2", url: "/check?step=2&state=CA", ui: <CheckPage /> },
      { name: "Check 3", url: "/check?step=3&state=CA", ui: <CheckPage /> },
      { name: "States", url: "/states", ui: <StatesPage /> },
      { name: "Results", url: "/results/demo", ui: <ResultsPage id="demo" /> },
      { name: "How it works", url: "/how-it-works", ui: <HowItWorksPage /> },
      { name: "About", url: "/about", ui: <AboutPage /> },
      { name: "Build log", url: "/build-log", ui: <BuildLogPage /> },
    ];

    const regex = new RegExp(`\\b(${BANNED_WORDS.join("|")})\\b`, "i");
    const violations: string[] = [];

    for (const r of renderedRoutes) {
      window.history.pushState({}, "", r.url);
      const { container, unmount } = render(<LanguageProvider>{r.ui}</LanguageProvider>);
      const text = (container.textContent ?? "").replace(/\s+/g, " ");
      const match = text.match(regex);
      if (match) {
        violations.push(`${r.name} matched banned word "${match[0]}"`);
      }
      unmount();
    }

    // Also verify zero placeholder markers or false OCR/Tesseract claims anywhere in frontend/src
    const allSrcFiles = [...userPages, "src/pages/how-its-built.tsx"];
    for (const rel of allSrcFiles) {
      const content = fs.readFileSync(path.join(FRONTEND_ROOT, rel), "utf8");
      if (/\[EVAL NUMBERS\]/i.test(content)) {
        violations.push(`${rel} contains [EVAL NUMBERS] placeholder`);
      }
      if (/\b(ocr|tesseract)\b/i.test(content)) {
        violations.push(`${rel} mentions OCR or Tesseract`);
      }
    }

    expect(violations).toEqual([]);
  });
});
