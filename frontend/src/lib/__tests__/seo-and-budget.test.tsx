import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LanguageProvider } from "@/contexts/LanguageContext";
import HomePage from "@/pages/home";
import CheckPage from "@/pages/check";
import StatesPage from "@/pages/states";
import StateDetailPage from "@/pages/state-detail";
import ResultsPage from "@/pages/results";
import HowItWorksPage from "@/pages/how-it-works";
import HowItsBuiltPage from "@/pages/how-its-built";
import AboutPage from "@/pages/about";
import BuildLogPage from "@/pages/build-log";
import PrivacyPage from "@/pages/privacy";
import TermsPage from "@/pages/terms";
import NotFoundPage from "@/pages/not-found";
// @ts-expect-error ESM script module imported directly for CI budget tests
import {
  DEFAULT_BUDGET,
  checkHomeJsBudget,
  extractHomeJsPaths,
} from "../../../scripts/check-perf-budget.mjs";

vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-us-map">{children}</div>
  ),
  Geographies: () => null,
  Geography: () => null,
}));

const FRONTEND_DIR = path.resolve(__dirname, "../../..");

const DISALLOWED_SCHEMA_TYPES = new Set([
  "FAQPage",
  "LegalService",
  "Attorney",
  "LawFirm",
  "LegalAdvice",
]);

const ALLOWED_SCHEMA_TYPES = new Set([
  "WebSite",
  "Organization",
  "BreadcrumbList",
]);

function readHeadMeta() {
  const title = document.title;
  const desc = document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "";
  const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "";
  const hreflangEn =
    document.querySelector('link[rel="alternate"][hreflang="en"]')?.getAttribute("href") ?? "";
  const hreflangEs =
    document.querySelector('link[rel="alternate"][hreflang="es"]')?.getAttribute("href") ?? "";
  const hreflangDefault =
    document.querySelector('link[rel="alternate"][hreflang="x-default"]')?.getAttribute("href") ??
    "";
  const ogTitle =
    document.querySelector('meta[property="og:title"]')?.getAttribute("content") ?? "";
  const ogDesc =
    document.querySelector('meta[property="og:description"]')?.getAttribute("content") ?? "";
  const ogImage =
    document.querySelector('meta[property="og:image"]')?.getAttribute("content") ?? "";
  const ogLocale =
    document.querySelector('meta[property="og:locale"]')?.getAttribute("content") ?? "";
  const twitterCard =
    document.querySelector('meta[name="twitter:card"]')?.getAttribute("content") ?? "";
  const twitterImage =
    document.querySelector('meta[name="twitter:image"]')?.getAttribute("content") ?? "";
  const jsonLdNodes = Array.from(
    document.querySelectorAll('script[type="application/ld+json"]'),
  ).map((el) => JSON.parse(el.textContent || "{}"));

  return {
    title,
    desc,
    canonical,
    hreflangEn,
    hreflangEs,
    hreflangDefault,
    ogTitle,
    ogDesc,
    ogImage,
    ogLocale,
    twitterCard,
    twitterImage,
    jsonLdNodes,
  };
}

function collectSchemaTypes(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const item of node) collectSchemaTypes(item, out);
  } else if (node && typeof node === "object") {
    const obj = node as Record<string, unknown>;
    if (typeof obj["@type"] === "string") {
      out.push(obj["@type"]);
    }
    for (const val of Object.values(obj)) {
      collectSchemaTypes(val, out);
    }
  }
  return out;
}

