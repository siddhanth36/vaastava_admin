import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  BarChart3,
  BookOpenCheck,
  Filter,
  MessageSquareQuote,
  SlidersHorizontal,
  Radar,
  TrendingUp,
  UserRoundCheck,
  Gem,
  Contact,
  MessageCircleMore,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  MessagesSquare,
  Workflow,
  ChevronDown,
  CreditCard,
  IndianRupee,
  LayoutDashboard,
  Layers3,
  LogOut,
  Menu,
  Search,
  Settings,
  Users,
  X,
} from "lucide-react";
import { ROLE_LABEL, useAuth, type Capability } from "../../auth/AuthContext";
import { api, qs } from "../../lib/api";
import { inr } from "../../lib/format";
import { BookingStatus } from "../ui/Status";
import { PendingScheduling } from "./PendingScheduling";

type NavItem = { to: string; label: string; icon: typeof Bell; end?: boolean; perm?: Capability | Capability[] };
const NAV_GROUPS: { label: string | null; items: NavItem[] }[] = [
  {
    label: null,
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true, perm: "dashboard.view" },
      { to: "/bookings", label: "Bookings", icon: BookOpenCheck, perm: "bookings.view" },
      { to: "/clients", label: "Clients", icon: Users, perm: "clients.view" },
      { to: "/calendar", label: "Appointments", icon: CalendarDays, perm: "appointments.view" },
      { to: "/follow-ups", label: "Follow-ups", icon: ClipboardCheck, perm: "followups.manage" },
      { to: "/payments", label: "Payments", icon: CreditCard, perm: ["payments.view", "payments.status"] },
    ],
  },
  {
    label: "Team",
    items: [
      { to: "/messages", label: "Messages", icon: MessageCircleMore, perm: "staff.messages" },
      { to: "/staff", label: "Staff", icon: Contact, perm: "staff.manage" },
    ],
  },
  {
    label: "Analytics",
    items: [
      { to: "/analytics", label: "Insights", icon: BarChart3, end: true, perm: "analytics.finance" },
      { to: "/analytics/revenue", label: "Revenue", icon: TrendingUp, perm: "analytics.finance" },
      { to: "/analytics/sources", label: "Marketing sources", icon: Radar, perm: "analytics.marketing" },
      { to: "/analytics/funnel", label: "Leads & conversion", icon: Filter, perm: "analytics.view" },
      { to: "/analytics/services", label: "Consultations", icon: Gem, perm: "analytics.finance" },
      { to: "/analytics/customers", label: "Customers", icon: UserRoundCheck, perm: "analytics.finance" },
    ],
  },
  {
    label: "Configuration",
    items: [
      { to: "/services", label: "Services", icon: Layers3, perm: "services.manage" },
      { to: "/pricing", label: "Pricing", icon: IndianRupee, perm: "pricing.view" },
      { to: "/availability", label: "Availability", icon: CalendarRange, perm: "availability.view" },
      { to: "/automation", label: "Automations", icon: Workflow, perm: "automation.view" },
    ],
  },
  {
    label: "Website",
    items: [
      { to: "/website/testimonials", label: "Testimonials", icon: MessageSquareQuote, perm: "website.manage" },
      { to: "/website/price-list", label: "Price list", icon: SlidersHorizontal, perm: "website.manage" },
    ],
  },
  {
    label: "Inbox",
    items: [
      { to: "/notifications", label: "Notifications", icon: Bell, perm: "dashboard.view" },
      { to: "/communications", label: "Message log", icon: MessagesSquare, perm: "communications.view" },
      { to: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

const TITLES: [RegExp, string][] = [
  [/^\/messages/, "Messages"],
  [/^\/staff/, "Staff"],
  [/^\/analytics\/revenue/, "Revenue analytics"],
  [/^\/analytics\/sources/, "Marketing sources"],
  [/^\/analytics\/funnel/, "Leads & conversion"],
  [/^\/analytics\/services/, "Consultation performance"],
  [/^\/analytics\/customers/, "Customers"],
  [/^\/analytics/, "Analytics"],
  [/^\/$/, "Dashboard"],
  [/^\/clients/, "Clients"],
  [/^\/bookings/, "Bookings"],
  [/^\/payments/, "Payments"],
  [/^\/services/, "Services"],
  [/^\/pricing/, "Pricing"],
  [/^\/notifications/, "Notifications"],
  [/^\/settings/, "Settings"],
  [/^\/calendar/, "Appointments"],
  [/^\/follow-ups/, "Follow-ups"],
  [/^\/availability/, "Availability"],
  [/^\/automation/, "Automations"],
  [/^\/communications/, "Message log"],
  [/^\/website\/testimonials/, "Testimonials"],
  [/^\/website\/price-list/, "Price list"],
];

/** A page that throws shows this instead of blanking the whole CRM. Reset by the parent's key on every navigation. */
class PageErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card p-10 text-center" role="alert">
        <p className="t-title">This page could not be shown</p>
        <p className="mt-2 text-sm text-ink-soft">Something went wrong while displaying it. Reload to try again; if it keeps happening, tell your administrator.</p>
        <button className="btn btn-primary mt-4" onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  }
}

function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden>
      <rect x="4.5" y="4.5" width="47" height="47" />
      <path d="M20.17 4.5v47M35.83 4.5v47M4.5 20.17h47M4.5 35.83h47" />
      <rect x="20.17" y="20.17" width="15.66" height="15.66" fill="var(--color-gold)" stroke="none" />
    </svg>
  );
}

