import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Mail, MessageCircle, RotateCcw } from "lucide-react";
import { api, ApiError, qs } from "../lib/api";
import { useApi } from "../lib/useApi";
import { useAuth } from "../auth/AuthContext";
import { useQueryState } from "../lib/useQueryState";
import { dateTime, humanize } from "../lib/format";
import { Dl, Empty, Modal, PageHeader, Pagination, TableShell } from "../components/ui/Kit";
import { Badge } from "../components/ui/Status";
import { SearchInput } from "../components/ui/SearchInput";
import { useToast } from "../components/ui/Toast";
/** Emails held back by something an admin can fix (configuration, address) — they may be retried. Mirrors the server. */
const RETRYABLE_SKIPS = ["NOT_CONFIGURED", "COMMS_DISABLED", "CHANNEL_DISABLED", "SANDBOX_RECIPIENT_NOT_ALLOWED", "NO_EMAIL", "INVALID_RECIPIENT", "RECIPIENT_CHANGED"];
import { MSG_STATUS } from "../components/scheduling/shared";

type Row = {
  id: string;
  channel: "WHATSAPP" | "EMAIL";
  event: string;
  status: string;
  skip_reason: string | null;
  skip_reason_text: string | null;
  error_code: string | null;
  error_message: string | null;
  recipient: string;
  template_name: string | null;
  subject: string | null;
  provider_message_id: string | null;
  attempts: number;
  created_at: string;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  failed_at: string | null;
  triggered_by: string;
  client_id: string | null;
  client_name: string | null;
  appointment_id: string | null;
  appointment_reference: string | null;
  booking_id: string | null;
};
type Page = { items: Row[]; page: number; pageSize: number; total: number; pages: number };

/** Customer message history. Kept separate from internal notes, which never appear here. */
export function CommunicationsTable({ clientId, compact }: { clientId?: string; compact?: boolean }) {
  const { values: f, set, page } = useQueryState(["q", "channel", "status", "problems", "appointmentId"] as const);
  const list = useApi<Page>(`/api/admin/communications${qs({ ...(clientId ? { clientId } : f), page, pageSize: compact ? 10 : 25 })}`);
  const [open, setOpen] = useState<Row | null>(null);
  const canRetry = useAuth().can("automation.manage");
  const toast = useToast();
  const navigate = useNavigate();
  return (
    <>
      {!compact && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft p-4">
          <SearchInput value={f.q} onChange={(q) => set({ q })} placeholder="Client, recipient or provider ID" />
          <select className="select w-auto" value={f.channel} onChange={(e) => set({ channel: e.target.value })} aria-label="Channel"><option value="">All channels</option><option value="EMAIL">Email</option></select>
          <select className="select w-auto" value={f.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status"><option value="">Any status</option>{Object.entries(MSG_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          <button className="chip" aria-pressed={f.problems === "1"} onClick={() => set({ problems: f.problems ? "" : "1" })}>Problems only</button>
          {f.appointmentId && <button className="chip" aria-pressed onClick={() => set({ appointmentId: "" })}>One appointment ×</button>}
        </div>
      )}
      <TableShell
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.data?.items.length ?? 0}
        cols={compact ? 4 : 6}
        empty={<Empty title="No messages yet" />}
        head={<tr><th>When</th><th>Message</th>{!compact && <th>Client</th>}<th>Status</th>{!compact && <th>Provider ID</th>}<th><span className="sr-only">Open</span></th></tr>}
      >
        {list.data?.items.map((m) => {
          const s = MSG_STATUS[m.status] ?? { label: m.status, tone: "neutral" as const };
          const Icon = m.channel === "WHATSAPP" ? MessageCircle : Mail;
          return (
            <tr key={m.id}>
              <td className="whitespace-nowrap text-xs">{dateTime(m.created_at)}</td>
              <td><span className="flex items-center gap-1.5 font-medium"><Icon aria-hidden className="size-3.5 text-terracotta" />{humanize(m.event)}</span><span className="text-xs text-ink-faint">{m.channel === "WHATSAPP" ? "WhatsApp (legacy)" : "Email"} · {m.recipient}</span></td>
              {!compact && <td>{m.client_id ? <button className="hover:underline" onClick={() => navigate(`/clients/${m.client_id}`)}>{m.client_name}</button> : "—"}</td>}
              <td><Badge tone={s.tone}>{s.label}</Badge>{(m.skip_reason_text || m.error_message) && <span className="mt-0.5 block max-w-[16rem] truncate text-xs text-ink-faint" title={m.skip_reason_text ?? m.error_message ?? ""}>{m.skip_reason_text ?? m.error_message}</span>}</td>
              {!compact && <td className="max-w-[10rem] truncate font-mono text-[0.7rem] text-ink-soft">{m.provider_message_id ?? "—"}</td>}
              <td><button className="btn btn-ghost btn-sm" onClick={() => setOpen(m)}>Details</button></td>
            </tr>
          );
        })}
      </TableShell>
      {list.data && list.data.total > (compact ? 10 : 0) && <Pagination {...list.data} onPage={(p) => set({ page: p }, false)} />}
      {open && (
        <Modal
          open
          onClose={() => setOpen(null)}
          title={`${humanize(open.event)} · ${open.channel === "WHATSAPP" ? "WhatsApp (legacy)" : "Email"}`}
          footer={
            open.channel === "EMAIL" && open.event !== "TEST" && canRetry && (open.status === "FAILED" || (open.status === "SKIPPED" && RETRYABLE_SKIPS.includes(open.skip_reason ?? ""))) ? (
              <button className="btn btn-primary" onClick={() => api.post(`/api/admin/communications/${open.id}/retry`).then(() => (toast("success", "Re-queued for sending."), setOpen(null), list.reload()), (e) => toast("error", (e as ApiError).message))}>
                <RotateCcw aria-hidden className="size-4" /> Retry sending
              </button>
            ) : undefined
          }
        >
          <MessageDetail id={open.id} />
          <div className="mt-3 flex gap-3 text-xs">
            {open.appointment_id && <Link className="font-semibold text-terracotta-ink hover:underline" to={`/calendar?appointment=${open.appointment_id}`}>Appointment {open.appointment_reference}</Link>}
            {open.booking_id && <Link className="font-semibold text-terracotta-ink hover:underline" to={`/bookings/${open.booking_id}`}>Booking</Link>}
          </div>
        </Modal>
      )}
    </>
  );
}

