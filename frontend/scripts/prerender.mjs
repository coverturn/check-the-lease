import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(frontendDir, "..");
const distDir = path.join(frontendDir, "dist", "public");

const SITE_ORIGIN = "https://checkthelease.com";
const isPreviewNoIndex = process.env.PREVIEW_NOINDEX === "1";
// Fail closed: unconfirmed rules are never prerendered unless a build explicitly opts in.
const rawShowUnconfirmed = process.env.SHOW_UNCONFIRMED ?? process.env.VITE_SHOW_UNCONFIRMED ?? "false";
const showUnconfirmed = rawShowUnconfirmed !== "false" && rawShowUnconfirmed !== "0";

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const OG_IMAGES = {
  home: `${SITE_ORIGIN}/og/home.png`,
  check: `${SITE_ORIGIN}/og/check.png`,
  states: `${SITE_ORIGIN}/og/states.png`,
  report: `${SITE_ORIGIN}/og/report.png`,
};

function injectMetaAndContent(
  template,
  { title, description, canonicalUrl, ogImage = OG_IMAGES.home, jsonLd = null, bodyHtml },
) {
  let html = template;
  const esUrl = `${canonicalUrl}?lang=es`;
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`);
  html = html.replace(
    /<meta name="description" content="[^"]*"\s*\/?>/,
    `<meta name="description" content="${escapeHtml(description)}" />`,
  );
  html = html.replace(
    /<meta property="og:title" content="[^"]*"\s*\/?>/,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
  );
  html = html.replace(
    /<meta property="og:description" content="[^"]*"\s*\/?>/,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
  );
  html = html.replace(
    /<meta property="og:url" content="[^"]*"\s*\/?>/,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
  );
  html = html.replace(
    /<meta property="og:image" content="[^"]*"\s*\/?>/,
    `<meta property="og:image" content="${escapeHtml(ogImage)}" />`,
  );
  html = html.replace(
    /<meta property="og:image:alt" content="[^"]*"\s*\/?>/,
    `<meta property="og:image:alt" content="${escapeHtml(title)}" />`,
  );
  html = html.replace(
    /<meta name="twitter:title" content="[^"]*"\s*\/?>/,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
  );
  html = html.replace(
    /<meta name="twitter:description" content="[^"]*"\s*\/?>/,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
  );
  html = html.replace(
    /<meta name="twitter:image" content="[^"]*"\s*\/?>/,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`,
  );
  html = html.replace(
    /<meta name="twitter:image:alt" content="[^"]*"\s*\/?>/,
    `<meta name="twitter:image:alt" content="${escapeHtml(title)}" />`,
  );
  const headAdditions = [
    isPreviewNoIndex ? `    <meta name="robots" content="noindex, nofollow" />` : null,
    `    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    `    <link rel="alternate" hreflang="en" href="${escapeHtml(canonicalUrl)}" />`,
    `    <link rel="alternate" hreflang="es" href="${escapeHtml(esUrl)}" />`,
    `    <link rel="alternate" hreflang="x-default" href="${escapeHtml(canonicalUrl)}" />`,
    jsonLd
      ? `    <script type="application/ld+json" data-ctl-jsonld="true">${JSON.stringify(jsonLd)}</script>`
      : null,
  ]
    .filter(Boolean)
    .join("\n");
  html = html.replace("</head>", `${headAdditions}\n  </head>`);
  html = html.replace('<div id="root"></div>', `<div id="root">${bodyHtml}</div>`);
  return html;
}

const indexPath = path.join(distDir, "index.html");
if (!fs.existsSync(indexPath)) {
  throw new Error(`Expected built index.html at ${indexPath}`);
}

const template = fs.readFileSync(indexPath, "utf8");
const statePreviews = JSON.parse(
  fs.readFileSync(path.join(repoRoot, "worker", "data", "state-previews.json"), "utf8"),
);
const resourcesHub = JSON.parse(
  fs.readFileSync(path.join(frontendDir, "src", "data", "resources-hub.json"), "utf8"),
);
const ruleCorrections = JSON.parse(
  fs.readFileSync(path.join(frontendDir, "src", "data", "rule-corrections.json"), "utf8"),
);
const plainRules = JSON.parse(
  fs.readFileSync(path.join(frontendDir, "src", "data", "plain-rules.json"), "utf8"),
);
const coverageCandidates = [
  process.env.COVERAGE_JSON_PATH ? path.resolve(process.env.COVERAGE_JSON_PATH) : null,
  path.join(frontendDir, "data", "audited", "coverage.json"),
  path.join(repoRoot, "engine", "coverage.json"),
  path.join(repoRoot, "packs", "coverage.json"),
  path.join(repoRoot, "coverage.json"),
  path.join(frontendDir, "src", "data", "coverage.json"),
].filter(Boolean);
const coveragePath =
  coverageCandidates.find((p) => fs.existsSync(p)) ??
  path.join(frontendDir, "src", "data", "coverage.json");
const coverageData = JSON.parse(fs.readFileSync(coveragePath, "utf8"));
const coveragePlaces = Array.isArray(coverageData.places)
  ? Object.fromEntries(coverageData.places.map((p) => [String(p.code).toUpperCase(), p]))
  : (coverageData.places ?? {});
const confirmedRulesTotal = Number(
  coverageData.confirmed ?? coverageData.totals?.confirmed ?? coverageData.confirmed_rules ?? 0,
);
const placesWithConfirmedTotal = Number(
  coverageData.places_with_confirmed_rules ??
    coverageData.totals?.places_with_confirmed_rules ??
    coverageData.places_with_confirmed ??
    0,
);

const omittedRuleIds = new Set(ruleCorrections.omit ?? []);
const citationOverrides = ruleCorrections.citations ?? {};

const MONTHS_EN = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
function formatDateEn(raw) {
  if (!raw || !String(raw).trim()) return null;
  const trimmed = String(raw).trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!iso) return trimmed;
  const monthIdx = Number(iso[2]) - 1;
  const day = Number(iso[3]);
  if (monthIdx < 0 || monthIdx > 11) return trimmed;
  return `${MONTHS_EN[monthIdx]} ${day}, ${iso[1]}`;
}

const auditedRulesDirs = [
  path.join(frontendDir, "src", "data", "rules"),
  path.join(frontendDir, "data", "audited"),
];
const auditedByCode = {};
for (const dir of auditedRulesDirs) {
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir)) {
    if (file === "coverage.json") continue;
    const match = file.match(/^([A-Za-z][A-Za-z0-9]{1,3})\.json$/);
    if (!match) continue;
    auditedByCode[match[1].toUpperCase()] = JSON.parse(
      fs.readFileSync(path.join(dir, file), "utf8"),
    );
  }
}

function normalizeStatus(raw) {
  const cleaned = String(raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (cleaned === "confirmed" || cleaned === "verified" || cleaned === "corrected") return "confirmed";
  if (cleaned === "retired" || cleaned === "superseded" || cleaned === "omitted") return "retired";
  return "not_confirmed";
}

function firstSentence(text) {
  const trimmed = String(text ?? "").trim().replace(/\s+/g, " ");
  const idx = trimmed.search(/[.!?](?:\s|$)/);
  return idx >= 0 ? trimmed.slice(0, idx + 1) : trimmed;
}

const states = Object.entries(statePreviews.states)
  .map(([code, entry]) => {
    const audited = auditedByCode[code];
    let allRights;
    let dateEn = null;

    if (audited) {
      const rawList = Array.isArray(audited) ? audited : audited.rules ?? [];
      allRights = rawList.map((r) => {
        const status = normalizeStatus(r.status);
        const plainEn =
          typeof r.plain === "string"
            ? r.plain
            : r.plain && typeof r.plain.en === "string"
              ? r.plain.en
              : null;
        return {
          id: r.id,
          text: r.full,
          plain: plainEn || firstSentence(r.full),
          citation: r.citation,
          status,
          checked: status === "confirmed",
          lastChecked: r.last_checked ?? (!Array.isArray(audited) ? audited.last_checked : null),
        };
      });
      const confirmedDates = allRights.filter((r) => r.checked && r.lastChecked).map((r) => r.lastChecked).sort();
      dateEn = confirmedDates[confirmedDates.length - 1] ?? (!Array.isArray(audited) ? audited.last_checked : null);
    } else {
      // Legacy fallback: never mark any rule as confirmed until an audited export exists.
      allRights = (entry.rights ?? [])
        .map((r, idx) => {
          const id = `us-lease.${code}.${String(idx + 1).padStart(3, "0")}`;
          const plainEntry = plainRules[id];
          return {
            id,
            text: r.text,
            plain: plainEntry && plainEntry.en ? plainEntry.en : null,
            citation: citationOverrides[id] ?? r.citation,
            status: "not_confirmed",
            checked: false,
          };
        })
        .filter((r) => !omittedRuleIds.has(r.id));
      dateEn = null;
    }

    const rights = showUnconfirmed
      ? allRights.filter((r) => r.status !== "retired")
      : allRights.filter((r) => r.status === "confirmed");
    const placeCov = coveragePlaces[code] ?? {
      confirmed: allRights.filter((r) => r.status === "confirmed").length,
      not_confirmed: allRights.filter((r) => r.status === "not_confirmed").length,
      retired: allRights.filter((r) => r.status === "retired").length,
      last_checked: null,
    };
    const confirmedCount = audited ? placeCov.confirmed : 0;
    const nonRetiredCount = allRights.filter((r) => r.status !== "retired").length;
    const placeLastChecked = audited ? formatDateEn(placeCov.last_checked ?? dateEn) : null;

    return {
      code,
      slug: code.toLowerCase(),
      name: entry.name,
      rights,
      coverage: placeCov,
      lastCheckedEn: placeLastChecked,
      programs: entry.programs ?? [],
      legalAid: resourcesHub.states[code]?.legal_aid ?? [],
      lawCheck:
        audited && confirmedCount > 0 && placeLastChecked
          ? {
              date: { en: placeLastChecked },
              checkedCount: confirmedCount,
              totalCount: showUnconfirmed ? nonRetiredCount : confirmedCount,
            }
          : null,
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

const coverageLeadEn =
  confirmedRulesTotal > 0 && placesWithConfirmedTotal > 0
    ? `${confirmedRulesTotal} ${confirmedRulesTotal === 1 ? "confirmed rule" : "confirmed rules"} in ${placesWithConfirmedTotal} ${placesWithConfirmedTotal === 1 ? "place" : "places"}. Free legal help for every state.`
    : "We are still checking rules. Free legal help is below.";

// 1. Prerender /states/index.html
const statesDir = path.join(distDir, "states");
fs.mkdirSync(statesDir, { recursive: true });

const statesIndexHtml = injectMetaAndContent(template, {
  title: "State rules and free legal help · Check the Lease",
  description: coverageLeadEn,
  canonicalUrl: `${SITE_ORIGIN}/states`,
  ogImage: OG_IMAGES.states,
  jsonLd: {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
      { "@type": "ListItem", position: 2, name: "State rules", item: `${SITE_ORIGIN}/states` },
    ],
  },
  bodyHtml: `
    <main>
      <h1>State rules</h1>
      <p>${escapeHtml(coverageLeadEn)}</p>
      <ul>
        ${states
          .map((s) => {
            const statusText =
              s.coverage.confirmed > 0
                ? `${s.coverage.confirmed} confirmed`
                : "Being checked";
            return `<li><a href="/states/${s.slug}">${escapeHtml(s.name)} (${escapeHtml(s.code)}) · ${escapeHtml(statusText)}, ${s.legalAid.length} legal aid links</a></li>`;
          })
          .join("\n        ")}
      </ul>
      <h2>Free help anywhere in the US</h2>
      <ul>
        ${resourcesHub.national
          .map(
            (org) =>
              `<li><a href="${escapeHtml(org.url)}">${escapeHtml(org.name)}</a>: ${escapeHtml(org.desc)}</li>`,
          )
          .join("\n        ")}
      </ul>
    </main>
  `,
});
fs.writeFileSync(path.join(statesDir, "index.html"), statesIndexHtml, "utf8");

// 2. Prerender /states/<code>/index.html for every place
for (const state of states) {
  const dir = path.join(statesDir, state.slug);
  fs.mkdirSync(dir, { recursive: true });

  const isZeroConfirmedStrict = state.coverage.confirmed === 0 && !showUnconfirmed;
  const rulesSectionHtml = isZeroConfirmedStrict
    ? `<section>
        <h2>Renter rules</h2>
        <p>We are still checking the rules for ${escapeHtml(state.name)}.</p>
        <p><a href="#legalaid-heading">See free legal help</a></p>
      </section>`
    : `<section>
        <h2>Renter rules</h2>
        <p>${
          state.lawCheck
            ? `${state.lawCheck.checkedCount} of ${state.lawCheck.totalCount} rules confirmed · ${escapeHtml(state.lawCheck.date.en)}`
            : "We have not matched these rules to the law yet. Get free legal help before you act."
        }</p>
        <ul>
          ${state.rights
            .map((r) => {
              const checkedDate = r.checked ? formatDateEn(r.lastChecked ?? state.lastCheckedEn) : null;
              const dateHtml = checkedDate ? `<p>Last checked ${escapeHtml(checkedDate)}</p>` : "";
              return `<li><p>${escapeHtml(r.plain ?? r.text)}</p><p>${r.checked ? "Confirmed" : "Not confirmed yet"}</p>${dateHtml}${r.citation ? `<cite>${escapeHtml(r.citation)}</cite>` : ""}</li>`;
            })
            .join("\n          ")}
        </ul>
      </section>`;

  const bodyHtml = `
    <main>
      <nav><a href="/states">All states and territories</a></nav>
      <h1>${escapeHtml(state.name)} renter rules &amp; free legal help</h1>
      <p><a href="/check?state=${escapeHtml(state.code)}">Check a ${escapeHtml(state.name)} lease</a></p>
      ${rulesSectionHtml}
      ${
        state.legalAid.length > 0
          ? `<section>
        <h2 id="legalaid-heading">Free legal help (${state.legalAid.length})</h2>
        <ul>
          ${state.legalAid
            .map(
              (org) =>
                `<li><a href="${escapeHtml(org.url)}">${escapeHtml(org.name)}</a> · ${escapeHtml(org.desc)}</li>`,
            )
            .join("\n          ")}
        </ul>
      </section>`
          : ""
      }
      ${
        false && state.programs.length > 0
          ? `<section>
        <h2>Housing help (${state.programs.length})</h2>
        <ul>
          ${state.programs
            .map(
              (p) =>
                `<li><strong>${escapeHtml(p.name)}</strong> (${escapeHtml(p.org)}): ${escapeHtml(p.what)}</li>`,
            )
            .join("\n          ")}
        </ul>
      </section>`
          : ""
      }
    </main>
  `;

  const stateHtml = injectMetaAndContent(template, {
    title: `${state.name} renter rules · Check the Lease`,
    description: `Renter rules and free legal help in ${state.name}.`,
    canonicalUrl: `${SITE_ORIGIN}/states/${state.slug}`,
    ogImage: OG_IMAGES.states,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
        { "@type": "ListItem", position: 2, name: "State rules", item: `${SITE_ORIGIN}/states` },
        { "@type": "ListItem", position: 3, name: state.name, item: `${SITE_ORIGIN}/states/${state.slug}` },
      ],
    },
    bodyHtml,
  });
  // A place with no confirmed rules is not indexed, even in production.
  const stateHtmlFinal =
    state.coverage.confirmed === 0 && !isPreviewNoIndex
      ? stateHtml.replace("</head>", '    <meta name="robots" content="noindex, follow" />\n  </head>')
      : stateHtml;

  fs.writeFileSync(path.join(dir, "index.html"), stateHtmlFinal, "utf8");
}

// 2b. Emit per-route static HTML shells so direct loads get the exact route <title> immediately
const appShellRoutes = [
  {
    route: "/check",
    title: "Check my lease · Check the Lease",
    description: "Pick your state, upload your lease, and see what looks risky.",
    ogImage: OG_IMAGES.check,
    crumbName: "Check my lease",
    bodyHtml: `
    <div style="min-height:100vh;background:#FBF8F1;color:#171717;font-family:system-ui,-apple-system,sans-serif;">
      <header style="border-bottom:2px solid #171717;padding:14px 20px;background:#FBF8F1;">
        <span style="display:inline-block;border:2px solid #171717;background:#F5C547;padding:4px 12px;font-weight:600;">Check the <em>Lease</em></span>
      </header>
      <div style="background:#1E3A5F;color:#FBF8F1;border-bottom:2px solid #171717;padding:12px 20px;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;">
        Step 1 of 3: State
      </div>
      <main style="max-width:720px;margin:0 auto;padding:32px 20px;">
        <h1 style="margin:0 0 16px;font-size:30px;font-weight:500;">Which state is the home in?</h1>
        <p style="margin:0;color:#5C5C5C;">Loading state list...</p>
      </main>
    </div>`,
  },
  {
    route: "/results/demo",
    title: "Your California lease report · Check the Lease",
    description: "See what looks risky in your lease, what is missing, and questions to ask.",
    ogImage: OG_IMAGES.report,
    crumbName: "Sample report",
  },
  {
    route: "/how-it-works",
    title: "How it works · Check the Lease",
    description: "How Check the Lease reads your lease and shows what looks risky.",
    ogImage: OG_IMAGES.home,
    crumbName: "How it works",
  },
  {
    route: "/how-its-built",
    title: "For developers · How Check the Lease is built",
    description: "How Check the Lease is built, checked, and tested.",
    ogImage: OG_IMAGES.home,
    crumbName: "How it's built",
  },
  {
    route: "/about",
    title: "About · Check the Lease",
    description: "Why Check the Lease was made. A free lease check for US renters.",
    ogImage: OG_IMAGES.home,
    crumbName: "About",
  },
  {
    route: "/build-log",
    title: "Build log · Check the Lease",
    description: "Dated notes on how Check the Lease 2.0 was built, what broke, and what we fixed.",
    ogImage: OG_IMAGES.home,
    crumbName: "Build log",
  },
  {
    route: "/privacy",
    title: "Privacy Policy · Check the Lease",
    description: "How Check the Lease handles uploaded files and privacy.",
    ogImage: OG_IMAGES.home,
    crumbName: "Privacy",
  },
  {
    route: "/terms",
    title: "Terms of Use · Check the Lease",
    description: "Terms of use for Check the Lease. Information, not legal advice.",
    ogImage: OG_IMAGES.home,
    crumbName: "Terms",
  },
];

for (const item of appShellRoutes) {
  const dir = path.join(distDir, ...item.route.split("/").filter(Boolean));
  fs.mkdirSync(dir, { recursive: true });
  const html = injectMetaAndContent(template, {
    title: item.title,
    description: item.description,
    canonicalUrl: `${SITE_ORIGIN}${item.route}`,
    ogImage: item.ogImage,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
        { "@type": "ListItem", position: 2, name: item.crumbName, item: `${SITE_ORIGIN}${item.route}` },
      ],
    },
    bodyHtml: item.bodyHtml ?? "",
  });
  fs.writeFileSync(path.join(dir, "index.html"), html, "utf8");
}

// 2c. Add canonical, hreflang pairs, and WebSite + Organization JSON-LD to root index.html
if (!template.includes('rel="canonical"')) {
  const rootJsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Check the Lease",
      url: `${SITE_ORIGIN}/`,
      inLanguage: ["en", "es"],
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Check the Lease",
      url: `${SITE_ORIGIN}/`,
      logo: `${SITE_ORIGIN}/favicon.svg`,
    },
  ];
  const rootHead = [
    isPreviewNoIndex ? `    <meta name="robots" content="noindex, nofollow" />` : null,
    `    <link rel="canonical" href="${SITE_ORIGIN}/" />`,
    `    <link rel="alternate" hreflang="en" href="${SITE_ORIGIN}/" />`,
    `    <link rel="alternate" hreflang="es" href="${SITE_ORIGIN}/?lang=es" />`,
    `    <link rel="alternate" hreflang="x-default" href="${SITE_ORIGIN}/" />`,
    `    <script type="application/ld+json" data-ctl-jsonld="true">${JSON.stringify(rootJsonLd)}</script>`,
  ]
    .filter(Boolean)
    .join("\n");
  const rootHtml = template.replace("</head>", `${rootHead}\n  </head>`);
  fs.writeFileSync(indexPath, rootHtml, "utf8");
}

// 3. Generate sitemap.xml with en/es hreflang alternates
const staticUrls = [
  "/",
  "/check",
  "/states",
  "/how-its-built",
  "/how-it-works",
  "/about",
  "/build-log",
  "/privacy",
  "/terms",
  ...states.map((s) => `/states/${s.slug}`),
];

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${staticUrls
  .map((u) => {
    const enUrl = u === "/" ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${u}`;
    const esUrl = `${enUrl}?lang=es`;
    return `  <url>
    <loc>${escapeHtml(enUrl)}</loc>
    <xhtml:link rel="alternate" hreflang="en" href="${escapeHtml(enUrl)}" />
    <xhtml:link rel="alternate" hreflang="es" href="${escapeHtml(esUrl)}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeHtml(enUrl)}" />
  </url>`;
  })
  .join("\n")}
