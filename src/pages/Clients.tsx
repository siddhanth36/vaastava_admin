import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, FileText, GitMerge, Pencil, StickyNote, TriangleAlert } from "lucide-react";
import { api, ApiError, download, qs } from "../lib/api";
import { useApi } from "../lib/useApi";
import { useQueryState } from "../lib/useQueryState";
import { date, dateTime, humanize, inr } from "../lib/format";
import { Dl, Empty, ErrorState, Field, Modal, PageHeader, Pagination, Section, TableShell } from "../components/ui/Kit";
import { BookingStatus, ClientStatus, PaymentStatus } from "../components/ui/Status";
import { SearchInput } from "../components/ui/SearchInput";
import { useToast } from "../components/ui/Toast";
import { Badge } from "../components/ui/Status";
import { AppointmentDialog } from "../components/scheduling/AppointmentDialog";
import { APPT_STATUS, FOLLOW_UP_STATUS, FOLLOW_UP_TYPES, istLabel } from "../components/scheduling/shared";
import { CommunicationsTable } from "./Communications";
import { useAuth } from "../auth/AuthContext";
import { History, UserPlus } from "lucide-react";
import { HistoricalRecords } from "./HistoricalRecords";
import { ClientTranscripts } from "../components/scheduling/ClientTranscripts";
import { PortalPanel } from "../components/clients/PortalPanel";

type ClientRow = {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  status: string;
  created_at: string;
  is_historical?: boolean;
  booking_count: number;
  total_paid_paise: number;
  last_consultation_at: string | null;
  categories: string[] | null;
  possible_duplicate: boolean;
};
type Page<T> = { items: T[]; page: number; pageSize: number; total: number; pages: number };
type Services = { categories: { id: string; slug: string; name: string }[] };

export function useCategories() {
  return useApi<Services>("/api/admin/services").data?.categories ?? [];
}

