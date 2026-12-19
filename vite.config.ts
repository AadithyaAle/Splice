import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Multi-entry MV3 build: service worker, content script and Side Panel.
// TODO(P1): copy manifest.json into dist/ (e.g. a small plugin or vite-plugin-static-copy).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@shared": r("./src/shared"),
      "@frontend": r("./src/frontend"),
      "@ai": r("./src/ai"),
      "@backend": r("./src/backend"),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        background: r("./src/frontend/background.ts"),
        captureSelection: r("./src/frontend/content/captureSelection.ts"),
        sidepanel: r("./src/frontend/sidepanel/index.html"),
      },
      output: { entryFileNames: "[name].js" },
    },
  },
});
