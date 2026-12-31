/// <reference types="vitest/config" />
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const directoryName = path.dirname(fileURLToPath(import.meta.url));

// The dev server proxies API and WebSocket traffic to the local backend so
// the frontend runs same-origin in development — no CORS on either side,
// matching production behind a reverse proxy (RFC-008).
export default defineConfig(({ mode }) => ({
  // The public path the app is served under. "/" unless a deployment says
  // otherwise, so an unset variable builds exactly what it always did. Vite
  // exposes the result as import.meta.env.BASE_URL, which the router and
  // join links read (src/utils/env.ts) — one setting, never two.
  base: basePath(loadEnv(mode, directoryName, "VITE_").VITE_BASE_PATH),
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(directoryName, "./src")
    }
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8080",
      "/ws": { target: "http://localhost:8080", ws: true }
    }
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["src/test/setup.ts"],
    css: false
  }
}));

/** Accepts "/quiz" or "/quiz/"; fails the build on anything ambiguous. */
function basePath(configured: string | undefined): string {
  if (!configured) {
    return "/";
  }
  if (!/^(\/[\w-]+)*\/?$/.test(configured)) {
    throw new Error(`VITE_BASE_PATH must be an absolute path such as /quiz, got "${configured}"`);
  }
  return configured.endsWith("/") ? configured : `${configured}/`;
}
