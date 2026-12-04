import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
export const DEFAULT_AUDITED_DIR = path.join(frontendDir, "data", "audited");

const CODE_RE = /^[A-Z][A-Z0-9]{1,3}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const VALID_COVERAGE_SOURCES = new Set(["database", "pack"]);
const VALID_RULE_STATUSES = new Set(["confirmed", "not_confirmed", "retired"]);
const VALID_APPROVAL_STAGES = new Set(["provisional", "final"]);

// Optional keys the engine export may add (docs/schemas/coverage.schema.json).
const COVERAGE_OPTIONAL_KEYS = new Set(["review_due"]);

const COVERAGE_ALLOWED_KEYS = new Set([
  "review_due",
  "pack_id",
  "pack_version",
  "source",
  "places_with_confirmed_rules",
  "confirmed",
  "not_confirmed",
  "retired",
  "totals",
  "places",
]);

const COVERAGE_TOTALS_KEYS = new Set([
  "places_with_confirmed_rules",
  "confirmed",
  "not_confirmed",
  "retired",
  "total_rules",
  "active_rules",
]);

const COVERAGE_PLACE_KEYS = new Set([
  "code",
  "name",
  "confirmed",
  "not_confirmed",
  "retired",
  "last_checked",
]);

const PLACE_FILE_ALLOWED_KEYS = new Set([
  "code",
  "name",
  "last_checked",
  "confirmed_count",
  "not_confirmed_count",
  "retired_count",
  "rules",
]);

const RULE_REQUIRED_KEYS = [
  "id",
  "plain",
  "plain_es",
  "full",
  "full_es",
  "gaps",
  "citation",
  "quotes",
  "source_url",
  "last_checked",
  "status",
];

const RULE_ALLOWED_KEYS = new Set([
  ...RULE_REQUIRED_KEYS,
  "approval_stage",
  "review_by",
  "review_reason",
]);

const QUOTE_ALLOWED_KEYS = new Set(["file", "quote", "section"]);

function isPlainObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isNonNegInt(v) {
  return typeof v === "number" && Number.isInteger(v) && v >= 0;
}

