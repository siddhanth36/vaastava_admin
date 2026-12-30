import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/**
 * Single-series charts. One hue (terracotta, validated ≥3:1 on white) — bars are identified by their
 * axis label, so no categorical palette or legend is needed. Text always uses ink tokens.
 */
const MARK = "var(--color-terracotta)";
const MARK_HOVER = "var(--color-terracotta-ink)";

function niceStep(max: number, target = 4) {
  if (max <= 0) return 1;
  const raw = max / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export type Datum = { key: string; label: string; value: number; detail?: string };

/** Vertical columns for a time series, with crosshair-style hover tooltip and keyboard focus. */
export function ColumnChart({
  data,
  format,
  axisFormat = format,
  height = 240,
  ariaLabel,
}: {
  data: Datum[];
  format: (v: number) => string;
  axisFormat?: (v: number) => string;
  height?: number;
  ariaLabel: string;
}) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { top: 12, right: 8, bottom: 26, left: 56 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(0, ...data.map((d) => d.value));
  const step = niceStep(max);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const band = innerW / Math.max(1, data.length);
  const barW = Math.max(2, Math.min(24, band * 0.62));
  const y = (v: number) => pad.top + innerH - (v / top) * innerH;
  // Show at most ~8 x labels so they never collide.
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(innerW / 72))));
  const h = hover !== null ? data[hover] : null;

  return (
    <div ref={wrap} className="relative">
      <svg width={width} height={height} role="img" aria-label={ariaLabel} className="block overflow-visible" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="var(--color-line-soft)" strokeWidth={1} />
            <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-faint text-[11px] tabular">
              {axisFormat(t)}
            </text>
          </g>
        ))}
        <line x1={pad.left} x2={width - pad.right} y1={y(0)} y2={y(0)} stroke="var(--color-line)" strokeWidth={1} />
        {data.map((d, i) => {
          const cx = pad.left + band * i + band / 2;
          const x = cx - barW / 2;
          const y0 = y(0);
          const yy = y(d.value);
          const bh = y0 - yy;
          const r = Math.min(4, bh, barW / 2);
          const path = bh > 0 ? `M${x},${y0} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + barW - r} Q${x + barW},${yy} ${x + barW},${yy + r} V${y0} Z` : "";
          return (
            <g key={d.key}>
              {hover === i && <rect x={pad.left + band * i} y={pad.top} width={band} height={innerH} fill="var(--color-cream)" opacity={0.7} />}
              {path && <path d={path} fill={hover === i ? MARK_HOVER : MARK} />}
              {i % every === 0 && (
                <text x={cx} y={height - 6} textAnchor="middle" className="fill-ink-faint text-[11px]">
                  {d.label}
                </text>
              )}
              {/* Hit target: the whole band, taller than the mark. */}
              <rect
                x={pad.left + band * i}
                y={pad.top}
                width={band}
                height={innerH}
                fill="transparent"
                tabIndex={0}
                role="graphics-symbol"
                aria-label={`${d.label}: ${format(d.value)}${d.detail ? `, ${d.detail}` : ""}`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="outline-none"
              />
            </g>
          );
        })}
      </svg>
      {h && hover !== null && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-[var(--shadow-pop)]"
          style={{ left: Math.min(Math.max(pad.left + band * hover + band / 2, 70), width - 70), top: Math.max(0, y(h.value) - 58) }}
        >
          <p className="text-ink-soft">{h.label}</p>
          <p className="tabular text-sm font-semibold text-ink">{format(h.value)}</p>
          {h.detail && <p className="text-ink-faint">{h.detail}</p>}
        </div>
      )}
    </div>
  );
}

