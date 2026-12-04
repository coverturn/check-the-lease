import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM build script without types
import { checkHeaders, REQUIRED_HEADERS } from "../../../scripts/check-headers.mjs";

const prerender = fs.readFileSync(path.resolve(__dirname, "../../../scripts/prerender.mjs"), "utf8");

describe("security headers", () => {
  it("prerender always writes _headers with every required header", () => {
    expect(prerender).toContain('path.join(distDir, "_headers")');
    for (const h of REQUIRED_HEADERS as string[]) {
      const key = h.split(":")[0];
      expect(prerender).toContain(key);
    }
  });

  it("the build check rejects a file missing a header and accepts a complete one", () => {
    const complete = ["/*", ...(REQUIRED_HEADERS as string[]).map((h) => `  ${h}`)].join("\n");
    expect(checkHeaders(complete)).toEqual([]);
    expect(checkHeaders(complete.replace("X-Frame-Options: DENY", ""))).toContain("X-Frame-Options: DENY");
  });

  it("checks the built file when a build exists", () => {
    const built = path.resolve(__dirname, "../../../dist/public/_headers");
    if (!fs.existsSync(built)) return;
    expect(checkHeaders(fs.readFileSync(built, "utf8"))).toEqual([]);
  });
});
