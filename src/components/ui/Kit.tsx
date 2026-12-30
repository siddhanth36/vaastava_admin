import { useEffect, useRef, type ReactNode } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, X } from "lucide-react";
import type { ApiError } from "../../lib/api";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="t-title">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-ink-soft">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Kpi({ label, value, hint, icon, loading }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; loading?: boolean }) {
  return (
    <div className="card relative overflow-hidden p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="t-label text-ink-faint">{label}</p>
        {icon && <span className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-cream text-terracotta sm:flex">{icon}</span>}
      </div>
      {loading ? <div className="skeleton mt-3 h-9 w-24" /> : <p className="tabular mt-2 break-words font-serif text-[1.6rem] leading-none text-ink sm:text-[2.15rem]">{value}</p>}
      {hint && <p className="mt-2 text-xs text-ink-soft">{hint}</p>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: ApiError | Error; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <AlertTriangle aria-hidden className="size-6 text-danger" />
      <p className="text-sm text-ink-soft">{error.message}</p>
      {onRetry && (
        <button className="btn btn-ghost btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-cream text-ink-faint">
        <Inbox aria-hidden className="size-5" />
      </span>
      <p className="font-semibold">{title}</p>
      {children && <p className="max-w-sm text-sm text-ink-soft">{children}</p>}
    </div>
  );
}

/** Table wrapper: horizontal scroll on small screens, skeleton rows, error and empty states. */
export function TableShell({
  head,
  children,
  loading,
  error,
  empty,
  onRetry,
  cols,
  rows,
}: {
  head: ReactNode;
  children: ReactNode;
  loading: boolean;
  error: ApiError | null;
  empty: ReactNode;
  onRetry?: () => void;
  cols: number;
  rows: number;
}) {
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>{head}</thead>
        <tbody aria-busy={loading}>
          {loading && rows === 0
            ? Array.from({ length: 6 }, (_, i) => (
                <tr key={i}>
                  {Array.from({ length: cols }, (_, j) => (
                    <td key={j}>
                      <div className="skeleton h-4 w-full max-w-[9rem]" />
                    </td>
                  ))}
                </tr>
              ))
            : children}
          {!loading && rows === 0 && (
            <tr>
              <td colSpan={cols}>{empty}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, pages, total, pageSize, onPage }: { page: number; pages: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-4 py-3 text-sm text-ink-soft">
      <span className="tabular">
        {from.toLocaleString("en-IN")}–{to.toLocaleString("en-IN")} of {total.toLocaleString("en-IN")}
      </span>
      <div className="flex items-center gap-2">
        <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft aria-hidden className="size-4" />
        </button>
        <span className="tabular">
          Page {page} of {pages}
        </span>
        <button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  );
}

/** Accessible modal built on <dialog> (focus trap + Esc handled by the browser). */
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`m-auto w-[calc(100%-2rem)] ${wide ? "max-w-2xl" : "max-w-lg"} rounded-2xl border border-line bg-surface p-0 text-ink shadow-[var(--shadow-pop)] backdrop:bg-cocoa/40 backdrop:backdrop-blur-[2px]`}
    >
      {open && (
        <div>
          <div className="flex items-center justify-between gap-4 border-b border-line-soft px-5 py-4">
            <h2 className="font-serif text-2xl">{title}</h2>
            <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close">
              <X aria-hidden className="size-4" />
            </button>
          </div>
          <div className="px-5 py-5">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-line-soft px-5 py-4">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function Field({ label, error, children, hint }: { label: string; error?: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-danger">{error}</span> : hint ? <span className="mt-1 block text-xs text-ink-faint">{hint}</span> : null}
    </label>
  );
}

export function Section({ title, actions, children, className = "" }: { title: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      <div className="card-head">
        <h2 className="card-title">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Dl({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line-soft">
      {rows.map(([k, v]) => (
        <div key={k} className="grid gap-1 px-5 py-3 sm:grid-cols-[minmax(5.5rem,10rem)_1fr] sm:gap-4">
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-faint">{k}</dt>
          <dd className="min-w-0 text-sm [overflow-wrap:anywhere]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
