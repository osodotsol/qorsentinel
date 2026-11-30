import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// Relative base so the static build works on GitHub Pages under any repository path.
export default defineConfig({
  base: "./",
  plugins: [react()],
  resolve: {
    alias: {
      "@evidence": fileURLToPath(new URL("../docs/evidence/DEMO", import.meta.url)),
    },
  },
  server: { fs: { allow: [".."] } },
  build: { target: "es2022", sourcemap: false },
});
