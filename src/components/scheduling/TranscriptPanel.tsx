import { useEffect, useState } from "react";
import { FileText, Lock, RotateCcw, Send } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useApi } from "../../lib/useApi";
import { dateTime } from "../../lib/format";
import { Badge } from "../ui/Status";
import { Field } from "../ui/Kit";
import { MSG_STATUS } from "./shared";

type Channel = "WHATSAPP" | "EMAIL";
type Transcript = {
  customer_text: string;
  internal_note: string | null;
  status: "DRAFT" | "READY" | "SENT";
  version: number;
  sent_channels: Channel[];
  sent_version: number | null;
  sent_at: string | null;
  created_at: string;
  updated_at: string;
  created_by_name: string | null;
  updated_by_name: string | null;
  sent_by_name: string | null;
};
type Resp = {
  transcript: Transcript | null;
  versions: { version: number; status: string; created_at: string; edited_by_name: string | null; length: number }[];
  messages: { id: string; channel: Channel; status: string; skip_reason: string | null; created_at: string }[];
  /** The email notice only announces a published transcript; the text is read in the client dashboard. */
  delivery: { EMAIL: { available: boolean; reason: string | null; reasonText: string | null } };
  recipient: { name: string; email: string | null } | null;
  commsMode: string;
};
const RETRYABLE = ["FAILED", "BOUNCED", "SKIPPED"];
const STATUS = { DRAFT: { label: "Draft", tone: "neutral" }, READY: { label: "Ready to publish", tone: "info" }, SENT: { label: "Published", tone: "success" } } as const;
/** WHATSAPP only appears on deliveries made before WhatsApp was removed. */
const CH: Record<Channel, string> = { WHATSAPP: "WhatsApp (legacy)", EMAIL: "Email" };
const MAX = 20000;

/**
 * Customer-facing transcript + a separate internal note. Saving never publishes. Publishing (needs "ready") shows exactly
 * that version in the client's dashboard and emails a short notice — never the text.
 */