</urlset>
`;
fs.writeFileSync(path.join(distDir, "sitemap.xml"), sitemapXml, "utf8");

// 4. Generate robots.txt
const robotsTxt = isPreviewNoIndex
  ? `User-agent: *\nDisallow: /\n`
  : `User-agent: *\nAllow: /\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;
fs.writeFileSync(path.join(distDir, "robots.txt"), robotsTxt, "utf8");

// 5. Generate _headers: security headers on every build, plus X-Robots-Tag on previews.
// The Content-Security-Policy hashes every inline <script> in the built index.html,
// so the only inline script that may run is the one we ship.
const builtIndex = fs.readFileSync(indexPath, "utf8");
const inlineScriptHashes = [...builtIndex.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
  (m) => `'sha256-${crypto.createHash("sha256").update(m[1], "utf8").digest("base64")}'`,
);
const analyticsHosts = "https://us.i.posthog.com https://eu.i.posthog.com https://us-assets.i.posthog.com https://eu-assets.i.posthog.com";
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' ${inlineScriptHashes.join(" ")} ${analyticsHosts}`.replace(/\s+/g, " ").trim(),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${analyticsHosts}`,
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");
const headerLines = [
  "/*",
  "  Strict-Transport-Security: max-age=31536000; includeSubDomains",
  "  X-Content-Type-Options: nosniff",
  "  Referrer-Policy: strict-origin-when-cross-origin",
  "  X-Frame-Options: DENY",
  "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "  Cross-Origin-Opener-Policy: same-origin",
  `  Content-Security-Policy: ${CONTENT_SECURITY_POLICY}`,
  isPreviewNoIndex ? "  X-Robots-Tag: noindex, nofollow" : null,
].filter(Boolean);
fs.writeFileSync(path.join(distDir, "_headers"), `${headerLines.join("\n")}\n`, "utf8");

console.log(
  `Prerendered /states and ${states.length} state guides, sitemap.xml (${staticUrls.length} URLs), and robots.txt, _headers${isPreviewNoIndex ? " (+ preview noindex)" : ""}.`,
);