function MessageDetail({ id }: { id: string }) {
  const d = useApi<{ message: Row & { body_preview: string | null; template_name: string | null; next_attempt_at: string; max_attempts: number } }>(`/api/admin/communications/${id}`);
  const m = d.data?.message;
  if (!m) return <div className="skeleton h-40" />;
  const s = MSG_STATUS[m.status] ?? { label: m.status, tone: "neutral" as const };
  return (
    <div className="-mx-5 -mt-5">
      <Dl
        rows={[
          ["Status", <span><Badge tone={s.tone}>{s.label}</Badge>{m.status === "SENT" && <span className="ml-2 text-xs text-ink-faint">Not yet confirmed delivered by the provider</span>}</span>],
          ...(m.skip_reason_text ? ([["Why not sent", m.skip_reason_text]] as [string, string][]) : []),
          ...(m.error_message ? ([["Error", `${m.error_code ?? ""} ${m.error_message}`]] as [string, string][]) : []),
          ["Recipient", m.recipient],
          ...(m.template_name ? ([["Template", <span className="font-mono text-xs">{m.template_name}</span>]] as [string, React.ReactNode][]) : []),
          ...(m.subject ? ([["Subject", m.subject]] as [string, string][]) : []),
          ["Content", <p className="whitespace-pre-wrap text-xs">{m.body_preview ?? "—"}</p>],
          ["Attempts", `${m.attempts} of ${m.max_attempts}`],
          ["Timeline", <span className="text-xs">Queued {dateTime(m.created_at)}{m.sent_at && ` · accepted ${dateTime(m.sent_at)}`}{m.delivered_at && ` · delivered ${dateTime(m.delivered_at)}`}{m.read_at && ` · read ${dateTime(m.read_at)}`}{m.failed_at && ` · failed ${dateTime(m.failed_at)}`}</span>],
          ["Provider ID", <span className="font-mono text-xs">{m.provider_message_id ?? "—"}</span>],
          ["Triggered by", humanize(m.triggered_by)],
        ]}
      />
    </div>
  );
}

export default function CommunicationsPage() {
  return (
    <div>
      <PageHeader title="Message log" subtitle="Every automatic customer email: what was sent, skipped or failed, and what Resend confirmed." />
      <div className="card"><CommunicationsTable /></div>
    </div>
  );
}
