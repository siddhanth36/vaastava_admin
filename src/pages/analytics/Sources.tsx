import { useApi } from "../../lib/useApi";
import { date, inr } from "../../lib/format";
import { BarList, ChartFrame } from "../../components/charts/Charts";
import { Empty, ErrorState, PageHeader, Section } from "../../components/ui/Kit";
import { Badge } from "../../components/ui/Status";
import { Definitions, ExportButtons, ModelToggle, Notice, num, pct, RangeBar, useAnalyticsParams, type Definition, type RangeInfo } from "./shared";

type Row = { channel: string; label: string; group: string; leads: number; submitted: number; convertedLeads: number; conversionRate: number | null; paidBookings: number; revenue: number; avgBookingValue: number | null; sessions: number; visitors: number };
type SourcesRes = {
  range: RangeInfo;
  model: "FIRST" | "LAST";
  rows: Row[];
  totals: { leads: number; paidBookings: number; revenue: number; sessions: number; conversionRate: number | null };
  detail: { channel: string; label: string; source: string; medium: string; leads: number; conversionRate: number | null; paidBookings: number; revenue: number }[];
  quality: { bookings: number; unknown: number; direct: number; consented: number; legacy: number };
  definitions: Definition[];
};
type AcqRes = {
  newClients: { channel: string; label: string; clients: number }[];
  newPayingCustomers: { channel: string; label: string; customers: number }[];
  trackedVisits: { channel: string; label: string; sessions: number; visitors: number; mobileShare: number | null }[];
  newTrackedVisitors: number;
  landingPages: { page: string; leads: number; paidBookings: number }[];
  referrers: { host: string; leads: number; paidBookings: number }[];
};

const GROUP_TONE: Record<string, "accent" | "info" | "success" | "neutral"> = { PAID: "accent", ORGANIC: "success", SOCIAL: "info", OTHER: "neutral" };
const GROUP_LABEL: Record<string, string> = { PAID: "Paid", ORGANIC: "Organic", SOCIAL: "Social", OTHER: "Other" };