describe("SEO basics (EN & ES), static OG share images, truthful JSON-LD, and CI Home JS budget", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.setItem("ctl-lang", "en");
    window.history.pushState({}, "", "/");
  });

  it("sets unique bilingual title, description, canonical, hreflang, OG/Twitter tags, and truthful JSON-LD on every route", () => {
    const routes: Array<{
      path: string;
      expectedOgImage: string;
      renderEl: () => React.ReactElement;
    }> = [
      { path: "/", expectedOgImage: "https://checkthelease.com/og/home.png", renderEl: () => <HomePage /> },
      { path: "/check", expectedOgImage: "https://checkthelease.com/og/check.png", renderEl: () => <CheckPage /> },
      { path: "/states", expectedOgImage: "https://checkthelease.com/og/states.png", renderEl: () => <StatesPage /> },
      { path: "/states/ca", expectedOgImage: "https://checkthelease.com/og/states.png", renderEl: () => <StateDetailPage code="ca" /> },
      { path: "/results/demo", expectedOgImage: "https://checkthelease.com/og/report.png", renderEl: () => <ResultsPage id="demo" /> },
      { path: "/how-it-works", expectedOgImage: "https://checkthelease.com/og/home.png", renderEl: () => <HowItWorksPage /> },
      { path: "/how-its-built", expectedOgImage: "https://checkthelease.com/og/home.png", renderEl: () => <HowItsBuiltPage /> },
      { path: "/about", expectedOgImage: "https://checkthelease.com/og/home.png", renderEl: () => <AboutPage /> },
      { path: "/build-log", expectedOgImage: "https://checkthelease.com/og/home.png", renderEl: () => <BuildLogPage /> },
      { path: "/privacy", expectedOgImage: "https://checkthelease.com/og/home.png", renderEl: () => <PrivacyPage /> },
      { path: "/terms", expectedOgImage: "https://checkthelease.com/og/home.png", renderEl: () => <TermsPage /> },
      { path: "/missing-page", expectedOgImage: "https://checkthelease.com/og/home.png", renderEl: () => <NotFoundPage /> },
    ];

    for (const lang of ["en", "es"] as const) {
      const seenTitles = new Set<string>();
      const seenDescriptions = new Set<string>();

      for (const route of routes) {
        window.localStorage.setItem("ctl-lang", lang);
        window.history.pushState({}, "", route.path);

        const view = render(<LanguageProvider>{route.renderEl()}</LanguageProvider>);
        const meta = readHeadMeta();

        expect(meta.title.length, `title on ${route.path} (${lang})`).toBeGreaterThan(10);
        expect(meta.desc.length, `desc on ${route.path} (${lang})`).toBeGreaterThan(20);
        expect(seenTitles.has(meta.title), `duplicate title on ${route.path} (${lang}): ${meta.title}`).toBe(false);
        expect(seenDescriptions.has(meta.desc), `duplicate desc on ${route.path} (${lang}): ${meta.desc}`).toBe(false);
        seenTitles.add(meta.title);
        seenDescriptions.add(meta.desc);

        // Canonical & hreflang pairs
        expect(meta.canonical).toMatch(/^https:\/\/checkthelease\.com\//);
        if (lang === "es") {
          expect(meta.canonical).toContain("?lang=es");
          expect(meta.ogLocale).toBe("es_US");
        } else {
          expect(meta.canonical).not.toContain("?lang=es");
          expect(meta.ogLocale).toBe("en_US");
        }
        expect(meta.hreflangEn).toMatch(/^https:\/\/checkthelease\.com\//);
        expect(meta.hreflangEn).not.toContain("?lang=es");
        expect(meta.hreflangEs).toBe(`${meta.hreflangEn}?lang=es`);
        expect(meta.hreflangDefault).toBe(meta.hreflangEn);

        // OG & Twitter cards with page-type static image
        expect(meta.ogTitle).toBe(meta.title);
        expect(meta.ogDesc).toBe(meta.desc);
        expect(meta.ogImage).toBe(route.expectedOgImage);
        expect(meta.twitterCard).toBe("summary_large_image");
        expect(meta.twitterImage).toBe(route.expectedOgImage);

        // Structured data: ONLY WebSite, Organization, BreadcrumbList (ListItem nested inside BreadcrumbList)
        const types = collectSchemaTypes(meta.jsonLdNodes).filter((t) => t !== "ListItem");
        for (const t of types) {
          expect(DISALLOWED_SCHEMA_TYPES.has(t), `disallowed JSON-LD type ${t} on ${route.path}`).toBe(false);
          expect(ALLOWED_SCHEMA_TYPES.has(t), `unexpected JSON-LD type ${t} on ${route.path}`).toBe(true);
        }

        view.unmount();
      }
    }
  });

  it("ships all four static OG share PNG images and never emits FAQ or LegalService JSON-LD in prerender.mjs", () => {
    for (const file of ["home.png", "check.png", "states.png", "report.png"]) {
      const fullPath = path.join(FRONTEND_DIR, "public", "og", file);
      expect(fs.existsSync(fullPath), `missing OG image ${file}`).toBe(true);
      const buf = fs.readFileSync(fullPath);
      // Verify PNG magic header bytes
      expect(Array.from(buf.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      expect(buf.length).toBeGreaterThan(1000);
    }

    const prerenderSource = fs.readFileSync(path.join(FRONTEND_DIR, "scripts", "prerender.mjs"), "utf8");
    expect(prerenderSource).not.toMatch(/FAQPage|LegalService|LawFirm|Attorney/);
    expect(prerenderSource).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect(prerenderSource).toContain('hreflang="es"');
    expect(prerenderSource).toContain('name="robots" content="noindex, nofollow"');
  });

  it("enforces the Home JS +10% performance budget in check-perf-budget.mjs", () => {
    const tmpOk = fs.mkdtempSync(path.join(os.tmpdir(), "ctl-budget-ok-"));
    const tmpFail = fs.mkdtempSync(path.join(os.tmpdir(), "ctl-budget-fail-"));
    try {
      fs.mkdirSync(path.join(tmpOk, "assets"), { recursive: true });
      fs.writeFileSync(
        path.join(tmpOk, "index.html"),
        '<!doctype html><html><head><script type="module" src="/assets/index-test.js"></script></head><body></body></html>',
      );
      fs.writeFileSync(path.join(tmpOk, "assets/index-test.js"), "console.log('ok');".repeat(200));

      expect(extractHomeJsPaths(fs.readFileSync(path.join(tmpOk, "index.html"), "utf8"))).toEqual([
        "/assets/index-test.js",
      ]);

      const okRes = checkHomeJsBudget(tmpOk, DEFAULT_BUDGET);
      expect(okRes.ok).toBe(true);
      expect(okRes.errors).toEqual([]);
      expect(okRes.totalRawBytes).toBeLessThanOrEqual(DEFAULT_BUDGET.maxRawBytes);

      // Build a bundle exceeding baseline + 10%
      fs.mkdirSync(path.join(tmpFail, "assets"), { recursive: true });
      fs.writeFileSync(
        path.join(tmpFail, "index.html"),
        '<!doctype html><html><head><script type="module" src="/assets/index-huge.js"></script></head><body></body></html>',
      );
      fs.writeFileSync(
        path.join(tmpFail, "assets/index-huge.js"),
        "x".repeat(DEFAULT_BUDGET.maxRawBytes + 1024),
      );

      const failRes = checkHomeJsBudget(tmpFail, DEFAULT_BUDGET);
      expect(failRes.ok).toBe(false);
      expect(failRes.errors.some((e: string) => e.includes("exceeds +10% budget ceiling"))).toBe(true);
    } finally {
      fs.rmSync(tmpOk, { recursive: true, force: true });
      fs.rmSync(tmpFail, { recursive: true, force: true });
    }
  });
});
