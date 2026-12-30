import { useMemo } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, Ban, CalendarCheck2, CalendarClock, CalendarDays, CheckCircle2, Clock, IndianRupee, Inbox, Percent, Receipt, TrendingDown, TrendingUp, Undo2, UserPlus, Users, Wallet } from "lucide-react";
import { useApi } from "../../lib/useApi";
import { date, inr } from "../../lib/format";
import { BarList, ChartFrame, ColumnChart } from "../../components/charts/Charts";
import { Empty, ErrorState, Kpi, PageHeader, Section } from "../../components/ui/Kit";
import { bucketLabel, compactInr, Definitions, ExportButtons, Notice, num, pct, RangeBar, useAnalyticsParams, type Definition, type RangeInfo } from "./shared";

type Overview = {
  range: RangeInfo;
  kpis: {
    totalRevenue: number;
    monthRevenue: number;
    periodRevenue: number;
    periodGross: number;
    periodRefunds: number;
    consultationRevenue: number;
    followUpRevenue: number;
    totalClients: number;
    newClients: number;
    totalBookings: number;
    paidBookings: number;
    completed: number;
    avgBookingValue: number | null;
    leads: number;
    enquiries: number;
    convertedLeads: number;
    conversionRate: number | null;
    pendingPayments: number;
    scheduledAppointments: number;
    cancelled: number;
  };
  growth: { range: RangeInfo; previousNet: number; net: number; change: number; pct: number | null } | null;
  acquisition: { channel: string; label: string; clients: number }[];
  quality: { bookings: number; unknown: number; direct: number; consented: number; legacy: number };
  definitions: Definition[];
};
type Operations = {
  bookingStatus: { status: string; bookings: number }[];
  bookingsByCategory: { category: string; bookings: number }[];
  appointments: { confirmed: number; tentative: number; completed: number; cancelled: number; completionRate: number | null; cancellationRate: number | null; rescheduledAppointments: number; reschedules: number; customerReschedules: number; staffReschedules: number };
  followUps: { scheduled: number; completed: number; cancelled: number; upcoming: number; unpaid: number; paid: number; unpaidAmount: number | null; revenue: number | null };
};
const BOOKING_STATUS: Record<string, string> = {
  PENDING_PAYMENT: "Awaiting payment", PAYMENT_FAILED: "Payment failed", AWAITING_ADMIN_SCHEDULING: "Paid · to schedule", SCHEDULED: "Scheduled",
  COMPLETED: "Completed", CANCELLED: "Cancelled", QUOTE_REQUESTED: "Quote requested", QUOTE_SENT: "Quote sent", REFUNDED: "Refunded",
};
type Revenue = { granularity: string; series: { bucket: string; net: number; payments: number }[] };

