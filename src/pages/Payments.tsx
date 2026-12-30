import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Clock, Download, IndianRupee, RefreshCcw, RotateCcw, ShieldCheck, XCircle } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { api, ApiError, download, qs } from "../lib/api";
import { useApi } from "../lib/useApi";
import { useQueryState } from "../lib/useQueryState";
import { dateTime, humanize, inr } from "../lib/format";
import { Dl, Empty, ErrorState, Kpi, Modal, PageHeader, Pagination, Section, TableShell } from "../components/ui/Kit";
import { BookingStatus, PaymentStatus } from "../components/ui/Status";
import { SearchInput } from "../components/ui/SearchInput";
import { useToast } from "../components/ui/Toast";

type Summary = { total_collected: number; today: number; month: number; in_range: number; successful: number; pending: number; failed: number; refunded: number; refunded_amount: number };
type Row = { id: string; provider: string; provider_order_id: string; provider_payment_id: string | null; amount_paise: number; refunded_amount_paise: number; status: string; method: string | null; paid_at: string | null; created_at: string; booking_id: string; reference: string; full_name: string; category_name: string; service_name: string; catalogue: "vastu" | "general" };
type Page<T> = { items: T[]; page: number; pageSize: number; total: number; pages: number };

/** payments.view → the full ledger; payments.status (receptionist) → payment status per booking, nothing financial. */
export function PaymentsPage() {
  return useAuth().can("payments.view") ? <PaymentsLedger /> : <PaymentStatusList />;
}

type StatusRow = Pick<Row, "id" | "status" | "paid_at" | "created_at" | "booking_id" | "reference" | "full_name" | "category_name" | "service_name">;

function PaymentStatusList() {
  const { values: f, set, page } = useQueryState(["q", "status"] as const);
  const navigate = useNavigate();
  const list = useApi<Page<StatusRow>>(`/api/admin/payments${qs({ q: f.q, status: f.status, page, pageSize: 25 })}`);
  const rows = list.data?.items ?? [];
  return (
    <div>
      <PageHeader title="Payments" subtitle="Payment status of each booking. Amounts and transaction details are visible to administrators only." />
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft p-4">
          <SearchInput value={f.q} onChange={(q) => set({ q })} placeholder="Booking reference or client" />
          <select className="select w-auto" value={f.status} onChange={(e) => set({ status: e.target.value })} aria-label="Payment status">
            <option value="">All statuses</option>
            <option value="PAID">Paid</option>
            <option value="CREATED">Created (not paid)</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed</option>
            <option value="REFUNDED">Refunded</option>
          </select>
        </div>
        <TableShell
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          rows={rows.length}
          cols={5}
          empty={<Empty title="No payments match" />}
          head={<tr><th>Booking</th><th>Client</th><th>Service</th><th>Date</th><th>Status</th></tr>}
        >
          {rows.map((t) => (
            <tr key={t.id} className="cursor-pointer" onClick={() => navigate(`/bookings/${t.booking_id}`)}>
              <td className="font-mono text-xs">{t.reference}</td>
              <td>{t.full_name}</td>
              <td className="max-w-[13rem] text-sm">{t.service_name}<span className="block text-xs text-ink-faint">{t.category_name}</span></td>
              <td className="whitespace-nowrap">{dateTime(t.paid_at ?? t.created_at)}</td>
              <td><PaymentStatus status={t.status} /></td>
            </tr>
          ))}
        </TableShell>
        {list.data && list.data.total > 0 && <Pagination {...list.data} onPage={(p) => set({ page: p }, false)} />}
      </div>
    </div>
  );
}

