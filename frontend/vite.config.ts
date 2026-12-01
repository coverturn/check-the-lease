import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

const rawShowUnconfirmed =
  process.env.SHOW_UNCONFIRMED ?? process.env.VITE_SHOW_UNCONFIRMED ?? "true";
const showUnconfirmed = rawShowUnconfirmed !== "false" && rawShowUnconfirmed !== "0";

export default defineConfig({
  base: "/",
  define: {
    __SHOW_UNCONFIRMED__: JSON.stringify(showUnconfirmed),
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
      "@state-data": path.resolve(import.meta.dirname, "../worker/data/state-previews.json"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  server: {
    fs: {
      allow: [path.resolve(import.meta.dirname, "..")],
    },
  },
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
});
