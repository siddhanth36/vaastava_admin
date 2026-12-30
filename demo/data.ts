/**
 * SAMPLE DATA for the local demo preview (`npm run demo`). Nothing here is real: names are illustrative, phone numbers
 * use the unassigned +91 90000 range, e-mail addresses use the reserved example.com domain, booking references start
 * with DEMO- and payment ids with pay_SAMPLE. Dates are generated relative to "now" so the dashboard always looks
 * current. This module is only ever loaded by the Vite dev server in demo mode — it is never part of a build.
 */
import { ROLE_CAPABILITIES } from "./capabilities.generated";

// ── deterministic randomness ────────────────────────────────────────────────
let seed = 20261120;
const rand = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const weighted = <T>(xs: readonly [T, number][]): T => {
  const total = xs.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [x, w] of xs) if ((r -= w) <= 0) return x;
  return xs[xs.length - 1]![0];
};

// ── IST time helpers ────────────────────────────────────────────────────────
const IST = 5.5 * 3600_000;
export const NOW = Date.now();
export const todayIST = (t = NOW) => new Date(t + IST).toISOString().slice(0, 10);
/** ISO instant for an IST wall-clock time `dayOffset` days from today. */
export const istAt = (dayOffset: number, h: number, m = 0) => {
  const d = Date.parse(todayIST() + "T00:00:00Z") + dayOffset * 86400_000 + (h * 60 + m) * 60_000 - IST;
  return new Date(d).toISOString();
};
export const istDay = (iso: string) => todayIST(Date.parse(iso));
const hoursAgo = (h: number) => new Date(NOW - h * 3600_000).toISOString();
const uuid = (prefix: string, n: number) => `${prefix.padEnd(8, "0").slice(0, 8)}-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ── catalogue (the real seeded catalogue; prices are SAMPLE placeholders) ──
export const consultants = [
  { id: uuid("c0a50000", 1), full_name: "Ravi Kushal Garagandor", email: null as string | null, is_active: true },
  { id: uuid("c0a50000", 2), full_name: "Sample Associate Consultant", email: "associate@example.com", is_active: true },
];

type Cat = { id: string; slug: string; name: string; description: string; unavailable_message: string | null; is_active: boolean; sort_order: number };
export const categories: Cat[] = [
  { id: uuid("ca7e0000", 1), slug: "home", name: "Home", description: "Houses, apartments, plots, new construction and renovation.", unavailable_message: null, is_active: true, sort_order: 1 },
  { id: uuid("ca7e0000", 2), slug: "office-commercial", name: "Office / Commercial", description: "Offices, shops, schools, colleges, hospitals and other commercial premises.", unavailable_message: null, is_active: true, sort_order: 2 },
  { id: uuid("ca7e0000", 3), slug: "factory", name: "Factory", description: "Industrial units, warehouses and production sites.", unavailable_message: "Factory consultations are arranged on request. Please call us.", is_active: true, sort_order: 3 },
  { id: uuid("ca7e0000", 4), slug: "low-income", name: "Low-income families", description: "Concessional Vastu for eligible families.", unavailable_message: null, is_active: true, sort_order: 4 },
];

type Svc = { id: string; category_id: string; code: string; name: string; description: string | null; floor_plan: "required" | "optional" | "hidden"; is_active: boolean; sort_order: number; price_inr: string | null; duration_minutes: number };
const svcRows: [string, string, string, Svc["floor_plan"], number | null, number][] = [
  ["home", "new-house-construction", "New House Construction – Idea as per your birth chart", "optional", 5100, 60],
  ["home", "existing-house-vastu", "Existing House Vastu", "required", 7500, 60],
  ["home", "existing-house-renovation", "Existing House Renovation", "required", 6500, 60],
  ["home", "flat-selection", "Flat Selection", "required", 3500, 45],
  ["home", "plot-selection-mysore", "Plot Selection (Mysore)", "optional", 3000, 45],
  ["home", "plot-selection-outside-mysore", "Plot Selection (Outside Mysore)", "optional", 4500, 45],
  ["office-commercial", "new-office-installation", "New Office Installation Guidance", "optional", 11000, 60],
  ["office-commercial", "office-renovation", "Office Renovation", "required", 9000, 60],
  ["office-commercial", "commercial-shops", "Commercial Shops Advice", "optional", 5100, 45],
  ["office-commercial", "school", "School Advice", "optional", 11000, 60],
  ["office-commercial", "college", "College Advice", "optional", 15000, 90],
  ["office-commercial", "hospital", "Hospital Advice", "optional", 15000, 90],
  ["office-commercial", "commercial-other", "Commercial Related Any Activity", "optional", 5100, 45],
  ["low-income", "advice", "Advice", "hidden", 101, 20],
  ["low-income", "existing-house-vastu", "Existing House Vastu", "required", 501, 30],
  ["low-income", "new-house-construction", "New House Construction", "optional", 501, 30],
  ["low-income", "old-house-renovation", "Old House Renovation", "required", null, 30],
];
export const services: Svc[] = svcRows.map(([slug, code, name, fp, price, dur], i) => ({
  id: uuid("5e7c0000", i + 1),
  category_id: categories.find((c) => c.slug === slug)!.id,
  code,
  name,
  description: null,
  floor_plan: fp,
  is_active: true,
  sort_order: i + 1,
  price_inr: price === null ? null : String(price),
  duration_minutes: dur,
}));
export const catOf = (s: Svc) => categories.find((c) => c.id === s.category_id)!;

// ── acquisition channels (keys match the backend classifier) ────────────────
export const CHANNELS: Record<string, { label: string; group: string; utm: [string | null, string | null]; referrer: string | null }> = {
  PAID_GOOGLE_ADS: { label: "Google Ads", group: "Paid", utm: ["google", "cpc"], referrer: "www.google.com" },
  PAID_INSTAGRAM: { label: "Instagram Ads", group: "Paid", utm: ["instagram", "paid_social"], referrer: "l.instagram.com" },
  ORGANIC_GOOGLE: { label: "Google organic search", group: "Organic search", utm: [null, null], referrer: "www.google.com" },
  SOCIAL_INSTAGRAM: { label: "Instagram (organic)", group: "Social", utm: [null, null], referrer: "l.instagram.com" },
  SOCIAL_YOUTUBE: { label: "YouTube", group: "Social", utm: [null, null], referrer: "www.youtube.com" },
  DIRECT: { label: "Direct", group: "Direct", utm: [null, null], referrer: null },
  REFERRAL: { label: "Referral", group: "Referral", utm: [null, null], referrer: "www.justdial.com" },
};
const CHANNEL_WEIGHTS: [string, number][] = [
  ["ORGANIC_GOOGLE", 30], ["PAID_GOOGLE_ADS", 22], ["DIRECT", 16], ["SOCIAL_INSTAGRAM", 11], ["PAID_INSTAGRAM", 9], ["REFERRAL", 7], ["SOCIAL_YOUTUBE", 5],
];
const CAMPAIGNS: Record<string, string[]> = { PAID_GOOGLE_ADS: ["vastu-mysore-search", "home-vastu-brand"], PAID_INSTAGRAM: ["new-home-reels", "office-vastu-carousel"] };

// ── clients ────────────────────────────────────────────────────────────────
const NAMES = [
  "Aarav Sharma", "Ananya Hegde", "Rohan Kulkarni", "Kavya Nair", "Siddharth Rao", "Priya Menon", "Arjun Reddy", "Divya Shetty",
  "Karthik Iyer", "Sneha Patil", "Vivek Gowda", "Pooja Bhat", "Nikhil Joshi", "Lakshmi Prasad", "Rahul Desai", "Meghana Kamath",
  "Aditya Pai", "Shreya Kulkarni", "Harish Murthy", "Neha Agarwal", "Suresh Babu", "Deepa Raghavan", "Manoj Shenoy", "Ritu Verma",
  "Ganesh Acharya", "Bhavana Rao", "Tarun Mehta", "Swathi Krishnan", "Pradeep Naik", "Anjali Sinha", "Varun Hebbar", "Nandini Gupta",
  "Sanjay Kumar", "Rashmi Jain", "Abhishek Bhandary", "Chaitra Gowda", "Mohan Rangan", "Keerthi Suresh", "Yash Malhotra", "Asha Devi",
  "Imran Khan", "Farah Siddiqui", "Joseph Mathew", "Teresa D'Souza", "Gurpreet Singh", "Sunil Shastry", "Vidya Bhushan", "Kiran Achar",
];
export type Client = {
  id: string; full_name: string; phone: string; email: string; status: string; created_at: string; merged_into_id: null;
  whatsapp_consent: boolean; whatsapp_consent_at: string | null; whatsapp_consent_source: string | null; whatsapp_opted_out_at: null; email_opt_out: boolean;
  channel: string;
};
export const clients: Client[] = NAMES.map((n, i) => {
  const created = hoursAgo(int(1, 200) * 24 + int(0, 23));
  const consent = rand() < 0.7;
  return {
    id: uuid("c11e0000", i + 1),
    full_name: n,
    phone: `+91 90000 ${String(10001 + i * 37).padStart(5, "0")}`,
    email: `${n.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`,
    status: "ACTIVE",
    created_at: created,
    merged_into_id: null,
    whatsapp_consent: consent,
    whatsapp_consent_at: consent ? created : null,
    whatsapp_consent_source: consent ? "BOOKING_FORM" : null,
    whatsapp_opted_out_at: null,
    email_opt_out: rand() < 0.05,
    channel: weighted(CHANNEL_WEIGHTS),
  };
});
// One deliberate near-duplicate so the "possible duplicate" workflow is visible.
clients.push({ ...clients[3]!, id: uuid("c11e0000", 99), full_name: "Kavya N.", email: "kavya.n@example.com", created_at: hoursAgo(30), channel: "DIRECT" });
export const duplicatePair = [clients[3]!.id, clients[clients.length - 1]!.id] as const;

// ── bookings, payments ──────────────────────────────────────────────────────
export type Booking = {
  id: string; reference: string; client_id: string; full_name: string; phone: string; email: string; message: string;
  service_id: string; quoted_amount_paise: number; status: string; payment_status: string; created_at: string; paid_at: string | null;
  scheduled_start_at: string | null; channel: string; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null;
  landing_page: string; referrer_url: string | null; gclid: boolean;
};
export type Payment = {
  id: string; provider: string; provider_order_id: string; provider_payment_id: string | null; amount_paise: number; refunded_amount_paise: number;
  refunded_at: string | null; currency: string; status: string; method: string | null; failure_code: string | null; failure_reason: string | null;
  paid_at: string | null; created_at: string; updated_at: string; booking_id: string;
};
const MESSAGES = [
  "We are planning to buy a flat in Vijayanagar and want to check the Vastu before booking.",
  "Our new office opens next month. Please advise on seating and entrance placement.",
  "Facing frequent health issues at home since we moved in last year.",
  "Plot is east-facing, 30x40. Want guidance before construction starts.",
  "Need Vastu advice for renovating the kitchen and pooja room.",
  "Business has slowed down after shifting the shop. Would like an assessment.",
  "",
];
export const bookings: Booking[] = [];
export const payments: Payment[] = [];
const usable = services.filter((s) => s.price_inr !== null);
for (let i = 0; i < 118; i++) {
  // More recent bookings than old ones.
  const ageH = Math.floor(Math.pow(rand(), 1.6) * 200 * 24) + int(1, 20);
  const created = hoursAgo(ageH);
  const ageD = ageH / 24;
  const c = i < clients.length ? clients[i]! : pick(clients);
  const svc = rand() < 0.62 ? pick(usable.filter((s) => catOf(s).slug === "home")) : pick(usable);
  const amount = Number(svc.price_inr) * 100;
  let status: string;
  if (ageD < 2) status = weighted([["PENDING_PAYMENT", 3], ["AWAITING_ADMIN_SCHEDULING", 4], ["DRAFT", 1], ["PAYMENT_FAILED", 1]]);
  else if (ageD < 21) status = weighted([["AWAITING_ADMIN_SCHEDULING", 2], ["SCHEDULED", 9], ["PAYMENT_FAILED", 1], ["PENDING_PAYMENT", 1]]);
  else status = weighted([["COMPLETED", 14], ["CANCELLED", 2], ["DRAFT", 1], ["PAYMENT_FAILED", 1]]);
  const paid = ["AWAITING_ADMIN_SCHEDULING", "SCHEDULED", "COMPLETED"].includes(status) || (status === "CANCELLED" && rand() < 0.6);
  const paidAt = paid ? new Date(Date.parse(created) + int(3, 40) * 60_000).toISOString() : null;
  const refunded = status === "CANCELLED" && paid;
  const pstatus = paid ? (refunded ? "REFUNDED" : "PAID") : status === "PAYMENT_FAILED" ? "FAILED" : status === "PENDING_PAYMENT" ? "PENDING" : "CREATED";
  const n = i + 1;
  const ref = `DEMO-${String(2400 + n * 7).padStart(5, "0")}`;
  const camp = CAMPAIGNS[c.channel];
  const ch = CHANNELS[c.channel]!;
  const b: Booking = {
    id: uuid("b00c0000", n), reference: ref, client_id: c.id, full_name: c.full_name, phone: c.phone, email: c.email, message: pick(MESSAGES),
    service_id: svc.id, quoted_amount_paise: amount, status, payment_status: pstatus, created_at: created, paid_at: paidAt,
    scheduled_start_at: null, channel: c.channel, utm_source: ch.utm[0], utm_medium: ch.utm[1], utm_campaign: camp ? pick(camp) : null,
    landing_page: pick(["/", "/consultation/home", "/book/home", "/price-list", "/consultation/office-commercial"]),
    referrer_url: ch.referrer ? `https://${ch.referrer}/` : null, gclid: c.channel === "PAID_GOOGLE_ADS" && rand() < 0.8,
  };
  bookings.push(b);
  if (status !== "DRAFT") {
    const method = pick(["upi", "upi", "upi", "card", "netbanking"]);
    payments.push({
      id: uuid("9a70000", payments.length + 1), provider: "razorpay",
      provider_order_id: `order_SAMPLE${String(n).padStart(6, "0")}`,
      provider_payment_id: paid || status === "PAYMENT_FAILED" ? `pay_SAMPLE${String(n).padStart(6, "0")}` : null,
      amount_paise: amount, refunded_amount_paise: refunded ? amount : 0, refunded_at: refunded ? new Date(Date.parse(paidAt!) + 2 * 86400_000).toISOString() : null,
      currency: "INR", status: paid ? (refunded ? "REFUNDED" : "PAID") : status === "PAYMENT_FAILED" ? "FAILED" : "CREATED",
      method: paid || status === "PAYMENT_FAILED" ? method : null,
      failure_code: status === "PAYMENT_FAILED" ? "BAD_REQUEST_ERROR" : null,
      failure_reason: status === "PAYMENT_FAILED" ? "Payment was cancelled by the customer (sample)" : null,
      paid_at: paidAt, created_at: new Date(Date.parse(created) + 60_000).toISOString(), updated_at: paidAt ?? created, booking_id: b.id,
    });
  }
}
bookings.sort((a, b) => b.created_at.localeCompare(a.created_at));
export const svcOf = (b: { service_id: string | null }) => services.find((s) => s.id === b.service_id) ?? null;
export const bookingById = (id: string) => bookings.find((b) => b.id === id);
export const clientById = (id: string) => clients.find((c) => c.id === id);

