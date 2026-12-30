import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CalendarClock } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { api } from "../../lib/api";
import { Modal } from "../ui/Kit";

type Pending = {
  count: number;
  showPopup: boolean;
  items: { id: string; reference: string; full_name: string; service_name: string | null; paid_at: string | null; waiting_hours: number | null }[];
};
const QUEUE = "/bookings?status=AWAITING_ADMIN_SCHEDULING";
const waited = (h: number | null) => (h == null ? "" : h < 24 ? `${h} h` : `${Math.floor(h / 24)} d`);

/**
 * Paid bookings with no appointment yet: a persistent banner for everyone who can schedule, and — for the super admin —
 * a popup once per sign-in (the server remembers the dismissal for this session; a newer paid booking shows it again).
 * No amounts or payment identifiers are requested or shown.
 */
export function PendingScheduling() {
  const { can, isSuper } = useAuth();
  const enabled = can("appointments.schedule");
  const [p, setP] = useState<Pending | null>(null);
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () => api.get<Pending>("/api/admin/bookings/pending-scheduling").then((r) => {
      if (!live) return;
      setP(r);
      if (r.showPopup && isSuper) setOpen(true);
    }, () => {});
    load();
    const t = setInterval(load, 60_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [enabled, isSuper, loc.pathname === "/bookings"]); // refresh after visiting the queue, not on every navigation

  if (!enabled || !p?.count) return null;
  const dismiss = (then?: string) => {
    setOpen(false);
    void api.post("/api/admin/bookings/pending-scheduling/dismiss", {}).catch(() => {});
    if (then) navigate(then);
  };
  const label = `${p.count} paid booking${p.count === 1 ? "" : "s"} awaiting scheduling`;

  return (
    <>
      <div role="status" className="border-b border-line bg-cream">
        <div className="mx-auto flex max-w-[90rem] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm sm:px-6 lg:px-8">
          <CalendarClock aria-hidden className="size-4 shrink-0 text-terracotta" />
          <span className="font-semibold text-ink">{label}</span>
          <span className="hidden text-ink-soft sm:inline">The customer has paid; give them a date and time.</span>
          <Link to={QUEUE} className="ml-auto font-semibold text-burgundy underline-offset-2 hover:underline">Schedule now</Link>
        </div>
      </div>
      <Modal
        open={open}
        onClose={() => dismiss()}
        title={label}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => dismiss()}>Remind me later</button>
            <button className="btn btn-accent" onClick={() => dismiss(QUEUE)}>Open the scheduling queue</button>
          </>
        }
      >
        <p className="text-sm text-ink-soft">These customers have completed payment but have no appointment yet.</p>
        <ul className="mt-4 divide-y divide-line-soft rounded-lg border border-line">
          {p.items.slice(0, 6).map((b) => (
            <li key={b.id}>
              <button className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-ivory" onClick={() => dismiss(`/bookings/${b.id}`)}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{b.full_name}</span>
                  <span className="block truncate text-xs text-ink-faint">{b.service_name ?? "Consultation"} · <span className="font-mono">{b.reference}</span></span>
                </span>
                {b.waiting_hours != null && <span className="tabular shrink-0 text-xs text-ink-soft">waiting {waited(b.waiting_hours)}</span>}
              </button>
            </li>
          ))}
        </ul>
        {p.count > 6 && <p className="mt-2 text-xs text-ink-faint">and {p.count - 6} more in the queue.</p>}
      </Modal>
    </>
  );
}
