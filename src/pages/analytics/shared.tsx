import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Info } from "lucide-react";
import { download, qs, type ApiError } from "../../lib/api";
import { useToast } from "../../components/ui/Toast";
import { useAuth } from "../../auth/AuthContext";

export const PRESETS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last_7_days", label: "Last 7 days" },
  { key: "last_30_days", label: "Last 30 days" },
  { key: "last_90_days", label: "Last 90 days" },
  { key: "this_month", label: "This month" },
  { key: "last_month", label: "Previous month" },
  { key: "this_year", label: "This year" },
] as const;

export type RangeInfo = { from: string; to: string; preset: string; label: string; days: number };
export type Definition = { key: string; text: string };

const MEMORY = "vaastava:analytics-range";

/**
 * Date range + attribution model live in the URL (shareable, back/forward safe). When an analytics page is
 * opened from the sidebar without parameters, the last range used in this tab is restored.
 */
export function useAnalyticsParams() {
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get("preset")) return;
    try {
      const saved = sessionStorage.getItem(MEMORY);
      if (saved) {
        const p = new URLSearchParams(saved);
        setParams((prev) => {
          const next = new URLSearchParams(prev);
          for (const k of ["preset", "from", "to"]) if (p.get(k)) next.set(k, p.get(k)!);
          return next;
        }, { replace: true });
      }
    } catch {
      /* storage unavailable */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const preset = params.get("preset") ?? "this_month";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const model = (params.get("model") === "first" ? "first" : "last") as "first" | "last";
  const set = (patch: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) (v === null || v === "" ? next.delete(k) : next.set(k, v));
        try {
          const keep = new URLSearchParams();
          for (const k of ["preset", "from", "to"]) if (next.get(k)) keep.set(k, next.get(k)!);
          sessionStorage.setItem(MEMORY, keep.toString());
        } catch {
          /* ignore */
        }
        return next;
      },
      { replace: true },
    );
  const range = preset === "custom" ? { preset, from, to } : { preset };
  const rangeQs = qs(range);
  return { preset, from, to, model, set, range, rangeQs, params };
}

export function RangeBar({ info, extra }: { info?: RangeInfo; extra?: ReactNode }) {
  const { preset, set } = useAnalyticsParams();
  const [custom, setCustom] = useState({ from: "", to: "" });
  useEffect(() => {
    if (info) setCustom({ from: info.from, to: info.to });
  }, [info?.from, info?.to]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-surface px-3 py-2.5 sm:px-4">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Reporting period">
        {PRESETS.map((p) => (
          <button key={p.key} className="chip" aria-pressed={preset === p.key} onClick={() => set({ preset: p.key, from: null, to: null })}>
            {p.label}
          </button>
        ))}
      </div>
      <form
        className="flex flex-wrap items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (custom.from && custom.to) set({ preset: "custom", from: custom.from, to: custom.to });
        }}
      >
        <input type="date" aria-label="From" className="input h-8 w-[9.5rem] py-0 text-xs" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
        <span className="text-ink-faint">–</span>
        <input type="date" aria-label="To" className="input h-8 w-[9.5rem] py-0 text-xs" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
        <button type="submit" className="chip" aria-pressed={preset === "custom"}>
          Apply
        </button>
      </form>
      {extra && <div className="flex flex-wrap items-center gap-1.5 lg:ml-auto">{extra}</div>}
    </div>
  );
}

export function ModelToggle() {
  const { model, set } = useAnalyticsParams();
  return (
    <div className="flex items-center gap-1.5" role="group" aria-label="Attribution model">
      <span className="t-label mr-1 text-ink-faint">Attribution</span>
      <button className="chip" aria-pressed={model === "first"} onClick={() => set({ model: "first" })} title="Credit how the person first found Vaastava">
        First touch
      </button>
      <button className="chip" aria-pressed={model === "last"} onClick={() => set({ model: null })} title="Credit the visit that led to the booking">
        Last touch
      </button>
    </div>
  );
}