export default function SourcesPage() {
  const { rangeQs, model } = useAnalyticsParams();
  const q = `${rangeQs}${rangeQs ? "&" : "?"}model=${model}`;
  const s = useApi<SourcesRes>(`/api/admin/analytics/sources${q}`);
  const a = useApi<AcqRes>(`/api/admin/analytics/acquisition${q}`);
  const d = s.data;
  const modelName = model === "first" ? "First-touch" : "Last-touch";

  return (
    <div>
      <PageHeader
        title="Marketing sources"
        subtitle={d ? `${date(d.range.from)} – ${date(d.range.to)} · ${modelName} attribution` : "Where leads and revenue come from"}
        actions={
          <>
            <ExportButtons report="sources" />
          </>
        }
      />
      <RangeBar info={d?.range} extra={<ModelToggle />} />
      {d && (
        <Notice>
          <strong>{modelName} model.</strong> {d.definitions[0]?.text}{" "}
          {d.quality.bookings > 0 && (
            <>
              Of {num(d.quality.bookings)} form submissions: {num(d.quality.unknown)} unknown (nothing captured), {num(d.quality.direct)} direct, {num(d.quality.consented)} from visitors who allowed analytics.
            </>
          )}
        </Notice>
      )}
      {s.error && !d ? (
        <div className="card"><ErrorState error={s.error} onRetry={s.reload} /></div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-3">
          <Section title="Revenue by source" className="xl:col-span-2" actions={<span className="text-xs text-ink-faint">{modelName}</span>}>
            {!d ? <div className="skeleton m-5 h-48" /> : d.rows.length === 0 ? <Empty title="No leads, payments or tracked visits in this period" /> : (
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr><th>Source</th><th className="num">Leads</th><th className="num">Paid bookings</th><th className="num">Revenue</th><th className="num">Conversion</th><th className="num">Avg value</th><th className="num">Tracked visits</th></tr>
                  </thead>
                  <tbody>
                    {d.rows.map((r) => (
                      <tr key={r.channel}>
                        <td>
                          <span className="font-semibold">{r.label}</span> <Badge tone={GROUP_TONE[r.group] ?? "neutral"} dot={false}>{GROUP_LABEL[r.group] ?? r.group}</Badge>
                        </td>
                        <td className="num">{num(r.leads)}</td>
                        <td className="num">{num(r.paidBookings)}</td>
                        <td className="num font-semibold">{inr(r.revenue)}</td>
                        <td className="num">{pct(r.conversionRate)}</td>
                        <td className="num">{inr(r.avgBookingValue)}</td>
                        <td className="num">{num(r.sessions)}</td>
                      </tr>
                    ))}
                    <tr className="font-semibold">
                      <td>Total</td><td className="num">{num(d.totals.leads)}</td><td className="num">{num(d.totals.paidBookings)}</td><td className="num">{inr(d.totals.revenue)}</td><td className="num">{pct(d.totals.conversionRate)}</td><td /><td className="num">{num(d.totals.sessions)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </Section>
          <Section title="Share of revenue">
            <div className="p-5">
              {!d ? <div className="skeleton h-48" /> : d.totals.revenue === 0 ? <Empty title="No revenue in this period" /> : (
                <ChartFrame
                  chart={<BarList total={d.totals.revenue} format={(v) => inr(v)} data={d.rows.filter((r) => r.revenue > 0).map((r) => ({ key: r.channel, label: r.label, value: r.revenue }))} />}
                  table={{ head: ["Source", "Revenue"], rows: d.rows.map((r) => [r.label, inr(r.revenue)]) }}
                />
              )}
            </div>
          </Section>

          <Section title="Source / medium detail" className="xl:col-span-3">
            {!d ? <div className="skeleton m-5 h-32" /> : d.detail.length === 0 ? <Empty title="Nothing to show" /> : (
              <div className="max-h-[28rem] overflow-auto">
                <table className="table">
                  <thead><tr><th>Channel</th><th>utm_source / referrer</th><th>utm_medium</th><th className="num">Leads</th><th className="num">Conversion</th><th className="num">Paid bookings</th><th className="num">Revenue</th></tr></thead>
                  <tbody>
                    {d.detail.map((x, i) => (
                      <tr key={i}><td>{x.label}</td><td className="font-mono text-xs">{x.source}</td><td className="font-mono text-xs">{x.medium}</td><td className="num">{num(x.leads)}</td><td className="num">{pct(x.conversionRate)}</td><td className="num">{num(x.paidBookings)}</td><td className="num">{inr(x.revenue)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          <Section title="New clients by source">
            <div className="p-5">
              {!a.data ? <div className="skeleton h-40" /> : a.data.newClients.length === 0 ? <Empty title="No new clients" /> : (
                <BarList total={a.data.newClients.reduce((t, x) => t + x.clients, 0)} format={num} data={a.data.newClients.map((x) => ({ key: x.channel, label: x.label, value: x.clients }))} />
              )}
            </div>
          </Section>
          <Section title="New paying customers by source">
            <div className="p-5">
              {!a.data ? <div className="skeleton h-40" /> : a.data.newPayingCustomers.length === 0 ? <Empty title="No first-time payments" /> : (
                <BarList total={a.data.newPayingCustomers.reduce((t, x) => t + x.customers, 0)} format={num} data={a.data.newPayingCustomers.map((x) => ({ key: x.channel, label: x.label, value: x.customers }))} />
              )}
            </div>
          </Section>
          <Section title="Tracked website visits" actions={a.data ? <span className="text-xs text-ink-faint">{num(a.data.newTrackedVisitors)} new visitors</span> : null}>
            <div className="p-5">
              {!a.data ? <div className="skeleton h-40" /> : a.data.trackedVisits.length === 0 ? (
                <Empty title="No tracked visits">Only visitors who allow analytics in the website’s consent banner are recorded.</Empty>
              ) : (
                <BarList total={a.data.trackedVisits.reduce((t, x) => t + x.sessions, 0)} format={num} data={a.data.trackedVisits.map((x) => ({ key: x.channel, label: x.label, value: x.sessions, detail: `${x.visitors} visitors · ${pct(x.mobileShare)} mobile` }))} />
              )}
              <p className="mt-4 text-xs text-ink-faint">Consented visitors only — not an estimate of total traffic.</p>
            </div>
          </Section>
          <Section title="Landing pages of leads" className="xl:col-span-2">
            {!a.data ? <div className="skeleton m-5 h-32" /> : a.data.landingPages.length === 0 ? <Empty title="Nothing to show" /> : (
              <div className="overflow-x-auto"><table className="table"><thead><tr><th>Landing page</th><th className="num">Leads</th><th className="num">Paid bookings</th></tr></thead>
                <tbody>{a.data.landingPages.map((x) => <tr key={x.page}><td className="font-mono text-xs">{x.page}</td><td className="num">{num(x.leads)}</td><td className="num">{num(x.paidBookings)}</td></tr>)}</tbody></table></div>
            )}
          </Section>
          <Section title="Referring websites">
            {!a.data ? <div className="skeleton m-5 h-32" /> : a.data.referrers.length === 0 ? <Empty title="No referrers recorded" /> : (
              <div className="overflow-x-auto"><table className="table"><thead><tr><th>Website</th><th className="num">Leads</th><th className="num">Paid</th></tr></thead>
                <tbody>{a.data.referrers.map((x) => <tr key={x.host}><td className="font-mono text-xs">{x.host}</td><td className="num">{num(x.leads)}</td><td className="num">{num(x.paidBookings)}</td></tr>)}</tbody></table></div>
            )}
          </Section>
        </div>
      )}
      <div className="mt-6 flex justify-end"><span className="mr-2 self-center text-xs text-ink-faint">Client acquisition report:</span><ExportButtons report="acquisition" /></div>
      <Definitions items={d?.definitions} />
    </div>
  );
}
