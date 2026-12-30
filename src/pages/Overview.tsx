import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, BadgeCheck, Bell, CalendarClock, CalendarDays, CheckCircle2, Clock, CreditCard, IndianRupee, UserPlus, Users, Wallet } from "lucide-react";
import { qs } from "../lib/api";
import { useApi } from "../lib/useApi";
import { useAuth } from "../auth/AuthContext";
import { ago, date, dateTime, daysAgoIST, inr, monthStartIST, todayIST } from "../lib/format";
import { BarList, ChartFrame, ColumnChart } from "../components/charts/Charts";
import { Empty, ErrorState, Kpi, PageHeader, Section } from "../components/ui/Kit";
import { Badge, BookingStatus, PaymentStatus } from "../components/ui/Status";
import { notificationLink } from "./Notifications";
import { APPT_STATUS, FOLLOW_UP_TYPES } from "../components/scheduling/shared";

type Dashboard = {
  range: { from: string; to: string };
  kpis: {
    total_clients: number;
    new_clients: number;
    total_bookings: number;
    pending_scheduling: number;
    awaiting_payment: number;
    awaiting_quote?: number;
    quotes_open?: number;
    upcoming_appointments: number;
    completed: number;
    total_revenue: number;
    month_revenue: number;
    range_revenue: number;
  };
  consultations: { slug: string; name: string; bookings: number; paid: number; revenue: number }[];
  bookings: { new_bookings: number; paid_bookings: number; pending_scheduling: number; completed: number; cancelled: number };
  activity: { id: number; type: string; title: string; body: string; booking_id: string | null; client_id: string | null; appointment_id: string | null; follow_up_id: string | null; created_at: string; reference: string | null }[];
  recentBookings: { id: string; reference: string; full_name: string; category_name: string; service_name: string; quoted_amount_paise: number; status: string; payment_status: string; created_at: string }[];
  upcomingAppointments: { id: string; reference: string; full_name: string; phone: string; service_name: string; scheduled_start_at: string }[];
  recentPayments: { id: string; provider_payment_id: string; amount_paise: number; refunded_amount_paise: number; status: string; method: string | null; paid_at: string; reference: string; full_name: string; booking_id: string }[];
  attention: { reason: string; client_id: string | null; booking_id: string | null; reference: string | null; full_name: string; phone: string; since: string }[];
  todayAppointments: { id: string; reference: string; kind: string; starts_at: string; ends_at: string; status: string; service_name: string | null; client_name: string; phone: string; consultant_name: string }[];
  overdueFollowUps: { id: string; follow_up_type: string; due_at: string; client_name: string; client_id: string }[];
};
type Revenue = { granularity: string; series: { bucket: string; revenue: number; payments: number }[] };

const PRESETS = [
  { key: "month", label: "This month", from: monthStartIST, to: todayIST },
  { key: "7d", label: "7 days", from: () => daysAgoIST(6), to: todayIST },
  { key: "30d", label: "30 days", from: () => daysAgoIST(29), to: todayIST },
  { key: "year", label: "This year", from: () => todayIST().slice(0, 4) + "-01-01", to: todayIST },
];
const GRAN = [
  { key: "day", label: "Daily" },
  { key: "week", label: "Weekly" },
  { key: "month", label: "Monthly" },
  { key: "year", label: "Yearly" },
] as const;

const ACTIVITY_ICON: Record<string, typeof Bell> = {
  NEW_CLIENT: UserPlus,
  NEW_BOOKING: CalendarDays,
  QUOTE_REQUESTED: Clock,
  QUOTE_ACCEPTED: BadgeCheck,
  QUOTE_DECLINED: AlertTriangle,
  PAYMENT_SUCCESS: BadgeCheck,
  PAYMENT_FAILED: AlertTriangle,
  BOOKING_STATUS_CHANGED: Clock,
  PAYMENT_REFUNDED: Wallet,
};
const ATTENTION: Record<string, string> = {
  UNSCHEDULED_48H: "Paid over 48 hours ago — not scheduled",
  PAYMENT_FAILED: "Payment failed in the last 7 days",
  POSSIBLE_DUPLICATE: "Possible duplicate client record",
};

