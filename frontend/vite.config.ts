/**
 * Vite configuration for AuditTrace AI frontend.
 *
 * Enables React, Tailwind CSS v4, and proxies `/api` requests to the local
 * FastAPI backend with extended timeouts so multi-minute SSE forensic audit
 * streams from Gemini 4 Neon never drop mid-execution.
 */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        timeout: 300000,
        proxyTimeout: 300000,
      },
    },
  },
});