export function ExportButtons({ report, extra = {} }: { report: string; extra?: Record<string, string | undefined> }) {
  const { range, model } = useAnalyticsParams();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const { can } = useAuth();
  const go = async (format: "csv" | "xlsx") => {
    setBusy(format);
    try {
      await download(`/api/admin/analytics/export${qs({ report, format, model, ...range, ...extra })}`);
    } catch (e) {
      toast("error", (e as ApiError).message);
    } finally {
      setBusy(null);
    }
  };
  if (!can("analytics.export")) return null;
  return (
    <div className="flex items-center gap-1.5">
      <button className="btn btn-ghost btn-sm" onClick={() => void go("csv")} disabled={busy !== null}>
        <Download aria-hidden className="size-3.5" /> {busy === "csv" ? "Preparing…" : "CSV"}
      </button>
      <button className="btn btn-ghost btn-sm" onClick={() => void go("xlsx")} disabled={busy !== null}>
        <Download aria-hidden className="size-3.5" /> {busy === "xlsx" ? "Preparing…" : "Excel"}
      </button>
    </div>
  );
}

/** "How these numbers are calculated" — the server's own definitions, identical to the exports. */
export function Definitions({ items }: { items?: Definition[] }) {
  if (!items?.length) return null;
  return (
    <details className="card mt-6 group">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 text-sm font-semibold">
        <Info aria-hidden className="size-4 text-terracotta" /> How these numbers are calculated
        <span className="ml-auto text-xs font-normal text-ink-faint group-open:hidden">Show</span>
      </summary>
      <ul className="space-y-2 border-t border-line-soft px-5 py-4 text-sm text-ink-soft">
        {items.map((d) => (
          <li key={d.key}>{d.text}</li>
        ))}
      </ul>
    </details>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warning"; children: ReactNode }) {
  return (
    <div role="note" className={`mb-4 flex gap-2.5 rounded-xl border px-4 py-3 text-sm ${tone === "warning" ? "border-warning/25 bg-warning-bg text-warning" : "border-info/20 bg-info-bg text-info"}`}>
      <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${v.toLocaleString("en-IN", { maximumFractionDigits: 1 })}%`);
export const num = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("en-IN"));
export const compactInr = (paise: number) => {
  const r = paise / 100;
  if (r >= 1e7) return `₹${(r / 1e7).toFixed(1)}Cr`;
  if (r >= 1e5) return `₹${(r / 1e5).toFixed(1)}L`;
  if (r >= 1e3) return `₹${Math.round(r / 1e3)}K`;
  return `₹${r}`;
};
export const money = (v: number | null | undefined, currency = "INR") =>
  v === null || v === undefined ? "—" : currency === "INR" ? "₹" + v.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : `${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })} ${currency}`;

export function bucketLabel(bucket: string, g: string) {
  const d = new Date(bucket + "T00:00:00");
  if (g === "year") return String(d.getFullYear());
  if (g === "quarter") return `Q${Math.floor(d.getMonth() / 3) + 1} ’${String(d.getFullYear()).slice(2)}`;
  if (g === "month") return `${d.toLocaleDateString("en-IN", { month: "short" })} ’${String(d.getFullYear()).slice(2)}`;
  return (g === "week" ? "w/c " : "") + d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Signed change vs the comparison period. */
export function Delta({ now, before, money: isMoney, invert }: { now: number | null; before: number | null; money?: boolean; invert?: boolean }) {
  if (now === null || before === null) return null;
  const diff = now - before;
  const rel = before !== 0 ? Math.round((diff / Math.abs(before)) * 1000) / 10 : null;
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "±";
  const abs = Math.abs(diff);
  return (
    <span className={`tabular text-xs font-semibold ${diff === 0 ? "text-ink-faint" : (diff > 0) !== Boolean(invert) ? "text-success" : "text-danger"}`}>
      {sign}
      {isMoney ? "₹" + (abs / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 }) : abs.toLocaleString("en-IN")}
      {rel !== null && ` (${sign}${Math.abs(rel)}%)`}
    </span>
  );
}

export const useMemoRows = <T,>(rows: T[] | undefined) => useMemo(() => rows ?? [], [rows]);
