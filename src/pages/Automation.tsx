import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CreditCard, Mail, PlugZap, RefreshCw, Send, ShieldAlert } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { api, ApiError } from "../lib/api";
import { useApi } from "../lib/useApi";
import { dateTime, humanize } from "../lib/format";
import { ErrorState, Field, Modal, PageHeader, Section } from "../components/ui/Kit";
import { Badge } from "../components/ui/Status";
import { useToast } from "../components/ui/Toast";

type Rule = { minutes: number; enabled: boolean };
type Settings = {
  email_enabled: boolean;
  appointment_reminders: Rule[];
  follow_up_reminders: Rule[];
  admin_alert_minutes: number;
  sender_name: string;
  reply_to: string | null;
  business_phone: string | null;
  business_email: string | null;
  business_address: string | null;
};
type Tested = { lastTest: string | null; lastSuccess: string | null } | null;
type Status = {
  commsMode: "live" | "sandbox" | "disabled";
  razorpay: { configured: boolean; mode: "test" | "live" | "live_blocked" | "not_configured"; paymentsEnabled: boolean; webhookConfigured: boolean; lastWebhookAt: string | null; lastPaidAt: string | null; failures7d: number; test: Tested };
  email: { configured: boolean; provider?: string; apiKeySet?: boolean; serverEnabled?: boolean; problem?: string | null; senderEmail?: string | null; senderName?: string | null; from: string | null; replyTo: string | null; webhookConfigured: boolean; lastWebhookAt: string | null; test: Tested; stats: { last_sent: string | null; last_failed: string | null; failures_7d: number; queued: number } | null };
  worker: { enabled: boolean; pendingJobs: number; failedJobs: number; overdueJobs: number; stuckJobs: number; oldestDueAt: string | null; healthy: boolean; heartbeat: { running: boolean; lastTickAt: string | null; lastError: { at: string; message: string } | null; pollSeconds: number } | null };
};
const when = (d: string | null | undefined, none = "never") => (d ? dateTime(d) : none);
const RZP_MODE = { test: "Test mode", live: "LIVE mode (approved)", live_blocked: "Live keys set but NOT approved — payments off", not_configured: "Not configured" } as const;
type Template = {
  id: string;
  event: string;
  channel: "EMAIL";
  enabled: boolean;
  email_subject: string | null;
  email_body: string | null;
};

const label = (m: number) => (m % 1440 === 0 ? `${m / 1440} day${m === 1440 ? "" : "s"}` : m % 60 === 0 ? `${m / 60} hour${m === 60 ? "" : "s"}` : `${m} min`);