/** Horizontal bars with the value at the tip — for comparing a handful of named categories. */
export function BarList({ data, format, total }: { data: Datum[]; format: (v: number) => string; total?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="space-y-3.5">
      {data.map((d) => (
        <li key={d.key} title={d.detail}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <span className="text-ink">{d.label}</span>
            <span className="tabular font-semibold text-ink">
              {format(d.value)}
              {total ? <span className="ml-1.5 text-xs font-normal text-ink-faint">{Math.round((d.value / Math.max(1, total)) * 100)}%</span> : null}
            </span>
          </div>
          <div className="h-2.5 rounded-r-[4px] bg-cream">
            <div className="h-full rounded-r-[4px] transition-[width] duration-700 ease-[var(--ease-out-expo)]" style={{ width: `${(d.value / max) * 100}%`, background: MARK, minWidth: d.value > 0 ? 3 : 0 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Chart ⇄ table toggle: every chart has an accessible table view of the same numbers. */
export function ChartFrame({ chart, table, controls }: { chart: ReactNode; table: { head: string[]; rows: (string | number)[][] }; controls?: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  const rows = useMemo(() => table.rows, [table.rows]);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">{controls}</div>
        <button type="button" className="text-xs font-semibold text-terracotta-ink hover:underline" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
          {asTable ? "Show chart" : "Show table"}
        </button>
      </div>
      {asTable ? (
        <div className="max-h-72 overflow-auto rounded-lg border border-line-soft">
          <table className="table">
            <thead>
              <tr>
                {table.head.map((h, i) => (
                  <th key={h} className={i ? "num" : ""}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j} className={j ? "num" : ""}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        chart
      )}
    </div>
  );
}

/* ─── Two-series grouped columns (Phase 4: period comparison, successful vs failed) ───
 * Series colors: terracotta + blue #2b6ea8 — validated as a pair (CVD ΔE 17.3 protan, normal ΔE 26, ≥3:1 on white).
 * Identity is never color alone: a legend is always shown and the tooltip names each series. */
export const SERIES_COLORS = ["var(--color-terracotta)", "#2b6ea8"] as const;
export type Pair = { key: string; label: string; a: number; b: number; detail?: string };

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-soft" aria-label="Legend">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

export function GroupedColumnChart({
  data,
  series,
  format,
  axisFormat = format,
  height = 240,
  ariaLabel,
}: {
  data: Pair[];
  series: [string, string];
  format: (v: number) => string;
  axisFormat?: (v: number) => string;
  height?: number;
  ariaLabel: string;
}) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { top: 12, right: 8, bottom: 26, left: 56 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(0, ...data.flatMap((d) => [d.a, d.b]));
  const step = niceStep(max);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const band = innerW / Math.max(1, data.length);
  const barW = Math.max(2, Math.min(18, (band * 0.7 - 2) / 2));
  const y = (v: number) => pad.top + innerH - (v / top) * innerH;
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(innerW / 72))));
  const bar = (x: number, v: number, fill: string) => {
    const y0 = y(0);
    const yy = y(v);
    const bh = y0 - yy;
    if (bh <= 0) return null;
    const r = Math.min(4, bh, barW / 2);
    return <path d={`M${x},${y0} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + barW - r} Q${x + barW},${yy} ${x + barW},${yy + r} V${y0} Z`} fill={fill} />;
  };
  const h = hover !== null ? data[hover] : null;
  return (
    <div ref={wrap} className="relative">
      <div className="mb-2">
        <Legend items={series.map((s, i) => ({ label: s, color: SERIES_COLORS[i]! }))} />
      </div>
      <svg width={width} height={height} role="img" aria-label={ariaLabel} className="block overflow-visible" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="var(--color-line-soft)" strokeWidth={1} />
            <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-faint text-[11px] tabular">
              {axisFormat(t)}
            </text>
          </g>
        ))}
        <line x1={pad.left} x2={width - pad.right} y1={y(0)} y2={y(0)} stroke="var(--color-line)" strokeWidth={1} />
        {data.map((d, i) => {
          const cx = pad.left + band * i + band / 2;
          return (
            <g key={d.key}>
              {hover === i && <rect x={pad.left + band * i} y={pad.top} width={band} height={innerH} fill="var(--color-cream)" opacity={0.7} />}
              {bar(cx - barW - 1, d.a, SERIES_COLORS[0])}
              {bar(cx + 1, d.b, SERIES_COLORS[1])}
              {i % every === 0 && (
                <text x={cx} y={height - 6} textAnchor="middle" className="fill-ink-faint text-[11px]">
                  {d.label}
                </text>
              )}
              <rect
                x={pad.left + band * i}
                y={pad.top}
                width={band}
                height={innerH}
                fill="transparent"
                tabIndex={0}
                role="graphics-symbol"
                aria-label={`${d.label}: ${series[0]} ${format(d.a)}, ${series[1]} ${format(d.b)}`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="outline-none"
              />
            </g>
          );
        })}
      </svg>
      {h && hover !== null && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-[var(--shadow-pop)]"
          style={{ left: Math.min(Math.max(pad.left + band * hover + band / 2, 90), width - 90), top: Math.max(0, y(Math.max(h.a, h.b)) - 30) }}
        >
          <p className="text-ink-soft">{h.label}</p>
          {series.map((s, i) => (
            <p key={s} className="flex items-center gap-1.5 text-ink">
              <span aria-hidden className="size-2 rounded-[2px]" style={{ background: SERIES_COLORS[i] }} />
              <span className="text-ink-soft">{s}</span>
              <span className="tabular ml-auto pl-3 font-semibold">{format(i ? h.b : h.a)}</span>
            </p>
          ))}
          {h.detail && <p className="text-ink-faint">{h.detail}</p>}
        </div>
      )}
    </div>
  );
}

/** Funnel: each stage as a bar scaled to the first stage, with the step conversion beside it. */
export function FunnelList({ stages }: { stages: { key: string; label: string; count: number; fromPrevious: number | null; note?: string; available?: boolean }[] }) {
  const max = Math.max(1, stages[0]?.count ?? 0);
  return (
    <ol className="space-y-3">
      {stages.map((s, i) => (
        <li key={s.key + i}>
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="text-ink">
              <span className="tabular mr-2 text-xs text-ink-faint">{i + 1}</span>
              {s.label}
            </span>
            <span className="tabular font-semibold text-ink">
              {s.available === false && s.count === 0 ? <span className="text-xs font-normal text-ink-soft">Data unavailable</span> : s.count.toLocaleString("en-IN")}
              {s.fromPrevious !== null && s.available !== false && <span className="ml-2 text-xs font-normal text-ink-soft">{s.fromPrevious}% of previous</span>}
            </span>
          </div>
          <div className="h-3 rounded-r-[4px] bg-cream">
            <div className="h-full rounded-r-[4px] transition-[width] duration-700 ease-[var(--ease-out-expo)]" style={{ width: `${(s.count / max) * 100}%`, background: MARK, minWidth: s.count > 0 ? 3 : 0 }} />
          </div>
          {s.note && <p className="mt-1 text-xs text-ink-faint">{s.note}</p>}
        </li>
      ))}
    </ol>
  );
}