// ── appointments ────────────────────────────────────────────────────────────
export type Appointment = Record<string, any> & { id: string; starts_at: string; ends_at: string; status: string; client_id: string; booking_id: string | null };
export const appointments: Appointment[] = [];
let apptN = 0;
const usedSlots = new Set<string>();
function addAppt(b: Booking | null, client: Client, dayOffset: number, kind: "CONSULTATION" | "FOLLOW_UP", status: string, svc: Svc | null) {
  let h = 0, m = 0, key = "";
  for (let tries = 0; tries < 30; tries++) {
    h = pick([10, 10, 11, 11, 12, 15, 16, 17, 18]);
    m = pick([0, 30]);
    key = `${dayOffset}-${h}-${m}`;
    if (!usedSlots.has(key)) break;
  }
  usedSlots.add(key);
  const dur = svc?.duration_minutes ?? 30;
  const starts = istAt(dayOffset, h, m);
  const a: Appointment = {
    id: uuid("a9900000", ++apptN), reference: `DEMO-A${String(500 + apptN * 3).padStart(4, "0")}`, kind,
    source: kind === "FOLLOW_UP" ? "FOLLOW_UP" : b ? "WEBSITE_BOOKING" : "MANUAL", booking_id: b?.id ?? null, client_id: client.id,
    service_id: svc?.id ?? null, category_name: svc ? catOf(svc).name : null, service_name: svc?.name ?? null,
    consultant_id: consultants[rand() < 0.8 ? 0 : 1]!.id, starts_at: starts, ends_at: new Date(Date.parse(starts) + dur * 60_000).toISOString(),
    status, manual_payment_status: null, customer_message: null, internal_notes: rand() < 0.3 ? "Client prefers a call in Kannada." : null,
    reschedule_count: rand() < 0.15 ? 1 : 0, version: 1, cancel_reason: status === "CANCELLED" ? "Client requested cancellation (sample)" : null,
    completion_notes: status === "COMPLETED" ? "Discussed entrance and kitchen placement; remedies shared (sample)." : null,
    client_name: client.full_name, client_phone: client.phone, client_email: client.email, whatsapp_consent: client.whatsapp_consent,
    booking_reference: b?.reference ?? null, booking_payment_status: b?.payment_status ?? null, category_slug: svc ? catOf(svc).slug : null, follow_up_id: null,
  };
  appointments.push(a);
  if (b) b.scheduled_start_at = starts;
  return a;
}
for (const b of bookings) {
  const c = clientById(b.client_id)!;
  const ageD = Math.floor((NOW - Date.parse(b.created_at)) / 86400_000);
  if (b.status === "SCHEDULED") addAppt(b, c, int(1, 14), "CONSULTATION", rand() < 0.75 ? "CONFIRMED" : "PENDING", svcOf(b));
  if (b.status === "COMPLETED") addAppt(b, c, -Math.max(1, ageD - int(1, 6)), "CONSULTATION", "COMPLETED", svcOf(b));
}
// Make sure today has a visible agenda.
for (const b of bookings.filter((x) => x.status === "SCHEDULED").slice(0, 3)) {
  const a = appointments.find((x) => x.booking_id === b.id)!;
  const h = [11, 15, 17][appointments.indexOf(a) % 3]!;
  a.starts_at = istAt(0, h, 0);
  a.ends_at = istAt(0, h + 1, 0);
  b.scheduled_start_at = a.starts_at;
}
appointments.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
export const consultantName = (id: string) => consultants.find((c) => c.id === id)?.full_name ?? "—";

