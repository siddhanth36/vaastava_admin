import { useMemo, useState } from "react";
import { qs } from "../../lib/api";
import { useApi } from "../../lib/useApi";
import { date, inr } from "../../lib/format";
import { BarList, ChartFrame, ColumnChart, GroupedColumnChart } from "../../components/charts/Charts";
import { Empty, ErrorState, PageHeader, Section } from "../../components/ui/Kit";
import { bucketLabel, compactInr, Definitions, Delta, ExportButtons, num, pct, RangeBar, useAnalyticsParams, type Definition, type RangeInfo } from "./shared";

type Summary = {
  gross: number;
  refunds: number;
  net: number;
  successfulPayments: number;
  failedPayments: number;
  openOrders: number;
  paidBookings: number;
  avgBookingValue: number | null;
  refundsProcessed: number;
  refundCount: number;
  paymentSuccessRate: number | null;
  avgTransactionValue: number | null;
};
type Historical = {
  amount: number;
  records: number;
  verifiedAmount: number;
  verifiedRecords: number;
  unverifiedAmount: number;
  undatedRecords: number;
  undatedAmount: number;
  byMethod: { method: string; records: number; amount: number }[];
};
type Point = { bucket: string; gross: number; refunds: number; net: number; payments: number; paidBookings: number; avgBookingValue: number | null; failed: number; refundsProcessed: number; refundCount: number };
type ByService = {
  categories: { categoryId: string; category: string; paidBookings: number; gross: number; refunds: number; net: number; avgBookingValue: number | null }[];
  services: { serviceId: string; category: string; service: string; paidBookings: number; gross: number; refunds: number; net: number; avgBookingValue: number | null }[];
};
type RevenueRes = {
  range: RangeInfo;
  granularity: string;
  summary: Summary;
  series: Point[];
  byService: ByService;
  byMethod: { method: string; payments: number; gross: number; refunds: number; net: number }[];
  /** Only for accounts that may see payments (payments.view). */
  historical?: Historical;
  compare: null | { range: RangeInfo; summary: Summary; series: Point[]; byService: ByService };
  definitions: Definition[];
};

const GRAN = ["day", "week", "month", "quarter", "year"] as const;
const GRAN_LABEL: Record<string, string> = { day: "Daily", week: "Weekly", month: "Monthly", quarter: "Quarterly", year: "Yearly" };