export default function AnalyticsOverview() {
  const { rangeQs } = useAnalyticsParams();
  const o = useApi<Overview>(`/api/admin/analytics/overview${rangeQs}`);
  const rev = useApi<Revenue>(`/api/admin/analytics/revenue${rangeQs}`);
  const ops = useApi<Operations>(`/api/admin/analytics/operations${rangeQs}`);
  const op = ops.data;
  const d = o.data;
  const k = d?.kpis;
  const series = useMemo(
    () => (rev.data?.series ?? []).map((s) => ({ key: s.bucket, label: bucketLabel(s.bucket, rev.data!.granularity), value: s.net, detail: `${s.payments} payment${s.payments === 1 ? "" : "s"}` })),
    [rev.data],
  );
  const acqTotal = (d?.acquisition ?? []).reduce((t, a) => t + a.clients, 0);

  return (
    <div>
      <PageHeader
        title="Analytics"
        subtitle={d ? `${d.range.label} · ${date(d.range.from)} – ${date(d.range.to)} (IST) · calculated from verified records` : "Business performance from real CRM records"}
        actions={<ExportButtons report="revenue" />}
      />
      <RangeBar info={d?.range} />
      {o.error && !d ? (
        <div className="card">
          <ErrorState error={o.error} onRetry={o.reload} />
        </div>
      ) : (
        <>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-faint">Revenue · verified Razorpay payments</h2>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
            <Kpi label="Net revenue" icon={<IndianRupee className="size-4" />} loading={!k} value={k && inr(k.periodRevenue)} hint="Gross − refunds, this period" />
            <Kpi
              label="Growth vs previous"
              icon={d?.growth && d.growth.change < 0 ? <TrendingDown className="size-4" /> : <TrendingUp className="size-4" />}
              loading={!d}
              value={d?.growth ? (d.growth.pct === null ? "n/a" : `${d.growth.pct > 0 ? "+" : ""}${d.growth.pct}%`) : "—"}
              hint={d?.growth ? `${inr(d.growth.previousNet)} in ${date(d.growth.range.from)} – ${date(d.growth.range.to)}` : undefined}
            />
            <Kpi label="Gross revenue" icon={<Wallet className="size-4" />} loading={!k} value={k && inr(k.periodGross)} hint="Captured payments" />
            <Kpi label="Refunds" icon={<Undo2 className="size-4" />} loading={!k} value={k && inr(k.periodRefunds)} hint="Against this period's payments" />
            <Kpi label="Consultation revenue" icon={<IndianRupee className="size-4" />} loading={!k} value={k && inr(k.consultationRevenue)} hint="Initial bookings, net" />
            <Kpi label="Follow-up revenue" icon={<IndianRupee className="size-4" />} loading={!k} value={k && inr(k.followUpRevenue)} hint="Paid from the client dashboard, net" />
            <Kpi label="Avg booking value" icon={<CalendarCheck2 className="size-4" />} loading={!k} value={k && inr(k.avgBookingValue)} hint="Net ÷ paid bookings" />
            <Kpi label="Total revenue" icon={<Receipt className="size-4" />} loading={!k} value={k && inr(k.totalRevenue)} hint="All time to end of period, net" />
          </div>

          <h2 className="mb-3 mt-6 text-xs font-semibold uppercase tracking-wide text-ink-faint">Customers & bookings</h2>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-5">
            <Kpi label="Enquiries" icon={<Inbox className="size-4" />} loading={!k} value={num(k?.enquiries)} hint="People who submitted the form" />
            <Kpi label="Registered customers" icon={<Users className="size-4" />} loading={!k} value={num(k?.totalClients)} hint="As of the end of the period" />
            <Kpi label="New customers" icon={<UserPlus className="size-4" />} loading={!k} value={num(k?.newClients)} hint="Each person counted once" />
            <Kpi label="Total bookings" icon={<CalendarDays className="size-4" />} loading={!k} value={num(k?.totalBookings)} hint="Submitted in period" />
            <Kpi label="Paid bookings" icon={<BadgeCheck className="size-4" />} loading={!k} value={num(k?.paidBookings)} hint="Verified payment in period" />
            <Kpi label="Pending payments" icon={<Clock className="size-4" />} loading={!k} value={num(k?.pendingPayments)} hint="Submitted, not yet paid" />
            <Kpi label="Scheduled appointments" icon={<CalendarClock className="size-4" />} loading={!k} value={num(k?.scheduledAppointments)} hint="Starting in period" />
            <Kpi label="Completed" icon={<CheckCircle2 className="size-4" />} loading={!k} value={num(k?.completed)} hint="Consultations completed" />
            <Kpi label="Cancelled" icon={<Ban className="size-4" />} loading={!k} value={num(k?.cancelled)} hint="Bookings cancelled in period" />
            <Kpi
              label="Conversion rate"
              icon={<Percent className="size-4" />}
              loading={!k}
              value={pct(k?.conversionRate)}
              hint={k ? `${num(k.convertedLeads)} of ${num(k.enquiries)} enquiries paid` : undefined}
            />
          </div>

          {d && d.quality.bookings > 0 && d.quality.unknown + d.quality.legacy > 0 && (
            <div className="mt-6">
              <Notice tone="warning">
                {d.quality.unknown > 0 && <>{num(d.quality.unknown)} of {num(d.quality.bookings)} form submissions in this period have no attribution data and are reported as <strong>Unknown</strong>. </>}
                {d.quality.legacy > 0 && <>{num(d.quality.legacy)} were made before Phase 4 tracking and were reconstructed from their stored UTM / referrer fields. </>}
                Sources are never guessed.
              </Notice>
            </div>
          )}

          <div className="mt-6 grid gap-6 xl:grid-cols-3">
            <Section title="Net revenue" className="xl:col-span-2" actions={<Link to={`/analytics/revenue${rangeQs}`} className="text-xs font-semibold text-terracotta-ink hover:underline">Revenue analytics</Link>}>
              <div className="p-5">
                {rev.error ? (
                  <ErrorState error={rev.error} onRetry={rev.reload} />
                ) : (
                  <ChartFrame
                    chart={
                      !rev.data ? (
                        <div className="skeleton h-[240px]" />
                      ) : series.every((x) => x.value === 0) ? (
                        <Empty title="No verified payments in this period" />
                      ) : (
                        <ColumnChart data={series} format={(v) => inr(v)} axisFormat={compactInr} ariaLabel="Net revenue over the period" />
                      )
                    }
                    table={{ head: ["Period", "Net revenue", "Payments"], rows: series.map((x) => [x.label, inr(x.value), x.detail!.split(" ")[0]!]) }}
                  />
                )}
              </div>
            </Section>
            <Section title="Customer acquisition by source" actions={<Link to={`/analytics/sources${rangeQs}`} className="text-xs font-semibold text-terracotta-ink hover:underline">Marketing</Link>}>
              <div className="p-5">
                {!d ? (
                  <div className="skeleton h-48" />
                ) : acqTotal === 0 ? (
                  <Empty title="No new clients in this period" />
                ) : (
                  <ChartFrame
                    chart={<BarList total={acqTotal} format={num} data={d.acquisition.map((a) => ({ key: a.channel, label: a.label, value: a.clients }))} />}
                    table={{ head: ["Source (first touch)", "New clients"], rows: d.acquisition.map((a) => [a.label, a.clients]) }}
                  />
                )}
                <p className="mt-4 text-xs text-ink-faint">New clients in the period by how they first found Vaastava (first-touch).</p>
              </div>
            </Section>
          </div>
          <h2 className="mb-3 mt-8 text-xs font-semibold uppercase tracking-wide text-ink-faint">Operations · appointments, rescheduling and follow-ups</h2>
          {ops.error && !op ? (
            <div className="card"><ErrorState error={ops.error} onRetry={ops.reload} /></div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
                <Kpi label="Confirmed appointments" icon={<CalendarClock className="size-4" />} loading={!op} value={num(op?.appointments.confirmed)} hint="Starting in period, not yet held" />
                <Kpi label="Completed consultations" icon={<CheckCircle2 className="size-4" />} loading={!op} value={num(op?.appointments.completed)} hint="Appointments in period" />
                <Kpi label="Cancelled appointments" icon={<Ban className="size-4" />} loading={!op} value={num(op?.appointments.cancelled)} hint="Appointments in period" />
                <Kpi label="Completion rate" icon={<Percent className="size-4" />} loading={!op} value={pct(op?.appointments.completionRate)} hint="Completed ÷ (completed + cancelled)" />
                <Kpi label="Cancellation rate" icon={<Percent className="size-4" />} loading={!op} value={pct(op?.appointments.cancellationRate)} hint="Cancelled ÷ (completed + cancelled)" />
                <Kpi
                  label="Reschedules"
                  icon={<CalendarDays className="size-4" />}
                  loading={!op}
                  value={num(op?.appointments.reschedules)}
                  hint={op ? `${num(op.appointments.customerReschedules)} by clients · ${num(op.appointments.staffReschedules)} by staff` : undefined}
                />
                <Kpi label="Follow-ups due" icon={<CalendarDays className="size-4" />} loading={!op} value={num(op?.followUps.scheduled)} hint={op ? `${num(op.followUps.completed)} completed · ${num(op.followUps.cancelled)} cancelled` : undefined} />
                <Kpi label="Upcoming follow-ups" icon={<CalendarClock className="size-4" />} loading={!op} value={num(op?.followUps.upcoming)} hint="Open, due from now on" />
                <Kpi label="Follow-ups awaiting payment" icon={<Clock className="size-4" />} loading={!op} value={num(op?.followUps.unpaid)} hint={op?.followUps.unpaidAmount !== null && op ? `${inr(op.followUps.unpaidAmount)} outstanding (now)` : "Fee set, not yet paid"} />
                <Kpi label="Follow-ups paid" icon={<BadgeCheck className="size-4" />} loading={!op} value={num(op?.followUps.paid)} hint={op?.followUps.revenue !== null && op ? `${inr(op.followUps.revenue)} received in period` : "Verified payments in period"} />
              </div>
              <div className="mt-6 grid gap-6 xl:grid-cols-2">
                <Section title="Booking status (submitted in period)">
                  <div className="p-5">
                    {!op ? <div className="skeleton h-40" /> : op.bookingStatus.length === 0 ? <Empty title="No bookings in this period" /> : (
                      <BarList format={num} total={op.bookingStatus.reduce((t, x) => t + x.bookings, 0)} data={op.bookingStatus.map((x) => ({ key: x.status, label: BOOKING_STATUS[x.status] ?? x.status, value: x.bookings }))} />
                    )}
                  </div>
                </Section>
                <Section title="Bookings by consultation category">
                  <div className="p-5">
                    {!op ? <div className="skeleton h-40" /> : op.bookingsByCategory.length === 0 ? <Empty title="No bookings in this period" /> : (
                      <BarList format={num} total={op.bookingsByCategory.reduce((t, x) => t + x.bookings, 0)} data={op.bookingsByCategory.map((x) => ({ key: x.category, label: x.category, value: x.bookings }))} />
                    )}
                  </div>
                </Section>
              </div>
            </>
          )}
          <Definitions items={d?.definitions} />
        </>
      )}
    </div>
  );
}