function isValidIsoDate(v) {
  if (typeof v !== "string" || !ISO_DATE_RE.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isValidHttpUrl(v) {
  if (typeof v !== "string" || !v.trim()) return false;
  try {
    const parsed = new URL(v);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function validateCoverageJson(data) {
  const errors = [];
  if (!isPlainObject(data)) {
    return ["Root must be a JSON object"];
  }

  for (const key of COVERAGE_ALLOWED_KEYS) {
    if (COVERAGE_OPTIONAL_KEYS.has(key)) continue;
    if (!(key in data)) {
      errors.push(`Missing required property "${key}"`);
    }
  }
  for (const key of Object.keys(data)) {
    if (!COVERAGE_ALLOWED_KEYS.has(key)) {
      errors.push(`Unknown property "${key}" (additionalProperties: false)`);
    }
  }

  if ("review_due" in data && !Array.isArray(data.review_due)) {
    errors.push('"review_due" must be an array');
  }
  if (typeof data.pack_id !== "string") errors.push('"pack_id" must be a string');
  if (typeof data.pack_version !== "string") errors.push('"pack_version" must be a string');
  if (!VALID_COVERAGE_SOURCES.has(data.source)) {
    errors.push('"source" must be "database" or "pack"');
  }
  for (const field of ["places_with_confirmed_rules", "confirmed", "not_confirmed", "retired"]) {
    if (!isNonNegInt(data[field])) {
      errors.push(`"${field}" must be a non-negative integer`);
    }
  }

  if (!isPlainObject(data.totals)) {
    errors.push('"totals" must be an object');
  } else {
    for (const key of COVERAGE_TOTALS_KEYS) {
      if (!(key in data.totals)) errors.push(`"totals" missing required property "${key}"`);
      else if (!isNonNegInt(data.totals[key])) {
        errors.push(`"totals.${key}" must be a non-negative integer`);
      }
    }
    for (const key of Object.keys(data.totals)) {
      if (!COVERAGE_TOTALS_KEYS.has(key)) {
        errors.push(`"totals" has unknown property "${key}"`);
      }
    }
  }

  if (!Array.isArray(data.places)) {
    errors.push('"places" must be an array');
  } else {
    data.places.forEach((entry, idx) => {
      const prefix = `places[${idx}]`;
      if (!isPlainObject(entry)) {
        errors.push(`${prefix} must be an object`);
        return;
      }
      for (const key of COVERAGE_PLACE_KEYS) {
        if (!(key in entry)) errors.push(`${prefix} missing required property "${key}"`);
      }
      for (const key of Object.keys(entry)) {
        if (!COVERAGE_PLACE_KEYS.has(key)) errors.push(`${prefix} has unknown property "${key}"`);
      }
      if (typeof entry.code !== "string" || !CODE_RE.test(entry.code)) {
        errors.push(`${prefix}.code must match ^[A-Z][A-Z0-9]{1,3}$`);
      }
      if (typeof entry.name !== "string" || entry.name.trim().length === 0) {
        errors.push(`${prefix}.name must be a non-empty string`);
      }
      for (const f of ["confirmed", "not_confirmed", "retired"]) {
        if (!isNonNegInt(entry[f])) errors.push(`${prefix}.${f} must be a non-negative integer`);
      }
      if (entry.last_checked !== null && !isValidIsoDate(entry.last_checked)) {
        errors.push(`${prefix}.last_checked must be YYYY-MM-DD or null`);
      }
    });
  }

  return errors;
}

export function validatePlaceRulesJson(data, filename = "") {
  const errors = [];
  if (!isPlainObject(data)) {
    return ["Root must be a JSON object"];
  }

  for (const key of PLACE_FILE_ALLOWED_KEYS) {
    if (!(key in data)) errors.push(`Missing required property "${key}"`);
  }
  for (const key of Object.keys(data)) {
    if (!PLACE_FILE_ALLOWED_KEYS.has(key)) {
      errors.push(`Unknown property "${key}" (additionalProperties: false)`);
    }
  }

  if (typeof data.code !== "string" || !CODE_RE.test(data.code)) {
    errors.push('"code" must match ^[A-Z][A-Z0-9]{1,3}$');
  } else if (filename) {
    const stem = path.basename(filename, ".json").toUpperCase();
    if (stem !== data.code) {
      errors.push(`Filename "${filename}" does not match "code" ("${data.code}")`);
    }
  }

  if (typeof data.name !== "string" || data.name.trim().length === 0) {
    errors.push('"name" must be a non-empty string');
  }
  if (data.last_checked !== null && !isValidIsoDate(data.last_checked)) {
    errors.push('"last_checked" must be YYYY-MM-DD or null');
  }
  for (const f of ["confirmed_count", "not_confirmed_count", "retired_count"]) {
    if (!isNonNegInt(data[f])) errors.push(`"${f}" must be a non-negative integer`);
  }

  if (!Array.isArray(data.rules)) {
    errors.push('"rules" must be an array');
  } else {
    data.rules.forEach((rule, idx) => {
      const prefix = `rules[${idx}]`;
      if (!isPlainObject(rule)) {
        errors.push(`${prefix} must be an object`);
        return;
      }
      for (const key of RULE_REQUIRED_KEYS) {
        if (!(key in rule)) errors.push(`${prefix} missing required property "${key}"`);
      }
      for (const key of Object.keys(rule)) {
        if (!RULE_ALLOWED_KEYS.has(key)) {
          errors.push(`${prefix} has unknown property "${key}" (additionalProperties: false)`);
        }
      }
      if (typeof rule.id !== "string" || rule.id.trim().length === 0) {
        errors.push(`${prefix}.id must be a non-empty string`);
      }
      for (const nullableStr of ["plain", "plain_es", "full_es", "citation"]) {
        if (rule[nullableStr] !== null && typeof rule[nullableStr] !== "string") {
          errors.push(`${prefix}.${nullableStr} must be a string or null`);
        }
      }
      // A retired rule may carry no text (the engine export nulls it); active rules must have text.
      if (rule.status === "retired" && rule.full === null) {
        // allowed
      } else if (typeof rule.full !== "string" || rule.full.trim().length === 0) {
        errors.push(`${prefix}.full must be a non-empty string`);
      }
      if (
        !Array.isArray(rule.gaps) ||
        rule.gaps.some((g) => typeof g !== "string" || g.trim().length === 0)
      ) {
        errors.push(`${prefix}.gaps must be an array of non-empty strings`);
      }
      if (rule.source_url !== null && !isValidHttpUrl(rule.source_url)) {
        errors.push(`${prefix}.source_url must be a valid http(s) URL or null`);
      }
      if (rule.last_checked !== null && !isValidIsoDate(rule.last_checked)) {
        errors.push(`${prefix}.last_checked must be YYYY-MM-DD or null`);
      }
      if (!VALID_RULE_STATUSES.has(rule.status)) {
        errors.push(`${prefix}.status must be "confirmed", "not_confirmed", or "retired"`);
      }
      if (
        "approval_stage" in rule &&
        rule.approval_stage !== null &&
        !VALID_APPROVAL_STAGES.has(rule.approval_stage)
      ) {
        errors.push(`${prefix}.approval_stage must be "provisional" or "final"`);
      }
      if ("review_by" in rule && rule.review_by !== null && !isValidIsoDate(rule.review_by)) {
        errors.push(`${prefix}.review_by must be YYYY-MM-DD or null`);
      }
      if (
        "review_reason" in rule &&
        rule.review_reason !== null &&
        typeof rule.review_reason !== "string"
      ) {
        errors.push(`${prefix}.review_reason must be a string or null`);
      }

      if (!Array.isArray(rule.quotes)) {
        errors.push(`${prefix}.quotes must be an array`);
      } else {
        rule.quotes.forEach((q, qIdx) => {
          const qPrefix = `${prefix}.quotes[${qIdx}]`;
          if (!isPlainObject(q)) {
            errors.push(`${qPrefix} must be an object`);
            return;
          }
          for (const key of Object.keys(q)) {
            if (!QUOTE_ALLOWED_KEYS.has(key)) {
              errors.push(`${qPrefix} has unknown property "${key}"`);
            }
          }
          if (typeof q.file !== "string") errors.push(`${qPrefix}.file must be a string`);
          if (typeof q.quote !== "string" || q.quote.trim().length === 0) {
            errors.push(`${qPrefix}.quote must be a non-empty string`);
          }
          if ("section" in q && q.section !== null && typeof q.section !== "string") {
            errors.push(`${qPrefix}.section must be a string or null`);
          }
        });
      }
    });
  }

  return errors;
}

export function validateAuditedDirectory(dirPath = DEFAULT_AUDITED_DIR) {
  const results = { ok: true, checkedFiles: [], errors: [] };
  if (!fs.existsSync(dirPath)) {
    return results;
  }

  const jsonFiles = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith(".json"))
    .sort();

  for (const file of jsonFiles) {
    const fullPath = path.join(dirPath, file);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(fullPath, "utf8"));
    } catch (err) {
      results.ok = false;
      results.errors.push(`${file}: invalid JSON (${err.message})`);
      continue;
    }

    results.checkedFiles.push(file);

    if (file === "coverage.json") {
      const errs = validateCoverageJson(parsed);
      if (errs.length > 0) {
        results.ok = false;
        errs.forEach((e) => results.errors.push(`${file}: ${e}`));
      }
    } else if (/^[A-Za-z][A-Za-z0-9]{1,3}\.json$/.test(file)) {
      const errs = validatePlaceRulesJson(parsed, file);
      if (errs.length > 0) {
        results.ok = false;
        errs.forEach((e) => results.errors.push(`${file}: ${e}`));
      }
    } else {
      results.ok = false;
      results.errors.push(`${file}: unexpected JSON filename in audited drop folder`);
    }
  }

  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const targetDir = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_AUDITED_DIR;
  const res = validateAuditedDirectory(targetDir);
  if (!res.ok) {
    console.error(`Audited data validation failed (${res.errors.length} error(s)):`);
    for (const err of res.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  if (res.checkedFiles.length === 0) {
    console.log("Audited drop folder is empty (frontend/data/audited). Using mock data.");
  } else {
    console.log(`Validated ${res.checkedFiles.length} audited file(s): ${res.checkedFiles.join(", ")}`);
  }
}
