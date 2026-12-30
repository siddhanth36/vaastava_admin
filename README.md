# Vaastava CRM (admin app) — Phases 2–3

React 19 · TypeScript · Vite · Tailwind CSS v4 · React Router. Talks only to the existing backend
(`../backend`, `/api/admin/*`). No separate database or API.

```bash
npm install
npm run dev       # http://localhost:5175 — proxies /api to http://localhost:8787 (run the backend too)
npm run build     # typecheck + production build → dist/
```

## Sections

Overview (KPIs, revenue/consultation/booking analytics, activity, tables) · Clients (list, profile,
notes, duplicate review/merge, CSV export) · Bookings (filters, detail, status changes, notes,
floor plans) · Payments (summary, transactions, Razorpay reconciliation for super admins) ·
Services (categories/options, enable/disable, reorder) · Pricing (set/change/(de)activate, history)
· Notifications · Settings (password, signed-in devices, audit log for super admins).

Phase 3: **Calendar** (day / week / month / agenda in IST, drag empty time to book, awaiting-scheduling
queue, appointment drawer to confirm / reschedule / cancel / complete) · **Follow-ups** (separate internal
notes vs customer message, reminders, overdue tracking) · **Availability** (working hours & breaks,
holidays, consultants, per-service duration) · **Automation** (email switches, reminder rules,
template mapping verified with Meta, integration status, test message) · **Communications** (every
message with provider status; failed ones can be retried). Calendar: FullCalendar 6 (MIT plugins) with
the Luxon plugin for the Asia/Kolkata time zone; the chunk is loaded only on the Calendar page.

## Security model

- Sign-in creates a **server-side session**; the browser holds only an `httpOnly`, `SameSite=Strict`
  cookie (`__Host-` prefixed in production). The app never sees or stores a token.
- Every `/api/admin` call is authorised on the server (session + role). Route guards here are UX only.
- State-changing requests send `X-Requested-With: vaastava-admin` (CSRF defence in depth).
- Floor plans are fetched through the API and opened as in-memory blobs — no file URLs exist.
- The page is `noindex`, sends no referrer, and `robots.txt` disallows everything.

## Deployment

Serve `dist/` on its own host (e.g. `crm.vaastava.com`) as an SPA (`index.html` for unknown paths)
and **proxy `/api` to the backend on the same origin** (recommended: first-party cookie, no CORS).
Alternatively set `VITE_API_BASE_URL` to the API origin; it must be the same site (e.g.
`api.vaastava.com`) and that origin must be listed in the backend's `ADMIN_ORIGINS`.
Set the backend's `ADMIN_APP_URL` to this app's URL so invite/reset links point here.
