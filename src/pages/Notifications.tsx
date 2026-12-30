import { Link, useNavigate } from "react-router-dom";
import { AlarmClock, AlertTriangle, BadgeCheck, Bell, CalendarCheck2, CalendarDays, CalendarX2, CheckCheck, ClipboardCheck, Clock, MailWarning, MessageCircleWarning, Repeat, UserMinus, UserPlus, Wallet } from "lucide-react";
import { api, qs } from "../lib/api";
import { useApi } from "../lib/useApi";
import { useQueryState } from "../lib/useQueryState";
import { ago, dateTime } from "../lib/format";
import { Empty, ErrorState, PageHeader, Pagination } from "../components/ui/Kit";
import { useToast } from "../components/ui/Toast";
import { useAuth } from "../auth/AuthContext";

type N = { id: number; type: string; title: string; body: string; booking_id: string | null; client_id: string | null; appointment_id: string | null; follow_up_id: string | null; created_at: string; reference: string | null; read: boolean };
type Page = { items: N[]; page: number; pageSize: number; total: number; pages: number; unread: number };

const TYPES: { key: string; label: string; finance?: boolean }[] = [
  { key: "", label: "All" },
  { key: "NEW_BOOKING", label: "New bookings" },
  { key: "QUOTE_REQUESTED", label: "Quote requests" },
  { key: "PAYMENT_SUCCESS", label: "Payments" },
  { key: "PAYMENT_FAILED", label: "Failed payments" },
  { key: "NEW_CLIENT", label: "New clients" },
  { key: "BOOKING_STATUS_CHANGED", label: "Status changes" },
  { key: "PAYMENT_REFUNDED", label: "Refunds", finance: true }, // hidden by the server without payments.view
  { key: "APPOINTMENT_SCHEDULED", label: "Appointments" },
  { key: "APPOINTMENT_APPROACHING", label: "Upcoming" },
  { key: "FOLLOW_UP_DUE", label: "Follow-ups due" },
  { key: "FOLLOW_UP_OVERDUE", label: "Overdue" },
  { key: "EMAIL_FAILED", label: "Email failures" },
  { key: "REMINDER_FAILED", label: "Reminder failures" },
];
const ICON: Record<string, typeof Bell> = {
  NEW_CLIENT: UserPlus,
  NEW_BOOKING: CalendarDays,
  QUOTE_REQUESTED: Clock,
  QUOTE_ACCEPTED: BadgeCheck,
  QUOTE_DECLINED: AlertTriangle,
  PAYMENT_SUCCESS: BadgeCheck,
  PAYMENT_FAILED: AlertTriangle,
  BOOKING_STATUS_CHANGED: Clock,
  PAYMENT_REFUNDED: Wallet,
  APPOINTMENT_SCHEDULED: CalendarCheck2,
  APPOINTMENT_RESCHEDULED: Repeat,
  APPOINTMENT_CANCELLED: CalendarX2,
  APPOINTMENT_COMPLETED: BadgeCheck,
  APPOINTMENT_APPROACHING: AlarmClock,
  FOLLOW_UP_CREATED: ClipboardCheck,
  FOLLOW_UP_DUE: ClipboardCheck,
  FOLLOW_UP_OVERDUE: AlertTriangle,
  REMINDER_FAILED: AlertTriangle,
  WHATSAPP_FAILED: MessageCircleWarning,
  EMAIL_FAILED: MailWarning,
  WHATSAPP_OPT_OUT: UserMinus,
};
const DANGER = new Set(["PAYMENT_FAILED", "FOLLOW_UP_OVERDUE", "REMINDER_FAILED", "WHATSAPP_FAILED", "EMAIL_FAILED"]);
const SUCCESS = new Set(["PAYMENT_SUCCESS", "APPOINTMENT_COMPLETED"]);
export const notificationLink = (x: { follow_up_id: string | null; appointment_id: string | null; booking_id: string | null; client_id: string | null; type: string }) =>
  x.follow_up_id
    ? `/follow-ups?open=${x.follow_up_id}`
    : x.type.startsWith("WHATSAPP") || x.type.startsWith("EMAIL")
      ? x.client_id ? `/clients/${x.client_id}` : "/communications?problems=1"
      : x.appointment_id
        ? `/calendar?appointment=${x.appointment_id}`
        : x.booking_id
          ? `/bookings/${x.booking_id}`
          : x.client_id
            ? `/clients/${x.client_id}`
            : "/";