export default function RevenuePage() {
  const { range, params, set } = useAnalyticsParams();
  const gran = params.get("granularity") ?? "";
  const compare = params.get("compare") ?? "previous";
  const [cmpCustom, setCmpCustom] = useState({ from: params.get("compareFrom") ?? "", to: params.get("compareTo") ?? "" });
  const q = qs({ ...range, granularity: gran || undefined, compare, compareFrom: compare === "custom" ? params.get("compareFrom") : undefined, compareTo: compare === "custom" ? params.get("compareTo") : undefined });
  const r = useApi<RevenueRes>(compare === "custom" && !(params.get("compareFrom") && params.get("compareTo")) ? null : `/api/admin/analytics/revenue${q}`);
  const d = r.data;
  const g = d?.granularity ?? "day";
  const s = d?.summary;
  const c = d?.compare?.summary ?? null;

  const lab = (b: string) => bucketLabel(b, g);
  const net = useMemo(() => (d?.series ?? []).map((x) => ({ key: x.bucket, label: lab(x.bucket), value: x.net, detail: `Gross ${inr(x.gross)} · refunds ${inr(x.refunds)}` })), [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const compared = useMemo(
    () => (d?.compare ? d.series.map((x, i) => ({ key: x.bucket, label: `${i + 1}`, a: x.net, b: d.compare!.series[i]?.net ?? 0, detail: `${lab(x.bucket)} vs ${d.compare!.series[i] ? lab(d.compare!.series[i]!.bucket) : "—"}` })) : []),
    [d], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const volume = useMemo(() => (d?.series ?? []).map((x) => ({ key: x.bucket, label: lab(x.bucket), a: x.payments, b: x.failed })), [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const abv = useMemo(() => (d?.series ?? []).map((x) => ({ key: x.bucket, label: lab(x.bucket), value: x.avgBookingValue ?? 0, detail: `${x.paidBookings} paid booking${x.paidBookings === 1 ? "" : "s"}` })), [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const refunds = useMemo(() => (d?.series ?? []).map((x) => ({ key: x.bucket, label: lab(x.bucket), value: x.refundsProcessed, detail: `${x.refundCount} refund${x.refundCount === 1 ? "" : "s"}` })), [d]); // eslint-disable-line react-hooks/exhaustive-deps

  const stat = (label: string, now: number | null, before: number | null, fmt: (v: number | null) => string, opts: { money?: boolean; invert?: boolean; hint?: string } = {}) => (
    <div className="card p-4 sm:p-5">
      <p className="t-label text-ink-faint">{label}</p>
      {!s ? <div className="skeleton mt-3 h-8 w-24" /> : <p className="tabular mt-2 font-serif text-[1.6rem] leading-none sm:text-[2rem]">{fmt(now)}</p>}
      {c && <p className="mt-2 text-xs text-ink-soft">vs {fmt(before)} · <Delta now={now} before={before} money={opts.money} invert={opts.invert} /></p>}
      {opts.hint && <p className="mt-1 text-xs text-ink-faint">{opts.hint}</p>}
    </div>
  );

  return (
    <div>
      <PageHeader
        title="Revenue analytics"
        subtitle={d ? `${date(d.range.from)} – ${date(d.range.to)}${d.compare ? ` compared with ${date(d.compare.range.from)} – ${date(d.compare.range.to)} (${d.compare.range.label.toLowerCase()})` : ""}` : "Verified payments only"}
        actions={<ExportButtons report="revenue" extra={{ granularity: gran || undefined }} />}
      />
      <RangeBar
        info={d?.range}
        extra={
          <>
            <label className="sr-only" htmlFor="cmp">Compare with</label>
            <select id="cmp" className="select h-8 py-0 text-xs" value={compare} onChange={(e) => set({ compare: e.target.value })}>
              <option value="none">No comparison</option>
              <option value="previous">Compare: previous period</option>
              <option value="year">Compare: same period last year</option>
              <option value="custom">Compare: custom period</option>
            </select>
            {compare === "custom" && (
              <form className="flex items-center gap-1" onSubmit={(e) => (e.preventDefault(), cmpCustom.from && cmpCustom.to && set({ compareFrom: cmpCustom.from, compareTo: cmpCustom.to }))}>
                <input type="date" aria-label="Compare from" className="input h-8 w-[9.5rem] py-0 text-xs" value={cmpCustom.from} onChange={(e) => setCmpCustom({ ...cmpCustom, from: e.target.value })} />
                <input type="date" aria-label="Compare to" className="input h-8 w-[9.5rem] py-0 text-xs" value={cmpCustom.to} onChange={(e) => setCmpCustom({ ...cmpCustom, to: e.target.value })} />
                <button className="chip" type="submit">Compare</button>
              </form>
            )}
          </>
        }
      />
      {r.error && !d ? (
        <div className="card"><ErrorState error={r.error} onRetry={r.reload} /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            {stat("Gross collections", s?.gross ?? null, c?.gross ?? null, (v) => inr(v), { money: true })}
            {stat("Refunds", s?.refunds ?? null, c?.refunds ?? null, (v) => inr(v), { money: true, invert: true, hint: s ? `${inr(s.refundsProcessed)} processed in period (by refund date)` : undefined })}
            {stat("Net collections", s?.net ?? null, c?.net ?? null, (v) => inr(v), { money: true })}
            {stat("Average booking value", s?.avgBookingValue ?? null, c?.avgBookingValue ?? null, (v) => inr(v), { money: true })}
            {stat("Paid bookings", s?.paidBookings ?? null, c?.paidBookings ?? null, num)}
            {stat("Successful payments", s?.successfulPayments ?? null, c?.successfulPayments ?? null, num)}
            {stat("Failed payments", s?.failedPayments ?? null, c?.failedPayments ?? null, num, { invert: true, hint: s ? `${num(s.openOrders)} orders opened but not paid` : undefined })}
            {stat("Transaction success rate", s?.paymentSuccessRate ?? null, c?.paymentSuccessRate ?? null, pct)}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-1.5" role="group" aria-label="Grouping">
            <span className="t-label mr-1 text-ink-faint">Group by</span>
            {GRAN.map((x) => (
              <button key={x} className="chip" aria-pressed={g === x} onClick={() => set({ granularity: x })}>
                {GRAN_LABEL[x]}
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-6 xl:grid-cols-2">
            <Section title={`1. Revenue trend · ${GRAN_LABEL[g]?.toLowerCase()} net`} className="xl:col-span-2">
              <div className="p-5">
                {!d ? <div className="skeleton h-[240px]" /> : d.compare ? (
                  <ChartFrame
                    chart={<GroupedColumnChart data={compared} series={["Selected period", d.compare.range.label]} format={(v) => inr(v)} axisFormat={compactInr} ariaLabel="Net revenue, selected period compared with the comparison period, aligned by bucket" />}
                    table={{ head: ["Bucket", "Selected", "Comparison", "Dates"], rows: compared.map((x) => [x.label, inr(x.a), inr(x.b), x.detail!]) }}
                  />
                ) : net.every((x) => x.value === 0) ? <Empty title="No verified payments in this period" /> : (
                  <ChartFrame chart={<ColumnChart data={net} format={(v) => inr(v)} axisFormat={compactInr} ariaLabel="Net revenue trend" />} table={{ head: ["Period", "Net", "Detail"], rows: net.map((x) => [x.label, inr(x.value), x.detail!]) }} />
                )}
                {d?.compare && <p className="mt-2 text-xs text-ink-faint">Buckets are aligned by position (1st {g} of each period, 2nd, …).</p>}
              </div>
            </Section>
            <Section title="2 & 7. Transaction volume · successful vs failed">
              <div className="p-5">
                {!d ? <div className="skeleton h-[220px]" /> : (
                  <ChartFrame
                    chart={<GroupedColumnChart data={volume} series={["Successful payments", "Failed payment orders"]} format={num} height={220} ariaLabel="Successful payments and failed payment orders per period" />}
                    table={{ head: ["Period", "Successful", "Failed"], rows: volume.map((x) => [x.label, x.a, x.b]) }}
                  />
                )}
              </div>
            </Section>
            <Section title="3. Average booking value">
              <div className="p-5">
                {!d ? <div className="skeleton h-[220px]" /> : (
                  <ChartFrame chart={<ColumnChart data={abv} format={(v) => inr(v)} axisFormat={compactInr} height={220} ariaLabel="Average booking value per period" />} table={{ head: ["Period", "Average", "Paid bookings"], rows: abv.map((x) => [x.label, inr(x.value), x.detail!]) }} />
                )}
              </div>
            </Section>
            <Section title="4. Revenue by consultation category">
              <div className="p-5">
                {!d ? <div className="skeleton h-40" /> : d.byService.categories.length === 0 ? <Empty title="No revenue in this period" /> : (
                  <ChartFrame
                    chart={<BarList total={d.summary.net} format={(v) => inr(v)} data={d.byService.categories.map((x) => ({ key: x.categoryId, label: x.category, value: x.net, detail: `${x.paidBookings} paid` }))} />}
                    table={{ head: ["Category", "Net", "Paid bookings", "Average"], rows: d.byService.categories.map((x) => [x.category, inr(x.net), x.paidBookings, inr(x.avgBookingValue)]) }}
                  />
                )}
              </div>
            </Section>
            <Section title="6. Refund trend · by refund date">
              <div className="p-5">
                {!d ? <div className="skeleton h-[220px]" /> : refunds.every((x) => x.value === 0) ? <Empty title="No refunds processed in this period" /> : (
                  <ChartFrame chart={<ColumnChart data={refunds} format={(v) => inr(v)} axisFormat={compactInr} height={220} ariaLabel="Refunds processed per period" />} table={{ head: ["Period", "Refunded", "Refunds"], rows: refunds.map((x) => [x.label, inr(x.value), x.detail!]) }} />
                )}
              </div>
            </Section>
            <Section title="Revenue by payment method">
              <div className="p-5">
                {!d ? <div className="skeleton h-40" /> : d.byMethod.length === 0 ? <Empty title="No revenue in this period" /> : (
                  <ChartFrame
                    chart={<BarList total={Math.max(1, d.summary.net)} format={(v) => inr(v)} data={d.byMethod.map((x) => ({ key: x.method, label: x.method === "not_reported" ? "Not reported" : x.method.toUpperCase(), value: x.net, detail: `${x.payments} payment${x.payments === 1 ? "" : "s"}` }))} />}
                    table={{ head: ["Method", "Net", "Gross", "Refunds", "Payments"], rows: d.byMethod.map((x) => [x.method === "not_reported" ? "Not reported" : x.method.toUpperCase(), inr(x.net), inr(x.gross), inr(x.refunds), x.payments]) }}
                  />
                )}
                {d && <p className="mt-3 text-xs text-ink-faint">Average transaction value: <strong className="text-ink">{inr(d.summary.avgTransactionValue)}</strong> (net ÷ successful payments)</p>}
              </div>
            </Section>
            <Section title="5. Revenue by consultation option" className="xl:col-span-2">
              {!d ? <div className="skeleton m-5 h-40" /> : d.byService.services.length === 0 ? <Empty title="No revenue in this period" /> : (
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead><tr><th>Option</th><th>Category</th><th className="num">Paid bookings</th><th className="num">Gross</th><th className="num">Refunds</th><th className="num">Net</th><th className="num">Average</th>{d.compare && <th className="num">Net · comparison</th>}</tr></thead>
                    <tbody>
                      {d.byService.services.map((x) => {
                        const before = d.compare?.byService.services.find((y) => y.serviceId === x.serviceId);
                        return (
                          <tr key={x.serviceId}>
                            <td className="font-semibold">{x.service}</td><td>{x.category}</td><td className="num">{x.paidBookings}</td><td className="num">{inr(x.gross)}</td><td className="num">{inr(x.refunds)}</td><td className="num font-semibold">{inr(x.net)}</td><td className="num">{inr(x.avgBookingValue)}</td>
                            {d.compare && <td className="num">{inr(before?.net ?? 0)} <Delta now={x.net} before={before?.net ?? 0} money /></td>}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>
          </div>
          {d?.historical && (
            <section className="mt-6 rounded-xl border border-dashed border-line bg-cream/50 p-5" aria-labelledby="hist-h">
              <h2 id="hist-h" className="font-semibold">Historical payments · separate ledger</h2>
              <p className="mt-1 text-xs text-ink-soft">Recorded by staff from records before the website booking system. Not Razorpay payments, never verified online, and <strong>not included in any revenue figure above</strong>.</p>
              <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                <div><dt className="text-xs text-ink-faint">Recorded in period</dt><dd className="tabular font-semibold">{inr(d.historical.amount)}</dd><dd className="text-xs text-ink-faint">{num(d.historical.records)} records</dd></div>
                <div><dt className="text-xs text-ink-faint">Verified by staff</dt><dd className="tabular font-semibold">{inr(d.historical.verifiedAmount)}</dd><dd className="text-xs text-ink-faint">{num(d.historical.verifiedRecords)} records</dd></div>
                <div><dt className="text-xs text-ink-faint">Unverified</dt><dd className="tabular font-semibold">{inr(d.historical.unverifiedAmount)}</dd></div>
                <div><dt className="text-xs text-ink-faint">Without a date (all time)</dt><dd className="tabular font-semibold">{inr(d.historical.undatedAmount)}</dd><dd className="text-xs text-ink-faint">{num(d.historical.undatedRecords)} records</dd></div>
              </dl>
              {d.historical.byMethod.length > 0 && <p className="mt-3 text-xs text-ink-soft">By method: {d.historical.byMethod.map((m) => `${m.method.replace(/_/g, " ").toLowerCase()} ${inr(m.amount)}`).join(" · ")}</p>}
            </section>
          )}
          <Definitions items={d?.definitions} />
        </>
      )}
    </div>
  );
}