// ── follow-ups ──────────────────────────────────────────────────────────────
export type FollowUp = Record<string, any> & { id: string; client_id: string; due_at: string; status: string; effective_status: string };
export const followUps: FollowUp[] = [];
const completedAppts = appointments.filter((a) => a.status === "COMPLETED");
const FU_TYPES = ["PHONE_CALL", "VIDEO_CALL", "SITE_VISIT", "WHATSAPP_CHECK_IN", "IN_PERSON"];
for (let i = 0; i < 16; i++) {
  const prev = completedAppts[(i * 3) % completedAppts.length]!;
  const c = clientById(prev.client_id)!;
  const offset = [-4, -2, -1, 0, 0, 1, 2, 3, 5, 7, 9, 12, 14, -9, -15, 20][i]!;
  const due = istAt(offset, pick([10, 11, 16, 17]), 0);
  const status = offset < -8 ? (i % 2 ? "COMPLETED" : "CANCELLED") : offset > 0 && i % 3 === 0 ? "SCHEDULED" : "PENDING";
  const effective = status === "PENDING" && Date.parse(due) < NOW ? "OVERDUE" : status;
  followUps.push({
    id: uuid("f0110000", i + 1), client_id: c.id, booking_id: prev.booking_id, appointment_id: null, previous_appointment_id: prev.id,
    follow_up_type: pick(FU_TYPES), due_at: due, duration_minutes: 30, status, effective_status: effective,
    recommendations: "Check progress on the north-east remedies (sample).", internal_notes: null,
    customer_message: i % 4 === 0 ? "Please keep the floor plan handy for the call." : null,
    reminders: [{ minutes: 1440, enabled: true }, { minutes: 60, enabled: true }],
    outcome_notes: status === "COMPLETED" ? "Client reports improvement (sample)." : null, client_name: c.full_name, client_phone: c.phone,
    whatsapp_consent: c.whatsapp_consent, booking_reference: prev.booking_reference, previous_consultation_at: prev.starts_at,
    previous_service: prev.service_name, consultant_name: consultantName(prev.consultant_id),
  });
}