export function TranscriptPanel({ appointmentId, toast }: { appointmentId: string; toast: (tone: "success" | "error", text: string) => void }) {
  const d = useApi<Resp>(`/api/admin/transcripts/appointment/${appointmentId}`);
  const t = d.data?.transcript ?? null;
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [viewing, setViewing] = useState<{ version: number; customer_text: string; internal_note: string | null } | null>(null);
  useEffect(() => {
    setText(t?.customer_text ?? "");
    setNote(t?.internal_note ?? "");
  }, [t?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  if (d.error) return <p className="text-sm text-danger">{d.error.message}</p>;
  if (!d.data) return <div className="skeleton h-40" />;
  const dirty = text !== (t?.customer_text ?? "") || note !== (t?.internal_note ?? "");
  const delivery = d.data.delivery;
  const canEmail = delivery.EMAIL.available;
  // Latest email attempt (messages are newest first).
  const latest = d.data.messages.filter((m) => m.channel === "EMAIL").slice(0, 1);
  const failed = latest.filter((m) => RETRYABLE.includes(m.status));
  const retrying = t?.status === "SENT";
  const sendable = !dirty && (t?.status === "READY" || (retrying && failed.length > 0));
  const r = d.data.recipient;

  const run = async (fn: () => Promise<unknown>, ok: string | (() => string)) => {
    setBusy(true);
    try {
      await fn();
      toast("success", typeof ok === "string" ? ok : ok());
      d.reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };
  const save = (status: "DRAFT" | "READY") =>
    run(() => api.put(`/api/admin/transcripts/appointment/${appointmentId}`, { customerText: text, internalNote: note.trim() || null, status }), status === "READY" ? "Saved and marked ready to publish. The client cannot see it yet." : "Draft saved. Nothing was published.");
  let noticeQueued = true;
  const send = () =>
    run(async () => {
      setConfirming(false);
      setReviewed(false);
      const r = await api.post<{ delivered: boolean; messages: { channel: Channel; status: string; reason?: string }[] }>(`/api/admin/transcripts/appointment/${appointmentId}/publish`, {});
      if (!r.delivered && retrying) throw new ApiError(409, "NOT_DELIVERED", "The email notice could not be sent. The transcript stays published in the client's dashboard.");
      noticeQueued = r.delivered;
    }, () =>
      retrying
        ? "Email notice sent to the client."
        : noticeQueued
          ? "Published to the client's dashboard; email notice sent."
          : "Published to the client's dashboard. No email notice could be sent — send it once email is configured.");

  return (
    <section aria-labelledby="transcript-h" className="rounded-xl border border-line bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <FileText aria-hidden className="size-4 text-burgundy" />
        <h3 id="transcript-h" className="font-semibold">Session transcript</h3>
        {t ? <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge> : <Badge tone="neutral">Not started</Badge>}
        {t && (
          <span className="text-xs text-ink-faint">
            v{t.version} · created by {t.created_by_name ?? "—"} · last edited by {t.updated_by_name ?? "—"} {dateTime(t.updated_at)}
            {t.sent_at && ` · published v${t.sent_version ?? "?"} by ${t.sent_by_name ?? "—"} ${dateTime(t.sent_at)}${t.sent_channels.length ? ` · notice via ${t.sent_channels.map((c) => CH[c]).join(" + ")}` : ""}`}
          </span>
        )}
      </div>

      {latest.length > 0 && (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
          Delivery:
          {latest.map((m) => (
            <Badge key={m.channel} tone={MSG_STATUS[m.status]?.tone ?? "neutral"}>{CH[m.channel]} · {MSG_STATUS[m.status]?.label ?? m.status}</Badge>
          ))}
        </p>
      )}

      <div className="space-y-4">
        <Field label="Transcript for the customer" hint="This is the only text the customer receives. Never put internal remarks here.">
          <textarea className="textarea font-[inherit] leading-relaxed" rows={12} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder="Summary of the consultation, recommendations, next steps…" />
          <span className="mt-1 block text-right text-xs tabular text-ink-faint">{text.length.toLocaleString("en-IN")} / {MAX.toLocaleString("en-IN")}</span>
        </Field>
        <div className="rounded-lg border border-line bg-cream/60 p-3">
          <Field label="Internal note (staff only)" hint="Never sent and never shown to the customer.">
            <textarea className="textarea" rows={3} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <p className="mt-1 flex items-center gap-1 text-xs text-ink-faint"><Lock aria-hidden className="size-3" /> Internal only</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-ghost btn-sm" disabled={busy || (!dirty && Boolean(t))} onClick={() => save("DRAFT")}>Save draft</button>
          <button className="btn btn-primary btn-sm" disabled={busy || !text.trim() || (!dirty && t?.status === "READY")} onClick={() => save("READY")}>Save & mark ready to publish</button>
          {dirty && <span className="self-center text-xs text-warning">Unsaved changes</span>}
        </div>

        {sendable && (
          <fieldset className="rounded-lg border border-line p-3">
            <legend className="px-1 text-sm font-semibold">{retrying ? "Re-send a failed notice" : "Publish to the client dashboard"}</legend>
            {!retrying && <p className="mb-2 text-xs text-ink-soft">The client reads it after signing in. We email them a short notice that it is ready.</p>}
            <p className={`text-xs ${canEmail ? "text-success" : "text-ink-soft"}`}>
              Email: {canEmail ? "ready to deliver" : `unavailable — ${delivery.EMAIL.reasonText}`} · short notice with the sign-in link (the transcript itself is never sent)
            </p>
            {!canEmail && (
              <p className="mt-2 rounded-md bg-warning-bg px-2 py-1.5 text-xs text-warning">
                No notice can be sent right now{d.data.commsMode === "disabled" ? " (email is switched off on the server)" : ""}. You can still publish; send the notice later.
              </p>
            )}
            {!confirming ? (
              <button className="btn btn-accent btn-sm mt-3" disabled={busy || (retrying && (!canEmail || failed.length === 0))} onClick={() => setConfirming(true)}>
                {retrying ? <RotateCcw aria-hidden className="size-4" /> : <Send aria-hidden className="size-4" />}
                {retrying ? "Re-send email notice" : "Publish and email the client"}…
              </button>
            ) : (
              <div role="group" aria-label="Confirm publishing" className="mt-3 rounded-lg border border-burgundy/40 bg-cream/60 p-3 text-sm">
                <p className="font-semibold">{retrying ? "Re-send the notice to" : "Publish this transcript to the dashboard of"} {r?.name ?? "the client"}?</p>
                <ul className="mt-1 space-y-0.5 text-xs text-ink-soft">
                  <li>Email: {r?.email ?? "no email"}</li>
                  <li>Only the customer transcript is published — the internal note never is.</li>
                </ul>
                <label className="mt-2 flex items-start gap-2 text-xs">
                  <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
                  I have reviewed this transcript and it is ready for the client.
                </label>
                <div className="mt-3 flex gap-2">
                  <button className="btn btn-accent btn-sm" disabled={busy || !reviewed} onClick={send}>
                    <Send aria-hidden className="size-4" /> {busy ? "Publishing…" : retrying ? "Confirm and re-send" : "Confirm and publish"}
                  </button>
                  <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => (setConfirming(false), setReviewed(false))}>Cancel</button>
                </div>
              </div>
            )}
          </fieldset>
        )}
        {retrying && !dirty && failed.length === 0 && <p className="text-xs text-ink-soft">Published, and the notice was sent. To publish different text, edit the transcript and mark it ready again.</p>}

        {(d.data.messages.length > 0 || d.data.versions.length > 1) && (
          <details className="text-sm">
            <summary className="cursor-pointer text-xs font-semibold text-ink-soft">History ({d.data.versions.length} versions, {d.data.messages.length} deliveries)</summary>
            <ul className="mt-2 space-y-1 text-xs text-ink-soft">
              {d.data.messages.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2">
                  <span>{CH[m.channel]} · {dateTime(m.created_at)}</span>
                  <Badge tone={MSG_STATUS[m.status]?.tone ?? "neutral"}>{MSG_STATUS[m.status]?.label ?? m.status}</Badge>
                </li>
              ))}
              {d.data.versions.map((v) => (
                <li key={`v${v.version}`} className="flex flex-wrap items-center gap-x-2">
                  <span>v{v.version} · {STATUS[v.status as keyof typeof STATUS]?.label ?? v.status} · {v.edited_by_name ?? "—"} · {dateTime(v.created_at)} · {v.length.toLocaleString("en-IN")} characters</span>
                  <button type="button" className="font-semibold text-terracotta-ink hover:underline" onClick={() => api.get<{ version: { version: number; customer_text: string; internal_note: string | null } }>(`/api/admin/transcripts/appointment/${appointmentId}/versions/${v.version}`).then((x) => setViewing(x.version), (e) => toast("error", (e as ApiError).message))}>
                    View
                  </button>
                </li>
              ))}
            </ul>
            {viewing && (
              <div className="mt-3 rounded-lg border border-line bg-cream/50 p-3 text-sm">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold">Version {viewing.version}</span>
                  <button type="button" className="text-xs text-ink-soft hover:underline" onClick={() => setViewing(null)}>Close</button>
                </div>
                <p className="whitespace-pre-wrap">{viewing.customer_text || "—"}</p>
                {viewing.internal_note && <p className="mt-2 whitespace-pre-wrap border-t border-line pt-2 text-xs text-ink-soft"><Lock aria-hidden className="mr-1 inline size-3" />{viewing.internal_note}</p>}
              </div>
            )}
          </details>
        )}
      </div>
    </section>
  );
}
