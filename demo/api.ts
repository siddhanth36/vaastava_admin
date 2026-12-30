/**
 * In-memory mock of the CRM API for the local demo preview. It answers the same paths and response shapes as the
 * real backend, using SAMPLE DATA from ./data. It never opens a network or database connection.
 *
 * Writes: only harmless, in-memory UI interactions are accepted (marking notifications read, adding notes, sending a
 * sample chat message). Everything that would send an e-mail, take or refund a payment, or change real
 * configuration is refused with a clear "demo preview" message. All state resets when the dev server restarts.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import * as D from "./data";

type Q = URLSearchParams;
type Ctx = { method: string; path: string; q: Q; body: any; req: IncomingMessage; res: ServerResponse };
class Http extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}
const READ_ONLY = () => new Http(409, "DEMO_READ_ONLY", "Demo preview: this change is not saved and nothing is sent. Sample data only.");
const NOT_SENT = () => new Http(409, "DEMO_NOTHING_SENT", "Demo preview: no e-mail or payment action is performed. Sample data only.");

// ── helpers ─────────────────────────────────────────────────────────────────
const paise = (b: { quoted_amount_paise: number }) => b.quoted_amount_paise;
const like = (q: string | null, ...xs: (string | null | undefined)[]) => !q || xs.some((x) => x?.toLowerCase().includes(q.trim().toLowerCase()));
function page<T>(items: T[], q: Q, def = 25) {
  const pageSize = Math.min(Number(q.get("pageSize")) || def, 200);
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const p = Math.min(Math.max(1, Number(q.get("page")) || 1), pages);
  return { items: items.slice((p - 1) * pageSize, p * pageSize), page: p, pageSize, total, pages };
}
const addDays = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400_000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400_000) + 1;
const inDay = (iso: string | null, from: string, to: string) => !!iso && D.istDay(iso) >= from && D.istDay(iso) <= to;
const svcName = (b: D.Booking) => D.svcOf(b)!.name;
const catName = (b: D.Booking) => D.catOf(D.svcOf(b)!).name;
const ratio = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null); // percent, 1 dp — like the backend

const PRESET_LABEL: Record<string, string> = { today: "Today", yesterday: "Yesterday", last_7_days: "Last 7 days", last_30_days: "Last 30 days", this_month: "This month", last_month: "Last month", this_year: "This year", custom: "Custom range" };
function range(q: Q) {
  const today = D.todayIST();
  const preset = q.get("preset") ?? (q.get("from") || q.get("to") ? "custom" : "this_month");
  let from = today, to = today;
  if (preset === "yesterday") from = to = addDays(today, -1);
  else if (preset === "last_7_days") from = addDays(today, -6);
  else if (preset === "last_30_days") from = addDays(today, -29);
  else if (preset === "this_month") from = today.slice(0, 8) + "01";
  else if (preset === "last_month") {
    to = addDays(today.slice(0, 8) + "01", -1);
    from = to.slice(0, 8) + "01";
  } else if (preset === "this_year") from = today.slice(0, 4) + "-01-01";
  else if (preset === "custom") {
    if (!q.get("from") || !q.get("to")) throw new Http(422, "RANGE_INVALID", "Choose both a start and an end date.");
    from = q.get("from")!;
    to = q.get("to")!;
  }
  if (from > to) throw new Http(422, "RANGE_INVALID", "The start date must be on or before the end date.");
  return { from, to, preset, label: PRESET_LABEL[preset] ?? "Custom range", days: daysBetween(from, to) };
}
const DEFS = [
  { key: "sample", text: "SAMPLE DATA — this local demo preview shows illustrative records only. No real clients, bookings, payments or messages." },
  { key: "revenue", text: "Revenue is verified payments minus refunds, in IST calendar days." },
];

// Net amount of a payment received in [from,to] (refunds counted on their own date).
const paidIn = (from: string, to: string) => D.payments.filter((p) => p.paid_at && inDay(p.paid_at, from, to));
const refundsIn = (from: string, to: string) => D.payments.filter((p) => p.refunded_at && inDay(p.refunded_at, from, to));
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
const netAll = () => sum(D.payments.filter((p) => p.paid_at), (p) => p.amount_paise) - sum(D.payments, (p) => p.refunded_amount_paise);
const net = (from: string, to: string) => sum(paidIn(from, to), (p) => p.amount_paise) - sum(refundsIn(from, to), (p) => p.refunded_amount_paise);
const leadsIn = (from: string, to: string) => D.bookings.filter((b) => inDay(b.created_at, from, to));
const paidBookingsIn = (from: string, to: string) => D.bookings.filter((b) => inDay(b.paid_at, from, to));
const monthStart = () => D.todayIST().slice(0, 8) + "01";

function bucketOf(day: string, g: string) {
  if (g === "year") return day.slice(0, 4) + "-01-01";
  if (g === "quarter") return `${day.slice(0, 4)}-${String(Math.floor((Number(day.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
  if (g === "month") return day.slice(0, 8) + "01";
  if (g === "week") {
    const d = new Date(day + "T00:00:00Z");
    return addDays(day, -((d.getUTCDay() + 6) % 7));
  }
  return day;
}
function buckets(from: string, to: string, g: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const b = bucketOf(d, g);
    if (out[out.length - 1] !== b) out.push(b);
  }
  return out;
}
const autoGran = (days: number) => (days <= 45 ? "day" : days <= 200 ? "week" : "month");

// ── row shapes ──────────────────────────────────────────────────────────────
const bookingRow = (b: D.Booking) => ({
  id: b.id, reference: b.reference, client_id: b.client_id, full_name: b.full_name, phone: b.phone, category_name: catName(b), service_name: svcName(b),
  quoted_amount_paise: b.quoted_amount_paise, status: b.status, payment_status: b.payment_status, created_at: b.created_at, scheduled_start_at: b.scheduled_start_at, paid_at: b.paid_at,
});
const paymentRow = (p: D.Payment) => {
  const b = D.bookingById(p.booking_id)!;
  return { ...p, reference: b.reference, full_name: b.full_name };
};
const apptDto = (a: D.Appointment) => ({ ...a, consultant_name: D.consultantName(a.consultant_id) });
const clientRow = (c: D.Client) => {
  const bs = D.bookings.filter((b) => b.client_id === c.id);
  const paid = bs.filter((b) => b.payment_status === "PAID");
  const last = D.appointments.filter((a) => a.client_id === c.id && a.status === "COMPLETED").map((a) => a.starts_at).sort().pop() ?? null;
  return {
    id: c.id, full_name: c.full_name, phone: c.phone, email: c.email, status: c.status, created_at: c.created_at, booking_count: bs.filter((b) => b.status !== "DRAFT").length,
    total_paid_paise: sum(paid, paise), last_consultation_at: last, categories: [...new Set(bs.map(catName))], possible_duplicate: (D.duplicatePair as readonly string[]).includes(c.id),
  };
};
const ALLOWED: Record<string, string[]> = {
  DRAFT: ["CANCELLED"], PENDING_PAYMENT: ["CANCELLED"], PAYMENT_FAILED: ["CANCELLED"], AWAITING_ADMIN_SCHEDULING: ["SCHEDULED", "CANCELLED"],
  SCHEDULED: ["COMPLETED", "AWAITING_ADMIN_SCHEDULING", "CANCELLED"], COMPLETED: [], CANCELLED: [],
};
const skippedMsgs = (pred: (c: (typeof D.communications)[number]) => boolean) =>
  D.communications.filter(pred).map((c) => ({ id: c.id, channel: c.channel, event: c.event, status: c.status, skip_reason: c.skip_reason, error_message: null, created_at: c.created_at }));

// ── messaging (admin view) ─────────────────────────────────────────────────
const streams = new Set<ServerResponse>();
const emp = (id: string) => D.employees.find((e) => e.id === id)!;
const convOf = (id: string) => D.conversations.find((c) => c.id === id);
const msgDto = (m: D.Msg) => ({
  id: m.id, conversationId: m.conversationId, senderSide: m.senderSide,
  senderName: m.senderSide === "ADMIN" ? (m.adminName ?? D.DEMO_ADMIN.fullName) : emp(convOf(m.conversationId)!.worker_id).full_name,
  mine: m.senderSide === "ADMIN", kind: m.kind, body: m.body, clientMsgId: m.clientMsgId, createdAt: m.createdAt,
  status: m.readAt ? "READ" : m.deliveredAt ? "DELIVERED" : "SENT", deliveredAt: m.deliveredAt, readAt: m.readAt, attachments: m.attachments,
});
const push = (event: string, data: unknown, id?: number) => {
  for (const s of streams) s.write(`${id !== undefined ? `id: ${id}\n` : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
};
const unreadIn = (convId: string) => D.messages.filter((m) => m.conversationId === convId && m.senderSide === "WORKER" && !m.readAt).length;
const REPLIES = ["Noted, thank you.", "Okay, I will take care of it.", "Understood. I will update you shortly.", "Sure, will do."];
let replyN = 0;
function simulateReply(convId: string, adminMsg: D.Msg) {
  const e = emp(convOf(convId)!.worker_id);
  if (e.status !== "ACTIVE" || e.password_set !== true) return;
  setTimeout(() => {
    adminMsg.deliveredAt = new Date().toISOString();
    push("receipt", { id: adminMsg.id, conversationId: convId, status: "DELIVERED", deliveredAt: adminMsg.deliveredAt, readAt: null });
  }, 1200);
  setTimeout(() => {
    adminMsg.readAt = new Date().toISOString();
    push("receipt", { id: adminMsg.id, conversationId: convId, status: "READ", deliveredAt: adminMsg.deliveredAt, readAt: adminMsg.readAt });
  }, 3000);
  setTimeout(() => {
    const now = new Date().toISOString();
    const m: D.Msg = { id: D.nextMessageId(), conversationId: convId, senderSide: "WORKER", body: `${REPLIES[replyN++ % REPLIES.length]} (sample reply)`, kind: "TEXT", clientMsgId: `demo-${Date.now()}`, createdAt: now, deliveredAt: now, readAt: null, attachments: [] };
    D.messages.push(m);
    push("message", msgDto(m), m.id);
  }, 5500);
}

// ── routes ──────────────────────────────────────────────────────────────────
type Handler = (c: Ctx, p: string[]) => unknown;
const routes: [string, RegExp, Handler][] = [];
const on = (method: string, pattern: string, h: Handler) =>
  routes.push([method, new RegExp("^" + pattern.replace(/:[a-zA-Z]+/g, "([^/]+)") + "$"), h]);
let signedIn = true;

// auth
on("GET", "/api/admin/auth/me", () => {
  if (!signedIn) throw new Http(401, "UNAUTHENTICATED", "Please sign in.");
  return { admin: D.DEMO_ADMIN };
});
on("POST", "/api/admin/auth/login", () => ((signedIn = true), { admin: D.DEMO_ADMIN }));
on("POST", "/api/admin/auth/logout", () => ((signedIn = false), { ok: true }));
on("GET", "/api/admin/auth/sessions", () => ({
  sessions: [{ id: "demo-session", created_at: new Date(D.NOW).toISOString(), last_seen_at: new Date().toISOString(), expires_at: new Date(D.NOW + 12 * 3600_000).toISOString(), ip: "127.0.0.1", user_agent: "Local demo preview", current: true }],
}));
on("GET", "/api/admin/audit-logs", (c) => page(D.auditLogs.filter((a) => !c.q.get("action") || a.action === c.q.get("action")), c.q, 20));

// notifications
const notifPage = (q: Q) => {
  const items = D.notifications.filter((n) => (!q.get("type") || n.type === q.get("type")) && (q.get("unread") !== "1" && q.get("unread") !== "true" ? true : !n.read));
  return { ...page(items, q, 20), unread: D.notifications.filter((n) => !n.read).length };
};
on("GET", "/api/admin/notifications", (c) => notifPage(c.q));
on("GET", "/api/admin/notifications/unread-count", () => ({ unread: D.notifications.filter((n) => !n.read).length }));
on("PATCH", "/api/admin/notifications/:id/read", (_c, [id]) => {
  const n = D.notifications.find((x) => x.id === Number(id));
  if (n) n.read = true;
  return { ok: true };
});
on("POST", "/api/admin/notifications/read-all", () => (D.notifications.forEach((n) => (n.read = true)), { ok: true }));

// global search
on("GET", "/api/admin/search", (c) => {
  const q = c.q.get("q") ?? "";
  return {
    clients: D.clients.filter((x) => like(q, x.full_name, x.phone, x.email)).slice(0, 5).map((x) => ({ id: x.id, full_name: x.full_name, phone: x.phone, email: x.email })),
    bookings: D.bookings.filter((b) => like(q, b.reference, b.full_name, b.phone)).slice(0, 5).map((b) => ({ id: b.id, reference: b.reference, full_name: b.full_name, service_name: svcName(b), status: b.status })),
    payments: D.payments.filter((p) => like(q, p.provider_payment_id, p.provider_order_id, D.bookingById(p.booking_id)!.reference)).slice(0, 5).map((p) => ({ id: p.id, provider_payment_id: p.provider_payment_id, provider_order_id: p.provider_order_id, amount_paise: p.amount_paise, status: p.status, reference: D.bookingById(p.booking_id)!.reference })),
    appointments: D.appointments.filter((a) => like(q, a.reference, a.client_name)).slice(0, 5).map((a) => ({ id: a.id, reference: a.reference, starts_at: a.starts_at, status: a.status, full_name: a.client_name })),
  };
});

// dashboard
on("GET", "/api/admin/dashboard", (c) => {
  const from = c.q.get("from") ?? monthStart();
  const to = c.q.get("to") ?? D.todayIST();
  const live = D.bookings.filter((b) => b.status !== "DRAFT");
  const inRange = live.filter((b) => inDay(b.created_at, from, to));
  const future = D.appointments.filter((a) => Date.parse(a.starts_at) > Date.now() && a.status !== "CANCELLED" && a.status !== "COMPLETED");
  const today = D.todayIST();
  return {
    range: { from, to },
    kpis: {
      total_clients: D.clients.length, new_clients: D.clients.filter((x) => inDay(x.created_at, from, to)).length, total_bookings: live.length,
      pending_scheduling: live.filter((b) => b.status === "AWAITING_ADMIN_SCHEDULING").length, awaiting_payment: live.filter((b) => b.status === "PENDING_PAYMENT").length,
      upcoming_appointments: future.length, completed: live.filter((b) => b.status === "COMPLETED").length,
      total_revenue: netAll(), month_revenue: net(monthStart(), today), range_revenue: net(from, to),
    },
    consultations: D.categories.map((cat) => {
      const bs = inRange.filter((b) => D.catOf(D.svcOf(b)!).id === cat.id);
      const paid = bs.filter((b) => b.paid_at);
      return { slug: cat.slug, name: cat.name, bookings: bs.length, paid: paid.length, revenue: sum(paid.filter((b) => b.payment_status === "PAID"), paise) };
    }),
    bookings: {
      new_bookings: inRange.length, paid_bookings: inRange.filter((b) => b.paid_at).length, pending_scheduling: inRange.filter((b) => b.status === "AWAITING_ADMIN_SCHEDULING").length,
      completed: inRange.filter((b) => b.status === "COMPLETED").length, cancelled: inRange.filter((b) => b.status === "CANCELLED").length,
    },
    activity: D.notifications.slice(0, 12),
    recentBookings: live.slice(0, 8).map(bookingRow),
    upcomingAppointments: future.slice(0, 6).map((a) => ({ id: a.booking_id ?? a.id, reference: a.booking_reference ?? a.reference, full_name: a.client_name, phone: a.client_phone, service_name: a.service_name ?? "Follow-up", scheduled_start_at: a.starts_at })),
    recentPayments: D.payments.filter((p) => p.paid_at).sort((a, b) => b.paid_at!.localeCompare(a.paid_at!)).slice(0, 6).map(paymentRow),
    attention: [
      ...live.filter((b) => b.status === "AWAITING_ADMIN_SCHEDULING" && Date.now() - Date.parse(b.paid_at!) > 48 * 3600_000).slice(0, 3).map((b) => ({ reason: "UNSCHEDULED_48H", client_id: b.client_id, booking_id: b.id, reference: b.reference, full_name: b.full_name, phone: b.phone, since: b.paid_at! })),
      ...live.filter((b) => b.status === "PAYMENT_FAILED" && Date.now() - Date.parse(b.created_at) < 7 * 86400_000).slice(0, 3).map((b) => ({ reason: "PAYMENT_FAILED", client_id: b.client_id, booking_id: b.id, reference: b.reference, full_name: b.full_name, phone: b.phone, since: b.created_at })),
      ...[D.clientById(D.duplicatePair[1])!].map((x) => ({ reason: "POSSIBLE_DUPLICATE", client_id: x.id, booking_id: null, reference: null, full_name: x.full_name, phone: x.phone, since: x.created_at })),
    ],
    todayAppointments: D.appointments.filter((a) => D.istDay(a.starts_at) === today).map((a) => ({ id: a.id, reference: a.reference, kind: a.kind, starts_at: a.starts_at, ends_at: a.ends_at, status: a.status, service_name: a.service_name, client_name: a.client_name, phone: a.client_phone, consultant_name: D.consultantName(a.consultant_id) })),
    overdueFollowUps: D.followUps.filter((f) => f.effective_status === "OVERDUE").map((f) => ({ id: f.id, follow_up_type: f.follow_up_type, due_at: f.due_at, client_name: f.client_name, client_id: f.client_id })),
  };
});
on("GET", "/api/admin/dashboard/revenue", (c) => {
  const g = c.q.get("granularity") ?? "day";
  const today = D.todayIST();
  const from = g === "day" ? addDays(today, -29) : g === "week" ? addDays(today, -7 * 11) : g === "month" ? addDays(today, -330).slice(0, 8) + "01" : addDays(today, -365 * 2).slice(0, 4) + "-01-01";
  const series = buckets(from, today, g).map((b) => ({ bucket: b, revenue: 0, payments: 0 }));
  for (const p of D.payments.filter((x) => x.paid_at && inDay(x.paid_at, from, today))) {
    const s = series.find((x) => x.bucket === bucketOf(D.istDay(p.paid_at!), g));
    if (s) (s.revenue += p.amount_paise - p.refunded_amount_paise), s.payments++;
  }
  return { granularity: g, series };
});

// clients
on("GET", "/api/admin/clients", (c) => {
  const q = c.q;
  let rows = D.clients.map(clientRow).filter((r) => like(q.get("q"), r.full_name, r.phone, r.email));
  if (q.get("status")) rows = rows.filter((r) => r.status === q.get("status"));
  if (q.get("category")) {
    const cat = D.categories.find((x) => x.slug === q.get("category"))?.name;
    rows = rows.filter((r) => r.categories.includes(cat ?? "—"));
  }
  if (q.get("duplicates")) rows = rows.filter((r) => r.possible_duplicate);
  const sort = q.get("sort");
  rows.sort(sort === "name" ? (a, b) => a.full_name.localeCompare(b.full_name) : sort === "value" ? (a, b) => b.total_paid_paise - a.total_paid_paise : (a, b) => b.created_at.localeCompare(a.created_at));
  return page(rows, q);
});
on("GET", "/api/admin/clients/:id", (_c, [id]) => {
  const cl = D.clientById(id!);
  if (!cl) throw new Http(404, "NOT_FOUND", "Client not found.");
  const bs = D.bookings.filter((b) => b.client_id === cl.id);
  const other = D.duplicatePair.includes(cl.id as never) ? D.clientById(D.duplicatePair.find((x) => x !== cl.id)!)! : null;
  return {
    client: { ...cl, channel: undefined },
    appointments: D.appointments.filter((a) => a.client_id === cl.id).map((a) => ({ id: a.id, reference: a.reference, kind: a.kind, source: a.source, service_name: a.service_name, starts_at: a.starts_at, status: a.status, consultant_name: D.consultantName(a.consultant_id), booking_reference: a.booking_reference })),
    followUps: D.followUps.filter((f) => f.client_id === cl.id).map((f) => ({ id: f.id, follow_up_type: f.follow_up_type, due_at: f.due_at, status: f.status, effective_status: f.effective_status, customer_message: f.customer_message })),
    bookings: bs.map((b) => ({ ...bookingRow(b) })),
    payments: D.payments.filter((p) => bs.some((b) => b.id === p.booking_id)).map(paymentRow),
    documents: bs.filter((b) => D.svcOf(b)!.floor_plan === "required" && b.paid_at).map((b, i) => ({ id: `doc-${b.id}`, original_filename: `floor-plan-sample-${i + 1}.pdf`, mime_type: "application/pdf", size_bytes: 482_000, created_at: b.created_at, reference: b.reference, booking_id: b.id })),
    notes: D.notes.filter((n) => n.client_id === cl.id).map((n) => ({ ...n, reference: n.booking_id ? D.bookingById(n.booking_id)?.reference ?? null : null })),
    activity: bs.flatMap((b, i) => [
      { id: i * 3 + 1, event_type: "BOOKING_CREATED", from_status: null, to_status: "PENDING_PAYMENT", actor: "customer", created_at: b.created_at, reference: b.reference, admin_name: null },
      ...(b.paid_at ? [{ id: i * 3 + 2, event_type: "PAYMENT_CAPTURED", from_status: "PENDING_PAYMENT", to_status: "AWAITING_ADMIN_SCHEDULING", actor: "system", created_at: b.paid_at, reference: b.reference, admin_name: null }] : []),
    ]),
    duplicates: other ? [{ id: "dup-1", reason: "SAME_PHONE", other_id: other.id, full_name: other.full_name, phone: other.phone, email: other.email, other_created_at: other.created_at }] : [],
  };
});
on("POST", "/api/admin/clients/:id/notes", (c, [id]) => {
  const n = { id: `note-${Date.now()}`, body: String(c.body?.body ?? "").slice(0, 2000), created_at: new Date().toISOString(), author: D.DEMO_ADMIN.fullName, booking_id: null, client_id: id! };
  D.notes.unshift(n);
  return { note: n };
});

// bookings
on("GET", "/api/admin/bookings", (c) => {
  const q = c.q;
  let rows = D.bookings.filter((b) => like(q.get("q"), b.reference, b.full_name, b.phone, b.email));
  if (q.get("status")) rows = rows.filter((b) => b.status === q.get("status"));
  if (q.get("paymentStatus")) rows = rows.filter((b) => b.payment_status === q.get("paymentStatus"));
  if (q.get("category")) rows = rows.filter((b) => D.catOf(D.svcOf(b)!).slug === q.get("category"));
  if (q.get("from")) rows = rows.filter((b) => D.istDay(b.created_at) >= q.get("from")!);
  if (q.get("to")) rows = rows.filter((b) => D.istDay(b.created_at) <= q.get("to")!);
  return page(rows.map(bookingRow), q);
});
on("GET", "/api/admin/bookings/:id", (_c, [id]) => {
  const b = D.bookingById(id!);
  if (!b) throw new Http(404, "NOT_FOUND", "Booking not found.");
  const svc = D.svcOf(b)!;
  return {
    booking: { ...bookingRow(b), email: b.email, message: b.message, floor_plan_rule: svc.floor_plan, paid_at: b.paid_at, utm_source: b.utm_source, utm_medium: b.utm_medium, utm_campaign: b.utm_campaign, landing_page: b.landing_page, referrer_url: b.referrer_url },
    documents: svc.floor_plan === "required" && b.paid_at ? [{ id: `doc-${b.id}`, original_filename: "floor-plan-sample.pdf", mime_type: "application/pdf", size_bytes: 482_000, created_at: b.created_at }] : [],
    transactions: D.payments.filter((p) => p.booking_id === b.id),
    events: [
      { id: 1, event_type: "BOOKING_CREATED", from_status: null, to_status: "PENDING_PAYMENT", actor: "customer", created_at: b.created_at, admin_name: null, payload: {} },
      ...(b.paid_at ? [{ id: 2, event_type: "PAYMENT_CAPTURED", from_status: "PENDING_PAYMENT", to_status: "AWAITING_ADMIN_SCHEDULING", actor: "system", created_at: b.paid_at, admin_name: null, payload: { sample: true } }] : []),
    ],
    notes: D.notes.filter((n) => n.booking_id === b.id),
    allowedTransitions: ALLOWED[b.status] ?? [],
    appointments: D.appointments.filter((a) => a.booking_id === b.id).map((a) => ({ id: a.id, reference: a.reference, starts_at: a.starts_at, ends_at: a.ends_at, status: a.status, reschedule_count: a.reschedule_count, consultant_name: D.consultantName(a.consultant_id) })),
    messages: skippedMsgs((m) => m.booking_id === b.id),
  };
});
on("POST", "/api/admin/bookings/:id/notes", (c, [id]) => {
  const b = D.bookingById(id!)!;
  const n = { id: `note-${Date.now()}`, body: String(c.body?.body ?? "").slice(0, 2000), created_at: new Date().toISOString(), author: D.DEMO_ADMIN.fullName, booking_id: b.id, client_id: b.client_id };
  D.notes.unshift(n);
  return { note: n };
});

// payments
on("GET", "/api/admin/payments/summary", (c) => {
  const from = c.q.get("from") ?? "0000-01-01";
  const to = c.q.get("to") ?? "9999-12-31";
  const ps = D.payments.filter((p) => inDay(p.created_at, from, to));
  return {
    total_collected: netAll(), today: net(D.todayIST(), D.todayIST()), month: net(monthStart(), D.todayIST()), in_range: net(from, to),
    successful: ps.filter((p) => p.status === "PAID").length, pending: ps.filter((p) => p.status === "CREATED").length, failed: ps.filter((p) => p.status === "FAILED").length,
    refunded: ps.filter((p) => p.status === "REFUNDED").length, refunded_amount: sum(ps, (p) => p.refunded_amount_paise),
  };
});
on("GET", "/api/admin/payments", (c) => {
  const q = c.q;
  let rows = D.payments.map(paymentRow).filter((p) => like(q.get("q"), p.reference, p.full_name, p.provider_payment_id, p.provider_order_id));
  if (q.get("status")) rows = rows.filter((p) => p.status === q.get("status"));
  if (q.get("from")) rows = rows.filter((p) => D.istDay(p.created_at) >= q.get("from")!);
  if (q.get("to")) rows = rows.filter((p) => D.istDay(p.created_at) <= q.get("to")!);
  rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return page(rows, q);
});
on("GET", "/api/admin/payments/:id", (_c, [id]) => {
  const p = D.payments.find((x) => x.id === id);
  if (!p) throw new Http(404, "NOT_FOUND", "Payment not found.");
  const b = D.bookingById(p.booking_id)!;
  return {
    transaction: { ...p, reference: b.reference, full_name: b.full_name, phone: b.phone, email: b.email, client_id: b.client_id, category_name: catName(b), service_name: svcName(b), booking_status: b.status },
    events: [
      { id: 1, event_type: "ORDER_CREATED", actor: "customer", created_at: p.created_at, admin_name: null },
      ...(p.paid_at ? [{ id: 2, event_type: "PAYMENT_CAPTURED", actor: "system", created_at: p.paid_at, admin_name: null }] : []),
      ...(p.refunded_at ? [{ id: 3, event_type: "PAYMENT_REFUNDED", actor: "admin", created_at: p.refunded_at, admin_name: D.DEMO_ADMIN.fullName }] : []),
    ],
  };
});

// services & pricing
const serviceTree = () => ({
  categories: D.categories.map((cat) => ({
    ...cat,
    booking_count: D.bookings.filter((b) => D.svcOf(b)!.category_id === cat.id && b.status !== "DRAFT").length,
    services: D.services.filter((s) => s.category_id === cat.id).map((s) => ({ ...s, booking_count: D.bookings.filter((b) => b.service_id === s.id && b.status !== "DRAFT").length })),
  })),
});
on("GET", "/api/admin/services", () => serviceTree());
const priceSince = (i: number) => new Date(D.NOW - (40 + i * 3) * 86400_000).toISOString();
on("GET", "/api/admin/pricing", () => ({
  items: D.services.map((s, i) => {
    const cat = D.catOf(s);
    return {
      service_id: s.id, code: s.code, name: s.name, service_active: s.is_active, category_id: cat.id, category_slug: cat.slug, category_name: cat.name, category_active: cat.is_active,
      pricing_id: s.price_inr ? `price-${s.id}` : null, price_inr: s.price_inr, price_since: s.price_inr ? priceSince(i) : null,
      previous_price_inr: s.price_inr && i % 4 === 0 ? String(Math.round(Number(s.price_inr) * 0.9)) : null, last_changed_at: s.price_inr ? priceSince(i) : null,
      last_changed_by: s.price_inr ? D.DEMO_ADMIN.fullName : null, last_change_source: s.price_inr ? "admin" : null, inactive_prices: null,
    };
  }),
}));
on("GET", "/api/admin/pricing/history", (c) => {
  const items = D.services
    .filter((s) => s.price_inr && (!c.q.get("serviceId") || s.id === c.q.get("serviceId")))
    .flatMap((s, i) => [
      { id: i * 2 + 2, action: i % 4 === 0 ? "PRICE_CHANGED" : "PRICE_SET", previous_price_inr: i % 4 === 0 ? String(Math.round(Number(s.price_inr) * 0.9)) : null, new_price_inr: s.price_inr, source: "admin", created_at: priceSince(i), changed_by: D.DEMO_ADMIN.fullName, service_name: s.name, category_name: D.catOf(s).name },
      ...(i % 4 === 0 ? [{ id: i * 2 + 1, action: "PRICE_SET", previous_price_inr: null, new_price_inr: String(Math.round(Number(s.price_inr) * 0.9)), source: "cli", created_at: priceSince(i + 30), changed_by: null, service_name: s.name, category_name: D.catOf(s).name }] : []),
    ])
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return page(items, c.q, 10);
});

// availability, calendar, appointments
const availability = () => ({
  consultants: D.consultants, rules: D.rules, blocks: D.blocks, slotMinutes: 30, defaultDurationMinutes: 60,
  services: D.services.map((s) => ({ id: s.id, name: s.name, duration_minutes: s.duration_minutes, category_name: D.catOf(s).name, is_active: s.is_active })),
});
on("GET", "/api/admin/availability", () => availability());
on("GET", "/api/admin/availability/slots", (c) => {
  const date = c.q.get("date") ?? D.todayIST();
  const dur = Number(c.q.get("durationMinutes")) || 60;
  const wd = new Date(date + "T00:00:00Z").getUTCDay();
  const windows = D.rules.filter((r) => r.weekday === wd).map((r) => ({ start: r.start_time, end: r.end_time }));
  const taken = D.appointments.filter((a) => D.istDay(a.starts_at) === date && a.status !== "CANCELLED" && a.id !== c.q.get("excludeAppointmentId"));
  const slots: string[] = [];
  for (const w of windows) {
    const [sh, sm] = w.start.split(":").map(Number);
    const [eh, em] = w.end.split(":").map(Number);
    for (let t = sh! * 60 + sm!; t + dur <= eh! * 60 + em!; t += 30) {
      const hhmm = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
      const start = Date.parse(`${date}T${hhmm}:00+05:30`);
      const clash = taken.some((a) => Date.parse(a.starts_at) < start + dur * 60_000 && Date.parse(a.ends_at) > start);
      if (!clash && start > Date.now()) slots.push(hhmm);
    }
  }
  return { slots, windows, configured: true };
});
on("GET", "/api/admin/calendar", (c) => {
  const start = Date.parse(c.q.get("start") ?? new Date(D.NOW - 30 * 86400_000).toISOString());
  const end = Date.parse(c.q.get("end") ?? new Date(D.NOW + 30 * 86400_000).toISOString());
  const within = (iso: string) => Date.parse(iso) >= start && Date.parse(iso) < end;
  return {
    appointments: D.appointments.filter((a) => within(a.starts_at) && (!c.q.get("consultantId") || a.consultant_id === c.q.get("consultantId")) && (!c.q.get("category") || a.category_slug === c.q.get("category")) && (!c.q.get("status") || a.status === c.q.get("status"))).map(apptDto),
    blocks: D.blocks.filter((b) => Date.parse(b.ends_at) > start && Date.parse(b.starts_at) < end),
    businessHours: D.rules.map((r) => ({ weekday: r.weekday, start: r.start_time, end: r.end_time })),
    pendingFollowUps: D.followUps.filter((f) => within(f.due_at) && !["COMPLETED", "CANCELLED"].includes(f.status)).map((f) => ({ id: f.id, due_at: f.due_at, follow_up_type: f.follow_up_type, status: f.effective_status, client_name: f.client_name, client_id: f.client_id })),
  };
});
on("GET", "/api/admin/appointments/:id", (_c, [id]) => {
  const a = D.appointments.find((x) => x.id === id);
  if (!a) throw new Http(404, "NOT_FOUND", "Appointment not found.");
  return {
    appointment: apptDto(a),
    messages: skippedMsgs((m) => m.appointment_id === a.id),
    jobs: a.status === "CONFIRMED" && Date.parse(a.starts_at) > Date.now() ? [{ id: 1, kind: "APPOINTMENT_REMINDER", run_at: new Date(Date.parse(a.starts_at) - 86400_000).toISOString(), status: "SKIPPED", offset_minutes: 1440, last_error: "Demo preview — reminders are never sent" }] : [],
  };
});

// follow-ups
on("GET", "/api/admin/follow-ups", (c) => {
  const tab = c.q.get("tab") ?? c.q.get("due") ?? c.q.get("status") ?? "";
  const today = D.todayIST();
  let rows = D.followUps.filter((f) => like(c.q.get("q"), f.client_name, f.client_phone, f.booking_reference));
  const status = c.q.get("status");
  const due = c.q.get("due");
  if (status) rows = rows.filter((f) => f.effective_status === status || f.status === status);
  else if (due === "overdue") rows = rows.filter((f) => f.effective_status === "OVERDUE");
  else if (due === "today") rows = rows.filter((f) => D.istDay(f.due_at) === today && !["COMPLETED", "CANCELLED"].includes(f.status));
  else if (due === "upcoming" || due === "week") rows = rows.filter((f) => D.istDay(f.due_at) > today && !["COMPLETED", "CANCELLED"].includes(f.status));
  else if (due === "open" || (!tab && !status)) rows = rows.filter((f) => !["COMPLETED", "CANCELLED"].includes(f.status));
  rows.sort((a, b) => a.due_at.localeCompare(b.due_at));
  const open = D.followUps.filter((f) => !["COMPLETED", "CANCELLED"].includes(f.status));
  return { ...page(rows, c.q), counts: { overdue: open.filter((f) => f.effective_status === "OVERDUE").length, today: open.filter((f) => D.istDay(f.due_at) === today).length, open: open.length } };
});
on("GET", "/api/admin/follow-ups/:id", (_c, [id]) => {
  const f = D.followUps.find((x) => x.id === id);
  if (!f) throw new Http(404, "NOT_FOUND", "Follow-up not found.");
  return {
    followUp: f, messages: [], jobs: [],
    consultationHistory: D.appointments.filter((a) => a.client_id === f.client_id).map((a) => ({ id: a.id, reference: a.reference, service_name: a.service_name, starts_at: a.starts_at, status: a.status, kind: a.kind })),
  };
});

// communications & automation (nothing is ever sent)
on("GET", "/api/admin/communications", (c) => {
  const q = c.q;
  let rows = D.communications.filter((x) => like(q.get("q"), x.recipient, x.client_name, x.appointment_reference));
  if (q.get("clientId")) rows = rows.filter((x) => x.client_id === q.get("clientId"));
  if (q.get("channel")) rows = rows.filter((x) => x.channel === q.get("channel"));
  if (q.get("status")) rows = rows.filter((x) => x.status === q.get("status"));
  if (q.get("appointmentId")) rows = rows.filter((x) => x.appointment_id === q.get("appointmentId"));
  if (q.get("problems")) rows = [];
  return page(rows, q);
});
const automationSettings = {
  email_enabled: false, appointment_reminders: [{ minutes: 1440, enabled: true }, { minutes: 120, enabled: true }], follow_up_reminders: [{ minutes: 1440, enabled: true }],
  admin_alert_minutes: 60, sender_name: "Vaastava", reply_to: null, business_phone: null, business_email: null, business_address: "Mysuru, Karnataka",
};
on("GET", "/api/admin/automation/settings", () => ({ settings: automationSettings, commsMode: "disabled" }));
on("GET", "/api/admin/automation/status", () => ({
  commsMode: "disabled",
  razorpay: { configured: false, mode: "not_configured", paymentsEnabled: false, webhookConfigured: false, lastWebhookAt: null, lastPaidAt: null, failures7d: 0, test: null },
  email: { configured: false, from: null, replyTo: null, webhookConfigured: false, lastWebhookAt: null, test: null, stats: null },
  worker: { enabled: false, pendingJobs: 0, failedJobs: 0, overdueJobs: 0, stuckJobs: 0, oldestDueAt: null, healthy: false, heartbeat: null },
}));
const EVENTS = ["BOOKING_CONFIRMED", "APPOINTMENT_SCHEDULED", "APPOINTMENT_REMINDER", "APPOINTMENT_RESCHEDULED", "FOLLOW_UP_REMINDER"];
on("GET", "/api/admin/automation/templates", () => ({
  templates: EVENTS.map((ev, i) => ({ id: `tpl-e-${i}`, event: ev, channel: "EMAIL", enabled: false, email_subject: `Vaastava · {{reference}}`, email_body: "Dear {{client_name}},\n\nThis is a sample template.\n\nVaastava" })),
  variables: ["client_name", "reference", "service_name", "date", "time", "consultant_name"],
}));

// analytics
const channelsOf = (bs: D.Booking[]) => [...new Set(bs.map((b) => b.channel))];
function revenueSummary(from: string, to: string) {
  const ps = paidIn(from, to);
  const rs = refundsIn(from, to);
  const gross = sum(ps, (p) => p.amount_paise);
  const refunds = sum(rs, (p) => p.refunded_amount_paise);
  const failed = D.payments.filter((p) => p.status === "FAILED" && inDay(p.created_at, from, to)).length;
  return {
    gross, refunds, net: gross - refunds, successfulPayments: ps.length, failedPayments: failed, openOrders: D.payments.filter((p) => p.status === "CREATED" && inDay(p.created_at, from, to)).length,
    paidBookings: ps.length, avgBookingValue: ps.length ? Math.round((gross - refunds) / ps.length) : null, refundsProcessed: refunds, refundCount: rs.length, paymentSuccessRate: ratio(ps.length, ps.length + failed),
  };
}
function revenueSeries(from: string, to: string, g: string) {
  return buckets(from, to, g).map((bucket) => {
    const end = (() => {
      const all = buckets(from, to, g);
      const i = all.indexOf(bucket);
      return i + 1 < all.length ? addDays(all[i + 1]!, -1) : to;
    })();
    const s = revenueSummary(bucket < from ? from : bucket, end);
    return { bucket, gross: s.gross, refunds: s.refunds, net: s.net, payments: s.successfulPayments, paidBookings: s.paidBookings, avgBookingValue: s.avgBookingValue, failed: s.failedPayments, refundsProcessed: s.refundsProcessed, refundCount: s.refundCount };
  });
}
function byService(from: string, to: string) {
  const ps = paidIn(from, to).map((p) => ({ p, b: D.bookingById(p.booking_id)! }));
  const row = (xs: typeof ps) => {
    const gross = sum(xs, (x) => x.p.amount_paise);
    const refunds = sum(xs, (x) => x.p.refunded_amount_paise);
    return { paidBookings: xs.length, gross, refunds, net: gross - refunds, avgBookingValue: xs.length ? Math.round((gross - refunds) / xs.length) : null };
  };
  return {
    categories: D.categories.map((c) => ({ categoryId: c.id, category: c.name, ...row(ps.filter((x) => D.svcOf(x.b)!.category_id === c.id)) })).filter((r) => r.paidBookings),
    services: D.services.map((s) => ({ serviceId: s.id, category: D.catOf(s).name, service: s.name, ...row(ps.filter((x) => x.b.service_id === s.id)) })).filter((r) => r.paidBookings),
  };
}
function compareRange(r: ReturnType<typeof range>, q: Q) {
  const mode = q.get("compare") ?? "previous";
  if (mode === "none") return null;
  if (mode === "custom") return { from: q.get("compareFrom")!, to: q.get("compareTo")!, preset: "custom", label: "Comparison period", days: daysBetween(q.get("compareFrom")!, q.get("compareTo")!) };
  if (mode === "year") {
    const from = String(Number(r.from.slice(0, 4)) - 1) + r.from.slice(4);
    const to = String(Number(r.to.slice(0, 4)) - 1) + r.to.slice(4);
    return { from, to, preset: "custom", label: "Same period last year", days: daysBetween(from, to) };
  }
  const to = addDays(r.from, -1);
  return { from: addDays(to, -(r.days - 1)), to, preset: "custom", label: "Previous period", days: r.days };
}
const quality = (bs: D.Booking[]) => ({ bookings: bs.length, unknown: 0, direct: bs.filter((b) => b.channel === "DIRECT").length, consented: Math.round(bs.length * 0.78), legacy: 0 });
on("GET", "/api/admin/analytics/overview", (c) => {
  const r = range(c.q);
  const leads = leadsIn(r.from, r.to);
  const s = revenueSummary(r.from, r.to);
  const newClients = D.clients.filter((x) => inDay(x.created_at, r.from, r.to));
  const converted = leads.filter((b) => b.paid_at).length;
  return {
    range: r,
    kpis: {
      totalRevenue: sum(D.payments.filter((p) => p.paid_at && D.istDay(p.paid_at) <= r.to), (p) => p.amount_paise) - sum(D.payments.filter((p) => p.refunded_at && D.istDay(p.refunded_at) <= r.to), (p) => p.refunded_amount_paise),
      monthRevenue: net(monthStart(), D.todayIST()), periodRevenue: s.net, periodGross: s.gross, periodRefunds: s.refunds, totalClients: D.clients.filter((x) => D.istDay(x.created_at) <= r.to).length,
      newClients: newClients.length, totalBookings: leads.length, paidBookings: s.paidBookings, completed: leads.filter((b) => b.status === "COMPLETED").length, avgBookingValue: s.avgBookingValue,
      leads: leads.length, convertedLeads: converted, conversionRate: ratio(converted, leads.length),
    },
    acquisition: channelsOf(D.bookings).map((ch) => ({ channel: ch, label: D.CHANNELS[ch]!.label, clients: newClients.filter((x) => x.channel === ch).length })).filter((x) => x.clients).sort((a, b) => b.clients - a.clients),
    quality: quality(leads),
    definitions: DEFS,
  };
});
on("GET", "/api/admin/analytics/revenue", (c) => {
  const r = range(c.q);
  const g = c.q.get("granularity") || autoGran(r.days);
  const cr = compareRange(r, c.q);
  return {
    range: r, granularity: g, summary: revenueSummary(r.from, r.to), series: revenueSeries(r.from, r.to, g), byService: byService(r.from, r.to),
    compare: cr ? { range: cr, summary: revenueSummary(cr.from, cr.to), series: revenueSeries(cr.from, cr.to, g), byService: byService(cr.from, cr.to) } : null,
    definitions: DEFS,
  };
});
on("GET", "/api/admin/analytics/sources", (c) => {
  const r = range(c.q);
  const leads = leadsIn(r.from, r.to);
  const paid = paidBookingsIn(r.from, r.to);
  const rows = Object.entries(D.CHANNELS).map(([ch, meta]) => {
    const l = leads.filter((b) => b.channel === ch);
    const p = paid.filter((b) => b.channel === ch);
    const revenue = sum(p.filter((b) => b.payment_status === "PAID"), paise);
    const sessions = D.sessionsFor(ch, l.length, r.days);
    return { channel: ch, label: meta.label, group: meta.group, leads: l.length, submitted: l.filter((b) => b.status !== "DRAFT").length, convertedLeads: l.filter((b) => b.paid_at).length, conversionRate: ratio(l.filter((b) => b.paid_at).length, l.length), paidBookings: p.length, revenue, avgBookingValue: p.length ? Math.round(revenue / p.length) : null, sessions, visitors: Math.round(sessions * 0.72) };
  }).filter((x) => x.leads || x.paidBookings).sort((a, b) => b.revenue - a.revenue);
  const totals = { leads: sum(rows, (x) => x.leads), paidBookings: sum(rows, (x) => x.paidBookings), revenue: sum(rows, (x) => x.revenue), sessions: sum(rows, (x) => x.sessions), conversionRate: ratio(sum(rows, (x) => x.convertedLeads), sum(rows, (x) => x.leads)) };
  const detail = rows.map((x) => ({ channel: x.channel, label: x.label, source: D.CHANNELS[x.channel]!.utm[0] ?? D.CHANNELS[x.channel]!.referrer ?? "(direct)", medium: D.CHANNELS[x.channel]!.utm[1] ?? (x.channel === "DIRECT" ? "(none)" : "organic"), leads: x.leads, conversionRate: x.conversionRate, paidBookings: x.paidBookings, revenue: x.revenue }));
  return { range: r, model: c.q.get("model") === "LAST" ? "LAST" : "FIRST", rows, totals, detail, quality: quality(leads), definitions: DEFS };
});
on("GET", "/api/admin/analytics/acquisition", (c) => {
  const r = range(c.q);
  const newClients = D.clients.filter((x) => inDay(x.created_at, r.from, r.to));
  const leads = leadsIn(r.from, r.to);
  const chans = Object.keys(D.CHANNELS);
  return {
    newClients: chans.map((ch) => ({ channel: ch, label: D.CHANNELS[ch]!.label, clients: newClients.filter((x) => x.channel === ch).length })).filter((x) => x.clients),
    newPayingCustomers: chans.map((ch) => ({ channel: ch, label: D.CHANNELS[ch]!.label, customers: newClients.filter((x) => x.channel === ch && D.bookings.some((b) => b.client_id === x.id && b.paid_at)).length })).filter((x) => x.customers),
    trackedVisits: chans.map((ch) => {
      const s = D.sessionsFor(ch, leads.filter((b) => b.channel === ch).length, r.days);
      return { channel: ch, label: D.CHANNELS[ch]!.label, sessions: s, visitors: Math.round(s * 0.72), mobileShare: 64 + (ch.length % 5) * 2 };
    }),
    newTrackedVisitors: Math.round(sum(chans, (ch) => D.sessionsFor(ch, leads.filter((b) => b.channel === ch).length, r.days)) * 0.6),
    landingPages: [...new Set(leads.map((b) => b.landing_page))].map((p) => ({ page: p, leads: leads.filter((b) => b.landing_page === p).length, paidBookings: leads.filter((b) => b.landing_page === p && b.paid_at).length })).sort((a, b) => b.leads - a.leads),
    referrers: [...new Set(leads.map((b) => b.referrer_url).filter(Boolean))].map((u) => ({ host: new URL(u!).host, leads: leads.filter((b) => b.referrer_url === u).length, paidBookings: leads.filter((b) => b.referrer_url === u && b.paid_at).length })).sort((a, b) => b.leads - a.leads),
  };
});
const MISSING: Record<string, string[]> = {
  google_ads: ["GOOGLE_ADS_DEVELOPER_TOKEN", "GOOGLE_ADS_CLIENT_ID", "GOOGLE_ADS_CLIENT_SECRET", "GOOGLE_ADS_REFRESH_TOKEN", "GOOGLE_ADS_CUSTOMER_ID"],
  meta: ["META_ADS_ACCESS_TOKEN", "META_AD_ACCOUNT_ID"],
};
on("GET", "/api/admin/analytics/campaigns", (c) => {
  const r = range(c.q);
  const platform = c.q.get("platform") ?? "all";
  const leads = leadsIn(r.from, r.to).filter((b) => b.utm_campaign && (platform === "all" || (platform === "google_ads" ? b.channel === "PAID_GOOGLE_ADS" : b.channel === "PAID_INSTAGRAM")));
  const keys = [...new Set(leads.map((b) => b.utm_campaign!))];
  const rows = keys.map((k) => {
    const l = leads.filter((b) => b.utm_campaign === k);
    const paid = l.filter((b) => b.paid_at);
    const revenue = sum(paid.filter((b) => b.payment_status === "PAID"), paise);
    const ch = l[0]!.channel;
    return {
      key: k, campaignId: null, name: k, label: null, notes: null, metadataId: null, platformName: null, utmCampaign: k, channel: ch, channelLabel: D.CHANNELS[ch]!.label,
      source: D.CHANNELS[ch]!.utm[0], medium: D.CHANNELS[ch]!.utm[1], startDate: null, endDate: null, startDateSource: "first-seen" as const, firstSeen: D.istDay(l[l.length - 1]!.created_at),
      leads: l.length, paidBookings: paid.length, revenue, avgBookingValue: paid.length ? Math.round(revenue / paid.length) : null, conversionRate: ratio(paid.length, l.length),
      sessions: D.sessionsFor(ch, l.length, 1), ads: null, identified: false,
    };
  }).sort((a, b) => b.revenue - a.revenue);
  const meta = platform === "meta" ? { channels: ["PAID_INSTAGRAM"].map((ch) => ({ channel: ch, label: D.CHANNELS[ch]!.label, leads: leads.length, paidBookings: leads.filter((b) => b.paid_at).length, revenue: sum(leads.filter((b) => b.payment_status === "PAID"), paise), conversionRate: ratio(leads.filter((b) => b.paid_at).length, leads.length), sessions: D.sessionsFor(ch, leads.length, r.days) })), placementSpend: [] } : undefined;
  const google = platform === "google_ads" ? { bookings: leads.length, withGclid: leads.filter((b) => b.gclid).length, withBraid: 0, withoutCampaign: 0 } : undefined;
  return {
    range: r, model: c.q.get("model") ?? "LAST", platform, rows, definitions: DEFS, meta, google,
    integration: platform === "all" ? null : { platform, configured: false, missing: MISSING[platform] ?? [], accountId: null, lastRun: null, data: null },
  };
});
on("GET", "/api/admin/analytics/conversions", (c) => {
  const r = range(c.q);
  const leads = leadsIn(r.from, r.to);
  const submitted = leads.filter((b) => b.status !== "DRAFT");
  const initiated = submitted.filter((b) => D.payments.some((p) => p.booking_id === b.id));
  const paid = leads.filter((b) => b.paid_at);
  const scheduled = paid.filter((b) => ["SCHEDULED", "COMPLETED"].includes(b.status));
  const completed = paid.filter((b) => b.status === "COMPLETED");
  const st = (key: string, label: string, count: number, prev: number | null, note?: string) => ({ key, label, count, fromPrevious: prev === null ? null : ratio(count, prev), ...(note ? { note } : {}) });
  const sessions = sum(Object.keys(D.CHANNELS), (ch) => D.sessionsFor(ch, leads.filter((b) => b.channel === ch).length, r.days));
  const failed = leads.filter((b) => b.status === "PAYMENT_FAILED").length;
  return {
    range: r,
    tracked: {
      note: "Sample visitor counts — the demo preview has no real website tracking.",
      stages: [st("sessions", "Website sessions", sessions, null), st("booking_page", "Viewed a booking page", Math.round(sessions * 0.18), sessions), st("form_started", "Started the booking form", Math.round(sessions * 0.06), Math.round(sessions * 0.18)), st("submitted", "Submitted the form", submitted.length, Math.round(sessions * 0.06))],
    },
    funnel: [st("leads", "Form submitted", leads.length, null), st("payment_initiated", "Payment started", initiated.length, leads.length), st("paid", "Paid", paid.length, initiated.length), st("scheduled", "Scheduled", scheduled.length, paid.length), st("completed", "Consultation completed", completed.length, scheduled.length)],
    metrics: {
      leads: leads.length, newLeads: leads.filter((b) => D.bookings.filter((x) => x.client_id === b.client_id).length === 1).length, paidCustomers: new Set(paid.map((b) => b.client_id)).size,
      unpaidLeads: leads.length - paid.length, abandonedPayments: initiated.filter((b) => !b.paid_at && b.status !== "PAYMENT_FAILED").length, failedUnpaid: failed,
      cancelled: leads.filter((b) => b.status === "CANCELLED").length, bookingConversionRate: ratio(paid.length, leads.length), paymentSuccessRate: ratio(paid.length, initiated.length),
      transactionSuccessRate: ratio(paid.length, paid.length + failed), completionRate: ratio(completed.length, scheduled.length),
    },
    definitions: DEFS,
  };
});
on("GET", "/api/admin/analytics/services", (c) => {
  const r = range(c.q);
  const leads = leadsIn(r.from, r.to);
  const row = (bs: D.Booking[]) => {
    const paid = bs.filter((b) => b.paid_at);
    const revenue = sum(paid.filter((b) => b.payment_status === "PAID"), paise);
    const cancelled = bs.filter((b) => b.status === "CANCELLED").length;
    return { requests: bs.length, paidBookings: paid.length, completed: bs.filter((b) => b.status === "COMPLETED").length, revenue, avgTransactionValue: paid.length ? Math.round(revenue / paid.length) : null, cancellationRate: ratio(cancelled, bs.length), requestToPaidRate: ratio(paid.length, bs.length), cancelled };
  };
  return {
    range: r,
    categories: D.categories.map((cat) => ({ categoryId: cat.id, categorySlug: cat.slug, category: cat.name, ...row(leads.filter((b) => D.svcOf(b)!.category_id === cat.id)) })),
    services: D.services.map((s) => ({ serviceId: s.id, categoryId: s.category_id, category: D.catOf(s).name, service: s.name, active: s.is_active, ...row(leads.filter((b) => b.service_id === s.id)) })).filter((x) => x.requests),
    definitions: DEFS,
  };
});
on("GET", "/api/admin/analytics/customers", (c) => {
  const r = range(c.q);
  const paidAll = D.bookings.filter((b) => b.paid_at).sort((a, b) => a.paid_at!.localeCompare(b.paid_at!));
  const firstPaid = new Map<string, string>();
  for (const b of paidAll) if (!firstPaid.has(b.client_id)) firstPaid.set(b.client_id, b.paid_at!);
  const inR = paidAll.filter((b) => inDay(b.paid_at, r.from, r.to));
  const active = new Set(inR.map((b) => b.client_id));
  const newC = [...active].filter((id) => inDay(firstPaid.get(id)!, r.from, r.to));
  const repeat = inR.filter((b) => firstPaid.get(b.client_id)! < b.paid_at!);
  const lifetime = [...firstPaid.keys()].map((id) => {
    const bs = paidAll.filter((b) => b.client_id === id && D.istDay(b.paid_at!) <= r.to);
    return { id, name: D.clientById(id)!.full_name, paidBookings: bs.length, lifetimeRevenue: sum(bs.filter((b) => b.payment_status === "PAID"), paise), firstPaidAt: firstPaid.get(id)! };
  }).filter((x) => x.paidBookings);
  const revs = lifetime.map((x) => x.lifetimeRevenue).sort((a, b) => a - b);
  const seriesFrom = addDays(D.todayIST(), -330).slice(0, 8) + "01";
  const months = buckets(seriesFrom, D.todayIST(), "month");
  return {
    range: r, seriesFrom,
    summary: { activeCustomers: active.size, newCustomers: newC.length, returningCustomers: active.size - newC.length, returningRate: ratio(active.size - newC.length, active.size), paidBookings: inR.length, repeatBookings: repeat.length, newClientBookings: inR.length - repeat.length, existingClientBookings: repeat.length },
    lifetime: { customers: lifetime.length, revenue: sum(lifetime, (x) => x.lifetimeRevenue), avgLifetimeRevenue: lifetime.length ? Math.round(sum(lifetime, (x) => x.lifetimeRevenue) / lifetime.length) : null, medianLifetimeRevenue: revs.length ? revs[Math.floor(revs.length / 2)]! : null, avgBookingsPerCustomer: lifetime.length ? Math.round((sum(lifetime, (x) => x.paidBookings) / lifetime.length) * 100) / 100 : null, repeatCustomerShare: ratio(lifetime.filter((x) => x.paidBookings > 1).length, lifetime.length) },
    monthly: months.map((m, i) => {
      const end = i + 1 < months.length ? addDays(months[i + 1]!, -1) : D.todayIST();
      const bs = paidAll.filter((b) => inDay(b.paid_at, m, end));
      const nc = new Set(bs.filter((b) => inDay(firstPaid.get(b.client_id)!, m, end)).map((b) => b.client_id)).size;
      const rc = new Set(bs.filter((b) => !inDay(firstPaid.get(b.client_id)!, m, end)).map((b) => b.client_id)).size;
      return { month: m, newCustomers: nc, returningCustomers: rc, repeatBookings: bs.filter((b) => firstPaid.get(b.client_id)! < b.paid_at!).length, newClients: D.clients.filter((x) => inDay(x.created_at, m, end)).length };
    }),
    topCustomers: [...lifetime].sort((a, b) => b.lifetimeRevenue - a.lifetimeRevenue).slice(0, 10),
    acquisitionSource: Object.keys(D.CHANNELS).map((ch) => {
      const xs = lifetime.filter((x) => D.clientById(x.id)!.channel === ch);
      return { channel: ch, label: D.CHANNELS[ch]!.label, customers: xs.length, lifetimeRevenue: sum(xs, (x) => x.lifetimeRevenue) };
    }).filter((x) => x.customers),
    definitions: DEFS,
  };
});

// staff
const empDto = (e: (typeof D.employees)[number]) => ({
  ...e, conversation_id: D.conversations.find((c) => c.worker_id === e.id)?.id ?? null,
  last_message_sent_at: D.messages.filter((m) => m.senderSide === "WORKER" && convOf(m.conversationId)!.worker_id === e.id).map((m) => m.createdAt).sort().pop() ?? null,
});
on("GET", "/api/admin/employees", (c) => page(D.employees.filter((e) => like(c.q.get("q"), e.full_name, e.email, e.employee_code, e.department) && (!c.q.get("status") || e.status === c.q.get("status"))).map(empDto), c.q));
on("GET", "/api/admin/employees/:id", (_c, [id]) => {
  const e = D.employees.find((x) => x.id === id);
  if (!e) throw new Http(404, "NOT_FOUND", "Employee not found.");
  const conv = D.conversations.find((c) => c.worker_id === e.id);
  const ms = D.messages.filter((m) => m.conversationId === conv?.id);
  const sent = ms.filter((m) => m.senderSide === "WORKER");
  const recv = ms.filter((m) => m.senderSide === "ADMIN");
  return { employee: empDto(e), activity: D.employeeActivity(e), messageActivity: { sent: sent.length, received: recv.length, last_sent_at: sent.at(-1)?.createdAt ?? null, last_received_at: recv.at(-1)?.createdAt ?? null } };
});
on("GET", "/api/admin/administrators", () => ({ items: D.admins, catalogue: { "staff.manage": "Manage employees (invite, edit, suspend)", "staff.messages": "Read and reply to employee messages" } }));
on("GET", "/api/admin/staff-settings", () => ({ settings: D.staffSettings }));

// confidential messaging (admin side)
on("GET", "/api/admin/messages/conversations", () => {
  const items = D.employees.map((e) => {
    const conv = D.conversations.find((c) => c.worker_id === e.id) ?? null;
    const last = conv ? D.messages.filter((m) => m.conversationId === conv.id).at(-1) : undefined;
    return {
      employeeId: e.id, name: e.full_name, employeeCode: e.employee_code, jobTitle: e.job_title, department: e.department, status: e.status, online: e.online,
      conversationId: conv?.id ?? null, lastMessageAt: last?.createdAt ?? null, lastMessage: last?.body ?? null, lastFromMe: last?.senderSide === "ADMIN", unread: conv ? unreadIn(conv.id) : 0,
    };
  });
  items.sort((a, b) => (b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0) - (a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0) || a.name.localeCompare(b.name));
  return { items, unread: sum(items, (x) => x.unread) };
});
on("POST", "/api/admin/messages/conversations", (c) => {
  const e = D.employees.find((x) => x.id === c.body?.employeeId);
  if (!e) throw new Http(404, "NOT_FOUND", "Employee not found.");
  if (e.status !== "ACTIVE") throw new Http(409, "WORKER_UNAVAILABLE", `${e.full_name}'s account is not active.`);
  let conv = D.conversations.find((x) => x.worker_id === e.id);
  if (!conv) D.conversations.push((conv = { id: `c0e70000-0000-4000-8000-${String(Date.now()).slice(-12)}`, worker_id: e.id, created_at: new Date().toISOString() }));
  return { conversationId: conv.id };
});
on("GET", "/api/admin/messages/conversations/:id", (_c, [id]) => {
  const conv = convOf(id!);
  if (!conv) throw new Http(404, "NOT_FOUND", "Conversation not found.");
  const e = emp(conv.worker_id);
  return { conversation: { id: conv.id, createdAt: conv.created_at, employee: { id: e.id, full_name: e.full_name, employee_code: e.employee_code, job_title: e.job_title, status: e.status, online: e.online } } };
});
on("GET", "/api/admin/messages/conversations/:id/messages", (c, [id]) => {
  const before = Number(c.q.get("before")) || Infinity;
  const all = D.messages.filter((m) => m.conversationId === id && m.id < before);
  const slice = all.slice(-30);
  return { messages: slice.map(msgDto), hasMore: all.length > slice.length };
});
on("POST", "/api/admin/messages/conversations/:id/messages", (c, [id]) => {
  const conv = convOf(id!);
  if (!conv) throw new Http(404, "NOT_FOUND", "Conversation not found.");
  const e = emp(conv.worker_id);
  if (e.status !== "ACTIVE") throw new Http(409, "WORKER_UNAVAILABLE", `${e.full_name}'s account is ${e.status.toLowerCase()}. Messages cannot be delivered.`);
  const body = String(c.body?.body ?? "").trim().slice(0, 4000);
  if (!body) throw new Http(422, "VALIDATION", "Write a message.");
  const existing = D.messages.find((m) => m.clientMsgId === c.body?.clientMsgId);
  if (existing) return { message: msgDto(existing) };
  const m: D.Msg = { id: D.nextMessageId(), conversationId: conv.id, senderSide: "ADMIN", body, kind: "TEXT", clientMsgId: String(c.body?.clientMsgId ?? `demo-${Date.now()}`), createdAt: new Date().toISOString(), deliveredAt: null, readAt: null, attachments: [] };
  D.messages.push(m);
  push("message", msgDto(m), m.id);
  simulateReply(conv.id, m);
  return { message: msgDto(m) };
});
on("POST", "/api/admin/messages/conversations/:id/attachments", () => {
  throw new Http(409, "DEMO_READ_ONLY", "Demo preview: attachments are not uploaded. Sample data only.");
});
on("PATCH", "/api/admin/messages/conversations/:id/read", (c, [id]) => {
  const upTo = Number(c.body?.upTo) || Infinity;
  let marked = 0;
  for (const m of D.messages) if (m.conversationId === id && m.senderSide === "WORKER" && !m.readAt && m.id <= upTo) (m.readAt = new Date().toISOString()), marked++;
  return { marked };
});
on("GET", "/api/admin/messages/settings", () => ({ attachmentMaxMb: D.staffSettings.attachment_max_mb, allowedAttachmentTypes: D.staffSettings.allowed_attachment_types }));
on("GET", "/api/admin/messages/unread-count", () => ({ unread: D.messages.filter((m) => m.senderSide === "WORKER" && !m.readAt).length }));
on("GET", "/api/admin/messages/search", (c) => ({ results: D.messages.filter((m) => like(c.q.get("q"), m.body)).slice(-50).reverse().map(msgDto) }));
on("GET", "/api/admin/messages/notifications", () => ({ items: [], unread: 0 }));

// ── entry point ─────────────────────────────────────────────────────────────
function readBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve) => {
    if (req.method === "GET" || req.method === "HEAD") return resolve(undefined);
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size < 1_000_000) chunks.push(c);
    });
    req.on("end", () => {
      const ct = String(req.headers["content-type"] ?? "");
      if (!ct.includes("application/json")) return resolve(undefined);
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        resolve(undefined);
      }
    });
  });
}
const json = (res: ServerResponse, status: number, data: unknown) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Demo-Preview": "sample-data" });
  res.end(JSON.stringify(data));
};

export async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const method = req.method ?? "GET";
  const path = url.pathname.replace(/\/$/, "");

  if (method === "GET" && path === "/api/admin/messages/stream") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    res.write(`retry: 3000\n\n`);
    res.write(`event: ready\ndata: ${JSON.stringify({ online: true })}\n\n`);
    streams.add(res);
    const ping = setInterval(() => res.write(`: ping\n\n`), 20_000);
    req.on("close", () => (clearInterval(ping), streams.delete(res)));
    return;
  }
  const body = await readBody(req);
  try {
    if (path === "/api/health") return json(res, 200, { ok: true, demo: true, database: "none (sample data)" });
    if (path.startsWith("/api/staff")) throw new Http(403, "DEMO_ADMIN_ONLY", "The demo preview shows the administrator view only.");
    if (path.startsWith("/api/admin/analytics/export") || path.endsWith("/export.csv") || path.startsWith("/api/admin/documents/") || /\/photo$/.test(path))
      throw new Http(409, "DEMO_READ_ONLY", "Demo preview: files and exports are not available. Sample data only.");
    for (const [m, re, h] of routes) {
      if (m !== method) continue;
      const match = re.exec(path);
      if (match) return json(res, 200, await h({ method, path, q: url.searchParams, body, req, res }, match.slice(1)));
    }
    if (method === "GET") throw new Http(404, "NOT_FOUND", "Not available in the demo preview.");
    if (/test-message|retry|reconcile|confirm|reschedule|complete|refund|sync|reset-access/.test(path)) throw NOT_SENT();
    throw READ_ONLY();
  } catch (e) {
    const err = e instanceof Http ? e : new Http(500, "DEMO_ERROR", (e as Error).message);
    json(res, err.status, { error: { code: err.code, message: err.message } });
  }
}
