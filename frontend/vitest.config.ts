import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

const rawShowUnconfirmed =
  process.env.SHOW_UNCONFIRMED ?? process.env.VITE_SHOW_UNCONFIRMED ?? "true";
const showUnconfirmed = rawShowUnconfirmed !== "false" && rawShowUnconfirmed !== "0";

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
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: [path.resolve(import.meta.dirname, "src/test/setup.ts")],
    include: ["src/**/*.test.{ts,tsx}", "preview-worker/**/*.test.ts"],
  },
});
