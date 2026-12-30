/** IST helpers for the UI. India has no daylight saving, so +05:30 is exact. */
export const istIso = (date: string, time: string) => `${date}T${time}:00+05:30`;
export const istDate = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(d));
export const istTime = (d: Date | string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(d));
export const istLabel = (d: Date | string) =>
  new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const APPT_STATUS: Record<string, { label: string; tone: "success" | "warning" | "danger" | "info" | "neutral" | "accent" }> = {
  PENDING: { label: "Tentative", tone: "warning" },
  CONFIRMED: { label: "Confirmed", tone: "info" },
  COMPLETED: { label: "Completed", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export const FOLLOW_UP_TYPES: Record<string, string> = {
  PHONE_CALL: "Phone call",
  VIDEO_CALL: "Video call",
  IN_PERSON: "In person",
  SITE_VISIT: "Site visit",
  WHATSAPP_CHECK_IN: "WhatsApp check-in", // label for older records only; no longer offered
};
export const FOLLOW_UP_STATUS: Record<string, { label: string; tone: "success" | "warning" | "danger" | "info" | "neutral" | "accent" }> = {
  PENDING: { label: "Pending", tone: "warning" },
  SCHEDULED: { label: "Scheduled", tone: "info" },
  REMINDER_SENT: { label: "Reminder sent", tone: "accent" },
  RESCHEDULED: { label: "Rescheduled", tone: "info" },
  COMPLETED: { label: "Completed", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  OVERDUE: { label: "Overdue", tone: "danger" },
};

export const MSG_STATUS: Record<string, { label: string; tone: "success" | "warning" | "danger" | "info" | "neutral" | "accent" }> = {
  QUEUED: { label: "Queued", tone: "warning" },
  SENDING: { label: "Sending", tone: "warning" },
  SENT: { label: "Accepted by provider", tone: "info" },
  DELIVERED: { label: "Delivered", tone: "success" },
  READ: { label: "Read", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
  BOUNCED: { label: "Bounced", tone: "danger" },
  COMPLAINED: { label: "Marked as spam", tone: "danger" },
  SKIPPED: { label: "Not sent", tone: "neutral" },
  UNKNOWN: { label: "Delivery unknown", tone: "danger" },
};

export type Appointment = {
  id: string;
  reference: string;
  kind: "CONSULTATION" | "FOLLOW_UP";
  source: "WEBSITE_BOOKING" | "MANUAL" | "FOLLOW_UP";
  booking_id: string | null;
  client_id: string;
  service_id: string | null;
  category_name: string | null;
  service_name: string | null;
  consultant_id: string;
  starts_at: string;
  ends_at: string;
  status: "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
  manual_payment_status: string | null;
  customer_message: string | null;
  internal_notes: string | null;
  reschedule_count: number;
  version: number;
  /** false = no customer messages or reminders (latest staff choice). Internal CRM alerts still run. */
  customer_notifications: boolean;
  /** Customer self-service moves used (max 2). */
  customer_reschedule_count: number;
  cancel_reason: string | null;
  completion_notes: string | null;
  client_name: string;
  client_phone: string;
  client_email: string;
  consultant_name: string;
  booking_reference: string | null;
  booking_payment_status: string | null;
  category_slug: string | null;
  follow_up_id: string | null;
};

export type Availability = {
  consultants: { id: string; full_name: string; email: string | null; is_active: boolean }[];
  rules: { id: string; consultant_id: string | null; weekday: number; start_time: string; end_time: string }[];
  blocks: { id: string; consultant_id: string | null; kind: string; starts_at: string; ends_at: string; reason: string | null; consultant_name: string | null }[];
  slotMinutes: number;
  defaultDurationMinutes: number;
  services: { id: string; name: string; duration_minutes: number; category_name: string; is_active: boolean }[];
};
