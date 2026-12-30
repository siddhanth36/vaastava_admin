import { useApi } from "../../lib/useApi";
import { date } from "../../lib/format";
import { FunnelList } from "../../components/charts/Charts";
import { ErrorState, Kpi, PageHeader, Section } from "../../components/ui/Kit";
import { Definitions, ExportButtons, Notice, num, pct, RangeBar, useAnalyticsParams, type Definition, type RangeInfo } from "./shared";

type Stage = { key: string; label: string; count: number; fromPrevious: number | null; note?: string; available: boolean };
type Res = {
  range: RangeInfo;
  tracked: { note: string; stages: Stage[] };
  funnel: Stage[];
  overall: { trackedVisitors: number; trackedVisitorsPaid: number; visitorToPaidRate: number | null };
  largestDropOff: { from: string; to: string; lost: number; lostPct: number | null } | null;
  metrics: {
    leads: number;
    newLeads: number;
    paidCustomers: number;
    unpaidLeads: number;
    abandonedPayments: number;
    failedUnpaid: number;
    cancelled: number;
    bookingConversionRate: number | null;
    paymentSuccessRate: number | null;
    transactionSuccessRate: number | null;
    completionRate: number | null;
  };
  definitions: Definition[];
};

export default function FunnelPage() {
  const { rangeQs } = useAnalyticsParams();
  const r = useApi<Res>(`/api/admin/analytics/conversions${rangeQs}`);
  const d = r.data;
  const m = d?.metrics;
  return (
    <div>
      <PageHeader title="Leads & conversion" subtitle={d ? `${date(d.range.from)} – ${date(d.range.to)} · bookings submitted in the period, followed through every stage` : "Conversion funnel"} actions={<ExportButtons report="conversions" />} />
      <RangeBar info={d?.range} />
      {r.error && !d ? (
        <div className="card"><ErrorState error={r.error} onRetry={r.reload} /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Kpi label="Total leads" loading={!m} value={num(m?.leads)} hint={m ? `${num(m.newLeads)} new leads` : undefined} />
            <Kpi label="Paid customers" loading={!m} value={num(m?.paidCustomers)} hint={m ? `${num(m.unpaidLeads)} unpaid leads` : undefined} />
            <Kpi label="Booking conversion" loading={!m} value={pct(m?.bookingConversionRate)} hint="Leads who paid" />
            <Kpi label="Abandoned payments" loading={!m} value={num(m?.abandonedPayments)} hint={m ? `Payment started, not completed · ${num(m.failedUnpaid)} after a failure` : undefined} />
            <Kpi label="Payment success" loading={!m} value={pct(m?.paymentSuccessRate)} hint={m ? `Of bookings that started payment · transactions ${pct(m.transactionSuccessRate)}` : undefined} />
            <Kpi label="Completion rate" loading={!m} value={pct(m?.completionRate)} hint="Completed ÷ paid" />
            <Kpi label="Cancelled" loading={!m} value={num(m?.cancelled)} hint="Bookings later cancelled" />
            <Kpi label="Visitor → paid" loading={!d} value={pct(d?.overall.visitorToPaidRate)} hint={d ? `${num(d.overall.trackedVisitorsPaid)} of ${num(d.overall.trackedVisitors)} tracked visitors` : undefined} />
          </div>
          {d?.largestDropOff && (
            <div className="mt-6">
              <Notice tone="warning">
                Largest drop-off: <strong>{d.largestDropOff.from}</strong> → <strong>{d.largestDropOff.to}</strong> — {num(d.largestDropOff.lost)} lost ({d.largestDropOff.lostPct}%).
              </Notice>
            </div>
          )}
          <div className="mt-6 grid gap-6 xl:grid-cols-5">
            <Section title="Booking funnel · identifiable customers" className="xl:col-span-3">
              <div className="p-5">
                {!d ? <div className="skeleton h-72" /> : <FunnelList stages={d.funnel} />}
                <p className="mt-4 text-xs text-ink-faint">Everyone who submitted the form (they gave a name and phone number). A form submission is not revenue and a payment initiation is not a payment — only verified payments count as “successful”. Recent bookings may not have reached later stages yet.</p>
              </div>
            </Section>
            <Section title="Website activity · tracked visitors only" className="xl:col-span-2">
              <div className="p-5">
                {d && <Notice>{d.tracked.note}</Notice>}
                {!d ? <div className="skeleton h-40" /> : <FunnelList stages={d.tracked.stages} />}
                <p className="mt-4 text-xs text-ink-faint">Anonymous, consented sessions. These numbers are lower than real traffic by design and are not combined with the booking funnel.</p>
              </div>
            </Section>
          </div>
          <Definitions items={d?.definitions} />
        </>
      )}
    </div>
  );
}
