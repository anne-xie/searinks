import preact from "@preact/preset-vite";
import { type Plugin, defineConfig } from "vite";

import { USERSCRIPT_FILE, userscript } from "./src/bookmarklet";

// Served from https://anne-xie.github.io/searinks/ once built. `../site` holds the
// export's `data/` folder, so dev serves it and the build copies it into `dist/`.
// "mpa" turns off the dev server's index.html fallback, so a missing day file is a 404
// there too, as on GitHub Pages; routing is by hash, so nothing needs the fallback.
export default defineConfig(({ command }) => ({
  appType: "mpa",
  base: command === "build" ? "/searinks/" : "/",
  // `@/x` is `src/x`; keep in step with `paths` in tsconfig.json.
  resolve: { alias: { "@": "/src" } },
  publicDir: "../site",
  plugins: [preact(), krakenUserscript()],
}));

/** Serves the Kraken helper userscript at the site root, built from the same code as the bookmarklet. */
function krakenUserscript(): Plugin {
  return {
    name: "searinks-kraken-userscript",
    configureServer(server) {
      server.middlewares.use(`/${USERSCRIPT_FILE}`, (_req, res) => {
        res.setHeader("Content-Type", "text/javascript; charset=utf-8");
        res.end(userscript());
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: USERSCRIPT_FILE, source: userscript() });
    },
  };
}
