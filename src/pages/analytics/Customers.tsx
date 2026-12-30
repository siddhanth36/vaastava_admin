import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../../lib/useApi";
import { date, inr } from "../../lib/format";
import { ChartFrame, GroupedColumnChart } from "../../components/charts/Charts";
import { Empty, ErrorState, Kpi, PageHeader, Section } from "../../components/ui/Kit";
import { bucketLabel, Definitions, ExportButtons, ModelToggle, num, pct, RangeBar, useAnalyticsParams, type Definition, type RangeInfo } from "./shared";

type Res = {
  range: RangeInfo;
  seriesFrom: string;
  summary: { activeCustomers: number; newCustomers: number; returningCustomers: number; returningRate: number | null; paidBookings: number; repeatBookings: number; newClientBookings: number; existingClientBookings: number };
  lifetime: { customers: number; revenue: number; avgLifetimeRevenue: number | null; medianLifetimeRevenue: number | null; avgBookingsPerCustomer: number | null; repeatCustomerShare: number | null };
  monthly: { month: string; newCustomers: number; returningCustomers: number; repeatBookings: number; newClients: number }[];
  topCustomers: { id: string; name: string; paidBookings: number; lifetimeRevenue: number; firstPaidAt: string }[];
  acquisitionSource: { channel: string; label: string; customers: number; lifetimeRevenue: number }[];
  definitions: Definition[];
};

export default function CustomersPage() {
  const { rangeQs, model } = useAnalyticsParams();
  const r = useApi<Res>(`/api/admin/analytics/customers${rangeQs}${rangeQs ? "&" : "?"}model=${model}`);
  const d = r.data;
  const s = d?.summary;
  const l = d?.lifetime;
  const monthly = useMemo(() => (d?.monthly ?? []).map((m) => ({ key: m.month, label: bucketLabel(m.month, "month"), a: m.newCustomers, b: m.returningCustomers, detail: `${m.repeatBookings} repeat bookings · ${m.newClients} new client records` })), [d]);
  return (
    <div>
      <PageHeader title="Customers" subtitle={d ? `${date(d.range.from)} – ${date(d.range.to)} · paying customers, each counted once` : "Acquisition and retention"} actions={<ExportButtons report="customers" />} />
      <RangeBar info={d?.range} extra={<ModelToggle />} />
      {r.error && !d ? (
        <div className="card"><ErrorState error={r.error} onRetry={r.reload} /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Kpi label="New paying customers" loading={!s} value={num(s?.newCustomers)} hint="First verified payment in period" />
            <Kpi label="Returning customers" loading={!s} value={num(s?.returningCustomers)} hint={s ? `Returning rate ${pct(s.returningRate)} of ${num(s.activeCustomers)} paying` : undefined} />
            <Kpi label="Repeat bookings" loading={!s} value={num(s?.repeatBookings)} hint={s ? `of ${num(s.paidBookings)} paid bookings` : undefined} />
            <Kpi label="New vs existing clients" loading={!s} value={s ? `${num(s.newClientBookings)} / ${num(s.existingClientBookings)}` : undefined} hint="Submitted bookings from new / existing clients" />
            <Kpi label="Avg lifetime revenue" loading={!l} value={l && inr(l.avgLifetimeRevenue)} hint={l ? `Median ${inr(l.medianLifetimeRevenue)} · ${num(l.customers)} customers` : undefined} />
            <Kpi label="Bookings per customer" loading={!l} value={l?.avgBookingsPerCustomer?.toLocaleString("en-IN") ?? "—"} hint={l ? `${pct(l.repeatCustomerShare)} have booked more than once` : undefined} />
          </div>
          <div className="mt-6 grid gap-6 xl:grid-cols-3">
            <Section title="New vs returning paying customers per month" className="xl:col-span-2">
              <div className="p-5">
                {!d ? <div className="skeleton h-[240px]" /> : (
                  <ChartFrame
                    chart={<GroupedColumnChart data={monthly} series={["New customers", "Returning customers"]} format={num} ariaLabel="New and returning paying customers per month" />}
                    table={{ head: ["Month", "New", "Returning", "Detail"], rows: monthly.map((m) => [m.label, m.a, m.b, m.detail!]) }}
                  />
                )}
                {d && <p className="mt-2 text-xs text-ink-faint">From {date(d.seriesFrom)} (at least six months ending with the selected period).</p>}
              </div>
            </Section>
            <Section title="Acquisition source of new customers" actions={<span className="text-xs text-ink-faint">{model === "first" ? "First" : "Last"} touch</span>}>
              {!d ? <div className="skeleton m-5 h-40" /> : d.acquisitionSource.length === 0 ? <Empty title="No new paying customers" /> : (
                <table className="table">
                  <thead><tr><th>Source</th><th className="num">Customers</th><th className="num">Lifetime revenue</th></tr></thead>
                  <tbody>{d.acquisitionSource.map((a) => <tr key={a.channel}><td>{a.label}</td><td className="num">{num(a.customers)}</td><td className="num">{inr(a.lifetimeRevenue)}</td></tr>)}</tbody>
                </table>
              )}
            </Section>
            <Section title="Top customers by lifetime revenue" className="xl:col-span-3">
              {!d ? <div className="skeleton m-5 h-40" /> : d.topCustomers.length === 0 ? <Empty title="No paying customers yet" /> : (
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead><tr><th>Client</th><th className="num">Paid bookings</th><th className="num">Lifetime revenue</th><th>First payment</th></tr></thead>
                    <tbody>{d.topCustomers.map((c) => <tr key={c.id}><td><Link to={`/clients/${c.id}`} className="font-semibold hover:underline">{c.name}</Link></td><td className="num">{num(c.paidBookings)}</td><td className="num font-semibold">{inr(c.lifetimeRevenue)}</td><td>{date(c.firstPaidAt)}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </Section>
          </div>
          <Definitions items={d?.definitions} />
        </>
      )}
    </div>
  );
}