export default function AutomationPage() {
  const { isSuper } = useAuth();
  const toast = useToast();
  const s = useApi<{ settings: Settings; commsMode: string }>("/api/admin/automation/settings");
  const st = useApi<Status>("/api/admin/automation/status");
  const tpl = useApi<{ templates: Template[]; variables: string[] }>("/api/admin/automation/templates");
  const [edit, setEdit] = useState<Template | null>(null);
  const [test, setTest] = useState(false);
  const [form, setForm] = useState<Settings | null>(null);
  useEffect(() => {
    if (s.data) setForm(s.data.settings);
  }, [s.data]);

  const patch = async (body: Record<string, unknown>, msg: string) => {
    try {
      await api.patch("/api/admin/automation/settings", body);
      toast("success", msg);
      s.reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };
  const runTest = async (provider: "RAZORPAY" | "EMAIL") => {
    try {
      const r = await api.post<{ ok: boolean; detail: string }>(`/api/admin/automation/integrations/${provider}/test`);
      toast(r.ok ? "success" : "error", `${provider === "EMAIL" ? "Resend" : "Razorpay"}: ${r.detail}`);
      st.reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };

  const failed = s.error ?? tpl.error;
  if (failed) return <div className="card"><ErrorState error={failed} onRetry={() => (s.reload(), tpl.reload(), st.reload())} /></div>;
  if (!s.data || !tpl.data) return <div className="space-y-4" aria-busy="true"><div className="skeleton h-24" /><div className="skeleton h-72" /></div>;
  const status = st.data;

  return (
    <div>
      <PageHeader
        title="Automations"
        subtitle="The emails customers get automatically, what sends them, and whether they are on. Email (Resend) is the only customer channel."
        actions={
          <>
            <Link to="/communications" className="btn btn-ghost">Message log</Link>
            {isSuper && <button className="btn btn-primary" onClick={() => setTest(true)}><Send aria-hidden className="size-4" /> Send test email</button>}
          </>
        }
      />

      {status?.commsMode !== "live" && status && (
        <p className="mb-5 flex items-start gap-2 rounded-xl border border-saffron/50 bg-butter px-4 py-3 text-sm">
          <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          {status.commsMode === "sandbox" ? "Sandbox mode: emails go only to the server’s allow-listed test addresses (COMMS_TEST_RECIPIENTS). Everyone else is logged as “Not sent”." : "Customer email is disabled on the server (COMMS_MODE=disabled). Nothing will be sent — set COMMS_MODE=live to send."}
        </p>
      )}

      {status && !status.email.configured && (
        <p role="alert" className="mb-5 flex items-start gap-2 rounded-xl border border-danger/40 bg-danger-bg px-4 py-3 text-sm text-danger">
          <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong>Customer emails are not being sent.</strong>{" "}
            {status.email.problem ?? (status.email.serverEnabled === false ? "EMAIL_ENABLED=false on the server." : !status.email.apiKeySet ? "RESEND_API_KEY is not set on the server." : "RESEND_FROM_EMAIL is not set on the server.")}{" "}
            Set it in the backend environment and restart the API; held emails can then be retried from the message log.
          </span>
        </p>
      )}

      <CustomerMessages templates={tpl.data.templates} settings={s.data.settings} emailReady={Boolean(status?.email.configured)} />

      <details className="mt-8">
        <summary className="cursor-pointer text-sm font-semibold text-ink-soft">Advanced setup — connections, reminders, sender details and email templates</summary>
        <div className="mt-4">
      {st.error && <div className="card mb-4"><ErrorState error={st.error} onRetry={st.reload} /></div>}
      <div className="grid gap-4 md:grid-cols-3">
        <StatusCard
          icon={<CreditCard className="size-5" />}
          title="Razorpay"
          state={!status ? null : !status.razorpay.configured ? "off" : status.razorpay.test?.lastSuccess && status.razorpay.test.lastSuccess === status.razorpay.test.lastTest ? "ok" : "configured"}
          lines={status ? [RZP_MODE[status.razorpay.mode], `Webhook ${status.razorpay.webhookConfigured ? "secret set" : "not configured"} · last received ${when(status.razorpay.lastWebhookAt)}`, `Last verified payment ${when(status.razorpay.lastPaidAt)}`, `${status.razorpay.failures7d} failed payments in 7 days`, `Last successful test ${when(status.razorpay.test?.lastSuccess)}`] : []}
          onTest={isSuper ? () => runTest("RAZORPAY") : undefined}
        />
        <StatusCard
          icon={<Mail className="size-5" />}
          title="Resend email"
          state={!status ? null : !status.email.configured ? "off" : status.email.test?.lastSuccess && status.email.test.lastSuccess === status.email.test.lastTest ? "ok" : "configured"}
          lines={status ? [
            status.email.configured
              ? `From ${status.email.senderName ? `${status.email.senderName} · ` : ""}${status.email.senderEmail ?? status.email.from}${status.email.replyTo ? ` · reply-to ${status.email.replyTo}` : ""}`
              : status.email.problem
                ? `Not active — ${status.email.problem}`
                : status.email.serverEnabled === false
                ? "Switched off on the server (EMAIL_ENABLED=false)"
                : !status.email.apiKeySet
                  ? "Not configured — RESEND_API_KEY is not set on the server"
                  : "Not configured — RESEND_FROM_EMAIL is not set on the server", `Delivery webhook ${status.email.webhookConfigured ? "secured" : "not configured"} · last received ${when(status.email.lastWebhookAt)}`, status.email.stats?.last_sent ? `Last accepted ${dateTime(status.email.stats.last_sent)}` : "Nothing sent yet", `${status.email.stats?.failures_7d ?? 0} delivery failures in 7 days`, `Last successful test ${when(status.email.test?.lastSuccess)}`] : []}
          onTest={isSuper ? () => runTest("EMAIL") : undefined}
        />
        <StatusCard
          icon={<RefreshCw className="size-5" />}
          title="Background scheduler"
          state={!status ? null : !status.worker.enabled ? "off" : status.worker.healthy ? "ok" : "failed"}
          lines={status ? [status.worker.enabled ? `Last run ${when(status.worker.heartbeat?.lastTickAt, "not yet")} · every ${status.worker.heartbeat?.pollSeconds ?? "?"} s` : "Disabled (JOBS_ENABLED=false)", `${status.worker.pendingJobs} reminders scheduled · ${status.worker.overdueJobs} overdue · ${status.worker.stuckJobs} stuck`, `${status.worker.failedJobs} failed jobs`, ...(status.worker.heartbeat?.lastError ? [`Last error ${dateTime(status.worker.heartbeat.lastError.at)}: ${status.worker.heartbeat.lastError.message}`] : [])] : []}
        />
      </div>

      {form && (
        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          <Section title="Email & reminders">
            <div className="space-y-5 p-5">
              <Toggle label="Email automation" hint="Skipped for customers who opted out." checked={form.email_enabled} onChange={(v) => patch({ emailEnabled: v }, v ? "Email automation on." : "Email automation off.")} />
              <div>
                <p className="field-label">Appointment reminders to customers</p>
                <div className="space-y-2">
                  {form.appointment_reminders.map((r, i) => (
                    <Toggle key={i} label={`${label(r.minutes)} before`} checked={r.enabled} onChange={(v) => patch({ appointmentReminders: form.appointment_reminders.map((x, j) => (j === i ? { ...x, enabled: v } : x)) }, "Reminder schedule updated for all upcoming appointments.")} />
                  ))}
                </div>
                <ReminderEditor rules={form.appointment_reminders} onSave={(rules) => patch({ appointmentReminders: rules }, "Reminder schedule updated for all upcoming appointments.")} />
              </div>
              <div>
                <p className="field-label">Default follow-up reminders</p>
                <ReminderEditor rules={form.follow_up_reminders} onSave={(rules) => patch({ followUpReminders: rules }, "Default follow-up reminders updated.")} showList />
              </div>
              <Field label="Admin alert before each appointment" hint="An in-app notification for the team.">
                <select className="select" value={form.admin_alert_minutes} onChange={(e) => patch({ adminAlertMinutes: Number(e.target.value) }, "Admin alert updated.")}>
                  <option value={0}>Off</option>
                  {[15, 30, 60, 120, 1440].map((m) => <option key={m} value={m}>{label(m)} before</option>)}
                </select>
              </Field>
            </div>
          </Section>

          <Section title="Sender & business details">
            <div className="grid gap-4 p-5">
              <Field label="Sender name (shown in emails)"><input className="input" value={form.sender_name} onChange={(e) => setForm({ ...form, sender_name: e.target.value })} /></Field>
              <Field label="Reply-to email"><input className="input" type="email" value={form.reply_to ?? ""} onChange={(e) => setForm({ ...form, reply_to: e.target.value })} /></Field>
              <Field label="Business phone"><input className="input" value={form.business_phone ?? ""} onChange={(e) => setForm({ ...form, business_phone: e.target.value })} /></Field>
              <Field label="Business email"><input className="input" type="email" value={form.business_email ?? ""} onChange={(e) => setForm({ ...form, business_email: e.target.value })} /></Field>
              <Field label="Address (email footer)"><textarea className="textarea" rows={2} value={form.business_address ?? ""} onChange={(e) => setForm({ ...form, business_address: e.target.value })} /></Field>
              <p className="text-xs text-ink-faint">The “From” address ({status?.email.from ?? "EMAIL_FROM"}) is set on the server and must be on a domain verified in Resend.</p>
              <div className="flex justify-end">
                <button className="btn btn-primary" onClick={() => patch({ senderName: form.sender_name, replyTo: form.reply_to || null, businessPhone: form.business_phone || null, businessEmail: form.business_email || null, businessAddress: form.business_address || null }, "Sender details saved.")}>Save details</button>
              </div>
            </div>
          </Section>
        </div>
      )}

      <Section title="Email templates" className="mt-6">
        <div className="overflow-x-auto">
          <table className="table mt-2">
            <thead><tr><th>Event</th><th>Subject</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {tpl.data.templates.map((e) => (
                <tr key={e.id}>
                  <td className="font-semibold">{humanize(e.event)}</td>
                  <td className="max-w-[22rem] truncate text-xs">{e.email_subject ?? <span className="text-ink-faint">—</span>}</td>
                  <td><Badge tone={e.enabled ? "success" : "neutral"}>{e.enabled ? "On" : "Off"}</Badge></td>
                  <td><button className="btn btn-ghost btn-sm" onClick={() => setEdit(e)}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

        </div>
      </details>

      {edit && <TemplateEditor t={edit} variables={tpl.data?.variables ?? []} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), tpl.reload(), toast("success", "Template saved."))} />}
      {test && <TestMessage templates={tpl.data?.templates ?? []} onClose={() => setTest(false)} />}
    </div>
  );
}

/** The customer emails people ask about, in plain words. Template text lives under "Advanced setup". */
const FLOWS: { title: string; trigger: string; event: string }[] = [
  { title: "Appointment confirmation + first-time login details", trigger: "You confirm the date and time of a paid booking. A first-time client gets one email with the appointment and their username and temporary password.", event: "PORTAL_CREDENTIALS" },
  { title: "Appointment confirmation (returning client)", trigger: "You confirm the date and time for a client who already has a dashboard login — no new password.", event: "APPOINTMENT_SCHEDULED" },
  { title: "Appointment rescheduled", trigger: "You (or the client) move an appointment to a new date or time.", event: "APPOINTMENT_RESCHEDULED" },
  { title: "Appointment cancelled", trigger: "You cancel a confirmed appointment.", event: "APPOINTMENT_CANCELLED" },
  { title: "Follow-up scheduled", trigger: "You book or move a follow-up for a client.", event: "FOLLOW_UP_CREATED" },
  { title: "Follow-up payment received", trigger: "A client pays for a follow-up from their dashboard.", event: "FOLLOW_UP_PAYMENT_RECEIVED" },
  { title: "Password reset", trigger: "A client asks for new sign-in details, or you send them from the client's Portal panel.", event: "PORTAL_PASSWORD_RESET" },
  { title: "Transcript published", trigger: "You publish a session transcript. The email only says it is ready — the text stays in the client dashboard.", event: "TRANSCRIPT_PUBLISHED" },
];

function CustomerMessages({ templates, settings, emailReady }: { templates: Template[]; settings: Settings; emailReady: boolean }) {
  return (
    <Section title="Customer emails">
      <ul className="divide-y divide-line-soft">
        {FLOWS.map((f) => {
          const e = templates.find((t) => t.event === f.event);
          const on = settings.email_enabled && Boolean(e?.enabled);
          const [text, tone]: [string, "success" | "neutral" | "warning"] = !e ? ["Not set up", "neutral"] : !on ? ["Off", "neutral"] : emailReady ? ["Sent automatically", "success"] : ["On, but Resend is not configured", "warning"];
          return (
            <li key={f.event} className="grid gap-3 p-5 md:grid-cols-[1fr_auto]">
              <div>
                <p className="font-semibold">{f.title}</p>
                <p className="mt-1 text-sm text-ink-soft">When: {f.trigger}</p>
              </div>
              <p className="text-sm md:text-right"><Mail aria-hidden className="mr-1 inline size-4 text-terracotta" />Email: <Badge tone={tone}>{text}</Badge></p>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

const STATE = {
  ok: { label: "Connected", tone: "success" },
  configured: { label: "Configured · not verified", tone: "warning" },
  failed: { label: "Connection failed", tone: "danger" },
  off: { label: "Not configured", tone: "neutral" },
} as const;

/** One integration: configuration state (never a secret), recent activity, and an optional read-only connection test. */
function StatusCard({ icon, title, state, lines, onTest }: { icon: React.ReactNode; title: string; state: keyof typeof STATE | null; lines: string[]; onTest?: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="card flex flex-col p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-semibold"><span className="flex size-9 items-center justify-center rounded-lg bg-cream text-burgundy">{icon}</span>{title}</span>
        {state && <Badge tone={STATE[state].tone}>{STATE[state].label}</Badge>}
      </div>
      <ul className="mt-3 flex-1 space-y-1 text-xs text-ink-soft">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
      {onTest && state !== "off" && (
        <button className="btn btn-ghost btn-sm mt-4 self-start" disabled={busy} onClick={() => (setBusy(true), void onTest().finally(() => setBusy(false)))}>
          <PlugZap aria-hidden className="size-4" /> {busy ? "Testing…" : "Test connection"}
        </button>
      )}
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span><span className="block text-sm font-semibold">{label}</span>{hint && <span className="block text-xs text-ink-faint">{hint}</span>}</span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-6 w-11 rounded-full bg-line transition-colors peer-checked:bg-burgundy peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-terracotta-ink" />
        <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

function ReminderEditor({ rules, onSave, showList }: { rules: Rule[]; onSave: (r: Rule[]) => void; showList?: boolean }) {
  const [val, setVal] = useState("");
  return (
    <div className="mt-2 space-y-2">
      {showList && (
        <div className="flex flex-wrap gap-1.5">
          {rules.map((r, i) => (
            <button key={i} type="button" className="chip" aria-pressed={r.enabled} onClick={() => onSave(rules.map((x, j) => (j === i ? { ...x, enabled: !x.enabled } : x)))}>{label(r.minutes)} before</button>
          ))}
        </div>
      )}
      {rules.length < 5 && (
        <div className="flex items-center gap-2">
          <select className="select h-8 w-auto py-0 text-xs" value={val} onChange={(e) => setVal(e.target.value)} aria-label="Add reminder">
            <option value="">Add a reminder…</option>
            {[15, 30, 60, 180, 360, 720, 2880, 10080].filter((m) => !rules.some((r) => r.minutes === m)).map((m) => <option key={m} value={m}>{label(m)} before</option>)}
          </select>
          {val && <button className="btn btn-ghost btn-sm" onClick={() => (onSave([...rules, { minutes: Number(val), enabled: true }]), setVal(""))}>Add</button>}
        </div>
      )}
    </div>
  );
}

function TemplateEditor({ t, variables, onClose, onSaved }: { t: Template; variables: string[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ enabled: t.enabled, subject: t.email_subject ?? "", body: t.email_body ?? "" });
  const [err, setErr] = useState<string | null>(null);
  const credentials = t.event === "PORTAL_CREDENTIALS" || t.event === "PORTAL_PASSWORD_RESET";
  const save = () => api.patch(`/api/admin/automation/templates/${t.id}`, { enabled: f.enabled, emailSubject: f.subject, emailBody: f.body }).then(onSaved, (e) => setErr((e as ApiError).message));
  return (
    <Modal open wide onClose={onClose} title={`${humanize(t.event)} · Email`} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Save</button></>}>
      <div className="space-y-4">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> Send this email</label>
        <Field label="Subject"><input className="input" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
        <Field label="Body" hint="Lines like “Date: {{appointment_date}}” become a details table. The Vaastava header, sign-off and contact footer are added automatically.">
          <textarea className="textarea font-mono text-xs" rows={12} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
        </Field>
        <p className="text-xs text-ink-faint">
          Variables: {[...variables, ...(credentials ? ["portal_username", "temporary_password"] : [])].map((v) => `{{${v}}}`).join(" ")}
          {credentials && " — the temporary password is filled in only when the email is sent and is never stored."}
        </p>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      </div>
    </Modal>
  );
}

function TestMessage({ templates, onClose }: { templates: Template[]; onClose: () => void }) {
  const [f, setF] = useState({ to: "", event: "APPOINTMENT_SCHEDULED" });
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ providerMessageId: string }>("/api/admin/automation/test-message", { channel: "EMAIL", to: f.to, event: f.event });
      setRes({ ok: true, text: `Accepted by Resend (ID ${r.providerMessageId}). Delivery is confirmed only when Resend reports it — check the message log.` });
    } catch (e) {
      setRes({ ok: false, text: (e as ApiError).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Send a test email" footer={<><button className="btn btn-ghost" onClick={onClose}>Close</button><button className="btn btn-primary" disabled={!f.to || busy} onClick={send}>{busy ? "Sending…" : "Send test"}</button></>}>
      <div className="space-y-4">
        <p className="text-sm text-ink-soft">Sends one email now with sample values, to the address you enter. Use your own email. Logged and audited.</p>
        <Field label="Email address"><input className="input" type="email" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
        <Field label="Template">
          <select className="select" value={f.event} onChange={(e) => setF({ ...f, event: e.target.value })}>{templates.map((t) => <option key={t.id} value={t.event}>{humanize(t.event)}</option>)}</select>
        </Field>
        {res && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${res.ok ? "bg-success-bg text-success" : "bg-danger-bg text-danger"}`}>{res.text}</p>}
      </div>
    </Modal>
  );
}