function PaymentsLedger() {
  const { values: f, set, page } = useQueryState(["q", "status", "catalogue", "from", "to"] as const);
  const navigate = useNavigate();
  const toast = useToast();
  const filters = { q: f.q, status: f.status, catalogue: f.catalogue, from: f.from, to: f.to };
  const s = useApi<Summary>(`/api/admin/payments/summary${qs({ from: f.from, to: f.to })}`).data;
  const list = useApi<Page<Row>>(`/api/admin/payments${qs({ ...filters, page, pageSize: 25 })}`);
  const rows = list.data?.items ?? [];

  return (
    <div>
      <PageHeader
        title="Payments"
        subtitle="Only payments verified with the gateway (Razorpay signature / webhook, or Stripe's signed webhook) count as revenue."
        actions={
          <button className="btn btn-ghost" onClick={() => download(`/api/admin/payments/export.csv${qs(filters)}`).then(() => toast("success", "Export downloaded."), (e) => toast("error", e.message))}>
            <Download aria-hidden className="size-4" /> Export CSV
          </button>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Total collected" icon={<IndianRupee className="size-4" />} loading={!s} value={s && inr(s.total_collected)} hint={s ? `Net of ${inr(s.refunded_amount)} refunded` : undefined} />
        <Kpi label="Today" icon={<Clock className="size-4" />} loading={!s} value={s && inr(s.today)} hint="Indian Standard Time" />
        <Kpi label="This month" icon={<RefreshCcw className="size-4" />} loading={!s} value={s && inr(s.month)} hint={f.from || f.to ? `Filtered period: ${s ? inr(s.in_range) : "…"}` : undefined} />
        <div className="card col-span-2 grid grid-cols-2 gap-x-4 gap-y-3 p-5 text-sm sm:col-span-1">
          {[
            ["Successful", s?.successful, CheckCircle2, "text-success", "PAID"],
            ["Pending", s?.pending, Clock, "text-warning", "PENDING"],
            ["Failed", s?.failed, XCircle, "text-danger", "FAILED"],
            ["Refunded", s?.refunded, RotateCcw, "text-info", "REFUNDED"],
          ].map(([label, n, Icon, cls, status]) => {
            const I = Icon as typeof CheckCircle2;
            return (
              <button key={label as string} className="flex items-center gap-2 text-left hover:underline" onClick={() => set({ status: status as string })}>
                <I aria-hidden className={`size-4 ${cls}`} />
                <span className="text-ink-soft">{label as string}</span>
                <span className="tabular ml-auto font-semibold">{n === undefined ? "…" : (n as number)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="card mt-6">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft p-4">
          <SearchInput value={f.q} onChange={(q) => set({ q })} placeholder="Transaction / gateway ID, reference, client" />
          <select className="select w-auto" value={f.status} onChange={(e) => set({ status: e.target.value })} aria-label="Payment status">
            <option value="">All statuses</option>
            <option value="PAID">Paid</option>
            <option value="CREATED">Created (not paid)</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed</option>
            <option value="REFUNDED">Refunded</option>
          </select>
          <select className="select w-auto" value={f.catalogue} onChange={(e) => set({ catalogue: e.target.value })} aria-label="Consultation group">
            <option value="">Vastu + general</option>
            <option value="vastu">Vastu consultations</option>
            <option value="general">General consultations</option>
          </select>
          <span className="flex items-center gap-1">
            <input type="date" className="input w-[9.5rem]" aria-label="From" value={f.from} onChange={(e) => set({ from: e.target.value })} />
            <span className="text-ink-faint">–</span>
            <input type="date" className="input w-[9.5rem]" aria-label="To" value={f.to} onChange={(e) => set({ to: e.target.value })} />
          </span>
        </div>
        <TableShell
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          rows={rows.length}
          cols={9}
          empty={<Empty title="No transactions match" />}
          head={
            <tr>
              <th>Transaction</th>
              <th>Booking</th>
              <th>Client</th>
              <th>Service</th>
              <th>Gateway</th>
              <th className="num">Amount</th>
              <th>Payment date</th>
              <th>Status</th>
              <th>Gateway payment / order</th>
            </tr>
          }
        >
          {rows.map((t) => (
            <tr key={t.id} className="cursor-pointer" onClick={() => navigate(`/payments/${t.id}`)}>
              <td className="font-mono text-xs">
                <Link to={`/payments/${t.id}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>{t.id.slice(0, 8)}…</Link>
              </td>
              <td className="font-mono text-xs">{t.reference}</td>
              <td>{t.full_name}</td>
              <td className="max-w-[13rem] text-sm">{t.service_name}<span className="block text-xs text-ink-faint">{t.category_name}</span></td>
              <td>{humanize(t.provider)}</td>
              <td className="num">
                {inr(t.amount_paise)}
                {t.refunded_amount_paise > 0 && <span className="block text-xs text-info">−{inr(t.refunded_amount_paise)}</span>}
              </td>
              <td className="whitespace-nowrap">{t.paid_at ? dateTime(t.paid_at) : <span className="text-ink-faint">—</span>}</td>
              <td><PaymentStatus status={t.status} /></td>
              <td className="font-mono text-xs">
                <span className="block">{t.provider_payment_id ?? "—"}</span>
                <span className="block text-ink-faint">{t.provider_order_id}</span>
              </td>
            </tr>
          ))}
        </TableShell>
        {list.data && list.data.total > 0 && <Pagination {...list.data} onPage={(p) => set({ page: p }, false)} />}
      </div>
    </div>
  );
}

type Txn = {
  transaction: {
    id: string; provider: string; provider_order_id: string; provider_payment_id: string | null; amount_paise: number; refunded_amount_paise: number; refunded_at: string | null;
    currency: string; status: string; method: string | null; failure_code: string | null; failure_reason: string | null; paid_at: string | null; created_at: string; updated_at: string;
    booking_id: string; reference: string; full_name: string; phone: string; email: string; client_id: string | null; category_name: string; service_name: string; booking_status: string;
  };
  events: { id: number; event_type: string; actor: string; created_at: string; admin_name: string | null }[];
};

export function PaymentDetailPage() {
  const { id } = useParams();
  const { isSuper } = useAuth();
  const d = useApi<Txn>(`/api/admin/payments/${id}`);
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<{ outcome: string; attempts: { id: string; status: string; amountPaise: number; method?: string }[] } | null>(null);
  const [busy, setBusy] = useState(false);

  if (d.error) return <div className="card"><ErrorState error={d.error} onRetry={d.reload} /></div>;
  if (!d.data) return <div className="space-y-4"><div className="skeleton h-12 w-72" /><div className="skeleton h-64" /></div>;
  const t = d.data.transaction;

  const reconcile = async () => {
    setBusy(true);
    try {
      const r = await api.post<NonNullable<typeof result>>(`/api/admin/payments/${t.id}/reconcile`);
      setResult(r);
      d.reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  };

  const OUTCOME: Record<string, string> = {
    paid: "Razorpay confirms a captured payment. The booking is now paid and awaiting scheduling.",
    already_paid: "Already recorded as paid — nothing changed.",
    pending: "Razorpay reports the payment as authorised but not captured. It stays pending.",
    no_captured_payment: "Razorpay has no captured payment for this order. Nothing changed.",
    amount_mismatch: "Razorpay’s amount does not match this order. Not marked paid — see the booking history.",
    duplicate_payment: "A second payment was found for an already-paid booking. Recorded for refund review.",
  };

  return (
    <div>
      <Link to="/payments" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft aria-hidden className="size-4" /> Payments
      </Link>
      <PageHeader
        title={inr(t.amount_paise)}
        subtitle={<span className="flex flex-wrap items-center gap-2"><PaymentStatus status={t.status} /> Transaction {t.id}</span>}
        actions={
          isSuper && t.provider === "razorpay" && t.status !== "PAID" && t.status !== "REFUNDED" && (
            <button className="btn btn-ghost" onClick={() => (setResult(null), setConfirm(true))}>
              <ShieldCheck aria-hidden className="size-4" /> Reconcile with Razorpay
            </button>
          )
        }
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Section title="Transaction">
            <Dl
              rows={[
                ["Transaction ID", <span className="font-mono text-xs">{t.id}</span>],
                ["Gateway", humanize(t.provider)],
                ["Razorpay order ID", <span className="font-mono text-xs">{t.provider_order_id}</span>],
                ["Razorpay payment ID", <span className="font-mono text-xs">{t.provider_payment_id ?? "—"}</span>],
                ["Amount", `${inr(t.amount_paise)} ${t.currency}`],
                ["Method", t.method ? humanize(t.method) : "—"],
                ["Payment date", dateTime(t.paid_at)],
                ["Order created", dateTime(t.created_at)],
                ...(t.refunded_amount_paise > 0 ? ([["Refunded", `${inr(t.refunded_amount_paise)} on ${dateTime(t.refunded_at)}`]] as [string, string][]) : []),
                ...(t.failure_reason ? ([["Failure", `${t.failure_code ?? ""} ${t.failure_reason}`]] as [string, string][]) : []),
              ]}
            />
          </Section>
          <Section title="Payment events">
            {d.data.events.length === 0 ? (
              <Empty title="No events" />
            ) : (
              <ol className="px-5 py-4">
                {d.data.events.map((e) => (
                  <li key={e.id} className="relative border-l border-line pb-4 pl-5 last:pb-0">
                    <span aria-hidden className="absolute -left-[5px] top-1.5 size-2.5 rounded-full border-2 border-surface bg-terracotta" />
                    <p className="text-sm font-semibold">{humanize(e.event_type)}</p>
                    <p className="text-xs text-ink-faint">{dateTime(e.created_at)} · {e.admin_name ?? humanize(e.actor)}</p>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>
        <Section title="Related booking">
          <Dl
            rows={[
              ["Reference", <Link className="font-mono text-xs font-semibold hover:underline" to={`/bookings/${t.booking_id}`}>{t.reference}</Link>],
              ["Client", t.client_id ? <Link className="hover:underline" to={`/clients/${t.client_id}`}>{t.full_name}</Link> : t.full_name],
              ["Service", `${t.category_name} · ${t.service_name}`],
              ["Booking status", <BookingStatus status={t.booking_status} />],
            ]}
          />
        </Section>
      </div>

      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Reconcile with Razorpay"
        footer={result ? <button className="btn btn-primary" onClick={() => setConfirm(false)}>Done</button> : <><button className="btn btn-ghost" onClick={() => setConfirm(false)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={reconcile}>{busy ? "Checking…" : "Check Razorpay"}</button></>}
      >
        {result ? (
          <div className="space-y-3 text-sm">
            <p className="rounded-lg bg-cream px-3 py-2 font-semibold">{OUTCOME[result.outcome] ?? humanize(result.outcome)}</p>
            {result.attempts.length > 0 && (
              <ul className="space-y-1 text-xs">
                {result.attempts.map((a) => (
                  <li key={a.id} className="font-mono">{a.id} · {a.status} · {inr(a.amountPaise)}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <p className="text-sm">
            This asks Razorpay for every payment attempt on order <span className="font-mono text-xs">{t.provider_order_id}</span> and records only what Razorpay confirms. Use it if a customer paid but the booking still shows unpaid (for example, a missed webhook). It cannot mark a payment paid without Razorpay’s confirmation. The check is recorded in the audit log.
          </p>
        )}
      </Modal>
    </div>
  );
}
