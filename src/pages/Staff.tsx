import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Copy, KeyRound, MessagesSquare, PauseCircle, PlayCircle, ShieldCheck, UserPlus, UserX } from "lucide-react";
import { api, apiUrl, qs, upload, type ApiError } from "../lib/api";
import { useApi } from "../lib/useApi";
import { useQueryState } from "../lib/useQueryState";
import { date, dateTime, humanize } from "../lib/format";
import { ROLE_LABEL, useAuth } from "../auth/AuthContext";
import { useToast } from "../components/ui/Toast";
import { Dl, Empty, ErrorState, Field, Modal, PageHeader, Pagination, Section, TableShell } from "../components/ui/Kit";
import { Badge } from "../components/ui/Status";
import { SearchInput } from "../components/ui/SearchInput";

type Employee = {
  id: string;
  email: string;
  full_name: string;
  employee_code: string;
  phone: string | null;
  job_title: string | null;
  department: string | null;
  status: "INVITED" | "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
  status_reason: string | null;
  status_changed_at: string | null;
  has_photo: boolean;
  password_set: boolean;
  last_login_at: string | null;
  created_at: string;
  last_message_sent_at: string | null;
  conversation_id?: string | null;
  online: boolean;
};
const TONE = { INVITED: "info", ACTIVE: "success", SUSPENDED: "danger", DEACTIVATED: "neutral" } as const;
export const EmployeeStatus = ({ s }: { s: Employee["status"] }) => <Badge tone={TONE[s]}>{humanize(s)}</Badge>;

function LinkPanel({ link, emailed, label }: { link: string; emailed: boolean; label: string }) {
  const toast = useToast();
  return (
    <div className="rounded-xl border border-line bg-cream p-4 text-sm">
      <p className="font-semibold">{label}</p>
      <p className="mt-1 text-ink-soft">
        {emailed ? "It has also been emailed. " : "Email is not configured — "}Share this one-time link with the employee personally. It lets them choose their own password; no password is ever sent.
      </p>
      <div className="mt-3 flex gap-2">
        <input readOnly className="input h-9 flex-1 font-mono text-xs" value={link} aria-label="One-time link" onFocus={(e) => e.target.select()} />
        <button className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard.writeText(link).then(() => toast("success", "Link copied."))}>
          <Copy aria-hidden className="size-3.5" /> Copy
        </button>
      </div>
    </div>
  );
}

function InviteDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ fullName: "", email: "", phone: "", jobTitle: "", department: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ link: string; emailed: boolean; name: string } | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr({});
    try {
      const r = await api.post<{ inviteLink: string; emailed: boolean }>("/api/admin/employees", f);
      setDone({ link: r.inviteLink, emailed: r.emailed, name: f.fullName });
      onDone();
    } catch (x) {
      const e2 = x as ApiError;
      setErr({ ...e2.fields, ...(e2.details?.field ? { [e2.details.field]: e2.message } : {}), ...(!Object.keys(e2.fields).length && !e2.details?.field ? { _: e2.message } : {}) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={done ? "Invitation created" : "Invite an employee"} footer={done ? <button className="btn btn-primary" onClick={onClose}>Done</button> : undefined}>
      {done ? (
        <LinkPanel link={done.link} emailed={done.emailed} label={`${done.name} — invitation link (valid 72 hours)`} />
      ) : (
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Full name" error={err.fullName}><input className="input" required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field></div>
          <div className="sm:col-span-2"><Field label="Email" error={err.email}><input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field></div>
          <Field label="Phone (optional)" error={err.phone}><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Job title (optional)" error={err.jobTitle}><input className="input" value={f.jobTitle} onChange={(e) => setF({ ...f, jobTitle: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Department (optional)" error={err.department}><input className="input" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} /></Field></div>
          {err._ && <p className="text-sm text-danger sm:col-span-2">{err._}</p>}
          <p className="text-xs text-ink-soft sm:col-span-2">Employees can use only their own private conversation with the administration — not the CRM.</p>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={busy}>{busy ? "Creating…" : "Create invitation"}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function EmployeesTab() {
  const { values, set, page } = useQueryState(["q", "status"] as const);
  const [invite, setInvite] = useState(false);
  const list = useApi<{ items: Employee[]; total: number; page: number; pages: number; pageSize: number }>(`/api/admin/employees${qs({ q: values.q, status: values.status, page })}`);
  const navigate = useNavigate();
  const rows = list.data?.items ?? [];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="w-full max-w-xs"><SearchInput value={values.q} onChange={(v) => set({ q: v })} placeholder="Name, email, EMP-…, department" /></div>
        <select className="select h-9 w-auto text-sm" aria-label="Status" value={values.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">All statuses</option>
          {["ACTIVE", "INVITED", "SUSPENDED", "DEACTIVATED"].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <button className="btn btn-primary ml-auto" onClick={() => setInvite(true)}><UserPlus aria-hidden className="size-4" /> Invite employee</button>
      </div>
      <div className="card">
        <TableShell
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          cols={6}
          rows={rows.length}
          empty={<Empty title="No employees yet">Invite employees to give them a private conversation with the administration.</Empty>}
          head={<tr><th>Employee</th><th>Role</th><th>Status</th><th>Last login</th><th>Last message</th><th>Added</th></tr>}
        >
          {rows.map((e) => (
            <tr key={e.id} className="cursor-pointer" onClick={() => navigate(`/staff/${e.id}`)}>
              <td>
                <Link to={`/staff/${e.id}`} className="font-semibold hover:underline" onClick={(x) => x.stopPropagation()}>{e.full_name}</Link>
                {e.online && <span className="ml-1.5 inline-block size-2 rounded-full bg-success" title="Online" />}
                <span className="block text-xs text-ink-soft">{e.employee_code} · {e.email}</span>
              </td>
              <td className="text-sm">{e.job_title ?? "—"}<span className="block text-xs text-ink-faint">{e.department ?? ""}</span></td>
              <td><EmployeeStatus s={e.status} /></td>
              <td className="text-sm">{e.last_login_at ? dateTime(e.last_login_at) : "Never"}</td>
              <td className="text-sm">{e.last_message_sent_at ? dateTime(e.last_message_sent_at) : "—"}</td>
              <td className="text-sm">{date(e.created_at)}</td>
            </tr>
          ))}
        </TableShell>
        {list.data && list.data.total > 0 && <Pagination page={list.data.page} pages={list.data.pages} total={list.data.total} pageSize={list.data.pageSize} onPage={(p) => set({ page: p }, false)} />}
      </div>
      {invite && <InviteDialog onClose={() => setInvite(false)} onDone={list.reload} />}
    </>
  );
}

type Admin = { id: string; email: string; full_name: string; role: string; is_active: boolean; invite_pending?: boolean; last_login_at: string | null; permissions: string[] };
function AdministratorsTab() {
  const toast = useToast();
  const { me } = useAuth();
  const d = useApi<{ items: Admin[]; catalogue: Record<string, string>; roles?: Record<string, string> }>("/api/admin/administrators");
  const [inviting, setInviting] = useState(false);
  const [link, setLink] = useState<{ title: string; url: string } | null>(null);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast("success", ok);
      d.reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };
  const toggle = (a: Admin, p: string) => {
    const next = a.permissions.includes(p) ? a.permissions.filter((x) => x !== p) : [...a.permissions, p];
    return run(() => api.patch(`/api/admin/administrators/${a.id}/permissions`, { permissions: next }), "Permissions updated.");
  };
  if (d.error) return <div className="card"><ErrorState error={d.error} onRetry={d.reload} /></div>;
  const cat = d.data?.catalogue ?? {};
  const roleLabel = (r: string) => d.data?.roles?.[r] ?? ROLE_LABEL[r as keyof typeof ROLE_LABEL] ?? humanize(r);
  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-3">
        <p className="max-w-2xl text-sm text-ink-soft">
          Super administrators always hold every permission. Receptionists run the day-to-day CRM without payments, prices, exports or administration; staff permissions cannot be granted to them. Super administrators are managed with <code className="font-mono text-xs">npm run admin</code> on the server.
        </p>
        <button className="btn btn-primary btn-sm" onClick={() => setInviting(true)}><UserPlus aria-hidden className="size-4" /> Add receptionist</button>
      </div>
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th>Account</th><th>Role</th>{Object.keys(cat).map((p) => <th key={p} title={cat[p]}>{p}</th>)}<th>Last login</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {(d.data?.items ?? []).map((a) => {
              const editable = a.role !== "SUPER_ADMIN" && a.id !== me?.id;
              return (
                <tr key={a.id} className={a.is_active ? undefined : "opacity-60"}>
                  <td>
                    <span className="font-semibold">{a.full_name}</span>
                    <span className="block text-xs text-ink-soft">{a.email}</span>
                    {!a.is_active && <Badge tone="neutral">Deactivated</Badge>}
                    {a.is_active && a.invite_pending && <Badge tone="warning">Invitation pending</Badge>}
                  </td>
                  <td>
                    {editable ? (
                      <select
                        className="select h-8 w-auto py-0 text-xs"
                        aria-label={`Role of ${a.full_name}`}
                        value={a.role}
                        onChange={(e) => void run(() => api.patch(`/api/admin/administrators/${a.id}/role`, { role: e.target.value }), "Role changed. It applies on their next request.")}
                      >
                        <option value="ADMIN">{roleLabel("ADMIN")}</option>
                        <option value="RECEPTIONIST">{roleLabel("RECEPTIONIST")}</option>
                      </select>
                    ) : (
                      <Badge tone={a.role === "SUPER_ADMIN" ? "accent" : "neutral"}>{roleLabel(a.role)}</Badge>
                    )}
                  </td>
                  {Object.keys(cat).map((p) => (
                    <td key={p}>
                      <label className="inline-flex items-center gap-2 text-sm">
                        <input type="checkbox" className="size-4 accent-[var(--color-burgundy)]" checked={a.permissions.includes(p)} disabled={a.role !== "ADMIN"} onChange={() => void toggle(a, p)} />
                        <span className="sr-only">{cat[p]}</span>
                      </label>
                    </td>
                  ))}
                  <td className="text-sm">{a.last_login_at ? dateTime(a.last_login_at) : "Never"}</td>
                  <td>
                    {editable && (
                      <span className="flex justify-end gap-1.5">
                        {a.is_active && (
                          <button
                            className="btn btn-ghost btn-sm"
                            title={a.invite_pending ? "New invitation link" : "Sign out everywhere and send a password-reset link"}
                            onClick={() =>
                              api.post<{ link: string; emailed: boolean; expires: string }>(`/api/admin/administrators/${a.id}/reset-access`).then(
                                (r) => (setLink({ title: `${a.invite_pending ? "Invitation" : "Reset"} link for ${a.full_name} · valid ${r.expires}${r.emailed ? " (also emailed)" : ""}`, url: r.link }), d.reload()),
                                (e) => toast("error", (e as ApiError).message),
                              )
                            }
                          >
                            <KeyRound aria-hidden className="size-4" /> {a.invite_pending ? "Invite link" : "Reset access"}
                          </button>
                        )}
                        {a.is_active ? (
                          <button className="btn btn-danger btn-sm" onClick={() => void run(() => api.post(`/api/admin/administrators/${a.id}/deactivate`), `${a.full_name} deactivated and signed out.`)}>
                            <PauseCircle aria-hidden className="size-4" /> Deactivate
                          </button>
                        ) : (
                          <button className="btn btn-ghost btn-sm" onClick={() => void run(() => api.post(`/api/admin/administrators/${a.id}/reactivate`), `${a.full_name} reactivated.`)}>
                            <PlayCircle aria-hidden className="size-4" /> Reactivate
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="space-y-1 border-t border-line-soft px-5 py-3 text-xs text-ink-soft">{Object.entries(cat).map(([k, v]) => <li key={k}><span className="font-mono">{k}</span> — {v}</li>)}</ul>
      {inviting && <InviteReceptionist onClose={() => setInviting(false)} onDone={(l) => (setInviting(false), setLink(l), d.reload())} />}
      {link && (
        <Modal open onClose={() => setLink(null)} title="One-time link" footer={<button className="btn btn-primary" onClick={() => setLink(null)}>Done</button>}>
          <p className="text-sm text-ink-soft">{link.title}. It is shown only now — share it only with this person.</p>
          <div className="mt-3 flex items-center gap-2">
            <input className="input font-mono text-xs" readOnly value={link.url} onFocus={(e) => e.target.select()} />
            <button className="btn btn-ghost btn-icon" aria-label="Copy link" onClick={() => navigator.clipboard?.writeText(link.url).then(() => toast("success", "Copied."))}><Copy aria-hidden className="size-4" /></button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Invitation only: the receptionist sets their own password through the one-time link. */
function InviteReceptionist({ onClose, onDone }: { onClose: () => void; onDone: (l: { title: string; url: string }) => void }) {
  const [f, setF] = useState({ fullName: "", email: "" });
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post<{ inviteLink: string; emailed: boolean; expiresInHours: number }>("/api/admin/administrators", { ...f, role: "RECEPTIONIST" });
      onDone({ title: `Invitation for ${f.fullName} · valid ${r.expiresInHours} hours${r.emailed ? " (also emailed)" : ""}`, url: r.inviteLink });
    } catch (x) {
      setErr(x as ApiError);
    } finally {
      setBusy(false);
    }
  };
  const fields = (err?.fields ?? {}) as Record<string, string>;
  return (
    <Modal open onClose={onClose} title="Add receptionist" footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="invite-receptionist" disabled={busy}>{busy ? "Inviting…" : "Send invitation"}</button></>}>
      <form id="invite-receptionist" onSubmit={submit} className="grid gap-4">
        <Field label="Full name" error={fields.fullName}><input className="input" required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label="Work email" error={fields.email}><input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <p className="text-xs text-ink-faint">Receptionists can manage clients, bookings, appointments, availability (view), follow-ups and documents. They cannot see payments or prices, export data, merge clients, cancel paid bookings or manage accounts.</p>
        {err && !Object.keys(fields).length && <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{err.message}</p>}
      </form>
    </Modal>
  );
}

type StaffSettings = { attachment_max_mb: number; allowed_attachment_types: string[]; staff_idle_minutes: number; notify_admins_of_worker_messages: boolean };
function SettingsTab() {
  const { can } = useAuth();
  const isSuper = can("staff.settings");
  const toast = useToast();
  const d = useApi<{ settings: StaffSettings }>("/api/admin/staff-settings");
  const [f, setF] = useState<StaffSettings | null>(null);
  const s = f ?? d.data?.settings ?? null;
  if (d.error) return <div className="card"><ErrorState error={d.error} onRetry={d.reload} /></div>;
  if (!s) return <div className="skeleton h-60" />;
  const save = async () => {
    try {
      await api.patch("/api/admin/staff-settings", { attachmentMaxMb: s.attachment_max_mb, allowedAttachmentTypes: s.allowed_attachment_types, staffIdleMinutes: s.staff_idle_minutes, notifyAdminsOfWorkerMessages: s.notify_admins_of_worker_messages });
      toast("success", "Settings saved.");
      setF(null);
      d.reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };
  const types = { pdf: "PDF", jpg: "JPG", png: "PNG", docx: "Word (DOCX)", xlsx: "Excel (XLSX)" };
  return (
    <Section title="Messaging & staff security">
      <div className="grid gap-5 p-5 sm:grid-cols-2">
        <Field label="Maximum attachment size (MB)" hint="1–25 MB"><input className="input" type="number" min={1} max={25} disabled={!isSuper} value={s.attachment_max_mb} onChange={(e) => setF({ ...s, attachment_max_mb: Number(e.target.value) })} /></Field>
        <Field label="Employee idle sign-out (minutes)" hint="Employees are signed out after this much inactivity (5–480)."><input className="input" type="number" min={5} max={480} disabled={!isSuper} value={s.staff_idle_minutes} onChange={(e) => setF({ ...s, staff_idle_minutes: Number(e.target.value) })} /></Field>
        <fieldset className="sm:col-span-2">
          <legend className="field-label">Allowed attachment types</legend>
          <div className="flex flex-wrap gap-4">
            {Object.entries(types).map(([k, v]) => (
              <label key={k} className="inline-flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-[var(--color-burgundy)]" disabled={!isSuper} checked={s.allowed_attachment_types.includes(k)} onChange={(e) => setF({ ...s, allowed_attachment_types: e.target.checked ? [...s.allowed_attachment_types, k] : s.allowed_attachment_types.filter((x) => x !== k) })} />
                {v}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="inline-flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" className="size-4 accent-[var(--color-burgundy)]" disabled={!isSuper} checked={s.notify_admins_of_worker_messages} onChange={(e) => setF({ ...s, notify_admins_of_worker_messages: e.target.checked })} />
          Notify authorised administrators in the CRM when an employee sends a message
        </label>
        <p className="text-xs text-ink-soft sm:col-span-2">Staff messages are never forwarded by email. {isSuper ? "" : "Only a super administrator can change these settings."}</p>
        {isSuper && <div className="sm:col-span-2"><button className="btn btn-primary" onClick={() => void save()} disabled={!f}>Save settings</button></div>}
      </div>
    </Section>
  );
}

export default function StaffPage() {
  const { can } = useAuth();
  const isSuper = can("admins.manage");
  const { values, set } = useQueryState(["tab"] as const);
  const tab = values.tab || "employees";
  const tabs = [{ k: "employees", l: "Employees" }, ...(isSuper ? [{ k: "administrators", l: "Administrators & permissions" }] : []), { k: "settings", l: "Settings" }];
  return (
    <div>
      <PageHeader title="Staff" subtitle="Employee accounts, permissions and private messaging settings." />
      <div className="mb-5 flex flex-wrap gap-1.5" role="tablist">
        {tabs.map((t) => (
          <button key={t.k} role="tab" aria-selected={tab === t.k} className="chip" aria-pressed={tab === t.k} onClick={() => set({ tab: t.k === "employees" ? null : t.k })}>{t.l}</button>
        ))}
      </div>
      {tab === "administrators" && isSuper ? <AdministratorsTab /> : tab === "settings" ? <SettingsTab /> : <EmployeesTab />}
    </div>
  );
}

type Detail = {
  employee: Employee;
  activity: { id: number; action: string; created_at: string; metadata: Record<string, unknown>; by_admin: string | null }[];
  messageActivity: { sent: number; received: number; last_sent_at: string | null; last_received_at: string | null };
};

export function StaffDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const d = useApi<Detail>(`/api/admin/employees/${id}`);
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const [confirm, setConfirm] = useState<null | "suspend" | "deactivate">(null);
  const [reason, setReason] = useState("");
  const [link, setLink] = useState<{ link: string; emailed: boolean; purpose: string; expires: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (d.error) return <div className="card"><ErrorState error={d.error} onRetry={d.reload} /></div>;
  if (!d.data) return <div className="skeleton h-96" />;
  const e = d.data.employee;
  const act = async (path: string, body: unknown = {}, ok = "Saved.") => {
    setBusy(true);
    try {
      const r = await api.post<Record<string, unknown>>(`/api/admin/employees/${e.id}/${path}`, body);
      toast("success", ok);
      d.reload();
      return r;
    } catch (x) {
      toast("error", (x as ApiError).message);
    } finally {
      setBusy(false);
    }
  };
  const saveEdit = async () => {
    try {
      await api.patch(`/api/admin/employees/${e.id}`, edit);
      toast("success", "Employee updated.");
      setEdit(null);
      d.reload();
    } catch (x) {
      toast("error", (x as ApiError).message);
    }
  };
  const ACTION: Record<string, string> = {
    INVITED: "Invited", PASSWORD_SET: "Accepted invitation", PASSWORD_RESET: "Reset password", LOGIN: "Signed in", LOGIN_FAILED: "Failed sign-in", LOGOUT: "Signed out",
    SESSION_EXPIRED: "Session expired", MESSAGE_SENT: "Sent a message", ATTACHMENT_SENT: "Sent an attachment", PROFILE_UPDATED: "Profile updated", SUSPENDED: "Suspended",
    REACTIVATED: "Reactivated", DEACTIVATED: "Deactivated", ACCESS_RESET: "Access reset",
  };
  return (
    <div>
      <Link to="/staff" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink"><ArrowLeft aria-hidden className="size-4" /> Staff</Link>
      <PageHeader
        title={e.full_name}
        subtitle={<span className="flex flex-wrap items-center gap-2">{e.employee_code} · <EmployeeStatus s={e.status} /> {e.online && <Badge tone="success">Online</Badge>}</span>}
        actions={
          <>
            {can("staff.messages") && e.status !== "DEACTIVATED" && <Link to={`/messages?employee=${e.id}`} className="btn btn-ghost"><MessagesSquare aria-hidden className="size-4" /> Conversation</Link>}
            {(e.status === "ACTIVE" || e.status === "INVITED") && (
              <button className="btn btn-ghost" disabled={busy} onClick={async () => { const r = await act("reset-access", {}, "Access reset — the employee was signed out everywhere."); if (r) setLink(r as never); }}>
                <KeyRound aria-hidden className="size-4" /> {e.status === "INVITED" ? "Resend invitation" : "Reset access"}
              </button>
            )}
            {e.status === "ACTIVE" && <button className="btn btn-ghost text-danger" onClick={() => (setReason(""), setConfirm("suspend"))}><PauseCircle aria-hidden className="size-4" /> Suspend</button>}
            {(e.status === "SUSPENDED" || e.status === "DEACTIVATED") && e.password_set && <button className="btn btn-primary" disabled={busy} onClick={() => void act("reactivate", {}, "Account reactivated.")}><PlayCircle aria-hidden className="size-4" /> Reactivate</button>}
            {e.status !== "DEACTIVATED" && <button className="btn btn-ghost text-danger" onClick={() => (setReason(""), setConfirm("deactivate"))}><UserX aria-hidden className="size-4" /> Deactivate</button>}
          </>
        }
      />
      {link && <div className="mb-6"><LinkPanel link={link.link} emailed={link.emailed} label={`${link.purpose === "INVITE" ? "New invitation" : "Password reset"} link (valid ${link.expires})`} /></div>}
      <div className="grid gap-6 xl:grid-cols-3">
        <Section title="Profile" actions={!edit && <button className="text-xs font-semibold text-terracotta-ink hover:underline" onClick={() => setEdit({ fullName: e.full_name, email: e.email, phone: e.phone ?? "", jobTitle: e.job_title ?? "", department: e.department ?? "" })}>Edit</button>}>
          {edit ? (
            <div className="grid gap-3 p-5">
              {(["fullName", "email", "phone", "jobTitle", "department"] as const).map((k) => (
                <Field key={k} label={{ fullName: "Full name", email: "Email", phone: "Phone", jobTitle: "Job title", department: "Department" }[k]}>
                  <input className="input" value={edit[k]} onChange={(x) => setEdit({ ...edit, [k]: x.target.value })} />
                </Field>
              ))}
              <p className="text-xs text-ink-faint">Changing the email signs the employee out everywhere. Roles cannot be changed here.</p>
              <div className="flex gap-2"><button className="btn btn-primary btn-sm" onClick={() => void saveEdit()}>Save</button><button className="btn btn-ghost btn-sm" onClick={() => setEdit(null)}>Cancel</button></div>
            </div>
          ) : (
            <>
              {e.has_photo && <img src={apiUrl(`/api/admin/employees/${e.id}/photo`)} alt="" className="mx-5 mt-5 size-20 rounded-full object-cover" />}
              <Dl rows={[
                ["Employee ID", e.employee_code],
                ["Email", e.email],
                ["Phone", e.phone ?? "—"],
                ["Job title", e.job_title ?? "—"],
                ["Department", e.department ?? "—"],
                ["Role", <span className="inline-flex items-center gap-1"><ShieldCheck aria-hidden className="size-3.5" /> Staff — own conversation only</span>],
                ["Added", date(e.created_at)],
                ["Last login", e.last_login_at ? dateTime(e.last_login_at) : "Never"],
                ...(e.status_reason ? [["Status note", e.status_reason] as [string, string]] : []),
              ]} />
              <label className="block px-5 pb-5 text-xs">
                <span className="font-semibold text-terracotta-ink hover:underline">Upload photo (JPG / PNG, 2 MB)</span>
                <input type="file" accept="image/jpeg,image/png" className="sr-only" onChange={async (x) => {
                  const f = x.target.files?.[0];
                  if (!f) return;
                  const form = new FormData();
                  form.append("file", f);
                  try { await upload(`/api/admin/employees/${e.id}/photo`, form); toast("success", "Photo updated."); d.reload(); } catch (err) { toast("error", (err as ApiError).message); }
                }} />
              </label>
            </>
          )}
        </Section>
        <Section title="Message activity">
          <Dl rows={[
            ["Sent", String(d.data.messageActivity.sent)],
            ["Received", String(d.data.messageActivity.received)],
            ["Last sent", d.data.messageActivity.last_sent_at ? dateTime(d.data.messageActivity.last_sent_at) : "—"],
            ["Last received", d.data.messageActivity.last_received_at ? dateTime(d.data.messageActivity.last_received_at) : "—"],
          ]} />
          <p className="px-5 pb-4 text-xs text-ink-faint">Timestamps and counts only. Message content is visible only inside the conversation{can("staff.messages") ? "" : ", to administrators with message access"}.</p>
        </Section>
        <Section title="Account activity">
          {d.data.activity.length === 0 ? <Empty title="No activity yet" /> : (
            <ul className="max-h-[28rem] divide-y divide-line-soft overflow-auto">
              {d.data.activity.map((a) => (
                <li key={a.id} className="px-5 py-2.5 text-sm">
                  <span className="font-semibold">{ACTION[a.action] ?? humanize(a.action)}</span>
                  {a.by_admin && <span className="text-ink-soft"> by {a.by_admin}</span>}
                  <span className="block text-xs text-ink-faint">{dateTime(a.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === "suspend" ? `Suspend ${e.full_name}?` : `Deactivate ${e.full_name}?`}
        footer={<>
          <button className="btn btn-ghost" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="btn btn-primary" disabled={busy} onClick={async () => { await act(confirm!, { reason }, confirm === "suspend" ? "Account suspended." : "Account deactivated."); setConfirm(null); }}>{confirm === "suspend" ? "Suspend" : "Deactivate"}</button>
        </>}
      >
        <p className="mb-3 text-sm text-ink-soft">They are signed out immediately and lose access to messaging. Their conversation history is kept{confirm === "suspend" ? "; you can reactivate them later" : ""}.</p>
        <Field label="Reason (optional, internal)"><textarea className="textarea" rows={3} maxLength={500} value={reason} onChange={(x) => setReason(x.target.value)} /></Field>
      </Modal>
    </div>
  );
}