// ── availability ────────────────────────────────────────────────────────────
export const rules = [1, 2, 3, 4, 5, 6].flatMap((wd, i) => [
  { id: uuid("a7a10000", i * 2 + 1), consultant_id: null as string | null, weekday: wd, start_time: "10:00", end_time: "13:00" },
  { id: uuid("a7a10000", i * 2 + 2), consultant_id: null as string | null, weekday: wd, start_time: "15:00", end_time: "19:00" },
]);
export const blocks = [
  { id: uuid("b10c0000", 1), consultant_id: null as string | null, kind: "HOLIDAY", starts_at: istAt(10, 0, 0), ends_at: istAt(11, 0, 0), reason: "Festival holiday (sample)", consultant_name: null as string | null },
  { id: uuid("b10c0000", 2), consultant_id: consultants[0]!.id, kind: "BLOCKED", starts_at: istAt(3, 15, 0), ends_at: istAt(3, 17, 0), reason: "Site visit — out of office (sample)", consultant_name: consultants[0]!.full_name },
];

// ── notifications ───────────────────────────────────────────────────────────
export type Notification = { id: number; type: string; title: string; body: string; booking_id: string | null; client_id: string | null; appointment_id: string | null; follow_up_id: string | null; created_at: string; reference: string | null; read: boolean };
export const notifications: Notification[] = [];
let nid = 0;
for (const b of bookings.slice(0, 40)) {
  const svc = svcOf(b)!;
  if (b.payment_status === "PAID")
    notifications.push({ id: ++nid, type: "PAYMENT_SUCCESS", title: `Payment received · ${b.reference}`, body: `${b.full_name} paid ₹${(b.quoted_amount_paise / 100).toLocaleString("en-IN")} for ${svc.name} (sample).`, booking_id: b.id, client_id: b.client_id, appointment_id: null, follow_up_id: null, created_at: b.paid_at!, reference: b.reference, read: nid > 6 });
  else if (b.payment_status === "FAILED")
    notifications.push({ id: ++nid, type: "PAYMENT_FAILED", title: `Payment failed · ${b.reference}`, body: `${b.full_name}'s payment did not complete (sample).`, booking_id: b.id, client_id: b.client_id, appointment_id: null, follow_up_id: null, created_at: b.created_at, reference: b.reference, read: nid > 6 });
  else
    notifications.push({ id: ++nid, type: "NEW_BOOKING", title: `New booking · ${b.reference}`, body: `${b.full_name} requested ${svc.name} (sample).`, booking_id: b.id, client_id: b.client_id, appointment_id: null, follow_up_id: null, created_at: b.created_at, reference: b.reference, read: nid > 6 });
}
for (const f of followUps.filter((x) => x.effective_status === "OVERDUE"))
  notifications.push({ id: ++nid, type: "FOLLOW_UP_OVERDUE", title: "Follow-up overdue", body: `Follow-up with ${f.client_name} is overdue (sample).`, booking_id: null, client_id: f.client_id, appointment_id: null, follow_up_id: f.id, created_at: f.due_at, reference: null, read: false });
