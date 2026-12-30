import { useState } from "react";
import { KeyRound } from "lucide-react";
import { api, type ApiError } from "../../lib/api";
import { useApi } from "../../lib/useApi";
import { dateTime } from "../../lib/format";
import { useAuth } from "../../auth/AuthContext";
import { Dl, Section } from "../ui/Kit";
import { Badge } from "../ui/Status";
import { emailSummary, type EmailOutcome } from "../scheduling/EmailResult";
import { useToast } from "../ui/Toast";

type Portal = {
  account: {
    username: string;
    status: "ACTIVE" | "DISABLED";
    mustChangePassword: boolean;
    passwordSet: boolean;
    lastLoginAt: string | null;
    lockedUntil: string | null;
    credentialsStatus: "PENDING" | "SENT" | "FAILED" | "SKIPPED";
    credentialsReason: string | null;
    credentialsReasonText: string | null;
    credentialsIssuedAt: string | null;
    createdAt: string;
  } | null;
  deliveries: { id: string; status: string; skip_reason: string | null; error_code: string | null; error_message: string | null; created_at: string; delivered_at: string | null; read_at: string | null }[];
};
const CRED = { PENDING: ["Not sent yet", "neutral"], SENT: ["Sent", "success"], FAILED: ["Failed", "danger"], SKIPPED: ["Not sent", "warning"] } as const;

/**
 * Client profile → Client portal. Shows the username and delivery of the sign-in details — never a password.
 * Sending new details (a fresh temporary password by email) and disabling access need portal.manage.
 */
export function PortalPanel({ clientId }: { clientId: string }) {
  const { can } = useAuth();
  const toast = useToast();
  const p = useApi<Portal>(`/api/admin/clients/${clientId}/portal`);
  const [busy, setBusy] = useState(false);
  const a = p.data?.account ?? null;
  const manage = can("portal.manage");

  const run = async (fn: () => Promise<string | void>, ok: string) => {
    setBusy(true);
    try {
      toast("success", (await fn()) || ok);
    } catch (e) {
      toast("error", (e as ApiError).message);
    } finally {
      setBusy(false);
      p.reload();
    }
  };
  const send = () =>
    run(async () => {
      const r = await api.post<{ delivery: EmailOutcome }>(`/api/admin/clients/${clientId}/portal/credentials`);
      if (r.delivery.status === "FAILED") throw new Error(`Sign-in email not sent: ${r.delivery.reasonText ?? r.delivery.reason ?? "unknown reason"}`);
      return `New sign-in details:${emailSummary(r.delivery)}`;
    }, "New sign-in details emailed.");

  return (
    <Section
      title="Client portal"
      actions={
        manage && (
          <button className="inline-flex items-center gap-1 text-xs font-semibold text-terracotta-ink hover:underline disabled:opacity-50" disabled={busy || a?.status === "DISABLED"} onClick={() => void send()}>
            <KeyRound aria-hidden className="size-3.5" /> {a ? "Send new sign-in details" : "Give portal access"}
          </button>
        )
      }
    >
      {!p.data ? (
        <p className="px-5 py-4 text-sm text-ink-faint">{p.error ? p.error.message : "Loading…"}</p>
      ) : !a ? (
        <p className="px-5 py-4 text-sm text-ink-faint">No portal access yet. It is created automatically when a paid booking's appointment is confirmed.</p>
      ) : (
        <div className="px-5 py-4">
          <Dl
            rows={[
              ["Username", <span className="font-mono">{a.username}</span>],
              ["Access", <Badge tone={a.status === "ACTIVE" ? "success" : "neutral"}>{a.status === "ACTIVE" ? "Active" : "Disabled"}</Badge>],
              ["Password", a.passwordSet ? (a.mustChangePassword ? "Own password set · new one-time password issued" : "Client has set their own password") : "Waiting for first sign-in"],
              ["Last sign-in", a.lastLoginAt ? dateTime(a.lastLoginAt) : "Never"],
              ...(a.lockedUntil ? ([["Locked", `Too many wrong passwords — until ${dateTime(a.lockedUntil)}`]] as [string, string][]) : []),
              [
                "Sign-in details",
                <span>
                  <Badge tone={CRED[a.credentialsStatus][1]}>{CRED[a.credentialsStatus][0]}</Badge>
                  {a.credentialsIssuedAt && <span className="ml-2 text-xs text-ink-faint">{dateTime(a.credentialsIssuedAt)}</span>}
                  {a.credentialsStatus !== "SENT" && a.credentialsReason && <span className="mt-1 block text-xs text-ink-faint">{a.credentialsReasonText ?? a.credentialsReason}</span>}
                </span>,
              ],
            ]}
          />
          {p.data.deliveries.length > 1 && (
            <details className="mt-3 text-xs text-ink-faint">
              <summary className="cursor-pointer">Earlier sign-in messages ({p.data.deliveries.length})</summary>
              <ul className="mt-2 grid gap-1">
                {p.data.deliveries.map((d) => (
                  <li key={d.id}>
                    {dateTime(d.created_at)} · {d.status}
                    {d.read_at ? " · read" : d.delivered_at ? " · delivered" : ""}
                    {d.skip_reason || d.error_code ? ` · ${d.skip_reason ?? d.error_code}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="mt-3 text-xs text-ink-faint">Passwords are never shown or stored in readable form. Sending new details issues a fresh one-time password; the client's own password keeps working until they change it.</p>
          {manage && (
            <button
              className="btn btn-ghost mt-3"
              disabled={busy}
              onClick={() => void run(() => api.post(`/api/admin/clients/${clientId}/portal/status`, { status: a.status === "ACTIVE" ? "DISABLED" : "ACTIVE" }), a.status === "ACTIVE" ? "Portal access disabled; the client was signed out." : "Portal access enabled.")}
            >
              {a.status === "ACTIVE" ? "Disable portal access" : "Enable portal access"}
            </button>
          )}
        </div>
      )}
    </Section>
  );
}
