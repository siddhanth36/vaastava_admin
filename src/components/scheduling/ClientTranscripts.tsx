import { useState } from "react";
import { FilePlus2 } from "lucide-react";
import { useApi } from "../../lib/useApi";
import { Empty, Field, Modal, Section, TableShell } from "../ui/Kit";
import { Badge } from "../ui/Status";
import { useToast } from "../ui/Toast";
import { dateTime } from "../../lib/format";
import { TranscriptPanel } from "./TranscriptPanel";
import { istLabel, MSG_STATUS } from "./shared";

type Session = {
  appointment_id: string;
  reference: string;
  kind: string;
  service_name: string | null;
  starts_at: string;
  transcript_status: "DRAFT" | "READY" | "SENT" | null;
  version: number | null;
  sent_at: string | null;
  delivery: { channel: "WHATSAPP" | "EMAIL"; status: string; at: string }[];
};
const STATUS = { DRAFT: ["Draft", "neutral"], READY: ["Ready to publish", "info"], SENT: ["Published", "success"] } as const;
const sessionLabel = (s: Session) => `${istLabel(s.starts_at)} · ${s.kind === "FOLLOW_UP" ? "Follow-up" : (s.service_name ?? "Consultation")}`;

/** Customer profile → Session Transcripts. Opens the same editor as the calendar; saving never sends. */
export function ClientTranscripts({ clientId }: { clientId: string }) {
  const list = useApi<{ sessions: Session[] }>(`/api/admin/transcripts/client/${clientId}`);
  const toast = useToast();
  const [open, setOpen] = useState<string | null>(null); // appointment id, or "" = choose a session
  const sessions = list.data?.sessions ?? [];
  const withoutTranscript = sessions.filter((s) => !s.transcript_status);
  const close = () => (setOpen(null), list.reload());

  return (
    <Section
      title="Session transcripts"
      actions={
        <button className="inline-flex items-center gap-1 text-xs font-semibold text-terracotta-ink hover:underline disabled:opacity-50" disabled={!sessions.length} onClick={() => setOpen(withoutTranscript[0]?.appointment_id ?? "")}>
          <FilePlus2 aria-hidden className="size-3.5" /> Add session transcript
        </button>
      }
    >
      <TableShell
        loading={!list.data && !list.error}
        error={list.error}
        rows={sessions.length}
        cols={4}
        empty={<Empty title="No consultations held yet">A transcript can be added once a consultation has taken place.</Empty>}
        head={<tr><th>Session (IST)</th><th>Transcript</th><th>Sending</th><th className="sr-only">Action</th></tr>}
      >
        {sessions.map((s) => (
          <tr key={s.appointment_id}>
            <td><span className="font-medium">{sessionLabel(s)}</span><span className="block text-xs text-ink-faint">{s.reference}</span></td>
            <td>
              {s.transcript_status ? <Badge tone={STATUS[s.transcript_status][1]}>{STATUS[s.transcript_status][0]}</Badge> : <span className="text-xs text-ink-faint">None</span>}
              {s.version && <span className="ml-1 text-xs text-ink-faint">v{s.version}</span>}
            </td>
            <td className="text-xs">
              {s.delivery.length === 0 ? (
                <span className="text-ink-faint">Not sent</span>
              ) : (
                <span className="flex flex-wrap gap-1">
                  {s.delivery.map((m) => (
                    <Badge key={m.channel} tone={MSG_STATUS[m.status]?.tone ?? "neutral"}>{m.channel === "WHATSAPP" ? "WhatsApp (legacy)" : "Email"} · {MSG_STATUS[m.status]?.label ?? m.status}</Badge>
                  ))}
                </span>
              )}
              {s.sent_at && <span className="mt-0.5 block text-ink-faint">{dateTime(s.sent_at)}</span>}
            </td>
            <td className="text-right">
              <button className="btn btn-ghost btn-sm" onClick={() => setOpen(s.appointment_id)}>{s.transcript_status ? "Open" : "Add"}</button>
            </td>
          </tr>
        ))}
      </TableShell>

      {open !== null && (
        <Modal open wide onClose={close} title="Session transcript" footer={<button className="btn btn-ghost" onClick={close}>Close</button>}>
          <div className="space-y-4">
            <Field label="Consultation session">
              <select className="select" value={open} onChange={(e) => setOpen(e.target.value)}>
                {open === "" && <option value="">Choose a session…</option>}
                {sessions.map((s) => (
                  <option key={s.appointment_id} value={s.appointment_id}>{sessionLabel(s)}{s.transcript_status ? ` — ${STATUS[s.transcript_status][0]}` : ""}</option>
                ))}
              </select>
            </Field>
            {open && <TranscriptPanel key={open} appointmentId={open} toast={toast} />}
          </div>
        </Modal>
      )}
    </Section>
  );
}