for (const a of appointments.filter((x) => istDay(x.starts_at) === todayIST() && x.status !== "CANCELLED"))
  notifications.push({ id: ++nid, type: "APPOINTMENT_APPROACHING", title: "Consultation today", body: `${a.client_name} at ${new Date(a.starts_at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })} (sample).`, booking_id: a.booking_id, client_id: a.client_id, appointment_id: a.id, follow_up_id: null, created_at: hoursAgo(2), reference: a.reference, read: false });
notifications.sort((a, b) => b.created_at.localeCompare(a.created_at));

// ── communication log: every row is SKIPPED — the demo never sends anything ─
export const communications = bookings
  .filter((b) => b.payment_status === "PAID")
  .slice(0, 26)
  .flatMap((b, i) => {
    const c = clientById(b.client_id)!;
    const row = (channel: "WHATSAPP" | "EMAIL", event: string) => ({
      id: uuid("c0330000", i * 2 + (channel === "EMAIL" ? 2 : 1)), channel, event, status: "SKIPPED",
      skip_reason: "DEMO_MODE", skip_reason_text: "Sample record — demo preview, no message was sent",
      error_code: null, error_message: null, recipient: channel === "EMAIL" ? c.email : c.phone,
      template_name: channel === "WHATSAPP" ? event.toLowerCase() : null, subject: channel === "EMAIL" ? `Your Vaastava consultation · ${b.reference}` : null,
      provider_message_id: null, attempts: 0, created_at: b.paid_at!, sent_at: null, delivered_at: null, read_at: null, failed_at: null,
      triggered_by: "system", client_id: c.id, client_name: c.full_name,
      appointment_id: appointments.find((a) => a.booking_id === b.id)?.id ?? null,
      appointment_reference: appointments.find((a) => a.booking_id === b.id)?.reference ?? null, booking_id: b.id,
    });
    return [row("WHATSAPP", "BOOKING_CONFIRMED"), row("EMAIL", "BOOKING_CONFIRMED")];
  });

