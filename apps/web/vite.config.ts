import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Read VITE_* variables from the monorepo root .env shared by all services.
  envDir: fileURLToPath(new URL("../../", import.meta.url)),
  server: {
    port: 5173,
    host: true,
  },
});
