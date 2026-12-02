import { useLayoutEffect } from "react";
import type { Lang } from "@/contexts/LanguageContext";

export const SITE_ORIGIN = "https://checkthelease.com";

export type OgPageType = "home" | "check" | "states" | "report";

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface PageMetaOptions {
  path?: string;
  lang?: Lang;
  pageType?: OgPageType;
  breadcrumbs?: BreadcrumbItem[];
  includeWebSite?: boolean;
  includeOrganization?: boolean;
}

const OG_IMAGE_BY_TYPE: Record<OgPageType, string> = {
  home: `${SITE_ORIGIN}/og/home.png`,
  check: `${SITE_ORIGIN}/og/check.png`,
  states: `${SITE_ORIGIN}/og/states.png`,
  report: `${SITE_ORIGIN}/og/report.png`,
};

function upsertMeta(attr: "name" | "property", key: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertLink(rel: string, href: string, hreflang?: string): void {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  let el = document.head.querySelector<HTMLLinkElement>(selector);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    if (hreflang) el.setAttribute("hreflang", hreflang);
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

function normalizeRoutePath(rawPath?: string): string {
  const fallback = typeof window !== "undefined" ? window.location.pathname : "/";
  const cleaned = (rawPath ?? fallback).split("?")[0].split("#")[0].replace(/\/+$/, "");
  return cleaned || "/";
}

export function buildLanguageUrls(routePath: string): { en: string; es: string } {
  const normalized = normalizeRoutePath(routePath);
  const en = normalized === "/" ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${normalized}`;
  const es = `${en}?lang=es`;
  return { en, es };
}

export function buildStructuredData(options: {
  lang: Lang;
  breadcrumbs?: BreadcrumbItem[];
  includeWebSite?: boolean;
  includeOrganization?: boolean;
}): Record<string, unknown>[] {
  const graph: Record<string, unknown>[] = [];

  if (options.includeWebSite) {
    graph.push({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Check the Lease",
      url: `${SITE_ORIGIN}/`,
      inLanguage: ["en", "es"],
    });
  }

  if (options.includeOrganization) {
    graph.push({
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Check the Lease",
      url: `${SITE_ORIGIN}/`,
      logo: `${SITE_ORIGIN}/favicon.svg`,
    });
  }

  if (options.breadcrumbs && options.breadcrumbs.length > 0) {
    graph.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: options.breadcrumbs.map((item, idx) => {
        const urls = buildLanguageUrls(item.path);
        return {
          "@type": "ListItem",
          position: idx + 1,
          name: item.name,
          item: options.lang === "es" ? urls.es : urls.en,
        };
      }),
    });
  }

  return graph;
}

export function usePageMeta(
  title: string,
  description: string,
  options: PageMetaOptions = {},
): void {
  const {
    path,
    lang: explicitLang,
    pageType = "home",
    breadcrumbs,
    includeWebSite = false,
    includeOrganization = false,
  } = options;

  const breadcrumbsKey = breadcrumbs ? JSON.stringify(breadcrumbs) : "";

  useLayoutEffect(() => {
    const lang: Lang =
      explicitLang ?? (document.documentElement.lang === "es" ? "es" : "en");
    const routePath = normalizeRoutePath(path);
    const urls = buildLanguageUrls(routePath);
    const canonicalUrl = lang === "es" ? urls.es : urls.en;
    const ogImage = OG_IMAGE_BY_TYPE[pageType];

    document.title = title;
    upsertMeta("name", "description", description);

    // Canonical + hreflang pairs (en, es, x-default)
    upsertLink("canonical", canonicalUrl);
    upsertLink("alternate", urls.en, "en");
    upsertLink("alternate", urls.es, "es");
    upsertLink("alternate", urls.en, "x-default");

    // Open Graph
    upsertMeta("property", "og:site_name", "Check the Lease");
    upsertMeta("property", "og:type", "website");
    upsertMeta("property", "og:title", title);
    upsertMeta("property", "og:description", description);
    upsertMeta("property", "og:url", canonicalUrl);
    upsertMeta("property", "og:locale", lang === "es" ? "es_US" : "en_US");
    upsertMeta("property", "og:locale:alternate", lang === "es" ? "en_US" : "es_US");
    upsertMeta("property", "og:image", ogImage);
    upsertMeta("property", "og:image:alt", title);

    // Twitter Card
    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:title", title);
    upsertMeta("name", "twitter:description", description);
    upsertMeta("name", "twitter:image", ogImage);
    upsertMeta("name", "twitter:image:alt", title);

    // Structured data (WebSite, Organization, BreadcrumbList only)
    const existing = document.head.querySelector('script[data-ctl-jsonld="true"]');
    const items = buildStructuredData({
      lang,
      breadcrumbs,
      includeWebSite,
      includeOrganization,
    });
    if (items.length === 0) {
      existing?.remove();
    } else {
      const payload = items.length === 1 ? items[0] : items;
      let scriptEl = existing as HTMLScriptElement | null;
      if (!scriptEl) {
        scriptEl = document.createElement("script");
        scriptEl.type = "application/ld+json";
        scriptEl.setAttribute("data-ctl-jsonld", "true");
        document.head.appendChild(scriptEl);
      }
      scriptEl.textContent = JSON.stringify(payload);
    }
  }, [
    title,
    description,
    path,
    explicitLang,
    pageType,
    breadcrumbsKey,
    includeWebSite,
    includeOrganization,
  ]);
}
