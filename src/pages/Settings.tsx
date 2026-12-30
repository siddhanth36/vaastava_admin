import { useState, type FormEvent } from "react";
import { LogOut, Monitor, ShieldCheck } from "lucide-react";
import { useAuth, ROLE_LABEL } from "../auth/AuthContext";
import { api, ApiError, qs } from "../lib/api";
import { useApi } from "../lib/useApi";
import { dateTime, humanize } from "../lib/format";
import { Dl, Empty, Field, PageHeader, Pagination, Section, TableShell } from "../components/ui/Kit";
import { Badge } from "../components/ui/Status";
import { useToast } from "../components/ui/Toast";

type Sess = { sessions: { id: string; created_at: string; last_seen_at: string; expires_at: string; ip: string | null; user_agent: string | null; current: boolean }[] };
type Audit = { items: { id: number; actor_email: string | null; action: string; entity_type: string | null; entity_id: string | null; metadata: Record<string, unknown>; ip: string | null; created_at: string }[]; page: number; pageSize: number; total: number; pages: number };

const device = (ua: string | null) => {
  if (!ua) return "Unknown device";
  const b = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return `${b}${os ? ` on ${os}` : ""}`;
};

export default function SettingsPage() {
  const { me, isSuper } = useAuth();
  const toast = useToast();
  const sessions = useApi<Sess>("/api/admin/auth/sessions");
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  const change = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.newPassword !== pw.confirm) return setErr(new ApiError(422, "MISMATCH", "The new passwords do not match."));
    setBusy(true);
    setErr(null);
    try {
      await api.post("/api/admin/auth/password/change", { currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      setPw({ currentPassword: "", newPassword: "", confirm: "" });
      toast("success", "Password changed. Other devices were signed out.");
      sessions.reload();
    } catch (e2) {
      setErr(e2 as ApiError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Settings" subtitle="Your account and security." />
      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Profile">
          <Dl rows={[["Name", me?.fullName], ["Email", me?.email], ["Role", <Badge tone="accent">{me ? ROLE_LABEL[me.role] ?? me.role : ""}</Badge>]]} />
          <p className="px-5 pb-4 text-xs text-ink-faint">Accounts and roles are managed by the system owner (see the backend README → Admin accounts).</p>
        </Section>

        <Section title="Change password">
          <form onSubmit={change} className="grid gap-4 p-5">
            <Field label="Current password" error={err?.details?.field === "currentPassword" ? err.message : undefined}>
              <input className="input" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} required />
            </Field>
            <Field label="New password" hint="At least 12 characters." error={err?.details?.field === "newPassword" ? err.message : undefined}>
              <input className="input" type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} required />
            </Field>
            <Field label="Confirm new password">
              <input className="input" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required />
            </Field>
            {err && !err.details?.field && <p role="alert" className="text-sm text-danger">{err.message}</p>}
            <div>
              <button className="btn btn-primary" disabled={busy || pw.newPassword.length < 12}>{busy ? "Saving…" : "Change password"}</button>
            </div>
          </form>
        </Section>

        <Section
          title="Signed-in devices"
          className="xl:col-span-2"
          actions={
            (sessions.data?.sessions.length ?? 0) > 1 && (
              <button className="btn btn-ghost btn-sm" onClick={() => api.post("/api/admin/auth/logout-others").then(() => (toast("success", "Signed out of other devices."), sessions.reload()), (e) => toast("error", e.message))}>
                <LogOut aria-hidden className="size-3.5" /> Sign out other devices
              </button>
            )
          }
        >
          <ul className="divide-y divide-line-soft">
            {sessions.data?.sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <Monitor aria-hidden className="size-5 text-ink-faint" />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-semibold">{device(s.user_agent)}</span> {s.current && <Badge tone="success">This device</Badge>}
                  <span className="block text-xs text-ink-soft">
                    {s.ip ?? "—"} · signed in {dateTime(s.created_at)} · last active {dateTime(s.last_seen_at)} · expires {dateTime(s.expires_at)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Section>

        {isSuper && <AuditLog />}
      </div>
    </div>
  );
}

function AuditLog() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const a = useApi<Audit>(`/api/admin/audit-logs${qs({ page, pageSize: 20, action })}`);
  const ACTIONS = ["", "AUTH_LOGIN", "AUTH_LOGIN_FAILED", "AUTH_LOGOUT", "CLIENT_UPDATED", "CLIENT_MERGED", "BOOKING_STATUS_CHANGED", "PRICE_SET", "PRICE_DEACTIVATED", "SERVICE_UPDATED", "CATEGORY_UPDATED", "PAYMENT_RECONCILED", "DOCUMENT_ACCESSED", "EXPORT_CLIENTS", "EXPORT_BOOKINGS", "EXPORT_PAYMENTS"];
  return (
    <Section
      title="Audit log"
      className="xl:col-span-2"
      actions={
        <span className="flex items-center gap-2">
          <ShieldCheck aria-hidden className="size-4 text-success" />
          <select className="select h-8 w-auto py-0 text-xs" value={action} onChange={(e) => (setAction(e.target.value), setPage(1))} aria-label="Filter by action">
            {ACTIONS.map((x) => (
              <option key={x} value={x}>{x ? humanize(x) : "All actions"}</option>
            ))}
          </select>
        </span>
      }
    >
      <TableShell
        loading={a.loading}
        error={a.error}
        rows={a.data?.items.length ?? 0}
        cols={5}
        empty={<Empty title="No audit entries" />}
        head={<tr><th>When</th><th>Who</th><th>Action</th><th>Entity</th><th>Details</th></tr>}
      >
        {a.data?.items.map((x) => (
          <tr key={x.id}>
            <td className="whitespace-nowrap text-xs">{dateTime(x.created_at)}</td>
            <td className="text-xs">{x.actor_email ?? "—"}<span className="block text-ink-faint">{x.ip}</span></td>
            <td className="text-sm font-medium">{humanize(x.action)}</td>
            <td className="font-mono text-xs">{x.entity_type ? `${x.entity_type}${x.entity_id ? ` · ${x.entity_id.slice(0, 8)}` : ""}` : "—"}</td>
            <td className="max-w-[28rem] truncate font-mono text-[0.7rem] text-ink-soft" title={JSON.stringify(x.metadata)}>{Object.keys(x.metadata).length ? JSON.stringify(x.metadata) : "—"}</td>
          </tr>
        ))}
      </TableShell>
      {a.data && a.data.total > 0 && <Pagination {...a.data} onPage={setPage} />}
      <p className="px-5 pb-4 text-xs text-ink-faint">Append-only: entries cannot be edited or deleted, even from the database.</p>
    </Section>
  );
}