const changed = () => window.dispatchEvent(new Event("vaastava:notifications-changed"));

export default function NotificationsPage() {
  const { values: f, set, page } = useQueryState(["type", "unread"] as const);
  const n = useApi<Page>(`/api/admin/notifications${qs({ type: f.type, unread: f.unread, page, pageSize: 20 })}`);
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = useAuth();

  const markRead = async (id: number) => {
    await api.patch(`/api/admin/notifications/${id}/read`, {});
    n.setData((d) => d && { ...d, unread: Math.max(0, d.unread - 1), items: d.items.map((x) => (x.id === id ? { ...x, read: true } : x)) });
    changed();
  };
  const open = async (x: N) => {
    if (!x.read) await markRead(x.id).catch(() => {});
    navigate(notificationLink(x));
  };

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle={n.data ? `${n.data.unread} unread · in-app only` : undefined}
        actions={
          <button
            className="btn btn-ghost"
            disabled={!n.data?.unread}
            onClick={() => api.post("/api/admin/notifications/read-all").then(() => (changed(), n.reload(), toast("success", "All marked as read.")), (e) => toast("error", e.message))}
          >
            <CheckCheck aria-hidden className="size-4" /> Mark all read
          </button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {TYPES.filter((t) => !t.finance || can("payments.view")).map((t) => (
          <button key={t.key} className="chip" aria-pressed={f.type === t.key} onClick={() => set({ type: t.key })}>
            {t.label}
          </button>
        ))}
        <span className="mx-1 w-px self-stretch bg-line" />
        <button className="chip" aria-pressed={f.unread === "1"} onClick={() => set({ unread: f.unread ? "" : "1" })}>
          Unread only
        </button>
      </div>
      <div className="card">
        {n.error ? (
          <ErrorState error={n.error} onRetry={n.reload} />
        ) : !n.data ? (
          <div className="space-y-2 p-5">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-14" />)}</div>
        ) : n.data.items.length === 0 ? (
          <Empty title={f.unread ? "You’re all caught up" : "No notifications"} />
        ) : (
          <ul className="divide-y divide-line-soft">
            {n.data.items.map((x) => {
              const Icon = ICON[x.type] ?? Bell;
              return (
                <li key={x.id} className={`flex items-start gap-3 px-5 py-4 ${x.read ? "" : "bg-butter/40"}`}>
                  <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg ${DANGER.has(x.type) ? "bg-danger-bg text-danger" : SUCCESS.has(x.type) ? "bg-success-bg text-success" : "bg-cream text-terracotta"}`}>
                    <Icon aria-hidden className="size-4" />
                  </span>
                  <button className="min-w-0 flex-1 text-left" onClick={() => open(x)}>
                    <span className="flex items-center gap-2">
                      {!x.read && <span className="size-2 shrink-0 rounded-full bg-coral" aria-label="Unread" />}
                      <span className={`text-sm ${x.read ? "font-medium" : "font-bold"}`}>{x.title}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-ink-soft">{x.body}</span>
                    <span className="mt-1 block text-xs text-ink-faint">
                      <time dateTime={x.created_at} title={dateTime(x.created_at)}>{ago(x.created_at)}</time>
                      {x.reference && <> · <span className="font-mono">{x.reference}</span></>}
                    </span>
                  </button>
                  {!x.read && (
                    <button className="btn btn-ghost btn-sm shrink-0" onClick={() => markRead(x.id).catch((e) => toast("error", e.message))}>
                      Mark read
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {n.data && n.data.total > 0 && <Pagination {...n.data} onPage={(p) => set({ page: p }, false)} />}
      </div>
      <p className="mt-4 text-xs text-ink-faint">
        Notifications link to the related <Link className="underline" to="/bookings">booking</Link> or <Link className="underline" to="/clients">client</Link>. Read status is personal to your account.
      </p>
    </div>
  );
}
