import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useAuth } from "../../auth/AuthContext";
import { humanize } from "../../lib/format";
import { Badge } from "../ui/Status";

/** What the backend says about the customer email an action triggered (Resend is the only channel). */
export type EmailOutcome = { status: "ACCEPTED" | "PENDING" | "FAILED" | "NOT_SENT"; logId: string | null; event: string | null; reason: string | null; reasonText: string | null };

const VIEW = {
  ACCEPTED: { label: "Email accepted", tone: "success", note: "Resend accepted the email for delivery." },
  PENDING: { label: "Email pending", tone: "warning", note: "Queued — it is sent automatically and retried if Resend has a temporary problem." },
  FAILED: { label: "Email failed", tone: "danger", note: "The customer has not been emailed." },
  NOT_SENT: { label: "No email sent", tone: "neutral", note: "Customer notifications were switched off for this action." },
} as const;

/** One line for a toast: "Email accepted (portal credentials)." / "Email failed: <reason>". */
export const emailSummary = (e?: EmailOutcome | null) =>
  !e ? "" : ` ${VIEW[e.status].label}${e.event ? ` (${humanize(e.event).toLowerCase()})` : ""}${e.status === "FAILED" && e.reasonText ? `: ${e.reasonText}` : "."}`;

/** The email result with a safe retry (same email, same password for sign-in details — never a new one). */
export function EmailResult({ outcome, onChange }: { outcome: EmailOutcome; onChange: (o: EmailOutcome) => void }) {
  const { can } = useAuth();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const v = VIEW[outcome.status];
  const retry = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<{ email: EmailOutcome }>(`/api/admin/communications/${outcome.logId}/retry`);
      onChange(r.email);
    } catch (e) {
      setErr((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div role="status" className="rounded-xl border border-line-soft bg-cream/40 p-4 text-sm">
      <p className="flex flex-wrap items-center gap-2 font-semibold">
        <Badge tone={v.tone}>{v.label}</Badge>
        {outcome.event && <span className="text-ink-soft">{humanize(outcome.event)}</span>}
      </p>
      <p className="mt-2 text-ink-soft">{outcome.reasonText ?? v.note}</p>
      {outcome.status === "FAILED" && outcome.logId && can("automation.manage") && (
        <button className="btn btn-ghost btn-sm mt-3" disabled={busy} onClick={retry}>
          <RefreshCw aria-hidden className={`size-4 ${busy ? "animate-spin" : ""}`} /> {busy ? "Retrying…" : "Retry email"}
        </button>
      )}
      {err && <p role="alert" className="mt-2 text-danger">{err}</p>}
    </div>
  );
}