export function ClientsPage() {
  const { values: f, set, page } = useQueryState(["q", "status", "category", "duplicates", "sort", "origin"] as const);
  const navigate = useNavigate();
  const categories = useCategories();
  const toast = useToast();
  const filters = { q: f.q, status: f.status, category: f.category, duplicates: f.duplicates, sort: f.sort, origin: f.origin };
  const list = useApi<Page<ClientRow>>(`/api/admin/clients${qs({ ...filters, page, pageSize: 25 })}`);
  const rows = list.data?.items ?? [];
  const { can } = useAuth();
  const money = can("payments.view");
  const [creating, setCreating] = useState<null | "new" | "historical">(null);

  return (
    <div>
      <PageHeader
        title="Clients"
        subtitle="Website, walk-in and phone clients, plus historical clients entered from the old records."
        actions={
          <>
            {can("clients.export") && (
              <button className="btn btn-ghost" onClick={() => download(`/api/admin/clients/export.csv${qs(filters)}`).then(() => toast("success", "Export downloaded."), (e) => toast("error", e.message))}>
                <Download aria-hidden className="size-4" /> Export CSV
              </button>
            )}
            {can("clients.create") && can("imports.manage") && (
              <button className="btn btn-ghost" onClick={() => setCreating("historical")}>
                <History aria-hidden className="size-4" /> Historical client
              </button>
            )}
            {can("clients.create") && (
              <button className="btn btn-primary" onClick={() => setCreating("new")}>
                <UserPlus aria-hidden className="size-4" /> New client
              </button>
            )}
          </>
        }
      />
      {creating && <NewClientDialog historical={creating === "historical"} onClose={() => setCreating(null)} onCreated={(id) => (setCreating(null), toast("success", "Client added."), navigate(`/clients/${id}`))} />}
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft p-4">
          <SearchInput value={f.q} onChange={(q) => set({ q })} placeholder="Name, phone or email" />
          <select className="select w-auto" value={f.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status">
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
          <select className="select w-auto" value={f.category} onChange={(e) => set({ category: e.target.value })} aria-label="Consultation category">
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
          <select className="select w-auto" value={f.sort} onChange={(e) => set({ sort: e.target.value })} aria-label="Sort">
            <option value="">Newest first</option>
            <option value="name">Name A–Z</option>
            {money && <option value="paid">Highest paid</option>}
            <option value="bookings">Most bookings</option>
            <option value="last_consultation">Last consultation</option>
          </select>
          <select className="select w-auto" value={f.origin} onChange={(e) => set({ origin: e.target.value })} aria-label="Origin">
            <option value="">All clients</option>
            <option value="current">Current (website / CRM)</option>
            <option value="historical">Historical</option>
          </select>
          <button className="chip" aria-pressed={f.duplicates === "open"} onClick={() => set({ duplicates: f.duplicates ? "" : "open" })}>
            Possible duplicates
          </button>
        </div>
        <TableShell
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          rows={rows.length}
          cols={money ? 9 : 8}
          empty={<Empty title="No clients match">{f.q || f.status || f.category ? "Try clearing the filters." : "Clients appear once a visitor submits a booking."}</Empty>}
          head={
            <tr>
              <th>Client</th>
              <th>Phone</th>
              <th>Email</th>
              <th>Category</th>
              <th className="num">Bookings</th>
              {money && <th className="num">Total paid</th>}
              <th>Last consultation</th>
              <th>Registered</th>
              <th>Status</th>
            </tr>
          }
        >
          {rows.map((c) => (
            <tr key={c.id} className="cursor-pointer" onClick={() => navigate(`/clients/${c.id}`)}>
              <td>
                <Link to={`/clients/${c.id}`} className="font-semibold hover:underline" onClick={(e) => e.stopPropagation()}>
                  {c.full_name}
                </Link>
                {c.is_historical && <span className="ml-2"><Badge tone="neutral" dot={false}>Historical</Badge></span>}
                {c.possible_duplicate && (
                  <span className="ml-2 inline-flex items-center gap-1 text-xs text-warning" title="Shares a phone or email with another client">
                    <TriangleAlert aria-hidden className="size-3" /> Check
                  </span>
                )}
              </td>
              <td className="whitespace-nowrap font-mono text-xs">{c.phone}</td>
              <td className="max-w-[14rem] truncate">{c.email ?? <span className="text-ink-faint">—</span>}</td>
              <td className="text-xs text-ink-soft">{c.categories?.join(", ") || "—"}</td>
              <td className="num">{c.booking_count}</td>
              {money && <td className="num">{inr(c.total_paid_paise)}</td>}
              <td className="whitespace-nowrap">{date(c.last_consultation_at)}</td>
              <td className="whitespace-nowrap">{date(c.created_at)}</td>
              <td>
                <ClientStatus status={c.status} />
              </td>
            </tr>
          ))}
        </TableShell>
        {list.data && list.data.total > 0 && <Pagination {...list.data} onPage={(p) => set({ page: p }, false)} />}
      </div>
    </div>
  );
}

type Profile = {
  client: {
    id: string;
    full_name: string;
    phone: string;
    email: string | null;
    status: string;
    created_at: string;
    is_historical?: boolean;
    merged_into_id: string | null;
    email_opt_out: boolean;
  };
  appointments: { id: string; reference: string; kind: string; source: string; service_name: string | null; starts_at: string; status: string; consultant_name: string; booking_reference: string | null }[];
  followUps: { id: string; follow_up_type: string; due_at: string; status: string; effective_status: string; customer_message: string | null }[];
  bookings: { id: string; reference: string; category_name: string; service_name: string; quoted_amount_paise: number; status: string; payment_status: string; created_at: string; paid_at: string | null; scheduled_start_at: string | null }[];
  /** Only for accounts that may see payments. */
  payments?: { id: string; provider_order_id: string; provider_payment_id: string | null; amount_paise: number; refunded_amount_paise: number; refunded_at: string | null; status: string; method: string | null; paid_at: string | null; created_at: string; reference: string; booking_id: string }[];
  documents: { id: string; original_filename: string; mime_type: string; size_bytes: number; created_at: string; reference: string; booking_id: string }[];
  notes: { id: string; body: string; created_at: string; reference: string | null; author: string | null }[];
  activity: { id: number; event_type: string; from_status: string | null; to_status: string | null; actor: string; created_at: string; reference: string; admin_name: string | null }[];
  duplicates: { id: string; reason: string; other_id: string; full_name: string; phone: string; email: string; other_created_at: string }[];
};

export function openDocument(id: string, toast: ReturnType<typeof useToast>) {
  download(`/api/admin/documents/${id}`, true).catch((e) => toast("error", e.message));
}

export function ClientDetailPage() {
  const { id } = useParams();
  const p = useApi<Profile>(`/api/admin/clients/${id}`);
  const toast = useToast();
  const navigate = useNavigate();
  const [edit, setEdit] = useState(false);
  const [merge, setMerge] = useState<Profile["duplicates"][number] | null>(null);
  const [newAppt, setNewAppt] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const { can } = useAuth();
  const money = can("payments.view");

  if (p.error) return <div className="card"><ErrorState error={p.error} onRetry={p.reload} /></div>;
  if (!p.data) return <div className="space-y-4"><div className="skeleton h-12 w-72" /><div className="skeleton h-64" /></div>;
  const { client: c } = p.data;

  const addNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    try {
      await api.post(`/api/admin/clients/${c.id}/notes`, { body: note });
      setNote("");
      toast("success", "Note added.");
      p.reload();
    } catch (err) {
      toast("error", (err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const totalPaid = (p.data.payments ?? []).filter((t) => t.status === "PAID" || t.status === "REFUNDED").reduce((a, t) => a + t.amount_paise - t.refunded_amount_paise, 0);

  return (
    <div>
      <Link to="/clients" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft aria-hidden className="size-4" /> Clients
      </Link>
      <PageHeader
        title={c.full_name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <ClientStatus status={c.status} /> {c.is_historical && <Badge tone="neutral" dot={false}>Historical client</Badge>} Client since {date(c.created_at)} · {p.data.bookings.length} booking{p.data.bookings.length === 1 ? "" : "s"}{money ? ` · ${inr(totalPaid)} paid` : ""}
          </span>
        }
        actions={
          !c.merged_into_id && (
            <>
              {can("clients.edit") && (
                <button className="btn btn-ghost" onClick={() => setEdit(true)}>
                  <Pencil aria-hidden className="size-4" /> Edit
                </button>
              )}
              {can("followups.manage") && <button className="btn btn-ghost" onClick={() => navigate(`/follow-ups?new=1&client=${c.id}`)}>New follow-up</button>}
              {can("appointments.create") && <button className="btn btn-primary" onClick={() => setNewAppt(true)}>New appointment</button>}
            </>
          )
        }
      />

      {c.merged_into_id && (
        <p className="mb-6 rounded-xl border border-saffron/50 bg-butter px-4 py-3 text-sm">
          This record was merged into <Link className="font-semibold underline" to={`/clients/${c.merged_into_id}`}>another client</Link>. It is kept for the audit trail.
        </p>
      )}

      {p.data.duplicates.length > 0 && (
        <Section title="Possible duplicate records" className="mb-6 border-saffron/60">
          <p className="px-5 pt-4 text-sm text-ink-soft">These clients share a phone number or email with this one. They were not merged automatically — review before merging.</p>
          <ul className="divide-y divide-line-soft">
            {p.data.duplicates.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <span className="text-sm">
                  <Link className="font-semibold hover:underline" to={`/clients/${d.other_id}`}>{d.full_name}</Link> · {d.phone} · {d.email}
                  <span className="ml-2 text-xs text-warning">{d.reason === "SAME_PHONE" ? "Same phone" : "Same email"}</span>
                </span>
                {can("clients.merge") ? (
                <span className="flex gap-2">
                  <button className="btn btn-ghost btn-sm" onClick={() => setMerge(d)}>
                    <GitMerge aria-hidden className="size-4" /> Merge…
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => api.post(`/api/admin/clients/${c.id}/duplicates/${d.id}/dismiss`).then(() => (toast("success", "Marked as different people."), p.reload()), (e) => toast("error", e.message))}
                  >
                    Not the same person
                  </button>
                </span>
                ) : (
                  <span className="text-xs text-ink-faint">An administrator can review this</span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-6 xl:col-span-2">
          {c.is_historical && <HistoricalRecords clientId={c.id} />}

          <Section title="Consultation history">
            <TableShell
              loading={false}
              error={null}
              rows={p.data.bookings.length}
              cols={money ? 6 : 5}
              empty={<Empty title="No bookings" />}
              head={<tr><th>Reference</th><th>Service</th><th>Submitted</th><th>Appointment</th>{money && <th className="num">Amount</th>}<th>Status</th></tr>}
            >
              {p.data.bookings.map((b) => (
                <tr key={b.id} className="cursor-pointer" onClick={() => navigate(`/bookings/${b.id}`)}>
                  <td><Link to={`/bookings/${b.id}`} className="font-mono text-xs hover:underline" onClick={(e) => e.stopPropagation()}>{b.reference}</Link></td>
                  <td><span className="block">{b.service_name}</span><span className="block text-xs text-ink-soft">{b.category_name}</span></td>
                  <td className="whitespace-nowrap">{date(b.created_at)}</td>
                  <td className="whitespace-nowrap">{b.scheduled_start_at ? dateTime(b.scheduled_start_at) : "—"}</td>
                  {money && <td className="num">{inr(b.quoted_amount_paise)}</td>}
                  <td><BookingStatus status={b.status} /></td>
                </tr>
              ))}
            </TableShell>
          </Section>

          <Section title="Appointments">
            <TableShell
              loading={false}
              error={null}
              rows={p.data.appointments.length}
              cols={4}
              empty={<Empty title="No appointments yet" />}
              head={<tr><th>When (IST)</th><th>Consultation</th><th>Consultant</th><th>Status</th></tr>}
            >
              {p.data.appointments.map((a) => (
                <tr key={a.id} className="cursor-pointer" onClick={() => navigate(`/calendar?appointment=${a.id}`)}>
                  <td className="whitespace-nowrap font-medium">{istLabel(a.starts_at)}</td>
                  <td>{a.kind === "FOLLOW_UP" ? "Follow-up" : a.service_name}<span className="block text-xs text-ink-faint">{a.booking_reference ?? a.reference}{a.source === "MANUAL" ? " · manual" : ""}</span></td>
                  <td className="text-sm">{a.consultant_name}</td>
                  <td><Badge tone={APPT_STATUS[a.status]?.tone ?? "neutral"}>{APPT_STATUS[a.status]?.label ?? a.status}</Badge></td>
                </tr>
              ))}
            </TableShell>
          </Section>

          {can("transcripts.create") && <ClientTranscripts clientId={c.id} />}

          <PortalPanel clientId={c.id} />

          <Section title="Follow-ups" actions={<button className="text-xs font-semibold text-terracotta-ink hover:underline" onClick={() => navigate(`/follow-ups?new=1&client=${c.id}`)}>+ New follow-up</button>}>
            {p.data.followUps.length === 0 ? (
              <p className="px-5 py-4 text-sm text-ink-faint">No follow-ups.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {p.data.followUps.map((f) => (
                  <li key={f.id}>
                    <Link to={`/follow-ups?open=${f.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-[#fffaf3]">
                      <span><span className="font-semibold">{FOLLOW_UP_TYPES[f.follow_up_type]}</span> · {istLabel(f.due_at)}</span>
                      <Badge tone={FOLLOW_UP_STATUS[f.effective_status]?.tone ?? "neutral"}>{FOLLOW_UP_STATUS[f.effective_status]?.label ?? f.effective_status}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Communication history">
            <p className="px-5 pt-3 text-xs text-ink-faint">Emails sent to this client. Internal notes are kept separately and never sent.</p>
            <CommunicationsTable clientId={c.id} compact />
          </Section>

          {money && p.data.payments && (
          <Section title="Payment history">
            <TableShell
              loading={false}
              error={null}
              rows={p.data.payments!.length}
              cols={5}
              empty={<Empty title="No payments" />}
              head={<tr><th>Date</th><th>Booking</th><th>Razorpay payment</th><th className="num">Amount</th><th>Status</th></tr>}
            >
              {p.data.payments!.map((t) => (
                <tr key={t.id} className="cursor-pointer" onClick={() => navigate(`/payments/${t.id}`)}>
                  <td className="whitespace-nowrap">{dateTime(t.paid_at ?? t.created_at)}</td>
                  <td className="font-mono text-xs">{t.reference}</td>
                  <td className="font-mono text-xs">{t.provider_payment_id ?? "—"}</td>
                  <td className="num">
                    {inr(t.amount_paise)}
                    {t.refunded_amount_paise > 0 && <span className="block text-xs text-info">−{inr(t.refunded_amount_paise)} refunded {date(t.refunded_at)}</span>}
                  </td>
                  <td><PaymentStatus status={t.status} /></td>
                </tr>
              ))}
            </TableShell>
          </Section>
          )}

          <Section title="Activity">
            {p.data.activity.length === 0 ? (
              <Empty title="No activity yet" />
            ) : (
              <ol className="max-h-[28rem] overflow-y-auto px-5 py-4">
                {p.data.activity.map((e) => (
                  <li key={e.id} className="relative border-l border-line pb-4 pl-5 last:pb-0">
                    <span aria-hidden className="absolute -left-[5px] top-1.5 size-2.5 rounded-full border-2 border-surface bg-terracotta" />
                    <p className="text-sm">
                      <span className="font-semibold">{humanize(e.event_type)}</span>
                      {e.to_status && e.from_status !== e.to_status && <span className="text-ink-soft"> → {humanize(e.to_status)}</span>}
                      <span className="ml-2 font-mono text-xs text-ink-faint">{e.reference}</span>
                    </p>
                    <p className="text-xs text-ink-faint">
                      {dateTime(e.created_at)} · {e.admin_name ?? humanize(e.actor)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>

        <div className="min-w-0 space-y-6">
          <Section title="Personal information">
            <Dl rows={[["Full name", c.full_name], ["Phone", <a className="hover:underline" href={`tel:${c.phone}`}>{c.phone}</a>], ["Email", c.email ? <a className="hover:underline" href={`mailto:${c.email}`}>{c.email}</a> : <span className="text-ink-faint">Not provided</span>], ["Registered", dateTime(c.created_at)]]} />
          </Section>

          <Section title="Email preferences">
            <div className="space-y-3 p-5 text-sm">
              <div className="flex items-start justify-between gap-3">
                <span>
                  <span className="block font-semibold">Automated emails</span>
                  <span className="block text-xs text-ink-faint">{c.email_opt_out ? "Opted out — emails are not sent" : "Booking confirmations and reminders are emailed"}</span>
                </span>
                <button className="btn btn-ghost btn-sm shrink-0" onClick={() => api.patch(`/api/admin/clients/${c.id}`, { emailOptOut: !c.email_opt_out }).then(() => (toast("success", "Preference saved."), p.reload()), (e) => toast("error", e.message))}>
                  {c.email_opt_out ? "Resume" : "Opt out"}
                </button>
              </div>
            </div>
          </Section>

          <Section title="Documents">
            {p.data.documents.length === 0 ? (
              <Empty title="No floor plans uploaded" />
            ) : (
              <ul className="divide-y divide-line-soft">
                {p.data.documents.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 px-5 py-3">
                    <FileText aria-hidden className="size-5 shrink-0 text-terracotta" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{d.original_filename}</span>
                      <span className="block text-xs text-ink-soft">{d.reference} · {date(d.created_at)} · {Math.max(1, Math.round(d.size_bytes / 1024))} KB</span>
                    </span>
                    <button className="btn btn-ghost btn-sm" onClick={() => openDocument(d.id, toast)}>
                      Open
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="px-5 pb-4 text-xs text-ink-faint">Files are private; each opening is recorded in the audit log.</p>
          </Section>

          <Section title="Internal notes">
            <form onSubmit={addNote} className="space-y-2 border-b border-line-soft p-4">
              <textarea className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Visible to administrators only" maxLength={4000} aria-label="New note" />
              <button className="btn btn-primary btn-sm" disabled={busy || !note.trim()}>
                <StickyNote aria-hidden className="size-4" /> Add note
              </button>
            </form>
            {p.data.notes.length === 0 ? (
              <p className="px-5 py-4 text-sm text-ink-faint">No notes yet.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {p.data.notes.map((n) => (
                  <li key={n.id} className="px-5 py-3">
                    <p className="whitespace-pre-wrap text-sm">{n.body}</p>
                    <p className="mt-1 text-xs text-ink-faint">
                      {n.author ?? "Admin"} · {dateTime(n.created_at)}
                      {n.reference && <> · {n.reference}</>}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>

      {newAppt && (
        <AppointmentDialog
          open
          initialClient={{ id: c.id, full_name: c.full_name, phone: c.phone, email: c.email }}
          onClose={() => setNewAppt(false)}
          onSaved={(m) => (setNewAppt(false), toast("success", m), p.reload())}
        />
      )}
      <EditClient key={`${c.full_name}|${c.phone}|${c.email}|${c.status}|${edit}`} open={edit} onClose={() => setEdit(false)} client={c} onSaved={() => (setEdit(false), p.reload(), toast("success", "Client updated."))} />
      <Modal
        open={!!merge}
        onClose={() => setMerge(null)}
        title="Merge client records"
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setMerge(null)}>Cancel</button>
            <button
              className="btn btn-primary"
              onClick={() =>
                api.post<{ clientId: string }>(`/api/admin/clients/${c.id}/merge`, { intoClientId: merge!.other_id }).then(
                  (r) => (toast("success", "Records merged."), setMerge(null), navigate(`/clients/${r.clientId}`)),
                  (e) => toast("error", e.message),
                )
              }
            >
              Merge into {merge?.full_name}
            </button>
          </>
        }
      >
        <p className="text-sm">
          All of <strong>{c.full_name}</strong>’s bookings and notes will move to <strong>{merge?.full_name}</strong> ({merge?.phone}, {merge?.email}). This record is then marked as merged. Only continue if you are sure both are the same person.
        </p>
      </Modal>
    </div>
  );
}

function EditClient({ open, onClose, client, onSaved }: { open: boolean; onClose: () => void; client: Profile["client"]; onSaved: () => void }) {
  const [f, setF] = useState({ fullName: client.full_name, phone: client.phone, email: client.email ?? "", status: client.status });
  const [err, setErr] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const save = async () => {
    setErr({});
    setMsg(null);
    try {
      await api.patch(`/api/admin/clients/${client.id}`, f);
      onSaved();
    } catch (e) {
      const a = e as ApiError;
      setErr(a.fields);
      setMsg(a.message);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Edit client" footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Save changes</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Full name" error={err.fullName}><input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field></div>
        <Field label="Phone" error={err.phone}><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Email (optional)" error={err.email} hint="Leave empty if the client has no email."><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Status" hint="Inactive clients stay in history but are filtered out of active lists.">
          <select className="select" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </Field>
      </div>
      <p className="mt-4 text-xs text-ink-faint">Bookings keep the contact details submitted at the time; this changes the client record only. Changes are audited.</p>
      {msg && <p role="alert" className="mt-3 rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{msg}</p>}
    </Modal>
  );
}

/** Walk-in or phone client. The server applies the same identity rules as website bookings (exact match = existing client). */
function NewClientDialog({ onClose, onCreated, historical = false }: { onClose: () => void; onCreated: (id: string) => void; historical?: boolean }) {
  const [f, setF] = useState({ fullName: "", phone: "", email: "" });
  const [err, setErr] = useState<{ message: string; fields: Record<string, string>; existing?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post<{ client: { id: string } }>("/api/admin/clients", { ...f, ...(historical ? { historical: true } : {}) });
      onCreated(r.client.id);
    } catch (x) {
      const a = x as ApiError;
      setErr({ message: a.message, fields: (a.fields ?? {}) as Record<string, string>, existing: (a.details as { clientId?: string } | undefined)?.clientId });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={historical ? "Add a historical client" : "New client"}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="new-client" disabled={busy}>{busy ? "Saving…" : "Add client"}</button></>}
    >
      <form id="new-client" onSubmit={save} className="grid gap-4">
        {historical && <p className="rounded-lg bg-cream px-3 py-2 text-xs text-ink-soft">For customers from before the website booking system. Add past consultations and payments on the client page afterwards — only what the old records support.</p>}
        <Field label="Full name" error={err?.fields.fullName}><input className="input" required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label="Phone" error={err?.fields.phone} hint="Indian numbers may omit +91."><input className="input" required inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Email (optional)" error={err?.fields.email} hint="Appointment confirmations and dashboard sign-in details are sent here."><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        {err && (
          <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">
            {err.message}{" "}
            {err.existing && <Link className="font-semibold underline" to={`/clients/${err.existing}`}>Open the existing client</Link>}
          </p>
        )}
      </form>
    </Modal>
  );
}
