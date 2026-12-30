import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, CheckCircle2, ExternalLink, Repeat, XCircle } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../auth/AuthContext";
import { dateTime, humanize } from "../../lib/format";
import { Badge, PaymentStatus } from "../ui/Status";
import { Field, Modal } from "../ui/Kit";
import { SlotPicker } from "./SlotPicker";
import { TranscriptPanel } from "./TranscriptPanel";
import { emailSummary, type EmailOutcome } from "./EmailResult";
import { APPT_STATUS, istDate, istIso, istLabel, MSG_STATUS, type Appointment } from "./shared";

type Detail = {
  appointment: Appointment;
  messages: { id: string; channel: string; event: string; status: string; skip_reason: string | null; error_message: string | null; created_at: string }[];
  jobs: { id: number; kind: string; run_at: string; status: string; offset_minutes: number | null; last_error: string | null }[];
};

/** Appointment details and actions (confirm, reschedule, cancel, complete). */
export function AppointmentDrawer({ id, onClose, onChanged, toast }: { id: string; onClose: () => void; onChanged: () => void; toast: (tone: "success" | "error", text: string) => void }) {
  const d = useApi<Detail>(`/api/admin/appointments/${id}`);
  const [action, setAction] = useState<null | "reschedule" | "cancel" | "complete">(null);
  const a = d.data?.appointment;
  const done = (msg: string) => {
    setAction(null);
    d.reload();
    onChanged();
    toast("success", msg);
  };
  const isFollowUp = a?.kind === "FOLLOW_UP";
  const { can } = useAuth();
  // Paid = verified online payment (also if refunded) or a manual appointment recorded as paid. The server applies the same rule.
  const paidAppt = Boolean(a && (a.booking_payment_status === "PAID" || a.booking_payment_status === "REFUNDED" || a.manual_payment_status === "PAID"));
  const mayCancel = can("appointments.cancel") && (!paidAppt || can("appointments.cancel_paid"));

  return (
    <Modal open onClose={onClose} wide title={a ? `${a.reference}${a.kind === "FOLLOW_UP" ? " · follow-up" : ""}` : "Appointment"}>
      {!a ? (
        <div className="skeleton h-64" />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={APPT_STATUS[a.status]!.tone}>{APPT_STATUS[a.status]!.label}</Badge>
            {a.reschedule_count > 0 && <Badge tone="accent">Rescheduled ×{a.reschedule_count}</Badge>}
            {a.customer_notifications === false && <Badge tone="neutral">Customer messages off</Badge>}
            {a.source === "WEBSITE_BOOKING" && <Badge tone="neutral" dot={false}>Customer moves used {a.customer_reschedule_count}/2</Badge>}
            <Badge tone="neutral" dot={false}>{a.source === "WEBSITE_BOOKING" ? "Website booking" : a.source === "MANUAL" ? "Manual" : "Follow-up"}</Badge>
            {a.booking_payment_status ? <PaymentStatus status={a.booking_payment_status} /> : a.manual_payment_status && <Badge tone="neutral">{humanize(a.manual_payment_status)} (recorded)</Badge>}
          </div>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-ink-faint">When (IST)</dt><dd className="font-semibold">{istLabel(a.starts_at)} – {new Date(a.ends_at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })}</dd></div>
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Consultant</dt><dd>{a.consultant_name}</dd></div>
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Client</dt><dd><Link to={`/clients/${a.client_id}`} className="font-semibold hover:underline">{a.client_name}</Link><span className="block text-xs text-ink-soft">{a.client_phone}{a.client_email ? ` · ${a.client_email}` : " · no email on file"}</span></dd></div>
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Consultation</dt><dd>{a.service_name ?? "—"}{a.category_name && <span className="block text-xs text-ink-soft">{a.category_name}</span>}</dd></div>
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Booking</dt><dd>{a.booking_id ? <Link to={`/bookings/${a.booking_id}`} className="font-mono text-xs hover:underline">{a.booking_reference}</Link> : "—"}</dd></div>
            {a.follow_up_id && <div><dt className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Follow-up</dt><dd><Link to={`/follow-ups?open=${a.follow_up_id}`} className="hover:underline">Open follow-up</Link></dd></div>}
          </dl>
          {a.customer_message && <p className="rounded-lg bg-butter/60 px-3 py-2 text-sm"><span className="text-xs font-semibold uppercase text-ink-faint">To customer · </span>{a.customer_message}</p>}
          {a.internal_notes && <p className="rounded-lg bg-cream px-3 py-2 text-sm"><span className="text-xs font-semibold uppercase text-ink-faint">Internal · </span>{a.internal_notes}</p>}
          {a.cancel_reason && <p className="text-sm text-ink-soft">Cancelled: {a.cancel_reason}</p>}

          {isFollowUp ? (
            <p className="rounded-lg bg-cream px-3 py-2 text-sm">This slot belongs to a follow-up. Reschedule, complete or cancel it from the <Link className="font-semibold underline" to={`/follow-ups?open=${a.follow_up_id}`}>follow-up</Link>.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {a.status === "PENDING" && can("appointments.manage") && (
                <button className="btn btn-primary btn-sm" onClick={() => api.post<{ email: EmailOutcome }>(`/api/admin/appointments/${a.id}/confirm`, { notifyCustomer: true }).then((r) => done(`Confirmed.${emailSummary(r.email)}`), (e) => toast("error", e.message))}>
                  <CheckCircle2 aria-hidden className="size-4" /> Confirm & notify
                </button>
              )}
              {a.status === "PENDING" && can("appointments.manage") && (
                <button className="btn btn-ghost btn-sm" title="No confirmation or reminders to the customer. Internal CRM alerts still run." onClick={() => api.post(`/api/admin/appointments/${a.id}/confirm`, { notifyCustomer: false }).then(() => done("Confirmed. No customer emails or reminders will be sent."), (e) => toast("error", e.message))}>
                  <CheckCircle2 aria-hidden className="size-4" /> Confirm without notifying
                </button>
              )}
              {["PENDING", "CONFIRMED"].includes(a.status) && (
                <>
                  {can("appointments.reschedule") && <button className="btn btn-ghost btn-sm" onClick={() => setAction("reschedule")}><Repeat aria-hidden className="size-4" /> Reschedule</button>}
                  {mayCancel ? (
                    <button className="btn btn-danger btn-sm" onClick={() => setAction("cancel")}><XCircle aria-hidden className="size-4" /> Cancel</button>
                  ) : (
                    paidAppt && <span className="self-center text-xs text-ink-faint">Paid — only an administrator can cancel it.</span>
                  )}
                </>
              )}
              {a.status === "CONFIRMED" && new Date(a.starts_at) <= new Date() && can("appointments.manage") && (
                <button className="btn btn-accent btn-sm" onClick={() => setAction("complete")}><CheckCircle2 aria-hidden className="size-4" /> Mark completed</button>
              )}
              {a.status === "COMPLETED" && can("followups.manage") && (
                <Link className="btn btn-primary btn-sm" to={`/follow-ups?new=1&client=${a.client_id}&appointment=${a.id}${a.booking_id ? `&booking=${a.booking_id}` : ""}`}>
                  <CalendarClock aria-hidden className="size-4" /> Schedule follow-up
                </Link>
              )}
            </div>
          )}

          {can("transcripts.create") && a.status !== "CANCELLED" && new Date(a.starts_at) <= new Date() && <TranscriptPanel appointmentId={a.id} toast={toast} />}

          <div className="grid gap-4 md:grid-cols-2">
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">Messages</h3>
              {d.data!.messages.length === 0 ? <p className="text-sm text-ink-faint">None</p> : (
                <ul className="space-y-1.5 text-sm">
                  {d.data!.messages.map((m) => (
                    <li key={m.id} className="flex items-start justify-between gap-2">
                      <span>{m.channel === "WHATSAPP" ? "WhatsApp (legacy)" : "Email"} · {humanize(m.event)}<span className="block text-xs text-ink-faint">{dateTime(m.created_at)}{m.error_message ? ` · ${m.error_message}` : ""}</span></span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {m.channel === "EMAIL" && m.status === "FAILED" && can("automation.manage") && (
                          <button className="text-xs font-semibold text-terracotta-ink hover:underline" onClick={() => api.post<{ email: EmailOutcome }>(`/api/admin/communications/${m.id}/retry`).then((r) => done(`Retried.${emailSummary(r.email)}`), (e) => toast("error", e.message))}>Retry</button>
                        )}
                        <Badge tone={MSG_STATUS[m.status]?.tone ?? "neutral"}>{MSG_STATUS[m.status]?.label ?? m.status}</Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {can("communications.view") && <Link to={`/communications?appointmentId=${a.id}`} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-terracotta-ink hover:underline">Full log <ExternalLink aria-hidden className="size-3" /></Link>}
            </section>
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">Scheduled reminders</h3>
              {d.data!.jobs.length === 0 ? <p className="text-sm text-ink-faint">None</p> : (
                <ul className="space-y-1.5 text-sm">
                  {d.data!.jobs.map((j) => (
                    <li key={j.id} className="flex items-center justify-between gap-2">
                      <span>{j.kind === "APPOINTMENT_ADMIN_ALERT" ? "Admin alert" : `Reminder ${j.offset_minutes! >= 60 ? `${j.offset_minutes! / 60} h` : `${j.offset_minutes} min`} before`}<span className="block text-xs text-ink-faint">{dateTime(j.run_at)}</span></span>
                      <Badge tone={j.status === "DONE" ? "success" : j.status === "PENDING" ? "info" : j.status === "FAILED" ? "danger" : "neutral"}>{humanize(j.status)}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
      {a && action === "reschedule" && <RescheduleDialog a={a} onClose={() => setAction(null)} onDone={(email) => done(`Rescheduled. Old reminders cancelled; new ones scheduled.${emailSummary(email)}`)} />}
      {a && action === "cancel" && <CancelDialog a={a} onClose={() => setAction(null)} onDone={done} />}
      {a && action === "complete" && <CompleteDialog a={a} onClose={() => setAction(null)} onDone={() => done("Marked completed.")} />}
    </Modal>
  );
}

function RescheduleDialog({ a, onClose, onDone }: { a: Appointment; onClose: () => void; onDone: (email?: EmailOutcome) => void }) {
  const [date, setDate] = useState(istDate(a.starts_at));
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [notify, setNotify] = useState(a.customer_notifications !== false);
  const [err, setErr] = useState<string | null>(null);
  const duration = Math.round((new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60000);
  const save = () =>
    api.post<{ email: EmailOutcome }>(`/api/admin/appointments/${a.id}/reschedule`, { startsAt: istIso(date, time), reason: reason.trim(), customerMessage: message || null, notifyCustomer: notify }).then((r) => onDone(r.email), (e) => setErr((e as ApiError).message));
  return (
    <Modal open onClose={onClose} title="Reschedule" footer={<><button className="btn btn-ghost" onClick={onClose}>Back</button><button className="btn btn-primary" disabled={!time || !reason.trim()} onClick={save}>Reschedule</button></>}>
      <div className="space-y-4">
        <p className="text-sm text-ink-soft">Currently {istLabel(a.starts_at)} with {a.consultant_name} ({duration} min).</p>
        <SlotPicker consultantId={a.consultant_id} durationMinutes={duration} date={date} time={time} onDate={setDate} onTime={setTime} excludeAppointmentId={a.id} />
        <Field label="Reason for the change (internal, required)" hint="Recorded in the audit log with your name. Staff corrections do not use up the customer's own 2 online moves.">
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} required />
        </Field>
        <Field label="Message to the customer (optional)"><textarea className="textarea" rows={2} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Notify the customer — send the new details and keep customer reminders on</label>
        <p className="-mt-2 text-xs text-ink-faint">Unticked: no customer message or reminders for this appointment until a later choice turns them back on. Internal CRM alerts are always kept.</p>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      </div>
    </Modal>
  );
}

function CancelDialog({ a, onClose, onDone }: { a: Appointment; onClose: () => void; onDone: (msg: string) => void }) {
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [notify, setNotify] = useState(true);
  const [cancelBooking, setCancelBooking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const paid = a.booking_payment_status === "PAID" || a.booking_payment_status === "REFUNDED";
  const { can } = useAuth();
  const mayCancelBooking = can(paid ? "bookings.cancel_paid" : "bookings.cancel");
  const save = () =>
    api
      .post<{ email: EmailOutcome }>(`/api/admin/appointments/${a.id}/cancel`, { reason: reason || null, customerMessage: message || null, notifyCustomer: notify, cancelBooking })
      .then((r) => onDone((a.booking_id && !cancelBooking ? "Appointment cancelled. The booking is back in the scheduling queue." : "Appointment cancelled.") + emailSummary(r.email)), (e) => setErr((e as ApiError).message));
  return (
    <Modal open onClose={onClose} title="Cancel appointment" footer={<><button className="btn btn-ghost" onClick={onClose}>Back</button><button className="btn btn-danger" disabled={cancelBooking && paid && !reason.trim()} onClick={save}>Cancel appointment</button></>}>
      <div className="space-y-4">
        <Field label={cancelBooking && paid ? "Reason (required)" : "Reason (internal)"}><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
        <Field label="Message to the customer (optional)"><textarea className="textarea" rows={2} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Notify the customer</label>
        {a.booking_id && mayCancelBooking && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={cancelBooking} onChange={(e) => setCancelBooking(e.target.checked)} />
            <span>Also cancel the booking{paid && <span className="block text-xs text-ink-faint">It is paid — issue any refund in the Razorpay dashboard. Without this, the booking returns to the scheduling queue.</span>}</span>
          </label>
        )}
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      </div>
    </Modal>
  );
}

function CompleteDialog({ a, onClose, onDone }: { a: Appointment; onClose: () => void; onDone: () => void }) {
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState("");
  const [notify, setNotify] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const save = () => api.post(`/api/admin/appointments/${a.id}/complete`, { notes: notes || null, customerMessage: message || null, notifyCustomer: notify }).then(onDone, (e) => setErr((e as ApiError).message));
  return (
    <Modal open onClose={onClose} title="Mark consultation completed" footer={<><button className="btn btn-ghost" onClick={onClose}>Back</button><button className="btn btn-primary" onClick={save}>Mark completed</button></>}>
      <div className="space-y-4">
        <Field label="Consultation notes (internal)" hint="Admins only — never sent."><textarea className="textarea" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} /></Field>
        <Field label="Thank-you message to the customer (optional)"><textarea className="textarea" rows={2} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Send the completion message</label>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      </div>
    </Modal>
  );
}
