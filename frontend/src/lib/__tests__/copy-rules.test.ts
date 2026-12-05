import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const FRONTEND_ROOT = path.resolve(import.meta.dirname, "../../..");

function collectFiles(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__" || entry.name === "ui" || entry.name === "node_modules") {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe("copy rules: no em dashes in visible strings or page titles", () => {
  it("contains zero em dashes across HTML templates, prerender script, string files, pages, and DS components", () => {
    const filesToCheck = [
      path.join(FRONTEND_ROOT, "index.html"),
      path.join(FRONTEND_ROOT, "scripts", "prerender.mjs"),
      ...collectFiles(path.join(FRONTEND_ROOT, "src", "lib"), [".ts", ".tsx"]),
      ...collectFiles(path.join(FRONTEND_ROOT, "src", "pages"), [".ts", ".tsx"]),
      ...collectFiles(path.join(FRONTEND_ROOT, "src", "components", "ds"), [".ts", ".tsx"]),
      path.join(FRONTEND_ROOT, "src", "components", "StatePreviews.tsx"),
      path.join(FRONTEND_ROOT, "src", "components", "USStateMap.tsx"),
      path.join(FRONTEND_ROOT, "src", "components", "SkipLink.tsx"),
    ];

    const violations: string[] = [];
    for (const filePath of filesToCheck) {
      if (!fs.existsSync(filePath)) continue;
      const content = fs.readFileSync(filePath, "utf8");
      const lines = content.split("\n");
      lines.forEach((line, idx) => {
        if (line.includes("\u2014")) {
          violations.push(`${path.relative(FRONTEND_ROOT, filePath)}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });
});
