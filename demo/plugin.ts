/**
 * LOCAL DEMO PREVIEW — Vite dev-server plugin.
 *
 * Active only with `npm run demo` (vite --mode demo). It answers /api/* inside the local dev server with SAMPLE
 * DATA, so the admin UI can be shown without a backend, database or external service. It is:
 *   • serve-only (`apply: "serve"`): it does not exist in `vite build` output, and vite.config.ts refuses to build
 *     or preview in demo mode;
 *   • loopback-only: the dev server binds to 127.0.0.1 and the middleware rejects any non-loopback client;
 *   • self-contained: it never proxies to, or connects to, the real API or any database.
 * The real authentication code in src/ and in the backend is untouched.
 */
import type { Plugin } from "vite";
import { handle } from "./api";

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

const BANNER = `
<style>
  :root { --demo-bar: 28px; }
  #demo-sample-bar { position: fixed; inset: 0 0 auto 0; height: var(--demo-bar); z-index: 2147483000; display: flex; align-items: center;
    justify-content: center; gap: .5rem; padding: 0 12px; box-sizing: border-box; background: #7a1f2b; color: #fff8ef;
    font: 600 12px/1 system-ui, sans-serif; letter-spacing: .02em; pointer-events: none; white-space: nowrap; overflow: hidden; }
  #demo-sample-bar b { flex: none; background: #fff8ef; color: #7a1f2b; border-radius: 4px; padding: 3px 6px; letter-spacing: .08em; }
  #demo-sample-bar span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  body { padding-top: var(--demo-bar); }
  .sticky.top-0 { top: var(--demo-bar) !important; }
  aside.sticky.h-svh { height: calc(100svh - var(--demo-bar)) !important; }
</style>
<div id="demo-sample-bar" role="status" aria-live="polite">
  <b>SAMPLE DATA</b><span>Local demo preview — not real clients, bookings, payments or messages. Nothing is saved or sent.</span>
</div>
<script>
  // Keep "SAMPLE DATA" in the browser tab title too (the app sets its own titles per page).
  (() => {
    const tag = "[SAMPLE DATA] ";
    const fix = () => { if (!document.title.startsWith(tag)) document.title = tag + document.title; };
    fix();
    new MutationObserver(fix).observe(document.querySelector("title"), { childList: true });
  })();
</script>`;

export function demoPreview(): Plugin {
  return {
    name: "vaastava-local-demo-preview",
    apply: "serve",
    configureServer(server) {
      // Registered directly (not in a returned hook), so it runs before Vite's own middlewares — /api never reaches a proxy.
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith("/api/") && req.url !== "/api") return next();
        if (!LOOPBACK.has(req.socket.remoteAddress ?? "")) {
          res.statusCode = 403;
          return res.end("Demo preview is available on this computer only.");
        }
        handle(req, res).catch((e) => {
          res.statusCode = 500;
          res.end(String(e));
        });
      });
      server.httpServer?.once("listening", () => {
        server.config.logger.info("\n  ⚠  DEMO PREVIEW — sample data only, served locally. No backend, database or external service is used.\n");
      });
    },
    transformIndexHtml: {
      order: "post",
      handler: (html) => html.replace("<body>", `<body>${BANNER}`),
    },
  };
}
