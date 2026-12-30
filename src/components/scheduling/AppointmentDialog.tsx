import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { api, ApiError, qs } from "../../lib/api";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../auth/AuthContext";
import { inr } from "../../lib/format";
import { Field, Modal } from "../ui/Kit";
import { SlotPicker } from "./SlotPicker";
import { istIso, type Availability } from "./shared";
import { EmailResult, type EmailOutcome } from "./EmailResult";

type ServiceCat = { id: string; slug: string; name: string; is_active: boolean; services: { id: string; name: string; is_active: boolean; duration_minutes: number; price_inr: string | null }[] };
type ClientHit = { id: string; full_name: string; phone: string; email: string | null };
type Booking = { id: string; reference: string; full_name: string; service_name: string; category_name: string; quoted_amount_paise: number | null; assigned_to?: string | null };

/**
 * Schedules an appointment. Three entry points share it:
 *  • a paid website booking (bookingId) — client/service/payment come from the booking;
 *  • a manual booking for an existing client;
 *  • a manual booking for a new client (created, or matched on phone + email — never duplicated).
 */
export function AppointmentDialog({
  open,
  onClose,
  onSaved,
  booking,
  initialDate,
  initialTime,
  initialClient,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  booking?: Booking | null;
  initialDate?: string;
  initialTime?: string;
  initialClient?: ClientHit | null;
}) {
  const { can } = useAuth();
  const money = can("payments.view");
  const avail = useApi<Availability>(open ? "/api/admin/availability" : null);
  const svc = useApi<{ categories: ServiceCat[] }>(open && !booking ? "/api/admin/services" : null);
  const consultants = (avail.data?.consultants ?? []).filter((c) => c.is_active);

  const [mode, setMode] = useState<"existing" | "new">(initialClient ? "existing" : "new");
  const [client, setClient] = useState<ClientHit | null>(initialClient ?? null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ClientHit[]>([]);
  const [nc, setNc] = useState({ fullName: "", phone: "", email: "" });
  const [serviceId, setServiceId] = useState("");
  const [consultantId, setConsultantId] = useState("");
  const [duration, setDuration] = useState<number | "">("");
  const [date, setDate] = useState(initialDate ?? "");
  const [time, setTime] = useState(initialTime ?? "");
  const [payment, setPayment] = useState("UNPAID");
  const [customerMessage, setCustomerMessage] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [confirm, setConfirm] = useState(true);
  const [notify, setNotify] = useState(true);
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  /** After a confirmed save: what happened to the customer email (shown until "Done"). */
  const [result, setResult] = useState<{ email: EmailOutcome; message: string } | null>(null);

  useEffect(() => {
    // Default: the consultant assigned on the booking (if still active), else the first one.
    if (!consultantId && consultants[0]) setConsultantId(consultants.find((c) => c.id === booking?.assigned_to)?.id ?? consultants[0].id);
  }, [consultants, consultantId]);

  const allServices = useMemo(() => (svc.data?.categories ?? []).flatMap((c) => c.services.filter((s) => s.is_active).map((s) => ({ ...s, category: c.name }))), [svc.data]);
  const serviceDuration = booking ? undefined : allServices.find((s) => s.id === serviceId)?.duration_minutes;
  const effectiveDuration = Number(duration || serviceDuration || avail.data?.defaultDurationMinutes || 60);

  // Client search (debounced)
  useEffect(() => {
    if (mode !== "existing" || q.trim().length < 2) {
      setHits([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => api.get<{ items: ClientHit[] }>(`/api/admin/clients${qs({ q: q.trim(), pageSize: 6 })}`, ctrl.signal).then((r) => setHits(r.items), () => {}), 250);
    return () => (clearTimeout(t), ctrl.abort());
  }, [q, mode]);

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<{ email: EmailOutcome; portal: { username: string | null; created: boolean } | null }>("/api/admin/appointments", {
        ...(booking ? { bookingId: booking.id } : mode === "existing" ? { clientId: client?.id } : { newClient: nc }),
        ...(!booking ? { serviceId: serviceId || undefined, manualPaymentStatus: payment } : {}),
        consultantId,
        startsAt: istIso(date, time),
        ...(duration ? { durationMinutes: Number(duration) } : {}),
        customerMessage: customerMessage || null,
        internalNotes: internalNotes || null,
        confirm,
        notifyCustomer: notify,
      });
      // A confirmed paid booking gives the client dashboard access; a first-time client's confirmation carries the sign-in details.
      const p = r.portal;
      const portal = !p ? "" : p.created ? ` Client dashboard created (${p.username}).` : " The client already has dashboard access.";
      const message = (confirm ? "Appointment confirmed." : "Tentative appointment saved.") + portal;
      if (confirm) setResult({ email: r.email, message });
      else onSaved(message);
    } catch (e) {
      setErr(e as ApiError);
    } finally {
      setBusy(false);
    }
  };

  const clientReady = booking || (mode === "existing" ? !!client : nc.fullName.trim().length > 1 && nc.phone.trim());
  const ready = clientReady && (booking || serviceId) && consultantId && date && time;

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={booking ? `Schedule ${booking.reference}` : "New appointment"}
      footer={
        result ? (
          <button className="btn btn-primary" onClick={() => onSaved(result.message)}>Done</button>
        ) : (
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!ready || busy} onClick={save}>
            {busy ? "Saving…" : confirm ? "Confirm appointment" : "Save as tentative"}
          </button>
        </>
        )
      }
    >
      {result ? (
        <div className="space-y-3">
          <p className="text-sm font-semibold">{result.message}</p>
          <EmailResult outcome={result.email} onChange={(email) => setResult({ ...result, email })} />
        </div>
      ) : (
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-4">
          {booking ? (
            <div className="rounded-xl border border-line bg-cream/60 p-4 text-sm">
              <p className="font-semibold">{booking.full_name}</p>
              <p className="text-ink-soft">{booking.category_name} · {booking.service_name}</p>
              <p className="mt-1 text-xs text-success">Paid online{money ? ` · ${inr(booking.quoted_amount_paise)}` : ""} (verified)</p>
            </div>
          ) : (
            <>
              <div className="flex gap-1.5" role="tablist" aria-label="Client">
                <button type="button" className="chip" aria-pressed={mode === "existing"} onClick={() => setMode("existing")}>Existing client</button>
                <button type="button" className="chip" aria-pressed={mode === "new"} onClick={() => setMode("new")}>New client</button>
              </div>
              {mode === "existing" ? (
                client ? (
                  <div className="flex items-center justify-between rounded-xl border border-line bg-cream/60 p-3 text-sm">
                    <span><span className="block font-semibold">{client.full_name}</span><span className="text-ink-soft">{client.phone}{client.email ? ` · ${client.email}` : " · no email"}</span></span>
                    <button type="button" className="text-xs font-semibold text-terracotta-ink hover:underline" onClick={() => setClient(null)}>Change</button>
                  </div>
                ) : (
                  <div>
                    <div className="relative">
                      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
                      <input className="input pl-9" placeholder="Search name, phone or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search clients" autoFocus />
                    </div>
                    {hits.length > 0 && (
                      <ul className="mt-1 max-h-48 overflow-auto rounded-lg border border-line">
                        {hits.map((h) => (
                          <li key={h.id}>
                            <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-cream" onClick={() => setClient(h)}>
                              <span className="font-semibold">{h.full_name}</span> <span className="text-ink-soft">· {h.phone}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              ) : (
                <div className="grid gap-3">
                  <Field label="Client name" error={err?.fields["newClient.fullName"]}><input className="input" value={nc.fullName} onChange={(e) => setNc({ ...nc, fullName: e.target.value })} /></Field>
                  <Field label="Phone" error={err?.fields["newClient.phone"]}><input className="input" inputMode="tel" value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} placeholder="98450 12345" /></Field>
                  <Field label="Email (optional)" error={err?.fields["newClient.email"]}><input className="input" type="email" value={nc.email} onChange={(e) => setNc({ ...nc, email: e.target.value })} /></Field>
                  <p className="text-xs text-ink-faint">If a client with this exact phone and email (or this phone and no email) exists, the appointment is added to their profile instead of creating a duplicate.</p>
                </div>
              )}
              <Field label="Consultation type">
                <select className="select" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
                  <option value="">Choose…</option>
                  {(svc.data?.categories ?? []).filter((c) => c.services.some((s) => s.is_active)).map((c) => (
                    <optgroup key={c.id} label={c.name}>
                      {c.services.filter((s) => s.is_active).map((s) => (
                        <option key={s.id} value={s.id}>{s.name} · {s.duration_minutes} min</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </Field>
              <Field label="Payment status" hint="Recorded for reference only. Online revenue counts verified Razorpay payments.">
                <select className="select" value={payment} onChange={(e) => setPayment(e.target.value)}>
                  <option value="UNPAID">Unpaid</option>
                  <option value="PENDING">Payment pending</option>
                  {can("payments.record_manual") && <option value="PAID">Paid (offline)</option>}
                  <option value="NOT_APPLICABLE">Not applicable</option>
                </select>
              </Field>
            </>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Consultant">
              <select className="select" value={consultantId} onChange={(e) => (setConsultantId(e.target.value), setTime(""))}>
                {consultants.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
              </select>
            </Field>
            <Field label="Duration">
              <select className="select" value={duration} onChange={(e) => (setDuration(e.target.value ? Number(e.target.value) : ""), setTime(""))}>
                <option value="">Default ({serviceDuration ?? avail.data?.defaultDurationMinutes ?? 60} min)</option>
                {[15, 30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m} min</option>)}
              </select>
            </Field>
          </div>
        </div>

        <div className="space-y-4">
          {consultantId && <SlotPicker consultantId={consultantId} durationMinutes={effectiveDuration} date={date} time={time} onDate={setDate} onTime={setTime} />}
          <Field label="Message to the customer (optional)" hint="Included in the confirmation. Visible to the customer.">
            <textarea className="textarea" rows={2} maxLength={1000} value={customerMessage} onChange={(e) => setCustomerMessage(e.target.value)} />
          </Field>
          <Field label="Internal notes (optional)" hint="Admins only. Never sent to the customer.">
            <textarea className="textarea" rows={2} maxLength={4000} value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> Confirm now (otherwise held as tentative)</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notify} disabled={!confirm} onChange={(e) => setNotify(e.target.checked)} /> Email the customer — confirmation and reminders (first-time clients also get their dashboard sign-in details)</label>
          <p className="-mt-2 text-xs text-ink-faint">Unticked: no customer emails or reminders for this appointment. Internal CRM alerts are always kept.</p>
        </div>
      </div>
      )}
      {err && <p role="alert" className="mt-4 rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{err.message}</p>}
    </Modal>
  );
}