// ── notes, audit ────────────────────────────────────────────────────────────
export const notes: { id: string; body: string; created_at: string; author: string | null; booking_id: string | null; client_id: string }[] = bookings
  .filter((b) => b.status === "COMPLETED")
  .slice(0, 12)
  .map((b, i) => ({ id: uuid("4073000", i + 1), body: pick(["Called to confirm the address for the site visit.", "Client asked for the report in Kannada.", "Shared remedies for the south-west bedroom.", "Wants a follow-up after Diwali."]) + " (sample)", created_at: b.paid_at!, author: "Demo Administrator", booking_id: b.id, client_id: b.client_id }));

// /auth/me as the real API returns it for a SUPER_ADMIN (generated from the backend's capability table).
export const DEMO_ADMIN = { id: uuid("ad010000", 1), email: "demo.admin@example.com", fullName: "Demo Administrator", role: "SUPER_ADMIN" as const, permissions: ["staff.manage", "staff.messages"], capabilities: [...ROLE_CAPABILITIES.SUPER_ADMIN] };
export const admins = [
  { id: DEMO_ADMIN.id, email: DEMO_ADMIN.email, full_name: DEMO_ADMIN.fullName, role: "SUPER_ADMIN", is_active: true, last_login_at: hoursAgo(0.1), permissions: ["staff.manage", "staff.messages"] },
  { id: uuid("ad010000", 2), email: "office.manager@example.com", full_name: "Sample Office Manager", role: "ADMIN", is_active: true, last_login_at: hoursAgo(20), permissions: ["staff.messages"] },
  { id: uuid("ad010000", 3), email: "accounts@example.com", full_name: "Sample Accounts Admin", role: "ADMIN", is_active: true, last_login_at: hoursAgo(80), permissions: [] as string[] },
];
export const auditLogs = [
  ["ADMIN_LOGIN", "admin_user", 0.1], ["BOOKING_STATUS_CHANGED", "booking", 3], ["PRICE_SET", "consultation_service", 26], ["EMPLOYEE_INVITED", "employee", 30],
  ["APPOINTMENT_SCHEDULED", "appointment", 34], ["CLIENT_UPDATED", "client", 50], ["STAFF_PERMISSIONS_CHANGED", "admin_user", 72], ["EMPLOYEE_SUSPENDED", "employee", 96],
  ["AVAILABILITY_UPDATED", "availability", 120], ["EXPORT_DOWNLOADED", "bookings", 140], ["ADMIN_LOGIN", "admin_user", 160],
].map(([action, entity, h], i) => ({ id: i + 1, actor_email: DEMO_ADMIN.email, action: action as string, entity_type: entity as string, entity_id: null, metadata: { sample: true }, ip: "127.0.0.1", created_at: hoursAgo(h as number) }));

