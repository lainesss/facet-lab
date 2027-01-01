import { readFileSync } from "node:fs";
import { defineConfig, loadEnv, type Plugin } from "vite";

// Notices that `build.license` leaves out: a NOTICE file, a copied font and icon.
const NOTICES = [
  "node_modules/echarts/NOTICE",
  "node_modules/echarts/licenses/LICENSE-d3",
  "src/shared/kit/ui/theme/fonts/LICENSE.txt",
  "src/ui/feather-license.txt",
];

const notices = (): Plugin => ({
  name: "third-party-notices",
  generateBundle() {
    this.emitFile({
      type: "asset",
      fileName: "third-party-notices.txt",
      source: NOTICES.map((file) =>
        readFileSync(`${import.meta.dirname}/${file}`, "utf8"),
      ).join("\n"),
    });
  },
});

export default defineConfig(({ mode }) => {
  const envDir = import.meta.dirname;
  const env = loadEnv(mode, envDir, "");

  return {
    envDir,
    base: env.VITE_BASE_PATH || "/",
    // The licenses ask for their texts to travel with every copy of the code.
    build: { license: { fileName: "third-party-licenses.txt" } },
    plugins: [notices()],
    server: {
      host: env.VITE_HOST || "127.0.0.1",
      port: Number(env.VITE_PORT) || 43173,
      strictPort: true,
    },
    preview: {
      host: "127.0.0.1",
      port: 4173,
      strictPort: true,
    },
  };
});