function bucketLabel(bucket: string, g: string) {
  const d = new Date(bucket + "T00:00:00");
  if (g === "year") return String(d.getFullYear());
  if (g === "month") return `${d.toLocaleDateString("en-IN", { month: "short" })} ’${String(d.getFullYear()).slice(2)}`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
const compactInr = (paise: number) => {
  const r = paise / 100;
  if (r >= 1e7) return `₹${(r / 1e7).toFixed(1)}Cr`;
  if (r >= 1e5) return `₹${(r / 1e5).toFixed(1)}L`;
  if (r >= 1e3) return `₹${Math.round(r / 1e3)}K`;
  return `₹${r}`;
};

export default function Overview() {
  const [preset, setPreset] = useState("month");
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null);
  const [gran, setGran] = useState<(typeof GRAN)[number]["key"]>("day");
  const p = PRESETS.find((x) => x.key === preset);
  const range = custom ?? { from: p!.from(), to: p!.to() };
  // Financial widgets need financial capabilities; without them the server omits the figures anyway.
  const { can } = useAuth();
  const finance = can("analytics.finance");
  const money = can("payments.view");
  const dash = useApi<Dashboard>(`/api/admin/dashboard${qs(range)}`);
  const rev = useApi<Revenue>(finance ? `/api/admin/dashboard/revenue${qs({ granularity: gran })}` : null);
  const d = dash.data;
  const k = d?.kpis;

  const revData = useMemo(
    () =>
      (rev.data?.series ?? []).map((s) => ({
        key: s.bucket,
        label: (gran === "week" ? "w/c " : "") + bucketLabel(s.bucket, gran),
        value: Number(s.revenue),
        detail: `${s.payments} payment${s.payments === 1 ? "" : "s"}`,
      })),
    [rev.data, gran],
  );
  const catTotal = (d?.consultations ?? []).reduce((a, c) => a + c.bookings, 0);

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={d ? `${date(d.range.from)} – ${date(d.range.to)} · figures from verified records` : "Business at a glance"}
        actions={
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Date range">
            {PRESETS.map((x) => (
              <button
                key={x.key}
                className="chip"
                aria-pressed={!custom && preset === x.key}
                onClick={() => {
                  setCustom(null);
                  setPreset(x.key);
                }}
              >
                {x.label}
              </button>
            ))}
            <span className="ml-1 flex items-center gap-1">
              <input type="date" aria-label="From" className="input h-8 w-[9.5rem] py-0 text-xs" value={range.from} max={range.to} onChange={(e) => e.target.value && setCustom({ ...range, from: e.target.value })} />
              <span className="text-ink-faint">–</span>
              <input type="date" aria-label="To" className="input h-8 w-[9.5rem] py-0 text-xs" value={range.to} min={range.from} onChange={(e) => e.target.value && setCustom({ ...range, to: e.target.value })} />
            </span>
          </div>
        }
      />

      {dash.error && !d ? (
        <div className="card">
          <ErrorState error={dash.error} onRetry={dash.reload} />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Kpi label="Total clients" icon={<Users className="size-4" />} loading={!k} value={k?.total_clients.toLocaleString("en-IN")} hint="Clients with a submitted booking" />
            <Kpi label="New clients" icon={<UserPlus className="size-4" />} loading={!k} value={k?.new_clients.toLocaleString("en-IN")} hint="In the selected period" />
            <Kpi label="Total bookings" icon={<CalendarDays className="size-4" />} loading={!k} value={k?.total_bookings.toLocaleString("en-IN")} hint="Submitted (excludes abandoned forms)" />
            <Kpi
              label="Pending bookings"
              icon={<Clock className="size-4" />}
              loading={!k}
              value={k?.pending_scheduling.toLocaleString("en-IN")}
              hint={
                <>
                <Link to="/bookings?status=AWAITING_ADMIN_SCHEDULING" className="hover:underline">
                  Paid, awaiting scheduling{k ? ` · ${k.awaiting_payment} awaiting payment` : ""}
                </Link>
                {k?.awaiting_quote ? (
                  <Link to="/bookings?status=QUOTE_REQUESTED" className="block font-semibold text-terracotta-ink hover:underline">
                    {k.awaiting_quote} awaiting a quote
                  </Link>
                ) : null}
                </>
              }
            />
            <Kpi label="Upcoming appointments" icon={<CalendarClock className="size-4" />} loading={!k} value={k?.upcoming_appointments.toLocaleString("en-IN")} hint="Scheduled from now on" />
            <Kpi label="Completed consultations" icon={<CheckCircle2 className="size-4" />} loading={!k} value={k?.completed.toLocaleString("en-IN")} hint="All time" />
            {money && (
              <>
                <Kpi label="Total revenue" icon={<IndianRupee className="size-4" />} loading={!k} value={k && inr(k.total_revenue)} hint="All time, net of refunds" />
                <Kpi label="Monthly revenue" icon={<CreditCard className="size-4" />} loading={!k} value={k && inr(k.month_revenue)} hint={k ? `This calendar month · selected period ${inr(k.range_revenue)}` : undefined} />
              </>
            )}
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-3">
            <Section
              title={`Today’s appointments${d ? ` · ${d.todayAppointments.length}` : ""}`}
              className="xl:col-span-2"
              actions={<Link to="/calendar" className="text-xs font-semibold text-terracotta-ink hover:underline">Open calendar</Link>}
            >
              {!d ? (
                <div className="space-y-2 p-5">{[0, 1].map((i) => <div key={i} className="skeleton h-10" />)}</div>
              ) : d.todayAppointments.length === 0 ? (
                <Empty title="Nothing scheduled today" />
              ) : (
                <ul className="divide-y divide-line-soft">
                  {d.todayAppointments.map((a) => (
                    <li key={a.id}>
                      <Link to={`/calendar?appointment=${a.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-[#fffaf3]">
                        <span className="tabular w-[4.5rem] shrink-0 font-serif text-xl">{new Date(a.starts_at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{a.client_name}</span>
                          <span className="block truncate text-xs text-ink-soft">{a.kind === "FOLLOW_UP" ? "Follow-up" : a.service_name} · {a.consultant_name} · {a.phone}</span>
                        </span>
                        <Badge tone={APPT_STATUS[a.status]?.tone ?? "neutral"}>{APPT_STATUS[a.status]?.label ?? a.status}</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section
              title={`Overdue follow-ups${d ? ` · ${d.overdueFollowUps.length}` : ""}`}
              className={d && d.overdueFollowUps.length > 0 ? "border-danger/30" : ""}
              actions={<Link to="/follow-ups?tab=overdue" className="text-xs font-semibold text-terracotta-ink hover:underline">All</Link>}
            >
              {!d ? (
                <div className="skeleton m-5 h-20" />
              ) : d.overdueFollowUps.length === 0 ? (
                <Empty title="No overdue follow-ups" />
              ) : (
                <ul className="divide-y divide-line-soft">
                  {d.overdueFollowUps.map((f) => (
                    <li key={f.id}>
                      <Link to={`/follow-ups?open=${f.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-[#fffaf3]">
                        <span className="min-w-0"><span className="block truncate font-semibold">{f.client_name}</span><span className="text-xs text-ink-soft">{FOLLOW_UP_TYPES[f.follow_up_type]}</span></span>
                        <span className="shrink-0 text-xs font-semibold text-danger">due {ago(f.due_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-3">
            {finance && (
            <Section title="Revenue analytics" className="xl:col-span-2">
              <div className="p-5">
                {rev.error ? (
                  <ErrorState error={rev.error} onRetry={rev.reload} />
                ) : (
                  <ChartFrame
                    controls={GRAN.map((g) => (
                      <button key={g.key} className="chip" aria-pressed={gran === g.key} onClick={() => setGran(g.key)}>
                        {g.label}
                      </button>
                    ))}
                    chart={
                      rev.loading && !rev.data ? (
                        <div className="skeleton h-[240px] w-full" />
                      ) : revData.every((x) => x.value === 0) ? (
                        <Empty title="No verified payments in this period">Revenue appears here once Razorpay payments are confirmed.</Empty>
                      ) : (
                        <ColumnChart data={revData} format={(v) => inr(v)} axisFormat={compactInr} ariaLabel={`${GRAN.find((g) => g.key === gran)!.label} revenue, net of refunds`} />
                      )
                    }
                    table={{ head: ["Period", "Revenue", "Payments"], rows: revData.map((x) => [x.label, inr(x.value), x.detail!.split(" ")[0]!]) }}
                  />
                )}
              </div>
            </Section>
            )}

            <Section title="Consultation analytics" className={finance ? undefined : "xl:col-span-3"}>
              <div className="p-5">
                {!d ? (
                  <div className="skeleton h-48" />
                ) : (
                  <ChartFrame
                    chart={
                      catTotal === 0 ? (
                        <Empty title="No bookings in this period" />
                      ) : (
                        <BarList
                          total={catTotal}
                          format={(v) => v.toLocaleString("en-IN")}
                          data={d.consultations.map((c) => ({ key: c.slug, label: c.name, value: c.bookings, detail: money ? `${c.paid} paid · ${inr(c.revenue)}` : `${c.paid} paid` }))}
                        />
                      )
                    }
                    table={money ? { head: ["Category", "Bookings", "Paid", "Revenue"], rows: d.consultations.map((c) => [c.name, c.bookings, c.paid, inr(c.revenue)]) } : { head: ["Category", "Bookings", "Paid"], rows: d.consultations.map((c) => [c.name, c.bookings, c.paid]) }}
                  />
                )}
              </div>
            </Section>
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-3 xl:items-start">
            <Section title="Booking analytics">
              <div className="p-5">
                {!d ? (
                  <div className="skeleton h-48" />
                ) : (
                  <ChartFrame
                    chart={
                      <BarList
                        format={(v) => v.toLocaleString("en-IN")}
                        data={[
                          { key: "new", label: "New bookings", value: d.bookings.new_bookings, detail: "Submitted in the period" },
                          { key: "paid", label: "Paid bookings", value: d.bookings.paid_bookings, detail: "Payment verified in the period" },
                          { key: "pending", label: "Pending scheduling", value: d.bookings.pending_scheduling, detail: "Right now" },
                          { key: "completed", label: "Completed", value: d.bookings.completed, detail: "Marked completed in the period" },
                          { key: "cancelled", label: "Cancelled", value: d.bookings.cancelled, detail: "Cancelled in the period" },
                        ]}
                      />
                    }
                    table={{
                      head: ["Measure", "Count"],
                      rows: [
                        ["New bookings", d.bookings.new_bookings],
                        ["Paid bookings", d.bookings.paid_bookings],
                        ["Pending scheduling (now)", d.bookings.pending_scheduling],
                        ["Completed", d.bookings.completed],
                        ["Cancelled", d.bookings.cancelled],
                      ],
                    }}
                  />
                )}
                <p className="mt-4 text-xs text-ink-faint">Pending scheduling is a live count; other bars use the selected period.</p>
              </div>
            </Section>

            <Section
              title="Recent activity"
              className="xl:col-span-2"
              actions={
                <Link to="/notifications" className="text-xs font-semibold text-terracotta-ink hover:underline">
                  All notifications
                </Link>
              }
            >
              {!d ? (
                <div className="space-y-3 p-5">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-10" />)}</div>
              ) : d.activity.length === 0 ? (
                <Empty title="No activity yet">New bookings, clients and payments will appear here.</Empty>
              ) : (
                <ul className="divide-y divide-line-soft">
                  {d.activity.map((a) => {
                    const Icon = ACTIVITY_ICON[a.type] ?? Bell;
                    const to = notificationLink(a);
                    return (
                      <li key={a.id}>
                        <Link to={to} className="flex items-start gap-3 px-5 py-3 hover:bg-[#fffaf3]">
                          <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg ${a.type === "PAYMENT_FAILED" ? "bg-danger-bg text-danger" : a.type === "PAYMENT_SUCCESS" ? "bg-success-bg text-success" : "bg-cream text-terracotta"}`}>
                            <Icon aria-hidden className="size-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold">{a.title}</span>
                            <span className="block truncate text-xs text-ink-soft">{a.body}</span>
                          </span>
                          <time className="shrink-0 text-xs text-ink-faint" dateTime={a.created_at} title={dateTime(a.created_at)}>
                            {ago(a.created_at)}
                          </time>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Section>
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-2">
            <Section title="Recent bookings" actions={<Link to="/bookings" className="text-xs font-semibold text-terracotta-ink hover:underline">View all</Link>}>
              <MiniTable
                loading={!d}
                empty="No bookings yet"
                head={money ? ["Reference", "Client", "Amount", "Status"] : ["Reference", "Client", "Status"]}
                rows={(d?.recentBookings ?? []).map((b) => ({
                  key: b.id,
                  to: `/bookings/${b.id}`,
                  cells: [
                    <span className="whitespace-nowrap font-mono text-xs">{b.reference}</span>,
                    <span><span className="block font-medium">{b.full_name}</span><span className="block text-xs text-ink-soft">{b.service_name}</span></span>,
                    ...(money ? [<span className="tabular">{inr(b.quoted_amount_paise)}</span>] : []),
                    <BookingStatus status={b.status} />,
                  ],
                }))}
              />
            </Section>
            <Section title="Upcoming appointments" actions={<Link to="/bookings?status=SCHEDULED" className="text-xs font-semibold text-terracotta-ink hover:underline">View all</Link>}>
              <MiniTable
                loading={!d}
                empty="No upcoming appointments"
                head={["When", "Client", "Service"]}
                rows={(d?.upcomingAppointments ?? []).map((b) => ({
                  key: b.id,
                  to: `/bookings/${b.id}`,
                  cells: [<span className="whitespace-nowrap font-medium">{dateTime(b.scheduled_start_at)}</span>, <span><span className="block">{b.full_name}</span><span className="block text-xs text-ink-soft">{b.phone}</span></span>, b.service_name],
                }))}
              />
            </Section>
            {money && (
            <Section title="Recent payments" actions={<Link to="/payments" className="text-xs font-semibold text-terracotta-ink hover:underline">View all</Link>}>
              <MiniTable
                loading={!d}
                empty="No verified payments yet"
                head={["Paid", "Client", "Amount", "Status"]}
                rows={(d?.recentPayments ?? []).map((t) => ({
                  key: t.id,
                  to: `/payments/${t.id}`,
                  cells: [<span className="whitespace-nowrap">{dateTime(t.paid_at)}</span>, <span><span className="block">{t.full_name}</span><span className="block whitespace-nowrap font-mono text-xs text-ink-soft">{t.reference}</span></span>, <span className="tabular">{inr(t.amount_paise)}</span>, <PaymentStatus status={t.status} />],
                }))}
              />
            </Section>
            )}
            <Section title="Clients requiring attention">
              <MiniTable
                loading={!d}
                empty="Nothing needs attention"
                head={["Client", "Reason", "Since"]}
                rows={(d?.attention ?? []).map((a, i) => ({
                  key: `${a.reason}-${a.booking_id ?? a.client_id}-${i}`,
                  to: a.booking_id ? `/bookings/${a.booking_id}` : `/clients/${a.client_id}`,
                  cells: [
                    <span><span className="block font-medium">{a.full_name}</span><span className="block text-xs text-ink-soft">{a.reference ?? a.phone}</span></span>,
                    <span className={`text-xs font-semibold ${a.reason === "PAYMENT_FAILED" ? "text-danger" : "text-terracotta-ink"}`}>{ATTENTION[a.reason]}</span>,
                    <span className="whitespace-nowrap text-xs text-ink-soft">{ago(a.since)}</span>,
                  ],
                }))}
              />
            </Section>
          </div>
        </>
      )}
    </div>
  );
}

function MiniTable({ head, rows, loading, empty }: { head: string[]; rows: { key: string; to: string; cells: React.ReactNode[] }[]; loading: boolean; empty: string }) {
  const navigate = useNavigate();
  if (loading) return <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-9" />)}</div>;
  if (!rows.length) return <Empty title={empty} />;
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>{head.map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="cursor-pointer" onClick={() => navigate(r.to)}>
              {r.cells.map((c, i) => (
                <td key={i}>{i === 0 ? <Link to={r.to} onClick={(e) => e.stopPropagation()} className="hover:underline">{c}</Link> : c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
