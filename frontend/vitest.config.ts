import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "path";

const rawShowUnconfirmed =
  process.env.SHOW_UNCONFIRMED ?? process.env.VITE_SHOW_UNCONFIRMED ?? "true";
const showUnconfirmed = rawShowUnconfirmed !== "false" && rawShowUnconfirmed !== "0";

const coverageCandidates = [
  process.env.COVERAGE_JSON_PATH ? path.resolve(process.env.COVERAGE_JSON_PATH) : null,
  path.resolve(import.meta.dirname, "data/audited/coverage.json"),
  path.resolve(import.meta.dirname, "../engine/coverage.json"),
  path.resolve(import.meta.dirname, "../packs/coverage.json"),
  path.resolve(import.meta.dirname, "../coverage.json"),
  path.resolve(import.meta.dirname, "src/data/coverage.json"),
].filter((p): p is string => Boolean(p));
const coveragePath =
  coverageCandidates.find((p) => fs.existsSync(p)) ??
  path.resolve(import.meta.dirname, "src/data/coverage.json");

export default defineConfig({
  define: {
    __SHOW_UNCONFIRMED__: JSON.stringify(showUnconfirmed),
  },
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
      "@state-data": path.resolve(import.meta.dirname, "../worker/data/state-previews.json"),
      "@coverage-data": coveragePath,
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    testTimeout: 15000,
    setupFiles: [path.resolve(import.meta.dirname, "src/test/setup.ts")],
    include: ["src/**/*.test.{ts,tsx}", "preview-worker/**/*.test.ts"],
  },
});
