import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CalendarCheck2, CheckCircle2, Download, FileText, Info, RotateCcw, XCircle } from "lucide-react";
import { api, ApiError, download, qs } from "../lib/api";
import { useApi } from "../lib/useApi";
import { useAuth } from "../auth/AuthContext";
import { useQueryState } from "../lib/useQueryState";
import { date, dateTime, humanize, inr } from "../lib/format";
import { Dl, Empty, ErrorState, Field, Modal, PageHeader, Pagination, Section, TableShell } from "../components/ui/Kit";
import { BOOKING_LABEL, BookingStatus, PaymentStatus } from "../components/ui/Status";
import { SearchInput } from "../components/ui/SearchInput";
import { useToast } from "../components/ui/Toast";
import { openDocument, useCategories } from "./Clients";
import { AppointmentDialog } from "../components/scheduling/AppointmentDialog";
import { AppointmentDrawer } from "../components/scheduling/AppointmentDrawer";
import { Badge } from "../components/ui/Status";
import { APPT_STATUS, istLabel, MSG_STATUS } from "../components/scheduling/shared";

type Row = {
  id: string;
  reference: string;
  client_id: string | null;
  full_name: string;
  phone: string;
  category_name: string;
  service_name: string;
  quoted_amount_paise: number | null;
  status: string;
  payment_status: string;
  created_at: string;
  scheduled_start_at: string | null;
  pricing_type: "FIXED" | "ON_REQUEST";
  catalogue: "vastu" | "general";
};
type Page<T> = { items: T[]; page: number; pageSize: number; total: number; pages: number };

const TABS = [
  { label: "All bookings", status: "", paymentStatus: "" },
  { label: "Quote requested", status: "QUOTE_REQUESTED", paymentStatus: "" },
  { label: "Quote sent", status: "QUOTE_SENT", paymentStatus: "" },
  { label: "Pending payment", status: "PENDING_PAYMENT", paymentStatus: "" },
  { label: "Payment successful", status: "", paymentStatus: "PAID" },
  { label: "Awaiting scheduling", status: "AWAITING_ADMIN_SCHEDULING", paymentStatus: "" },
  { label: "Scheduled", status: "SCHEDULED", paymentStatus: "" },
  { label: "Completed", status: "COMPLETED", paymentStatus: "" },
  { label: "Cancelled", status: "CANCELLED", paymentStatus: "" },
];

