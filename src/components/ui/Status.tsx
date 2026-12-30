import { humanize } from "../../lib/format";

type Tone = "success" | "warning" | "danger" | "info" | "neutral" | "accent";
const TONES: Record<Tone, string> = {
  success: "bg-success-bg text-success",
  warning: "bg-warning-bg text-warning",
  danger: "bg-danger-bg text-danger",
  info: "bg-info-bg text-info",
  neutral: "bg-cream text-ink-soft",
  accent: "bg-peach text-terracotta-ink",
};

export const BOOKING_LABEL: Record<string, string> = {
  DRAFT: "Draft (abandoned)",
  QUOTE_REQUESTED: "Quote requested",
  QUOTE_SENT: "Quote sent",
  PENDING_PAYMENT: "Pending payment",
  PAYMENT_FAILED: "Payment failed",
  AWAITING_ADMIN_SCHEDULING: "Awaiting scheduling",
  SCHEDULED: "Scheduled",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
const BOOKING_TONE: Record<string, Tone> = {
  DRAFT: "neutral",
  QUOTE_REQUESTED: "warning",
  QUOTE_SENT: "info",
  PENDING_PAYMENT: "warning",
  PAYMENT_FAILED: "danger",
  AWAITING_ADMIN_SCHEDULING: "accent",
  SCHEDULED: "info",
  COMPLETED: "success",
  CANCELLED: "neutral",
};
const PAYMENT_TONE: Record<string, Tone> = { CREATED: "neutral", PENDING: "warning", PAID: "success", FAILED: "danger", REFUNDED: "info" };
export const PAYMENT_LABEL: Record<string, string> = { CREATED: "Not started", PENDING: "Pending", PAID: "Paid", FAILED: "Failed", REFUNDED: "Refunded" };

/** Status always carries a text label (never colour alone). */
export function Badge({ tone = "neutral", children, dot = true }: { tone?: Tone; children: React.ReactNode; dot?: boolean }) {
  return <span className={`badge ${dot ? "badge-dot" : ""} ${TONES[tone]}`}>{children}</span>;
}
export const BookingStatus = ({ status }: { status: string }) => <Badge tone={BOOKING_TONE[status] ?? "neutral"}>{BOOKING_LABEL[status] ?? humanize(status)}</Badge>;
export const PaymentStatus = ({ status }: { status: string }) => <Badge tone={PAYMENT_TONE[status] ?? "neutral"}>{PAYMENT_LABEL[status] ?? humanize(status)}</Badge>;
export const ClientStatus = ({ status }: { status: string }) => <Badge tone={status === "ACTIVE" ? "success" : "neutral"}>{humanize(status)}</Badge>;
