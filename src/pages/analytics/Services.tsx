import { useApi } from "../../lib/useApi";
import { date, inr } from "../../lib/format";
import { BarList, ChartFrame } from "../../components/charts/Charts";
import { Empty, ErrorState, PageHeader, Section } from "../../components/ui/Kit";
import { Definitions, ExportButtons, num, pct, RangeBar, useAnalyticsParams, type Definition, type RangeInfo } from "./shared";

type Row = { requests: number; paidBookings: number; completed: number; revenue: number; avgTransactionValue: number | null; cancellationRate: number | null; requestToPaidRate: number | null; cancelled: number; enquiries: number; quoted: number; quoteAccepted: number };
type Res = {
  range: RangeInfo;
  categories: (Row & { categoryId: string; categorySlug: string; category: string; catalogue: "vastu" | "general" })[];
  services: (Row & { serviceId: string; categoryId: string; category: string; service: string; active: boolean; catalogue: "vastu" | "general"; pricingType: "FIXED" | "ON_REQUEST" | null })[];
  definitions: Definition[];
};

export default function ServicesAnalyticsPage() {
  const { rangeQs } = useAnalyticsParams();
  const r = useApi<Res>(`/api/admin/analytics/services${rangeQs}`);
  const d = r.data;
  const total = (d?.categories ?? []).reduce((t, c) => t + c.revenue, 0);
  const cells = (x: Row) => (
    <>
      <td className="num">{num(x.requests)}</td>
      <td className="num" title="On-request enquiries · quoted · quotes accepted">{x.enquiries ? `${num(x.enquiries)} · ${num(x.quoted)} · ${num(x.quoteAccepted)}` : "—"}</td>
      <td className="num">{num(x.paidBookings)}</td>
      <td className="num">{num(x.completed)}</td>
      <td className="num font-semibold">{inr(x.revenue)}</td>
      <td className="num">{inr(x.avgTransactionValue)}</td>
      <td className="num">{pct(x.cancellationRate)}</td>
    </>
  );
  const head = (
    <>
      <th className="num">Requests</th><th className="num">On request<span className="block text-[0.65rem] font-normal normal-case">enquiries · quoted · accepted</span></th><th className="num">Paid bookings</th><th className="num">Completed</th><th className="num">Revenue</th><th className="num">Avg transaction</th><th className="num">Cancellation</th>
    </>
  );
  return (
    <div>
      <PageHeader title="Consultation performance" subtitle={d ? `${date(d.range.from)} – ${date(d.range.to)} · Vastu and general consultations` : "Which services are popular and profitable"} actions={<ExportButtons report="services" />} />
      <RangeBar info={d?.range} />
      {r.error && !d ? (
        <div className="card"><ErrorState error={r.error} onRetry={r.reload} /></div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-3">
          <Section title="By category" className="xl:col-span-2">
            {!d ? <div className="skeleton m-5 h-40" /> : (
              <div className="overflow-x-auto">
                <table className="table">
                  <thead><tr><th>Category</th>{head}</tr></thead>
                  <tbody>{d.categories.map((c) => <tr key={c.categoryId}><td className="font-semibold">{c.category}<span className="block text-xs font-normal text-ink-faint">{c.catalogue === "general" ? "General" : "Vastu"}</span></td>{cells(c)}</tr>)}</tbody>
                </table>
              </div>
            )}
          </Section>
          <Section title="Revenue share">
            <div className="p-5">
              {!d ? <div className="skeleton h-40" /> : total === 0 ? <Empty title="No revenue in this period" /> : (
                <ChartFrame
                  chart={<BarList total={total} format={(v) => inr(v)} data={d.categories.map((c) => ({ key: c.categoryId, label: c.category, value: c.revenue, detail: `${c.paidBookings} paid` }))} />}
                  table={{ head: ["Category", "Revenue"], rows: d.categories.map((c) => [c.category, inr(c.revenue)]) }}
                />
              )}
            </div>
          </Section>
          <Section title="By consultation option" className="xl:col-span-3">
            {!d ? <div className="skeleton m-5 h-60" /> : d.services.length === 0 ? <Empty title="No consultation options" /> : (
              <div className="overflow-x-auto">
                <table className="table">
                  <thead><tr><th>Option</th><th>Category</th>{head}<th className="num">Request → paid</th></tr></thead>
                  <tbody>
                    {[...d.services].sort((a, b) => b.revenue - a.revenue || b.requests - a.requests).map((s) => (
                      <tr key={s.serviceId}>
                        <td className="font-semibold">{s.service}{!s.active && <span className="ml-1.5 text-xs font-normal text-ink-faint">(inactive)</span>}</td>
                        <td>{s.category}</td>
                        {cells(s)}
                        <td className="num">{pct(s.requestToPaidRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </div>
      )}
      <Definitions items={d?.definitions} />
    </div>
  );
}
