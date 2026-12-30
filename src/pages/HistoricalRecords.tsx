import { useState, type FormEvent } from "react";
import { History, Lock } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useApi } from "../lib/useApi";
import { date, dateTime, humanize, inr } from "../lib/format";
import { Field, Modal, Section } from "../components/ui/Kit";
import { Badge } from "../components/ui/Status";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/ui/Toast";

type Consultation = { id: string; consulted_on: string | null; service_label: string | null; consultant_label: string | null; notes: string | null; created_at: string; created_by_name: string | null };
type Payment = {
  id: string;
  historical_consultation_id: string | null;
  amount_paise: number;
  paid_on: string | null;
  method: string;
  original_reference: string | null;
  notes: string | null;
  verified: boolean;
  verified_at: string | null;
  created_by_name: string | null;
  verified_by_name: string | null;
};
type Resp = { consultations: Consultation[]; payments?: Payment[] };
const METHODS = ["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "CARD", "ONLINE_LEGACY", "OTHER"] as const;

/**
 * Records from before the website booking system. Historical payments are kept apart from Razorpay payments: they are
 * never shown as live payments, never mark a booking paid, and are only visible/editable with the payment capabilities.
 */
export function HistoricalRecords({ clientId }: { clientId: string }) {
  const d = useApi<Resp>(`/api/admin/historical/clients/${clientId}`);
  const { can } = useAuth();
  const toast = useToast();
  const [dialog, setDialog] = useState<null | "consultation" | "payment">(null);
  const done = (msg: string) => (setDialog(null), d.reload(), toast("success", msg));
  const label = (id: string | null) => {
    const c = d.data?.consultations.find((x) => x.id === id);
    return c ? `${c.consulted_on ? date(c.consulted_on) : "undated"} · ${c.service_label ?? "consultation"}` : null;
  };

  return (
    <Section
      title="Historical records"
      actions={
        <span className="flex gap-3">
          {can("imports.manage") && <button className="text-xs font-semibold text-terracotta-ink hover:underline" onClick={() => setDialog("consultation")}>+ Past consultation</button>}
          {can("payments.record_manual") && <button className="text-xs font-semibold text-terracotta-ink hover:underline" onClick={() => setDialog("payment")}>+ Historical payment</button>}
        </span>
      }
    >
      <p className="flex items-center gap-1.5 px-5 pt-3 text-xs text-ink-faint"><History aria-hidden className="size-3.5" /> Entered by staff from the old records. Not created by the website booking system.</p>
      {!d.data ? <div className="skeleton m-5 h-16" /> : (
        <div className="space-y-4 p-5 pt-3">
          {d.data.consultations.length === 0 ? <p className="text-sm text-ink-faint">No past consultations recorded.</p> : (
            <ul className="divide-y divide-line-soft text-sm">
              {d.data.consultations.map((c) => (
                <li key={c.id} className="py-2">
                  <span className="font-semibold">{c.consulted_on ? date(c.consulted_on) : "Date unknown"}</span> · {c.service_label ?? "Consultation"}{c.consultant_label ? ` · ${c.consultant_label}` : ""}
                  {c.notes && <span className="block whitespace-pre-wrap text-ink-soft">{c.notes}</span>}
                  <span className="block text-xs text-ink-faint">Recorded by {c.created_by_name ?? "—"} · {dateTime(c.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
          {d.data.payments && (
            <div>
              <h4 className="mb-1 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-ink-faint"><Lock aria-hidden className="size-3" /> Historical payments — not Razorpay transactions</h4>
              {d.data.payments.length === 0 ? <p className="text-sm text-ink-faint">None recorded.</p> : (
                <ul className="divide-y divide-line-soft text-sm">
                  {d.data.payments.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                      <span className="min-w-0">
                        <span className="tabular font-semibold">{inr(p.amount_paise)}</span> · {humanize(p.method)} · {p.paid_on ? date(p.paid_on) : "date unknown"}
                        {p.original_reference && <span className="block font-mono text-xs">Original reference: {p.original_reference}</span>}
                        {label(p.historical_consultation_id) && <span className="block text-xs text-ink-soft">For {label(p.historical_consultation_id)}</span>}
                        {p.notes && <span className="block text-xs text-ink-soft">{p.notes}</span>}
                        <span className="block text-xs text-ink-faint">Recorded by {p.created_by_name ?? "—"}{p.verified ? ` · verified by ${p.verified_by_name ?? "—"} ${p.verified_at ? dateTime(p.verified_at) : ""}` : ""}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <Badge tone="neutral" dot={false}>Historical</Badge>
                        <Badge tone={p.verified ? "success" : "warning"}>{p.verified ? "Verified" : "Unverified"}</Badge>
                        {can("payments.record_manual") && (
                          <button className="text-xs font-semibold text-terracotta-ink hover:underline" onClick={() => api.patch(`/api/admin/historical/payments/${p.id}`, { verified: !p.verified }).then(() => (d.reload(), toast("success", p.verified ? "Marked unverified." : "Marked verified.")), (e) => toast("error", e.message))}>
                            {p.verified ? "Mark unverified" : "Mark verified"}
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
      {dialog === "consultation" && <ConsultationDialog clientId={clientId} onClose={() => setDialog(null)} onDone={() => done("Past consultation recorded.")} />}
      {dialog === "payment" && <PaymentDialog clientId={clientId} consultations={d.data?.consultations ?? []} onClose={() => setDialog(null)} onDone={() => done("Historical payment recorded.")} />}
    </Section>
  );
}

function useSubmit(fn: () => Promise<unknown>, onDone: () => void) {
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await fn();
      onDone();
    } catch (x) {
      setErr(x as ApiError);
    } finally {
      setBusy(false);
    }
  };
  return { err, busy, submit };
}

function ConsultationDialog({ clientId, onClose, onDone }: { clientId: string; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ consultedOn: "", serviceLabel: "", consultantLabel: "", notes: "" });
  const s = useSubmit(() => api.post(`/api/admin/historical/clients/${clientId}/consultations`, { ...f, consultedOn: f.consultedOn || null }), onDone);
  return (
    <Modal open onClose={onClose} title="Record a past consultation" footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="hist-c" disabled={s.busy}>Save</button></>}>
      <form id="hist-c" onSubmit={s.submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Date (if known)"><input type="date" className="input" value={f.consultedOn} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setF({ ...f, consultedOn: e.target.value })} /></Field>
        <Field label="Consultation"><input className="input" maxLength={200} value={f.serviceLabel} onChange={(e) => setF({ ...f, serviceLabel: e.target.value })} placeholder="e.g. Home Vastu" /></Field>
        <div className="sm:col-span-2"><Field label="Consultant (if known)"><input className="input" maxLength={120} value={f.consultantLabel} onChange={(e) => setF({ ...f, consultantLabel: e.target.value })} /></Field></div>
        <div className="sm:col-span-2"><Field label="Notes" hint="Only what the old records support — leave unknown details blank."><textarea className="textarea" rows={3} maxLength={4000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field></div>
        {s.err && <p role="alert" className="sm:col-span-2 rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{s.err.message}</p>}
      </form>
    </Modal>
  );
}

function PaymentDialog({ clientId, consultations, onClose, onDone }: { clientId: string; consultations: Consultation[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ amountInr: "", paidOn: "", method: "OTHER", originalReference: "", notes: "", verified: false, historicalConsultationId: "" });
  const s = useSubmit(
    () => api.post(`/api/admin/historical/clients/${clientId}/payments`, { ...f, amountInr: Number(f.amountInr), paidOn: f.paidOn || null, historicalConsultationId: f.historicalConsultationId || null }),
    onDone,
  );
  return (
    <Modal open onClose={onClose} title="Record a historical payment" footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="hist-p" disabled={s.busy || !(Number(f.amountInr) > 0)}>Save</button></>}>
      <form id="hist-p" onSubmit={s.submit} className="grid gap-4 sm:grid-cols-2">
        <p className="sm:col-span-2 rounded-lg bg-cream px-3 py-2 text-xs text-ink-soft">Stored separately from Razorpay payments. It does not mark any booking as paid and is not counted as a confirmed online payment.</p>
        <Field label="Amount (₹)" error={s.err?.fields.amountInr}><input className="input tabular" inputMode="decimal" required value={f.amountInr} onChange={(e) => setF({ ...f, amountInr: e.target.value.replace(/[^\d.]/g, "") })} /></Field>
        <Field label="Date paid (if known)"><input type="date" className="input" value={f.paidOn} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setF({ ...f, paidOn: e.target.value })} /></Field>
        <Field label="Method">
          <select className="select" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
            {METHODS.map((m) => <option key={m} value={m}>{m === "ONLINE_LEGACY" ? "Online (old system)" : humanize(m)}</option>)}
          </select>
        </Field>
        <Field label="Original reference" hint="Receipt, UPI or transaction id — kept exactly as entered."><input className="input font-mono" maxLength={200} value={f.originalReference} onChange={(e) => setF({ ...f, originalReference: e.target.value })} /></Field>
        {consultations.length > 0 && (
          <div className="sm:col-span-2">
            <Field label="For past consultation (optional)">
              <select className="select" value={f.historicalConsultationId} onChange={(e) => setF({ ...f, historicalConsultationId: e.target.value })}>
                <option value="">—</option>
                {consultations.map((c) => <option key={c.id} value={c.id}>{c.consulted_on ?? "undated"} · {c.service_label ?? "consultation"}</option>)}
              </select>
            </Field>
          </div>
        )}
        <div className="sm:col-span-2"><Field label="Notes"><textarea className="textarea" rows={2} maxLength={2000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field></div>
        <label className="sm:col-span-2 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={f.verified} onChange={(e) => setF({ ...f, verified: e.target.checked })} />
          <span>I have checked this against the original record (mark as verified).</span>
        </label>
        {s.err && <p role="alert" className="sm:col-span-2 rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{s.err.message}</p>}
      </form>
    </Modal>
  );
}
