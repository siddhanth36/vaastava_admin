const TZ = "Asia/Kolkata";

export const inr = (paise: number | string | null | undefined, opts: { compact?: boolean } = {}) => {
  if (paise === null || paise === undefined) return "—";
  const r = Number(paise) / 100;
  if (opts.compact && Math.abs(r) >= 100000) return "₹" + (r / 100000).toLocaleString("en-IN", { maximumFractionDigits: 1 }) + "L";
  return "₹" + r.toLocaleString("en-IN", { maximumFractionDigits: 2 });
};
export const inrRupees = (r: number | string | null | undefined) => (r === null || r === undefined ? "—" : "₹" + Number(r).toLocaleString("en-IN", { maximumFractionDigits: 2 }));

export const date = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: TZ }) : "—";
export const dateTime = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ }) : "—";

export function ago(d: string | Date) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return date(d);
}

/** Today's date in IST as YYYY-MM-DD. */
export const todayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
export const daysAgoIST = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(Date.now() - n * 86400_000));
export const monthStartIST = () => todayIST().slice(0, 8) + "01";

export const humanize = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");
export const plural = (n: number, w: string) => `${n.toLocaleString("en-IN")} ${w}${n === 1 ? "" : "s"}`;