export function BookingsPage() {
  const { values: f, set, page } = useQueryState(["q", "status", "paymentStatus", "category", "catalogue", "from", "to"] as const);
  const navigate = useNavigate();
  const categories = useCategories();
  const toast = useToast();
  const filters = { q: f.q, status: f.status, paymentStatus: f.paymentStatus, category: f.category, catalogue: f.catalogue, from: f.from, to: f.to };
  const list = useApi<Page<Row>>(`/api/admin/bookings${qs({ ...filters, page, pageSize: 25 })}`);
  const { can } = useAuth();
  const money = can("payments.view");
  const rows = list.data?.items ?? [];

  return (
    <div>
      <PageHeader
        title="Bookings"
        subtitle="Consultation requests from the website. Abandoned forms are hidden unless you filter for drafts."
        actions={
          can("bookings.export") && (
            <button className="btn btn-ghost" onClick={() => download(`/api/admin/bookings/export.csv${qs(filters)}`).then(() => toast("success", "Export downloaded."), (e) => toast("error", e.message))}>
              <Download aria-hidden className="size-4" /> Export CSV
            </button>
          )
        }
      />
      <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Booking filter">
        {TABS.map((t) => (
          <button
            key={t.label}
            role="tab"
            className="chip"
            aria-selected={f.status === t.status && f.paymentStatus === t.paymentStatus}
            aria-pressed={f.status === t.status && f.paymentStatus === t.paymentStatus}
            onClick={() => set({ status: t.status, paymentStatus: t.paymentStatus })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft p-4">
          <SearchInput value={f.q} onChange={(q) => set({ q })} placeholder="Reference, name, phone or email" />
          <select className="select w-auto" value={f.catalogue} onChange={(e) => set({ catalogue: e.target.value })} aria-label="Consultation group">
            <option value="">Vastu + general</option>
            <option value="vastu">Vastu consultations</option>
            <option value="general">General consultations</option>
          </select>
          <select className="select w-auto" value={f.category} onChange={(e) => set({ category: e.target.value })} aria-label="Category">
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>{c.name}</option>
            ))}
          </select>
          <select className="select w-auto" value={f.paymentStatus} onChange={(e) => set({ paymentStatus: e.target.value })} aria-label="Payment status">
            <option value="">Any payment status</option>
            <option value="PAID">Paid</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed</option>
            <option value="REFUNDED">Refunded</option>
            <option value="CREATED">Not started</option>
          </select>
          <select className="select w-auto" value={f.status} onChange={(e) => set({ status: e.target.value })} aria-label="Booking status">
            <option value="">Any booking status</option>
            {Object.entries(BOOKING_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <span className="flex items-center gap-1">
            <input type="date" className="input w-[9.5rem]" aria-label="Submitted from" value={f.from} onChange={(e) => set({ from: e.target.value })} />
            <span className="text-ink-faint">–</span>
            <input type="date" className="input w-[9.5rem]" aria-label="Submitted to" value={f.to} onChange={(e) => set({ to: e.target.value })} />
          </span>
        </div>
        <TableShell
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          rows={rows.length}
          cols={money ? 10 : 9}
          empty={<Empty title="No bookings match">Try another filter.</Empty>}
          head={
            <tr>
              <th>Reference</th>
              <th>Client</th>
              <th>Phone</th>
              <th>Category</th>
              <th>Service</th>
              {money && <th className="num">Amount</th>}
              <th>Payment</th>
              <th>Status</th>
              <th>Submitted</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          }
        >
          {rows.map((b) => (
            <tr key={b.id} className="cursor-pointer" onClick={() => navigate(`/bookings/${b.id}`)}>
              <td className="whitespace-nowrap font-mono text-xs">{b.reference}</td>
              <td className="font-semibold">{b.full_name}</td>
              <td className="whitespace-nowrap font-mono text-xs">{b.phone}</td>
              <td className="text-xs text-ink-soft">{b.category_name}</td>
              <td className="max-w-[14rem]">{b.service_name}</td>
              {money && <td className="num">{b.quoted_amount_paise === null ? <Badge tone="accent">On request</Badge> : inr(b.quoted_amount_paise)}</td>}
              <td><PaymentStatus status={b.payment_status} /></td>
              <td><BookingStatus status={b.status} /></td>
              <td className="whitespace-nowrap text-ink-soft">{date(b.created_at)}</td>
              <td>
                <Link to={`/bookings/${b.id}`} className="btn btn-ghost btn-sm" onClick={(e) => e.stopPropagation()}>
                  Open
                </Link>
              </td>
            </tr>
          ))}
        </TableShell>
        {list.data && list.data.total > 0 && <Pagination {...list.data} onPage={(p) => set({ page: p }, false)} />}
      </div>
    </div>
  );
}

type Detail = {
  booking: {
    id: string;
    reference: string;
    client_id: string | null;
    full_name: string;
    phone: string;
    email: string;
    message: string;
    category_name: string;
    service_name: string;
    floor_plan_rule: string;
    quoted_amount_paise: number | null;
    status: string;
    payment_status: string;
    paid_at: string | null;
    scheduled_start_at: string | null;
    utm_source: string | null;
    utm_medium: string | null;
    utm_campaign: string | null;
    landing_page: string | null;
    referrer_url: string | null;
    created_at: string;
    catalogue: "vastu" | "general";
    pricing_type: "FIXED" | "ON_REQUEST";
    form_data: { key: string; label: string; type: string; value: string }[];
    city: string | null;
    state: string | null;
    country: string | null;
    document_label: string | null;
    duration_minutes: number;
    quoted_at: string | null;
    quote_message: string | null;
    quote_accepted_at: string | null;
    quote_declined_at: string | null;
    quoted_by_name: string | null;
    assigned_to: string | null;
    assigned_consultant: string | null;
  };
  documents: { id: string; original_filename: string; mime_type: string; size_bytes: number; created_at: string }[];
  /** Only for accounts that may see payments. */
  transactions?: { id: string; provider_order_id: string; provider_payment_id: string | null; amount_paise: number; refunded_amount_paise: number; status: string; method: string | null; failure_reason: string | null; paid_at: string | null; created_at: string }[];
  events: { id: number; event_type: string; from_status: string | null; to_status: string | null; actor: string; created_at: string; admin_name: string | null; payload: Record<string, unknown> }[];
  notes: { id: string; body: string; created_at: string; author: string | null }[];
  allowedTransitions: string[];
  appointments: { id: string; reference: string; starts_at: string; ends_at: string; status: string; reschedule_count: number; consultant_name: string }[];
  messages: { id: string; channel: string; event: string; status: string; skip_reason: string | null; error_message: string | null; created_at: string }[];
};

const ACTION: Record<string, { label: string; icon: typeof CheckCircle2; cls: string }> = {
  SCHEDULED: { label: "Schedule appointment", icon: CalendarCheck2, cls: "btn-primary" },
  COMPLETED: { label: "Mark completed", icon: CheckCircle2, cls: "btn-accent" },
  AWAITING_ADMIN_SCHEDULING: { label: "Unschedule", icon: RotateCcw, cls: "btn-ghost" },
  CANCELLED: { label: "Cancel booking", icon: XCircle, cls: "btn-danger" },
};

/** datetime-local value in IST → ISO with +05:30, and back. */
const toIst = (local: string) => `${local}:00+05:30`;
const fromIso = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 16) : "");

export function BookingDetailPage() {
  const { id } = useParams();
  const d = useApi<Detail>(`/api/admin/bookings/${id}`);
  const toast = useToast();
  const [action, setAction] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [when, setWhen] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { can } = useAuth();
  const money = can("payments.view");

  if (d.error) return <div className="card"><ErrorState error={d.error} onRetry={d.reload} /></div>;
  if (!d.data) return <div className="space-y-4"><div className="skeleton h-12 w-72" /><div className="skeleton h-64" /></div>;
  const b = d.data.booking;
  const paid = b.payment_status === "PAID";

  const openAction = (a: string) => {
    setAction(a);
    setErr(null);
    setReason("");
    setWhen(a === "SCHEDULED" ? fromIso(b.scheduled_start_at) : "");
  };

  const submit = async () => {
    if (!action) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api.patch<{ refundReminder: boolean }>(`/api/admin/bookings/${b.id}/status`, {
        status: action,
        expectedStatus: b.status,
        ...(action === "SCHEDULED" && when ? { scheduledStartAt: toIst(when) } : {}),
        ...(reason.trim() ? { note: reason.trim() } : {}),
      });
      setAction(null);
      toast("success", r.refundReminder ? "Booking cancelled. Issue any refund from the Razorpay dashboard — it will appear here automatically." : "Booking updated.");
      d.reload();
    } catch (e) {
      setErr((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const addNote = async () => {
    if (!note.trim()) return;
    try {
      await api.post(`/api/admin/bookings/${b.id}/notes`, { body: note });
      setNote("");
      d.reload();
      toast("success", "Note added.");
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };

  return (
    <div>
      <Link to="/bookings" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft aria-hidden className="size-4" /> Bookings
      </Link>
      <PageHeader
        title={b.reference}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <BookingStatus status={b.status} /> <PaymentStatus status={b.payment_status} /> Submitted {dateTime(b.created_at)}
          </span>
        }
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-6 xl:col-span-2">
          <Section title="Consultation">
            <Dl
              rows={[
                ["Category", <>{b.category_name} <span className="text-xs text-ink-faint">· {b.catalogue === "general" ? "General consultation" : "Vastu"}</span></>],
                ["Consultation option", <>{b.service_name} <span className="text-xs text-ink-faint">· {b.duration_minutes} min</span></>],
                ...(money
                  ? ([[
                      b.pricing_type === "ON_REQUEST" ? "Quoted amount" : "Amount",
                      b.quoted_amount_paise === null ? <Badge tone="accent">On request — not quoted yet</Badge> : <span className="tabular font-semibold">{inr(b.quoted_amount_paise)}</span>,
                    ]] as [string, React.ReactNode][])
                  : []),
                ["Payment", <PaymentStatus status={b.payment_status} />],
                ["Appointment", b.scheduled_start_at ? <strong>{dateTime(b.scheduled_start_at)}</strong> : <span className="text-ink-soft">Not scheduled</span>],
                ...(b.city || b.state || b.country ? ([["Location", [b.city, b.state, b.country].filter(Boolean).join(", ")]] as [string, string][]) : []),
                ...(b.form_data ?? []).map((a) => [a.label, <span className="whitespace-pre-wrap">{a.type === "date" ? date(a.value) : a.value}</span>] as [string, React.ReactNode]),
                ["Customer message", <p className="whitespace-pre-wrap">{b.message}</p>],
              ]}
            />
          </Section>

          <Section title={b.document_label ?? (b.catalogue === "general" ? "Documents" : "Floor plan")}>
            {b.floor_plan_rule === "hidden" && d.data.documents.length === 0 ? (
              <p className="px-5 py-4 text-sm text-ink-soft">Not required for this consultation.</p>
            ) : d.data.documents.length === 0 ? (
              <p className="px-5 py-4 text-sm text-ink-soft">No {b.document_label ? "document" : "floor plan"} uploaded{b.floor_plan_rule === "optional" ? " (optional for this option)" : ""}.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {d.data.documents.map((doc) => (
                  <li key={doc.id} className="flex items-center gap-3 px-5 py-3">
                    <FileText aria-hidden className="size-5 text-terracotta" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{doc.original_filename}</span>
                      <span className="block text-xs text-ink-soft">{doc.mime_type} · {Math.max(1, Math.round(doc.size_bytes / 1024))} KB · uploaded {dateTime(doc.created_at)}</span>
                    </span>
                    <button className="btn btn-ghost btn-sm" onClick={() => openDocument(doc.id, toast)}>Open</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => download(`/api/admin/documents/${doc.id}?download=1`).catch((e) => toast("error", e.message))}>Download</button>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {money && d.data.transactions && (
          <Section title="Payment details">
            <TableShell
              loading={false}
              error={null}
              rows={d.data.transactions!.length}
              cols={5}
              empty={<Empty title="No payment started" />}
              head={<tr><th>Created</th><th>Razorpay order / payment</th><th>Method</th><th className="num">Amount</th><th>Status</th></tr>}
            >
              {d.data.transactions!.map((t) => (
                <tr key={t.id}>
                  <td className="whitespace-nowrap">{dateTime(t.created_at)}</td>
                  <td>
                    <Link to={`/payments/${t.id}`} className="block font-mono text-xs hover:underline">{t.provider_order_id}</Link>
                    <span className="block font-mono text-xs text-ink-soft">{t.provider_payment_id ?? "—"}</span>
                    {t.failure_reason && <span className="block text-xs text-danger">{t.failure_reason}</span>}
                  </td>
                  <td>{t.method ? humanize(t.method) : "—"}</td>
                  <td className="num">
                    {inr(t.amount_paise)}
                    {t.refunded_amount_paise > 0 && <span className="block text-xs text-info">−{inr(t.refunded_amount_paise)}</span>}
                  </td>
                  <td><PaymentStatus status={t.status} /></td>
                </tr>
              ))}
            </TableShell>
          </Section>
          )}

          <Section title="Messages to the customer" actions={can("communications.view") && <Link to={`/communications?q=${b.reference}`} className="text-xs font-semibold text-terracotta-ink hover:underline">Log</Link>}>
            {d.data.messages.length === 0 ? (
              <p className="px-5 py-4 text-sm text-ink-faint">No messages yet.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {d.data.messages.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                    <span>{m.channel === "WHATSAPP" ? "WhatsApp (legacy)" : "Email"} · {humanize(m.event)}<span className="block text-xs text-ink-faint">{dateTime(m.created_at)}{m.error_message ? ` · ${m.error_message}` : ""}</span></span>
                    <Badge tone={MSG_STATUS[m.status]?.tone ?? "neutral"}>{MSG_STATUS[m.status]?.label ?? m.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Booking history">
            <ol className="px-5 py-4">
              {d.data.events.map((e) => (
                <li key={e.id} className="relative border-l border-line pb-4 pl-5 last:pb-0">
                  <span aria-hidden className={`absolute -left-[5px] top-1.5 size-2.5 rounded-full border-2 border-surface ${e.event_type.includes("FAILED") || e.event_type.includes("INVALID") || e.event_type.includes("MISMATCH") ? "bg-danger" : "bg-terracotta"}`} />
                  <p className="text-sm">
                    <span className="font-semibold">{humanize(e.event_type)}</span>
                    {e.to_status && e.from_status !== e.to_status && <span className="text-ink-soft"> · {humanize(e.from_status ?? "")} → {humanize(e.to_status)}</span>}
                  </p>
                  <p className="text-xs text-ink-faint">{dateTime(e.created_at)} · {e.admin_name ?? humanize(e.actor)}</p>
                </li>
              ))}
            </ol>
          </Section>
        </div>

        <div className="min-w-0 space-y-6">
          {b.pricing_type === "ON_REQUEST" && can("bookings.quote") && <QuotePanel booking={b} onChanged={d.reload} />}
          <Section title="Status">
            <div className="space-y-3 p-5">
              <p className="text-sm text-ink-soft">
                Currently <BookingStatus status={b.status} />
              </p>
              {(() => {
                const live = d.data!.appointments.find((x) => x.status === "PENDING" || x.status === "CONFIRMED");
                return (
                  <>
                    {b.status === "AWAITING_ADMIN_SCHEDULING" && can("appointments.schedule") && (
                      <button className="btn btn-primary w-full justify-start" onClick={() => setScheduling(true)}>
                        <CalendarCheck2 aria-hidden className="size-4" /> Schedule appointment
                      </button>
                    )}
                    {live && (
                      <button className="w-full rounded-xl border border-line bg-cream/60 p-3 text-left hover:border-terracotta" onClick={() => setDrawer(live.id)}>
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{istLabel(live.starts_at)}</span>
                          <Badge tone={APPT_STATUS[live.status]!.tone}>{APPT_STATUS[live.status]!.label}</Badge>
                        </span>
                        <span className="mt-0.5 block text-xs text-ink-soft">{live.consultant_name} · {live.reference}{live.reschedule_count ? ` · rescheduled ×${live.reschedule_count}` : ""}</span>
                        <span className="mt-1 block text-xs font-semibold text-terracotta-ink">Reschedule, cancel or complete →</span>
                      </button>
                    )}
                  </>
                );
              })()}
              {b.status !== "COMPLETED" && b.status !== "CANCELLED" && can("bookings.edit") && <AssignConsultant bookingId={b.id} assignedTo={b.assigned_to} onChanged={d.reload} />}
              {d.data.allowedTransitions.length === 0 ? (
                <p className="text-sm text-ink-soft">This booking is closed. No further status changes.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {/* Appointment changes go through the calendar flow above; only cancelling a booking without a live appointment is here. */}
                  {d.data.allowedTransitions.filter((t) => t === "CANCELLED" && !d.data!.appointments.some((x) => x.status === "PENDING" || x.status === "CONFIRMED")).map((t) => {
                    const a = ACTION[t]!;
                    const Icon = a.icon;
                    const label = t === "SCHEDULED" && b.status === "SCHEDULED" ? "Reschedule" : a.label;
                    return (
                      <button key={t} className={`btn ${a.cls} justify-start`} onClick={() => openAction(t)}>
                        <Icon aria-hidden className="size-4" /> {label}
                      </button>
                    );
                  })}
                </div>
              )}
              {!paid && b.status !== "CANCELLED" && b.status !== "QUOTE_REQUESTED" && b.status !== "QUOTE_SENT" && (
                <p className="flex gap-2 rounded-lg bg-cream px-3 py-2 text-xs text-ink-soft">
                  <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                  Payment status is set only by verified Razorpay confirmations. A booking can be scheduled once its payment is verified.
                </p>
              )}
            </div>
          </Section>

          <Section title="Customer">
            <Dl
              rows={[
                ["Name", b.client_id ? <Link className="font-semibold hover:underline" to={`/clients/${b.client_id}`}>{b.full_name}</Link> : b.full_name],
                ["Phone", <a className="hover:underline" href={`tel:${b.phone}`}>{b.phone}</a>],
                ["Email", b.email ? <a className="hover:underline" href={`mailto:${b.email}`}>{b.email}</a> : <span className="text-ink-faint">Not provided</span>],
                ...(b.utm_source || b.landing_page ? ([["Source", [b.utm_source, b.utm_medium, b.utm_campaign].filter(Boolean).join(" / ") || b.landing_page || "—"]] as [string, string][]) : []),
              ]}
            />
          </Section>

          <Section title="Internal notes">
            <div className="space-y-2 border-b border-line-soft p-4">
              <textarea className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Visible to administrators only" aria-label="New booking note" maxLength={4000} />
              <button className="btn btn-primary btn-sm" disabled={!note.trim()} onClick={addNote}>Add note</button>
            </div>
            {d.data.notes.length === 0 ? (
              <p className="px-5 py-4 text-sm text-ink-faint">No notes yet.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {d.data.notes.map((n) => (
                  <li key={n.id} className="px-5 py-3">
                    <p className="whitespace-pre-wrap text-sm">{n.body}</p>
                    <p className="mt-1 text-xs text-ink-faint">{n.author ?? "Admin"} · {dateTime(n.created_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>

      <Modal
        open={!!action}
        onClose={() => setAction(null)}
        title={action === "SCHEDULED" ? (b.status === "SCHEDULED" ? "Reschedule appointment" : "Schedule appointment") : action ? ACTION[action]!.label : ""}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setAction(null)}>Back</button>
            <button className={`btn ${action === "CANCELLED" ? "btn-danger" : "btn-primary"}`} disabled={busy || (action === "SCHEDULED" && !when) || (action === "CANCELLED" && paid && !reason.trim())} onClick={submit}>
              {busy ? "Saving…" : "Confirm"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {action === "SCHEDULED" && (
            <Field label="Date and time (IST)" hint="The client is not notified automatically in this phase — contact them directly.">
              <input type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} />
            </Field>
          )}
          {action === "CANCELLED" && paid && (
            <p className="rounded-lg border border-saffron/50 bg-butter px-3 py-2 text-sm">
              This booking is paid{money ? ` (${inr(b.quoted_amount_paise)})` : ""}. Cancelling does not refund it — issue the refund in the Razorpay dashboard; it will be recorded here when Razorpay confirms it.
            </p>
          )}
          <Field label={action === "CANCELLED" && paid ? "Reason (required)" : "Note (optional)"}>
            <textarea className="textarea" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} />
          </Field>
          {err && <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{err}</p>}
        </div>
      </Modal>
      {scheduling && (
        <AppointmentDialog
          open
          booking={{ id: b.id, reference: b.reference, full_name: b.full_name, service_name: b.service_name, category_name: b.category_name, quoted_amount_paise: b.quoted_amount_paise, assigned_to: b.assigned_to }}
          onClose={() => setScheduling(false)}
          onSaved={(m) => (setScheduling(false), toast("success", m), d.reload())}
        />
      )}
      {drawer && <AppointmentDrawer id={drawer} toast={toast} onChanged={d.reload} onClose={() => setDrawer(null)} />}
    </div>
  );
}

type Consultant = { id: string; full_name: string; is_active: boolean };

/** Consultant who will take the booking; scheduling defaults to them. */
function AssignConsultant({ bookingId, assignedTo, onChanged }: { bookingId: string; assignedTo: string | null; onChanged: () => void }) {
  const avail = useApi<{ consultants: Consultant[] }>("/api/admin/availability");
  const toast = useToast();
  const list = (avail.data?.consultants ?? []).filter((c) => c.is_active || c.id === assignedTo);
  const change = async (v: string) => {
    try {
      await api.patch(`/api/admin/bookings/${bookingId}/assign`, { consultantId: v || null });
      toast("success", v ? "Consultant assigned." : "Assignment cleared.");
      onChanged();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };
  return (
    <Field label="Assigned consultant" hint="Used by default when the appointment is scheduled.">
      <select className="select" value={assignedTo ?? ""} onChange={(e) => change(e.target.value)} disabled={!avail.data}>
        <option value="">Not assigned</option>
        {list.map((c) => (
          <option key={c.id} value={c.id}>{c.full_name}</option>
        ))}
      </select>
    </Field>
  );
}

/** On-request consultations: send or revise a quote; the customer accepts and pays through the normal Razorpay flow. */
function QuotePanel({ booking: b, onChanged }: { booking: Detail["booking"]; onChanged: () => void }) {
  const toast = useToast();
  const editable = b.status === "QUOTE_REQUESTED" || b.status === "QUOTE_SENT";
  const [open, setOpen] = useState(b.status === "QUOTE_REQUESTED");
  const [amount, setAmount] = useState(b.quoted_amount_paise ? String(b.quoted_amount_paise / 100) : "");
  const [message, setMessage] = useState(b.quote_message ?? "");
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<{ quoteLink: string; revised: boolean }>(`/api/admin/bookings/${b.id}/quote`, { amountInr: Number(amount), message: message.trim() || undefined, notifyCustomer });
      setLink(r.quoteLink);
      setOpen(false);
      toast("success", `${r.revised ? "Quote revised" : "Quote sent"}${notifyCustomer ? " — message queued to the customer." : "."}`);
      onChanged();
    } catch (e) {
      setErr((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const state = b.quote_declined_at
    ? <Badge tone="neutral">Declined {dateTime(b.quote_declined_at)}</Badge>
    : b.quote_accepted_at
      ? <Badge tone="success">Accepted {dateTime(b.quote_accepted_at)}</Badge>
      : b.quoted_at
        ? <Badge tone="info">Sent {dateTime(b.quoted_at)}</Badge>
        : <Badge tone="warning">Awaiting quote</Badge>;

  return (
    <Section title="Quote">
      <div className="space-y-3 p-5">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {state}
          {b.quoted_amount_paise !== null && <span className="tabular font-semibold">{inr(b.quoted_amount_paise)}</span>}
        </p>
        {b.quoted_by_name && <p className="text-xs text-ink-faint">By {b.quoted_by_name}</p>}
        {b.quote_message && !open && <p className="whitespace-pre-wrap rounded-lg bg-cream px-3 py-2 text-sm">{b.quote_message}</p>}
        {link && (
          <div className="rounded-lg border border-line bg-cream/60 p-3 text-xs">
            <p className="font-semibold">Customer link (shown once)</p>
            <p className="mt-1 break-all font-mono">{link}</p>
            <button className="btn btn-ghost btn-sm mt-2" onClick={() => navigator.clipboard?.writeText(link).then(() => toast("success", "Link copied."), () => toast("error", "Copy failed."))}>
              Copy link
            </button>
            <p className="mt-1 text-ink-soft">Share it only with this customer. Revising the quote replaces it.</p>
          </div>
        )}
        {editable && !open && (
          <button className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>{b.quoted_at ? "Revise quote" : "Send quote"}</button>
        )}
        {editable && open && (
          <div className="space-y-3">
            <Field label="Fee (INR)">
              <input className="input" type="number" min={1} step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Message to the customer (optional)" hint="Included in the quote email. Never put internal notes here.">
              <textarea className="textarea" rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notifyCustomer} onChange={(e) => setNotifyCustomer(e.target.checked)} /> Send the quote to the customer (respects consent and COMMS_MODE)</label>
            {err && <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{err}</p>}
            <div className="flex gap-2">
              <button className="btn btn-primary btn-sm" disabled={busy || !(Number(amount) > 0)} onClick={send}>{busy ? "Saving…" : b.quoted_at ? "Save revised quote" : "Send quote"}</button>
              {b.quoted_at && <button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>}
            </div>
          </div>
        )}
        {!editable && b.status !== "CANCELLED" && <p className="text-xs text-ink-soft">The quote is locked once the customer starts payment.</p>}
      </div>
    </Section>
  );
}