function useUnread() {
  const [n, setN] = useState(0);
  const loc = useLocation();
  useEffect(() => {
    let live = true;
    const load = () => api.get<{ unread: number }>("/api/admin/notifications/unread-count").then((r) => live && setN(r.unread), () => {});
    load();
    const t = setInterval(load, 60_000);
    const onRead = () => load();
    window.addEventListener("vaastava:notifications-changed", onRead);
    return () => {
      live = false;
      clearInterval(t);
      window.removeEventListener("vaastava:notifications-changed", onRead);
    };
  }, [loc.pathname]);
  return n;
}

/** Unread private staff messages (only fetched for administrators allowed to read them). */
function useUnreadMessages(enabled: boolean) {
  const [n, setN] = useState(0);
  const loc = useLocation();
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () => api.get<{ unread: number }>("/api/admin/messages/unread-count").then((r) => live && setN(r.unread), () => {});
    load();
    const t = setInterval(load, 30_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [enabled, loc.pathname]);
  return n;
}

function Sidebar({ onNavigate, unread }: { onNavigate?: () => void; unread: number }) {
  const { can, me } = useAuth();
  const unreadMessages = useUnreadMessages(can("staff.messages"));
  // Receptionists see exactly the six operational menus (the API enforces the same boundary; this is presentation).
  const groups = NAV_GROUPS.filter((g) => me?.role !== "RECEPTIONIST" || g.label === null);
  return (
    <div className="sidebar flex h-full flex-col text-ivory">
      <Link to="/" onClick={onNavigate} className="flex items-center gap-3 px-6 pb-6 pt-7">
        <Mark className="size-8 text-ivory" />
        <span>
          <span className="block font-serif text-2xl leading-none">Vaastava</span>
          <span className="t-label text-gold/80">Business CRM</span>
        </span>
      </Link>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || [i.perm].flat().some(can)) })).filter((g) => g.items.length).map((g) => (
        <div key={g.label ?? "main"} className={g.label ? "mt-5" : ""}>
        {g.label && <p className="t-label px-3 pb-1.5 text-ivory/35">{g.label}</p>}
        <ul className="space-y-0.5">
          {g.items.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `group relative flex items-center gap-3 rounded-xl px-3 py-2 text-[0.9rem] font-medium transition-colors ${
                    isActive ? "bg-aqua/15 text-ivory" : "text-ivory/70 hover:bg-aqua/10 hover:text-ivory"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span aria-hidden className={`absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-gold transition-opacity ${isActive ? "opacity-100" : "opacity-0"}`} />
                    <Icon aria-hidden className={`size-[18px] ${isActive ? "text-gold" : ""}`} strokeWidth={1.7} />
                    <span className="flex-1">{label}</span>
                    {to === "/messages" && unreadMessages > 0 && (
                      <span className="tabular rounded-full bg-coral px-1.5 py-px text-[0.7rem] font-bold text-cocoa" aria-label={`${unreadMessages} unread`}>{unreadMessages > 99 ? "99+" : unreadMessages}</span>
                    )}
                    {to === "/notifications" && unread > 0 && (
                      <span className="tabular rounded-full bg-coral px-1.5 py-px text-[0.7rem] font-bold text-cocoa">{unread > 99 ? "99+" : unread}</span>
                    )}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
        </div>
        ))}
      </nav>
      <p className="px-6 py-5 text-[0.7rem] leading-relaxed text-ivory/40">Private system. Activity is recorded in the audit log.</p>
    </div>
  );
}

type SearchResults = {
  clients: { id: string; full_name: string; phone: string; email: string }[];
  bookings: { id: string; reference: string; full_name: string; service_name: string; status: string }[];
  /** Only returned to accounts that may see payments. */
  payments?: { id: string; provider_payment_id: string | null; provider_order_id: string; amount_paise: number; status: string; reference: string }[];
  appointments?: { id: string; reference: string; starts_at: string; status: string; full_name: string }[];
};

function GlobalSearch() {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<SearchResults | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) {
      setRes(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api.get<SearchResults>(`/api/admin/search${qs({ q: q.trim() })}`, ctrl.signal).then((r) => {
        setRes(r);
        setActive(0);
      }, () => {});
    }, 220);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const items = res
    ? [
        ...res.clients.map((c) => ({ group: "Clients", to: `/clients/${c.id}`, title: c.full_name, sub: c.email ? `${c.phone} · ${c.email}` : c.phone, extra: null as ReactNode })),
        ...res.bookings.map((b) => ({ group: "Bookings", to: `/bookings/${b.id}`, title: b.reference, sub: `${b.full_name} · ${b.service_name}`, extra: <BookingStatus status={b.status} /> })),
        ...(res.payments ?? []).map((p) => ({ group: "Payments", to: `/payments/${p.id}`, title: p.provider_payment_id ?? p.provider_order_id, sub: `${p.reference} · ${inr(p.amount_paise)}`, extra: null })),
        ...(res.appointments ?? []).map((a) => ({ group: "Appointments", to: `/calendar?appointment=${a.id}`, title: a.reference, sub: `${a.full_name} · ${new Date(a.starts_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`, extra: null })),
      ]
    : [];

  const go = (to: string) => {
    setOpen(false);
    setQ("");
    navigate(to);
  };

  return (
    <div className="relative w-full max-w-md">
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
      <input
        ref={input}
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!items.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % items.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a - 1 + items.length) % items.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            go(items[active]!.to);
          } else if (e.key === "Escape") setOpen(false);
        }}
        placeholder="Search clients, phone, email, VST-…, pay_…"
        aria-label="Global search"
        role="combobox"
        aria-expanded={open && items.length > 0}
        aria-controls="global-search-results"
        className="input h-10 rounded-full pl-9 pr-14"
      />
      <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-line px-1.5 text-[0.65rem] text-ink-faint sm:block">⌘K</kbd>
      {open && q.trim().length >= 2 && res && (
        <div id="global-search-results" role="listbox" className="absolute left-0 right-0 top-12 z-50 max-h-[70vh] overflow-auto rounded-xl border border-line bg-surface p-1.5 shadow-[var(--shadow-pop)]">
          {items.length === 0 ? (
            <p className="px-3 py-4 text-sm text-ink-soft">No matches for “{q.trim()}”.</p>
          ) : (
            items.map((it, i) => (
              <div key={it.to}>
                {(i === 0 || items[i - 1]!.group !== it.group) && <p className="t-label px-3 pb-1 pt-2 text-ink-faint">{it.group}</p>}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => go(it.to)}
                  onMouseEnter={() => setActive(i)}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left ${i === active ? "bg-cream" : ""}`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{it.title}</span>
                    <span className="block truncate text-xs text-ink-soft">{it.sub}</span>
                  </span>
                  {it.extra}
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { me, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  if (!me) return null;
  const initials = me.fullName.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button className="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-2.5 hover:border-terracotta" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">
        <span className="flex size-8 items-center justify-center rounded-full bg-burgundy text-xs font-bold text-ivory">{initials}</span>
        <span className="hidden text-left text-xs leading-tight md:block">
          <span className="block font-semibold">{me.fullName}</span>
          <span className="block text-ink-faint">{ROLE_LABEL[me.role] ?? me.role}</span>
        </span>
        <ChevronDown aria-hidden className="size-3.5 text-ink-faint" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-50 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-[var(--shadow-pop)]">
          <div className="px-3 py-2">
            <p className="text-sm font-semibold">{me.fullName}</p>
            <p className="truncate text-xs text-ink-soft">{me.email}</p>
          </div>
          <Link role="menuitem" to="/settings" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-cream">
            <Settings aria-hidden className="size-4" /> Account & security
          </Link>
          <button role="menuitem" onClick={() => void logout()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger-bg">
            <LogOut aria-hidden className="size-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function AppShell() {
  const [drawer, setDrawer] = useState(false);
  const loc = useLocation();
  const unread = useUnread();
  const title = TITLES.find(([re]) => re.test(loc.pathname))?.[1] ?? "Vaastava CRM";

  useEffect(() => setDrawer(false), [loc.pathname]);
  useEffect(() => {
    document.title = `${title} · Vaastava CRM`;
  }, [title]);

  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[16.5rem_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded focus:bg-burgundy focus:px-3 focus:py-2 focus:text-ivory">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-svh lg:block">
        <Sidebar unread={unread} />
      </aside>

      {/* Mobile drawer */}
      <div className={`fixed inset-0 z-[60] lg:hidden ${drawer ? "" : "pointer-events-none"}`} aria-hidden={!drawer}>
        <div className={`absolute inset-0 bg-cocoa/40 transition-opacity ${drawer ? "opacity-100" : "opacity-0"}`} onClick={() => setDrawer(false)} />
        <div className={`absolute inset-y-0 left-0 w-[17rem] max-w-[85vw] transition-transform duration-300 ease-[var(--ease-out-expo)] ${drawer ? "translate-x-0" : "-translate-x-full"}`}>
          <Sidebar unread={unread} onNavigate={() => setDrawer(false)} />
          <button className="absolute right-3 top-6 rounded-full p-2 text-ivory/70 hover:text-ivory" onClick={() => setDrawer(false)} aria-label="Close menu" tabIndex={drawer ? 0 : -1}>
            <X aria-hidden className="size-5" />
          </button>
        </div>
      </div>

      <div className="min-w-0">
        <header className="sticky top-0 z-40 border-b border-line bg-ivory/90 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
            <button className="btn btn-ghost btn-icon lg:hidden" onClick={() => setDrawer(true)} aria-label="Open menu" aria-expanded={drawer}>
              <Menu aria-hidden className="size-5" />
            </button>
            <p className="hidden min-w-[7rem] font-serif text-xl xl:block">{title}</p>
            <div className="flex flex-1 justify-center">
              <GlobalSearch />
            </div>
            <Link to="/notifications" className="btn btn-ghost btn-icon relative rounded-full" aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}>
              <Bell aria-hidden className="size-[18px]" />
              {unread > 0 && <span className="absolute right-2 top-2 size-2 rounded-full bg-coral ring-2 ring-surface" />}
            </Link>
            <ProfileMenu />
          </div>
        </header>
        <PendingScheduling />
        <main id="main" className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="animate-rise mx-auto max-w-[90rem]" key={loc.pathname}>
            <PageErrorBoundary>
              <Outlet />
            </PageErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  );
}
