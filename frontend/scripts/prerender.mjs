import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(frontendDir, "..");
const distDir = path.join(frontendDir, "dist", "public");

const SITE_ORIGIN = "https://checkthelease.com";
const isPreviewNoIndex = process.env.PREVIEW_NOINDEX === "1";

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function injectMetaAndContent(template, { title, description, canonicalUrl, bodyHtml }) {
  let html = template;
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
    "</head>",
    `    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />\n  </head>`,
  );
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
const stateVerification = JSON.parse(
  fs.readFileSync(path.join(frontendDir, "src", "data", "state-verification.json"), "utf8"),
);
const omittedRuleIds = new Set(ruleCorrections.omit ?? []);
const citationOverrides = ruleCorrections.citations ?? {};
const rawRuleCount = Object.values(statePreviews.states).reduce(
  (sum, entry) => sum + (entry.rights?.length ?? 0),
  0,
);

const states = Object.entries(statePreviews.states)
  .map(([code, entry]) => {
    const verification = stateVerification[code];
    const checkedIds = new Set(verification?.checked_rules ?? []);
    const rights = (entry.rights ?? [])
      .map((r, idx) => {
        const id = `us-lease.${code}.${String(idx + 1).padStart(3, "0")}`;
        const plainEntry = plainRules[id];
        return {
          id,
          text: r.text,
          plain: plainEntry && plainEntry.en ? plainEntry.en : null,
          citation: citationOverrides[id] ?? r.citation,
          checked: checkedIds.has(id),
        };
      })
      .filter((r) => !omittedRuleIds.has(r.id));

    return {
      code,
      slug: code.toLowerCase(),
      name: entry.name,
      rights,
      programs: entry.programs ?? [],
      legalAid: resourcesHub.states[code]?.legal_aid ?? [],
      lawCheck:
        verification && rights.some((r) => r.checked)
          ? {
              date: verification.date,
              checkedCount: rights.filter((r) => r.checked).length,
              totalCount: rights.length,
            }
          : null,
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

// 1. Prerender /states/index.html
const statesDir = path.join(distDir, "states");
fs.mkdirSync(statesDir, { recursive: true });

const statesIndexHtml = injectMetaAndContent(template, {
  title: "State guides and free legal help · Check the Lease",
  description: `Read ${rawRuleCount} renter rules across ${states.length} US states and territories, plus free legal help.`,
  canonicalUrl: `${SITE_ORIGIN}/states`,
  bodyHtml: `
    <main>
      <h1>State guides</h1>
      <p>Renter rules with state laws, free legal help, and housing support across ${states.length} US states and territories.</p>
      <ul>
        ${states
          .map(
            (s) =>
              `<li><a href="/states/${s.slug}">${escapeHtml(s.name)} (${escapeHtml(s.code)}) · ${s.rights.length} rules, ${s.legalAid.length} legal aid links</a></li>`,
          )
          .join("\n        ")}
      </ul>
      <h2>National legal aid and housing help</h2>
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

// 2. Prerender /states/<code>/index.html for all 56 jurisdictions
for (const state of states) {
  const dir = path.join(statesDir, state.slug);
  fs.mkdirSync(dir, { recursive: true });

  const bodyHtml = `
    <main>
      <nav><a href="/states">All ${states.length} state guides</a></nav>
      <h1>${escapeHtml(state.name)} renter rules &amp; free legal help</h1>
      <p><a href="/check?state=${escapeHtml(state.code)}">Check a ${escapeHtml(state.name)} lease</a></p>
      <section>
        <h2>Main rules (${state.rights.length})</h2>
        <p>${
          state.lawCheck
            ? `${state.lawCheck.checkedCount} of ${state.lawCheck.totalCount} rules checked against the law · ${escapeHtml(state.lawCheck.date.en)}`
            : "We have not yet checked these rules against the law."
        }</p>
        <ul>
          ${state.rights
            .map(
              (r) =>
                `<li><p>${escapeHtml(r.plain ?? r.text)}</p><p>${r.checked ? "Checked" : "Not yet checked"}</p>${r.citation ? `<cite>${escapeHtml(r.citation)}</cite>` : ""}</li>`,
            )
            .join("\n          ")}
        </ul>
      </section>
      ${
        state.legalAid.length > 0
          ? `<section>
        <h2>Free legal help (${state.legalAid.length})</h2>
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
    description: `See ${state.rights.length} renter rules, ${state.legalAid.length} free legal help links, and housing help in ${state.name}.`,
    canonicalUrl: `${SITE_ORIGIN}/states/${state.slug}`,
    bodyHtml,
  });

  fs.writeFileSync(path.join(dir, "index.html"), stateHtml, "utf8");
}

// 2b. Emit per-route static HTML shells so direct loads get the exact route <title> immediately
const appShellRoutes = [
  {
    route: "/check",
    title: "Check my lease · Check the Lease",
    description: "Pick your state, upload your lease, and see what looks risky.",
  },
  {
    route: "/results/demo",
    title: "Your California lease report · Check the Lease",
    description: "See what looks risky in a sample California lease, what is missing, and questions to ask.",
  },
  {
    route: "/how-it-works",
    title: "How it works · Check the Lease",
    description: "See the 8 simple steps Check the Lease uses to read your lease and show what looks risky.",
  },
  {
    route: "/how-its-built",
    title: "How it's built · Check the Lease architecture",
    description: "What is built and verified in the Check the Lease codebase today: architecture, grounding, privacy, and evals.",
  },
  {
    route: "/about",
    title: "About · Check the Lease",
    description: "Why Check the Lease was made: a free lease reader with 527 rules in 56 states and territories.",
  },
  {
    route: "/build-log",
    title: "Build log · Check the Lease",
    description: "What was built, what broke, and what we fixed while making Check the Lease 2.0.",
  },
  {
    route: "/privacy",
    title: "Privacy Policy (Version 2 Draft) · Check the Lease",
    description: "Version 2 draft privacy policy for Check the Lease (for owner review).",
  },
  {
    route: "/terms",
    title: "Terms of Use (Version 2 Draft) · Check the Lease",
    description: "Version 2 draft terms of use for Check the Lease (for owner review).",
  },
];

for (const item of appShellRoutes) {
  const dir = path.join(distDir, ...item.route.split("/").filter(Boolean));
  fs.mkdirSync(dir, { recursive: true });
  const html = injectMetaAndContent(template, {
    title: item.title,
    description: item.description,
    canonicalUrl: `${SITE_ORIGIN}${item.route}`,
    bodyHtml: "",
  });
  fs.writeFileSync(path.join(dir, "index.html"), html, "utf8");
}

// 3. Generate sitemap.xml
const staticUrls = [
  "/",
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
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${staticUrls.map((u) => `  <url><loc>${SITE_ORIGIN}${u}</loc></url>`).join("\n")}
</urlset>
`;
fs.writeFileSync(path.join(distDir, "sitemap.xml"), sitemapXml, "utf8");

// 4. Generate robots.txt
const robotsTxt = isPreviewNoIndex
  ? `User-agent: *\nDisallow: /\n`
  : `User-agent: *\nAllow: /\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;
fs.writeFileSync(path.join(distDir, "robots.txt"), robotsTxt, "utf8");

// 5. Generate preview _headers with X-Robots-Tag when building for preview
if (isPreviewNoIndex) {
  const headersContent = `/*\n  X-Robots-Tag: noindex, nofollow\n`;
  fs.writeFileSync(path.join(distDir, "_headers"), headersContent, "utf8");
}

console.log(
  `Prerendered /states and ${states.length} state guides, sitemap.xml (${staticUrls.length} URLs), and robots.txt${isPreviewNoIndex ? " (+ preview _headers noindex)" : ""}.`,
);
