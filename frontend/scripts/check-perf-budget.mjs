import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIST_DIR = path.resolve(__dirname, "../dist/public");

/**
 * Measured Home page JS baseline from commit f098705 (before SEO/analytics/resilience):
 *   /assets/index-*.js: 335,568 bytes raw / 109,957 bytes gzip.
 * Budget fails CI if Home JS sent to the browser grows past baseline + 10%.
 */
export const DEFAULT_BUDGET = {
  baselineCommit: "f098705",
  baselineRawBytes: 335568,
  baselineGzipBytes: 109957,
  maxGrowthRatio: 1.1,
  maxRawBytes: Math.floor(335568 * 1.1),
  maxGzipBytes: Math.floor(109957 * 1.1),
};

/**
 * Extract all JS module script and modulepreload paths referenced by index.html.
 */
export function extractHomeJsPaths(html) {
  const found = new Set();

  const scriptRe = /<script\b[^>]*\bsrc=["']([^"']+\.js(?:\?[^"']*)?)["'][^>]*>/gi;
  for (const match of html.matchAll(scriptRe)) {
    const clean = match[1].split("?")[0];
    if (!/^https?:\/\//i.test(clean)) {
      found.add(clean);
    }
  }

  const preloadRe = /<link\b[^>]*\brel=["']modulepreload["'][^>]*\bhref=["']([^"']+\.js(?:\?[^"']*)?)["'][^>]*>/gi;
  for (const match of html.matchAll(preloadRe)) {
    const clean = match[1].split("?")[0];
    if (!/^https?:\/\//i.test(clean)) {
      found.add(clean);
    }
  }

  const preloadHrefFirstRe = /<link\b[^>]*\bhref=["']([^"']+\.js(?:\?[^"']*)?)["'][^>]*\brel=["']modulepreload["'][^>]*>/gi;
  for (const match of html.matchAll(preloadHrefFirstRe)) {
    const clean = match[1].split("?")[0];
    if (!/^https?:\/\//i.test(clean)) {
      found.add(clean);
    }
  }

  return Array.from(found);
}

/**
 * Measure Home page JS bundle size from a built dist/public directory and check against budget.
 */
export function checkHomeJsBudget(distDir = DEFAULT_DIST_DIR, budget = DEFAULT_BUDGET) {
  const indexPath = path.join(distDir, "index.html");
  if (!fs.existsSync(indexPath)) {
    return {
      ok: false,
      errors: [`Missing built index.html at ${indexPath}`],
      files: [],
      totalRawBytes: 0,
      totalGzipBytes: 0,
      budget,
    };
  }

  const html = fs.readFileSync(indexPath, "utf8");
  const jsPaths = extractHomeJsPaths(html);
  const errors = [];

  if (jsPaths.length === 0) {
    errors.push("No Home JS module scripts found in built index.html");
  }

  const files = [];
  let totalRawBytes = 0;
  let totalGzipBytes = 0;

  for (const rel of jsPaths) {
    const normalized = rel.replace(/^\/+/, "");
    const absPath = path.join(distDir, normalized);
    if (!fs.existsSync(absPath)) {
      errors.push(`Referenced Home JS file is missing: ${rel}`);
      continue;
    }
    const buf = fs.readFileSync(absPath);
    const rawBytes = buf.length;
    const gzipBytes = zlib.gzipSync(buf).length;
    totalRawBytes += rawBytes;
    totalGzipBytes += gzipBytes;
    files.push({ path: rel, rawBytes, gzipBytes });
  }

  const maxRawBytes =
    typeof budget.maxRawBytes === "number"
      ? budget.maxRawBytes
      : Math.floor(budget.baselineRawBytes * (budget.maxGrowthRatio ?? 1.1));
  const maxGzipBytes =
    typeof budget.maxGzipBytes === "number"
      ? budget.maxGzipBytes
      : Math.floor(budget.baselineGzipBytes * (budget.maxGrowthRatio ?? 1.1));

  if (totalRawBytes > maxRawBytes) {
    errors.push(
      `Home JS raw size (${totalRawBytes} B) exceeds +10% budget ceiling (${maxRawBytes} B; baseline ${budget.baselineRawBytes} B)`,
    );
  }
  if (totalGzipBytes > maxGzipBytes) {
    errors.push(
      `Home JS gzip size (${totalGzipBytes} B) exceeds +10% budget ceiling (${maxGzipBytes} B; baseline ${budget.baselineGzipBytes} B)`,
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    files,
    totalRawBytes,
    totalGzipBytes,
    budget: { ...budget, maxRawBytes, maxGzipBytes },
  };
}

function formatKb(bytes) {
  return `${(bytes / 1000).toFixed(2)} kB`;
}

function formatPct(actual, baseline) {
  const diff = ((actual - baseline) / baseline) * 100;
  return `${diff >= 0 ? "+" : ""}${diff.toFixed(2)}%`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const distDir = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_DIST_DIR;
  const result = checkHomeJsBudget(distDir, DEFAULT_BUDGET);

  console.log("[perf-budget] Home JS assets sent to browser:");
  for (const file of result.files) {
    console.log(`  - ${file.path}: ${file.rawBytes} B raw (${formatKb(file.rawBytes)}), ${file.gzipBytes} B gzip (${formatKb(file.gzipBytes)})`);
  }
  console.log(
    `[perf-budget] Total raw:  ${result.totalRawBytes} B (${formatKb(result.totalRawBytes)}) vs baseline ${result.budget.baselineRawBytes} B (${formatPct(result.totalRawBytes, result.budget.baselineRawBytes)}; ceiling ${result.budget.maxRawBytes} B)`,
  );
  console.log(
    `[perf-budget] Total gzip: ${result.totalGzipBytes} B (${formatKb(result.totalGzipBytes)}) vs baseline ${result.budget.baselineGzipBytes} B (${formatPct(result.totalGzipBytes, result.budget.baselineGzipBytes)}; ceiling ${result.budget.maxGzipBytes} B)`,
  );

  if (!result.ok) {
    for (const err of result.errors) {
      console.error(`[perf-budget] FAIL: ${err}`);
    }
    process.exit(1);
  }
  console.log("[perf-budget] PASS: Home JS is within the +10% performance budget.");
}
