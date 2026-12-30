import { defineConfig, loadEnv, type PluginOption } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The CRM talks to the same backend as the public site. In development /api is proxied, so the
// session cookie is first-party. In production serve /api on the admin origin (recommended) or set
// VITE_API_BASE_URL to the API origin (same site, listed in the backend's ADMIN_ORIGINS).
//
// `npm run demo` (mode "demo") is a LOCAL-ONLY visual preview with sample data: the dev server answers /api itself
// (see demo/plugin.ts), binds to 127.0.0.1 and has no proxy to the real API. Building or previewing a production
// bundle in demo mode is refused, and no demo code is loaded in any other mode.

/**
 * A Vercel production build must call the Railway API directly: without VITE_API_BASE_URL the app would call /api on
 * Vercel itself (answered by the SPA fallback). Local builds and previews are unaffected.
 */
function requireApiUrlOnVercel(mode: string) {
  if (process.env.VERCEL_ENV !== "production") return;
  const url = loadEnv(mode, process.cwd(), "VITE_").VITE_API_BASE_URL ?? "";
  if (!/^https:\/\/[^/\s]+$/.test(url)) throw new Error(`VITE_API_BASE_URL must be the https API origin (e.g. https://api.vaastava.com) for Vercel production builds; got "${url}".`);
}

export default defineConfig(async ({ command, mode, isPreview }) => {
  const demo = mode === "demo";
  if (command === "build") requireApiUrlOnVercel(mode);
  if (demo && (command !== "serve" || isPreview)) {
    throw new Error("Demo mode is a local development preview only. It cannot be built, previewed or deployed.");
  }
  const plugins: PluginOption[] = [react(), tailwindcss()];
  if (demo) plugins.push((await import("./demo/plugin")).demoPreview());

  return {
    plugins,
    server: demo
      ? { host: "127.0.0.1", port: 5176, strictPort: true }
      : { port: 5175, strictPort: true, allowedHosts: [".trycloudflare.com"], proxy: { "/api": { target: process.env.VITE_DEV_API_PROXY ?? "http://localhost:8787", changeOrigin: false } } },
    preview: { port: 5175 },
    build: { target: "es2022" },
  };
});
