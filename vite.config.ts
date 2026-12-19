import { defineConfig, type Plugin } from "vite";
import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Multi-entry MV3 build: service worker and Side Panel. The content script
// (content/captureSelection.ts) is bundled into the worker and injected with
// chrome.scripting.executeScript({ func }), so it needs no entry of its own.

// Emits manifest.json into dist/ so dist/ can be loaded unpacked as-is.
// Paths inside manifest.json are relative to dist/.
function copyManifest(): Plugin {
  return {
    name: "splice-copy-manifest",
    buildStart() {
      this.addWatchFile(r("./manifest.json"));
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "manifest.json", source: readFileSync(r("./manifest.json"), "utf8") });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), copyManifest()],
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
        sidepanel: r("./src/frontend/sidepanel/index.html"),
      },
      output: { entryFileNames: "[name].js" },
    },
  },
});
