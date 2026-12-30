import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CalendarPlus, CheckCircle2, Lock, Repeat, Search, XCircle } from "lucide-react";
import { api, ApiError, qs } from "../lib/api";
import { useApi } from "../lib/useApi";
import { useQueryState } from "../lib/useQueryState";
import { dateTime, humanize, inr } from "../lib/format";
import { useAuth } from "../auth/AuthContext";
import { Empty, ErrorState, Field, Modal, PageHeader, Pagination, TableShell } from "../components/ui/Kit";
import { Badge } from "../components/ui/Status";
import { SearchInput } from "../components/ui/SearchInput";
import { useToast } from "../components/ui/Toast";
import { SlotPicker } from "../components/scheduling/SlotPicker";
import { FOLLOW_UP_STATUS, FOLLOW_UP_TYPES, istDate, istIso, istLabel, MSG_STATUS, type Availability } from "../components/scheduling/shared";

type FU = {
  id: string;
  client_id: string;
  booking_id: string | null;
  appointment_id: string | null;
  previous_appointment_id: string | null;
  follow_up_type: string;
  due_at: string;
  duration_minutes: number;
  status: string;
  effective_status: string;
  recommendations: string | null;
  internal_notes: string | null;
  customer_message: string | null;
  reminders: { minutes: number; enabled: boolean }[];
  customer_notifications: boolean;
  outcome_notes: string | null;
  client_name: string;
  client_phone: string;
  booking_reference: string | null;
  previous_consultation_at: string | null;
  previous_service: string | null;
  consultant_name: string | null;
  /** Phase 13: admin-set fee the client pays from their dashboard (null for roles without payments.view). */
  amount_paise: number | null;
  payment_status: "NOT_REQUIRED" | "UNPAID" | "PAID" | "REFUNDED";
  paid_at: string | null;
};
const FEE_STATUS: Record<FU["payment_status"], { label: string; tone: "neutral" | "warning" | "success" }> = {
  NOT_REQUIRED: { label: "No fee", tone: "neutral" },
  UNPAID: { label: "Payment due", tone: "warning" },
  PAID: { label: "Paid", tone: "success" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
};
/** "1,500" / "1500.50" → paise; empty → null. */
const toPaise = (v: string) => (v.trim() ? Math.round(Number(v.replace(/,/g, "")) * 100) : null);
type ListResp = { items: FU[]; page: number; pageSize: number; total: number; pages: number; counts: { overdue: number; today: number; open: number } };

const TABS = [
  { key: "open", label: "Open" },
  { key: "today", label: "Due today" },
  { key: "overdue", label: "Overdue" },
  { key: "week", label: "Next 7 days" },
  { key: "COMPLETED", label: "Completed" },
  { key: "CANCELLED", label: "Cancelled" },
];

export default function FollowUpsPage() {
  const { values: f, set, page } = useQueryState(["q", "tab"] as const);
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const tab = f.tab || "open";
  const isStatus = tab === "COMPLETED" || tab === "CANCELLED";
  const list = useApi<ListResp>(`/api/admin/follow-ups${qs({ q: f.q, ...(isStatus ? { status: tab } : { due: tab }), page, pageSize: 25 })}`);
  const openId = params.get("open");
  const newFor = params.get("new") ? { clientId: params.get("client") ?? "", appointmentId: params.get("appointment") ?? "", bookingId: params.get("booking") ?? "" } : null;
  const closeParam = (...keys: string[]) => setParams((p) => (keys.forEach((k) => p.delete(k)), p), { replace: true });
  const c = list.data?.counts;

  return (
    <div>
      <PageHeader
        title="Follow-ups"
        subtitle="Next interactions after a consultation. Private notes stay internal; only the customer message is ever sent."
        actions={<button className="btn btn-primary" onClick={() => setParams((p) => (p.set("new", "1"), p))}><CalendarPlus aria-hidden className="size-4" /> New follow-up</button>}
      />
      <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" className="chip" aria-selected={tab === t.key} aria-pressed={tab === t.key} onClick={() => set({ tab: t.key === "open" ? "" : t.key })}>
            {t.label}
            {c && t.key === "overdue" && c.overdue > 0 && <span className="ml-1.5 rounded-full bg-danger px-1.5 text-[0.7rem] text-white">{c.overdue}</span>}
            {c && t.key === "today" && c.today > 0 && <span className="ml-1.5 rounded-full bg-saffron px-1.5 text-[0.7rem] text-ink">{c.today}</span>}
          </button>
        ))}
      </div>
      <div className="card">
        <div className="border-b border-line-soft p-4">
          <SearchInput value={f.q} onChange={(q) => set({ q })} placeholder="Client, phone or booking reference" />
        </div>
        <TableShell
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          rows={list.data?.items.length ?? 0}
          cols={6}
          empty={<Empty title={tab === "overdue" ? "Nothing overdue" : "No follow-ups here"} />}
          head={<tr><th>Due (IST)</th><th>Client</th><th>Type</th><th>Related consultation</th><th>Reminders</th><th>Status</th></tr>}
        >
          {list.data?.items.map((x) => {
            const st = FOLLOW_UP_STATUS[x.effective_status] ?? FOLLOW_UP_STATUS.PENDING!;
            return (
              <tr key={x.id} className="cursor-pointer" onClick={() => setParams((p) => (p.set("open", x.id), p))}>
                <td className="whitespace-nowrap font-semibold">{istLabel(x.due_at)}</td>
                <td><span className="block font-medium">{x.client_name}</span><span className="text-xs text-ink-soft">{x.client_phone}</span></td>
                <td>{FOLLOW_UP_TYPES[x.follow_up_type]}{!x.appointment_id && <span className="block text-xs text-ink-faint">no calendar slot</span>}</td>
                <td className="text-xs text-ink-soft">{x.previous_service ?? x.booking_reference ?? "—"}</td>
                <td className="text-xs text-ink-soft">{x.reminders.filter((r) => r.enabled).map((r) => (r.minutes >= 60 ? `${r.minutes / 60}h` : `${r.minutes}m`)).join(", ") || "None"}</td>
                <td><Badge tone={st.tone}>{st.label}</Badge></td>
              </tr>
            );
          })}
        </TableShell>
        {list.data && list.data.total > 0 && <Pagination {...list.data} onPage={(p) => set({ page: p }, false)} />}
      </div>
      {newFor && <FollowUpForm prefill={newFor} onClose={() => closeParam("new", "client", "appointment", "booking")} onSaved={() => (closeParam("new", "client", "appointment", "booking"), list.reload(), toast("success", "Follow-up scheduled."))} />}
      {openId && <FollowUpDetail id={openId} onClose={() => closeParam("open")} onChanged={list.reload} />}
    </div>
  );
}