// ── employees & confidential messaging ─────────────────────────────────────
type Emp = Record<string, any> & { id: string; full_name: string; status: string };
const empRows: [string, string, string, string, string, number][] = [
  ["Anita Rao", "Site Survey Executive", "Field operations", "ACTIVE", "+91 90000 20011", 0.2],
  ["Vikram Shetty", "Drafting Assistant", "Design", "ACTIVE", "+91 90000 20022", 5],
  ["Meera Iyer", "Client Coordinator", "Front office", "ACTIVE", "+91 90000 20033", 26],
  ["Rahul Gowda", "Accounts Assistant", "Accounts", "INVITED", "+91 90000 20044", -1],
  ["Sunita Patil", "Field Assistant", "Field operations", "SUSPENDED", "+91 90000 20055", 300],
];
export const employees: Emp[] = empRows.map(([name, title, dept, status, phone, lastLoginH], i) => ({
  id: uuid("e3900000", i + 1), email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`, full_name: name,
  employee_code: `EMP-${String(i + 1).padStart(4, "0")}`, phone, job_title: title, department: dept, status,
  status_reason: status === "SUSPENDED" ? "On extended leave (sample)" : null, status_changed_at: status === "SUSPENDED" ? hoursAgo(200) : null,
  has_photo: false, password_set: status !== "INVITED", last_login_at: lastLoginH < 0 ? null : hoursAgo(lastLoginH), created_at: hoursAgo(24 * (60 - i * 9)),
  online: i === 0,
}));
export const conversations = employees
  .filter((e) => e.status === "ACTIVE" || e.status === "SUSPENDED")
  .map((e, i) => ({ id: uuid("c0e70000", i + 1), worker_id: e.id, created_at: hoursAgo(24 * (40 - i * 5)) }));
export type Msg = { id: number; conversationId: string; senderSide: "ADMIN" | "WORKER"; body: string | null; kind: "TEXT" | "ATTACHMENT"; clientMsgId: string; createdAt: string; deliveredAt: string | null; readAt: string | null; attachments: any[]; adminName?: string };
export const messages: Msg[] = [];
const SCRIPTS: [("A" | "W"), string, number][][] = [
  [
    ["A", "Good morning Anita. Please visit the Hebbal site today and photograph the north-east corner and the main entrance.", 30],
    ["W", "Good morning. I will reach Hebbal by 11 and share the photos by afternoon.", 29.6],
    ["W", "Reached the site. The owner has kept the floor plan ready.", 27],
    ["A", "Thank you. Please also note the slope of the plot and where the water sump is.", 26.8],
    ["W", "Noted. The slope is towards the south-west and the sump is in the north-east.", 25],
    ["A", "Perfect, that is very helpful. Please upload the photos when you are back in the office.", 24.5],
    ["W", "Will do. I am heading back now.", 2.1],
    ["A", "Also, tomorrow's visit in Kuvempunagar has moved to 4 pm.", 1.2],
    ["W", "Okay, noted for 4 pm tomorrow.", 0.4],
  ],
  [
    ["A", "Vikram, please prepare the marked-up floor plan for the Jayalakshmipuram client.", 52],
    ["W", "Sure. Should I mark the 16 zones as per the usual template?", 51.5],
    ["A", "Yes, the usual template. Highlight the toilet in the north-east zone.", 51],
    ["W", "Done. I have kept the draft ready for your review.", 8],
  ],
  [
    ["A", "Meera, please confirm Saturday's consultation slots with the two pending clients.", 75],
    ["W", "Both have confirmed. One of them asked whether the session can be in Kannada.", 72],
    ["A", "Yes, that is fine. Thank you for checking.", 71],
  ],
  [["A", "Sunita, your account will be reactivated when you are back from leave.", 210]],
];
let mid = 1000;
conversations.forEach((c, i) => {
  for (const [side, body, h] of SCRIPTS[i] ?? []) {
    const at = hoursAgo(h);
    const unreadForAdmin = side === "W" && h < 3;
    messages.push({
      id: ++mid, conversationId: c.id, senderSide: side === "A" ? "ADMIN" : "WORKER", body, kind: "TEXT", clientMsgId: `seed-${mid}`, createdAt: at,
      deliveredAt: new Date(Date.parse(at) + 20_000).toISOString(), readAt: unreadForAdmin || (side === "A" && h < 1.5) ? null : new Date(Date.parse(at) + 600_000).toISOString(),
      attachments: [],
    });
  }
});
export const nextMessageId = () => ++mid;
export const staffSettings = { attachment_max_mb: 10, allowed_attachment_types: ["pdf", "jpg", "png", "docx"], staff_idle_minutes: 30, notify_admins_of_worker_messages: true };
export const employeeActivity = (e: Emp) =>
  e.status === "INVITED"
    ? [{ id: 1, action: "INVITED", created_at: e.created_at, metadata: {}, by_admin: DEMO_ADMIN.fullName }]
    : [
        { id: 4, action: "LOGIN", created_at: e.last_login_at ?? e.created_at, metadata: {}, by_admin: null },
        { id: 3, action: "MESSAGE_SENT", created_at: hoursAgo(25), metadata: {}, by_admin: null },
        { id: 2, action: "PASSWORD_SET", created_at: new Date(Date.parse(e.created_at) + 3600_000).toISOString(), metadata: {}, by_admin: null },
        { id: 1, action: "INVITED", created_at: e.created_at, metadata: {}, by_admin: DEMO_ADMIN.fullName },
        ...(e.status === "SUSPENDED" ? [{ id: 5, action: "SUSPENDED", created_at: e.status_changed_at, metadata: { reason: e.status_reason }, by_admin: DEMO_ADMIN.fullName }] : []),
      ];

/** Tracked website sessions per channel per day (sample): roughly 25–45 visits per lead. */
export const sessionsFor = (channel: string, leads: number, days: number) => Math.round(leads * (25 + (channel.length % 7) * 3) + days * (channel === "DIRECT" ? 4 : 1.5));