type ClientHit = { id: string; full_name: string; phone: string; email: string };
type Profile = { client: ClientHit; bookings: { id: string; reference: string; service_name: string; status: string }[]; appointments: { id: string; reference: string; service_name: string | null; starts_at: string; status: string; kind: string }[] };

const REMINDER_PRESETS = [
  { minutes: 1440, label: "1 day before" },
  { minutes: 120, label: "2 hours before" },
  { minutes: 60, label: "1 hour before" },
];

export function FollowUpForm({ prefill, onClose, onSaved }: { prefill: { clientId: string; appointmentId?: string; bookingId?: string }; onClose: () => void; onSaved: () => void }) {
  const [clientId, setClientId] = useState(prefill.clientId);
  const profile = useApi<Profile>(clientId ? `/api/admin/clients/${clientId}` : null);
  const avail = useApi<Availability>("/api/admin/availability");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ClientHit[]>([]);
  const [type, setType] = useState("PHONE_CALL");
  const [prevAppt, setPrevAppt] = useState(prefill.appointmentId ?? "");
  const [bookingId, setBookingId] = useState(prefill.bookingId ?? "");
  const [bookSlot, setBookSlot] = useState(true);
  const [consultantId, setConsultantId] = useState("");
  const [duration, setDuration] = useState(30);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [freeTime, setFreeTime] = useState("11:00");
  const [recommendations, setRecommendations] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [customerMessage, setCustomerMessage] = useState("");
  const [fee, setFee] = useState("");
  const { can } = useAuth();
  const [reminders, setReminders] = useState<number[]>([1440]);
  const [notify, setNotify] = useState(true);
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const first = avail.data?.consultants.find((c) => c.is_active);
    if (!consultantId && first) setConsultantId(first.id);
  }, [avail.data, consultantId]);
  useEffect(() => {
    if (clientId || q.trim().length < 2) return setHits([]);
    const t = setTimeout(() => api.get<{ items: ClientHit[] }>(`/api/admin/clients${qs({ q: q.trim(), pageSize: 6 })}`).then((r) => setHits(r.items), () => {}), 250);
    return () => clearTimeout(t);
  }, [q, clientId]);

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.post("/api/admin/follow-ups", {
        clientId,
        bookingId: bookingId || null,
        previousAppointmentId: prevAppt || null,
        followUpType: type,
        dueAt: istIso(date, bookSlot ? time : freeTime),
        durationMinutes: duration,
        consultantId: bookSlot ? consultantId : null,
        bookSlot,
        recommendations: recommendations || null,
        internalNotes: internalNotes || null,
        customerMessage: customerMessage || null,
        reminders: REMINDER_PRESETS.map((p) => ({ minutes: p.minutes, enabled: reminders.includes(p.minutes) })),
        notifyCustomer: notify,
        ...(can("pricing.manage") && toPaise(fee) ? { amountPaise: toPaise(fee) } : {}),
      });
      onSaved();
    } catch (e) {
      setErr(e as ApiError);
    } finally {
      setBusy(false);
    }
  };
  const ready = clientId && date && (bookSlot ? time && consultantId : freeTime);
  const history = (profile.data?.appointments ?? []).filter((a) => a.status === "COMPLETED" || a.status === "CONFIRMED");

  return (
    <Modal open wide onClose={onClose} title="Schedule a follow-up" footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!ready || busy} onClick={save}>{busy ? "Saving…" : "Schedule follow-up"}</button></>}>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-4">
          {profile.data ? (
            <div className="flex items-center justify-between rounded-xl border border-line bg-cream/60 p-3 text-sm">
              <span><span className="block font-semibold">{profile.data.client.full_name}</span><span className="text-ink-soft">{profile.data.client.phone}</span></span>
              {!prefill.clientId && <button type="button" className="text-xs font-semibold text-terracotta-ink hover:underline" onClick={() => setClientId("")}>Change</button>}
            </div>
          ) : (
            <div>
              <span className="field-label">Client</span>
              <div className="relative">
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
                <input className="input pl-9" placeholder="Search name, phone or email" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
              </div>
              {hits.length > 0 && (
                <ul className="mt-1 rounded-lg border border-line">
                  {hits.map((h) => <li key={h.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-cream" onClick={() => setClientId(h.id)}><span className="font-semibold">{h.full_name}</span> · {h.phone}</button></li>)}
                </ul>
              )}
            </div>
          )}
          {profile.data && (
            <>
              <Field label="Previous consultation">
                <select className="select" value={prevAppt} onChange={(e) => setPrevAppt(e.target.value)}>
                  <option value="">—</option>
                  {history.map((a) => <option key={a.id} value={a.id}>{istLabel(a.starts_at)} · {a.service_name ?? humanize(a.kind)}</option>)}
                </select>
              </Field>
              <Field label="Related booking">
                <select className="select" value={bookingId} onChange={(e) => setBookingId(e.target.value)}>
                  <option value="">—</option>
                  {profile.data.bookings.map((b) => <option key={b.id} value={b.id}>{b.reference} · {b.service_name}</option>)}
                </select>
              </Field>
            </>
          )}
          <Field label="Recommendations given (internal)" hint="Your record of the advice. Never sent to the customer.">
            <textarea className="textarea" rows={3} maxLength={4000} value={recommendations} onChange={(e) => setRecommendations(e.target.value)} />
          </Field>
          <Field label="Private admin notes" hint="Never sent to the customer.">
            <textarea className="textarea" rows={2} maxLength={4000} value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} />
          </Field>
        </div>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Follow-up type">
              <select className="select" value={type} onChange={(e) => setType(e.target.value)}>
                {Object.entries(FOLLOW_UP_TYPES).filter(([k]) => k !== "WHATSAPP_CHECK_IN").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Duration">
              <select className="select" value={duration} onChange={(e) => (setDuration(Number(e.target.value)), setTime(""))}>
                {[15, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
              </select>
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={bookSlot} onChange={(e) => setBookSlot(e.target.checked)} /> Reserve the consultant’s time in the calendar</label>
          {bookSlot ? (
            <>
              <Field label="Consultant">
                <select className="select" value={consultantId} onChange={(e) => (setConsultantId(e.target.value), setTime(""))}>
                  {(avail.data?.consultants ?? []).filter((c) => c.is_active).map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
                </select>
              </Field>
              {consultantId && <SlotPicker consultantId={consultantId} durationMinutes={duration} date={date} time={time} onDate={setDate} onTime={setTime} />}
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date (IST)"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
              <Field label="Time (IST)"><input type="time" className="input" value={freeTime} onChange={(e) => setFreeTime(e.target.value)} /></Field>
            </div>
          )}
          <Field label="Message to the customer" hint="Sent with the follow-up confirmation and reminders. Visible to the customer.">
            <textarea className="textarea" rows={3} maxLength={1000} value={customerMessage} onChange={(e) => setCustomerMessage(e.target.value)} placeholder="Hello, this is a reminder for your scheduled Vaastava follow-up consultation." />
          </Field>
          {can("pricing.manage") && (
            <Field label="Follow-up fee (₹)" hint="Optional. The client pays this exact amount from their dashboard; leave empty if no payment is needed.">
              <input className="input" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="e.g. 1500" />
            </Field>
          )}
          <fieldset>
            <legend className="field-label">Reminders to the customer</legend>
            <div className="flex flex-wrap gap-1.5">
              {REMINDER_PRESETS.map((p) => (
                <button key={p.minutes} type="button" className="chip" aria-pressed={reminders.includes(p.minutes)} onClick={() => setReminders((r) => (r.includes(p.minutes) ? r.filter((x) => x !== p.minutes) : [...r, p.minutes]))}>{p.label}</button>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Notify the customer — send the follow-up details now and the reminders above</label>
          <p className="-mt-2 text-xs text-ink-faint">Unticked: no customer messages or reminders for this follow-up. Internal due/overdue alerts to staff are always kept.</p>
        </div>
      </div>
      {err && <p role="alert" className="mt-4 rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{err.message}</p>}
    </Modal>
  );
}

type DetailResp = {
  followUp: FU;
  messages: { id: string; channel: string; event: string; status: string; skip_reason: string | null; error_message: string | null; created_at: string }[];
  jobs: { id: number; kind: string; run_at: string; status: string; offset_minutes: number | null }[];
  consultationHistory: { id: string; reference: string; service_name: string | null; starts_at: string; status: string; kind: string }[];
};

function FollowUpDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const d = useApi<DetailResp>(`/api/admin/follow-ups/${id}`);
  const toast = useToast();
  const navigate = useNavigate();
  const [mode, setMode] = useState<null | "reschedule" | "complete" | "cancel" | "edit">(null);
  const f = d.data?.followUp;
  const open = f && !["COMPLETED", "CANCELLED"].includes(f.status);
  const done = (msg: string) => {
    setMode(null);
    d.reload();
    onChanged();
    toast("success", msg);
  };
  const st = f ? (FOLLOW_UP_STATUS[f.effective_status] ?? FOLLOW_UP_STATUS.PENDING!) : null;

  return (
    <Modal open wide onClose={onClose} title={f ? `Follow-up · ${f.client_name}` : "Follow-up"}>
      {d.error ? <ErrorState error={d.error} /> : !f ? <div className="skeleton h-64" /> : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={st!.tone}>{st!.label}</Badge>
            {f.customer_notifications === false && <Badge tone="neutral">Customer messages off</Badge>}
            {f.payment_status !== "NOT_REQUIRED" && (
              <Badge tone={FEE_STATUS[f.payment_status].tone}>
                {FEE_STATUS[f.payment_status].label}
                {f.amount_paise !== null ? ` · ${inr(f.amount_paise)}` : ""}
              </Badge>
            )}
            <span className="text-sm font-semibold">{FOLLOW_UP_TYPES[f.follow_up_type]} · {istLabel(f.due_at)} · {f.duration_minutes} min</span>
            {f.appointment_id && <button className="text-xs font-semibold text-terracotta-ink hover:underline" onClick={() => navigate(`/calendar?appointment=${f.appointment_id}`)}>View in calendar</button>}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3 text-sm">
              <p><span className="text-xs font-semibold uppercase text-ink-faint">Client · </span><Link className="font-semibold hover:underline" to={`/clients/${f.client_id}`}>{f.client_name}</Link> · {f.client_phone}</p>
              {f.previous_service && <p><span className="text-xs font-semibold uppercase text-ink-faint">Previous consultation · </span>{f.previous_service}, {f.previous_consultation_at ? istLabel(f.previous_consultation_at) : ""}</p>}
              {f.booking_reference && <p><span className="text-xs font-semibold uppercase text-ink-faint">Booking · </span><span className="font-mono text-xs">{f.booking_reference}</span></p>}
              <div className="rounded-lg bg-butter/60 p-3"><p className="text-xs font-semibold uppercase text-ink-faint">Message to customer</p><p className="mt-1 whitespace-pre-wrap">{f.customer_message || "—"}</p></div>
              <div className="rounded-lg border border-line bg-cream/60 p-3">
                <p className="flex items-center gap-1 text-xs font-semibold uppercase text-ink-faint"><Lock aria-hidden className="size-3" /> Internal only</p>
                <p className="mt-1 text-xs font-semibold text-ink-soft">Recommendations</p><p className="whitespace-pre-wrap">{f.recommendations || "—"}</p>
                <p className="mt-2 text-xs font-semibold text-ink-soft">Private notes</p><p className="whitespace-pre-wrap">{f.internal_notes || "—"}</p>
                {f.outcome_notes && <><p className="mt-2 text-xs font-semibold text-ink-soft">Outcome</p><p className="whitespace-pre-wrap">{f.outcome_notes}</p></>}
              </div>
            </div>
            <div className="space-y-4 text-sm">
              <section>
                <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-faint">Consultation history</h3>
                {d.data!.consultationHistory.length === 0 ? <p className="text-ink-faint">None yet</p> : (
                  <ul className="space-y-1">{d.data!.consultationHistory.map((a) => <li key={a.id}>{istLabel(a.starts_at)} · {a.service_name ?? humanize(a.kind)} <span className="text-xs text-ink-faint">({humanize(a.status)})</span></li>)}</ul>
                )}
              </section>
              <section>
                <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-faint">Reminders & alerts</h3>
                <ul className="space-y-1">{d.data!.jobs.map((j) => <li key={j.id} className="flex justify-between gap-2"><span>{j.kind === "FOLLOW_UP_REMINDER" ? `Customer reminder (${j.offset_minutes! >= 60 ? `${j.offset_minutes! / 60} h` : `${j.offset_minutes} min`} before)` : j.kind === "FOLLOW_UP_DUE" ? "Admin: due" : "Admin: overdue check"}<span className="block text-xs text-ink-faint">{dateTime(j.run_at)}</span></span><span className="text-xs">{humanize(j.status)}</span></li>)}</ul>
              </section>
              <section>
                <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-faint">Messages</h3>
                {d.data!.messages.length === 0 ? <p className="text-ink-faint">None</p> : (
                  <ul className="space-y-1">{d.data!.messages.map((m) => <li key={m.id} className="flex justify-between gap-2"><span>{m.channel === "WHATSAPP" ? "WhatsApp (legacy)" : "Email"} · {humanize(m.event)}</span><Badge tone={MSG_STATUS[m.status]?.tone ?? "neutral"}>{MSG_STATUS[m.status]?.label ?? m.status}</Badge></li>)}</ul>
                )}
              </section>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-line-soft pt-4">
            {open && <button className="btn btn-accent btn-sm" onClick={() => setMode("complete")}><CheckCircle2 aria-hidden className="size-4" /> Mark completed</button>}
            {open && <button className="btn btn-ghost btn-sm" onClick={() => setMode("reschedule")}><Repeat aria-hidden className="size-4" /> Reschedule</button>}
            <button className="btn btn-ghost btn-sm" onClick={() => setMode("edit")}>Edit notes{open && f.payment_status !== "PAID" ? " / fee" : ""}</button>
            {open && <button className="btn btn-danger btn-sm" onClick={() => setMode("cancel")}><XCircle aria-hidden className="size-4" /> Cancel</button>}
          </div>
        </div>
      )}
      {f && mode === "complete" && <SimpleAction title="Complete follow-up" label="Outcome (internal)" confirmText="Mark completed" onClose={() => setMode(null)} run={(v) => api.post(`/api/admin/follow-ups/${f.id}/complete`, { outcomeNotes: v || null }).then(() => done("Follow-up completed."))} />}
      {f && mode === "cancel" && <SimpleAction title="Cancel follow-up" label="Reason (internal)" confirmText="Cancel follow-up" danger onClose={() => setMode(null)} run={(v) => api.post(`/api/admin/follow-ups/${f.id}/cancel`, { reason: v || null }).then(() => done("Follow-up cancelled; reminders stopped."))} />}
      {f && mode === "reschedule" && <RescheduleFollowUp f={f} onClose={() => setMode(null)} onDone={() => done("Follow-up rescheduled; reminders updated.")} />}
      {f && mode === "edit" && <EditNotes f={f} onClose={() => setMode(null)} onDone={() => done("Saved.")} />}
    </Modal>
  );
}

function SimpleAction({ title, label, confirmText, danger, onClose, run }: { title: string; label: string; confirmText: string; danger?: boolean; onClose: () => void; run: (v: string) => Promise<unknown> }) {
  const [v, setV] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal open onClose={onClose} title={title} footer={<><button className="btn btn-ghost" onClick={onClose}>Back</button><button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} onClick={() => run(v).catch((e) => setErr((e as ApiError).message))}>{confirmText}</button></>}>
      <Field label={label}><textarea className="textarea" rows={3} value={v} onChange={(e) => setV(e.target.value)} maxLength={4000} /></Field>
      {err && <p role="alert" className="mt-3 text-sm text-danger">{err}</p>}
    </Modal>
  );
}

function RescheduleFollowUp({ f, onClose, onDone }: { f: FU; onClose: () => void; onDone: () => void }) {
  const avail = useApi<Availability>("/api/admin/availability");
  const consultant = avail.data?.consultants.find((c) => c.full_name === f.consultant_name)?.id ?? avail.data?.consultants[0]?.id;
  const [date, setDate] = useState(istDate(f.due_at));
  const [time, setTime] = useState("");
  const [freeTime, setFreeTime] = useState("11:00");
  const [notify, setNotify] = useState(f.customer_notifications !== false);
  const [err, setErr] = useState<string | null>(null);
  const t = f.appointment_id ? time : freeTime;
  const save = () => api.post(`/api/admin/follow-ups/${f.id}/reschedule`, { dueAt: istIso(date, t), notifyCustomer: notify }).then(onDone, (e) => setErr((e as ApiError).message));
  return (
    <Modal open onClose={onClose} title="Reschedule follow-up" footer={<><button className="btn btn-ghost" onClick={onClose}>Back</button><button className="btn btn-primary" disabled={!date || !t} onClick={save}>Reschedule</button></>}>
      <div className="space-y-4">
        {f.appointment_id && consultant ? (
          <SlotPicker consultantId={consultant} durationMinutes={f.duration_minutes} date={date} time={time} onDate={setDate} onTime={setTime} excludeAppointmentId={f.appointment_id} />
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date (IST)"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Time (IST)"><input type="time" className="input" value={freeTime} onChange={(e) => setFreeTime(e.target.value)} /></Field>
          </div>
        )}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Notify the customer — send the new date and keep customer reminders on</label>
        <p className="-mt-2 text-xs text-ink-faint">Internal due/overdue alerts to staff are always kept.</p>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      </div>
    </Modal>
  );
}

function EditNotes({ f, onClose, onDone }: { f: FU; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState({ recommendations: f.recommendations ?? "", internalNotes: f.internal_notes ?? "", customerMessage: f.customer_message ?? "" });
  const [err, setErr] = useState<string | null>(null);
  const { can } = useAuth();
  const closed = ["COMPLETED", "CANCELLED"].includes(f.status);
  // The fee can change only while the follow-up is open and unpaid (the server enforces the same).
  const feeEditable = can("pricing.manage") && !closed && !["PAID", "REFUNDED"].includes(f.payment_status);
  const [fee, setFee] = useState(f.amount_paise ? String(f.amount_paise / 100) : "");
  const save = () =>
    api
      .patch(`/api/admin/follow-ups/${f.id}`, {
        recommendations: v.recommendations || null,
        internalNotes: v.internalNotes || null,
        ...(closed ? {} : { customerMessage: v.customerMessage || null }),
        ...(feeEditable && toPaise(fee) !== f.amount_paise ? { amountPaise: toPaise(fee) } : {}),
      })
      .then(onDone, (e) => setErr((e as ApiError).message));
  return (
    <Modal open onClose={onClose} title="Edit follow-up" footer={<><button className="btn btn-ghost" onClick={onClose}>Back</button><button className="btn btn-primary" onClick={save}>Save</button></>}>
      <div className="space-y-4">
        <Field label="Recommendations (internal)"><textarea className="textarea" rows={3} value={v.recommendations} onChange={(e) => setV({ ...v, recommendations: e.target.value })} /></Field>
        <Field label="Private notes (internal)"><textarea className="textarea" rows={3} value={v.internalNotes} onChange={(e) => setV({ ...v, internalNotes: e.target.value })} /></Field>
        {!closed && <Field label="Message to the customer" hint="Used in upcoming reminders."><textarea className="textarea" rows={2} value={v.customerMessage} onChange={(e) => setV({ ...v, customerMessage: e.target.value })} /></Field>}
        {feeEditable && (
          <Field label="Follow-up fee (₹)" hint="Shown on the client's dashboard with a Pay button. Empty = no payment needed.">
            <input className="input" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^\d.,]/g, ""))} />
          </Field>
        )}
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      </div>
    </Modal>
  );
}
