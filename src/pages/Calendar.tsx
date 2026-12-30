import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import FullCalendar from "@fullcalendar/react";
import type { EventContentArg, EventInput, EventSourceFuncArg } from "@fullcalendar/core";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import listPlugin from "@fullcalendar/list";
import interactionPlugin from "@fullcalendar/interaction";
import luxonPlugin from "@fullcalendar/luxon3";
import { CalendarPlus, ChevronLeft, ChevronRight, Clock, Repeat, Search, Settings2, UserRoundCheck } from "lucide-react";
import { api, qs } from "../lib/api";
import { useApi } from "../lib/useApi";
import { useAuth } from "../auth/AuthContext";
import { inr, date as fmtDate } from "../lib/format";
import { PageHeader } from "../components/ui/Kit";
import { useToast } from "../components/ui/Toast";
import { AppointmentDialog } from "../components/scheduling/AppointmentDialog";
import { AppointmentDrawer } from "../components/scheduling/AppointmentDrawer";
import { APPT_STATUS, type Appointment, type Availability } from "../components/scheduling/shared";
import "./calendar.css";

type Feed = {
  appointments: Appointment[];
  blocks: { id: string; kind: string; starts_at: string; ends_at: string; reason: string | null; consultant_name: string | null }[];
  businessHours: { weekday: number; start: string; end: string }[];
  pendingFollowUps: { id: string; due_at: string; follow_up_type: string; status: string; client_name: string; client_id: string }[];
};
type Queue = { items: { id: string; reference: string; full_name: string; service_name: string; category_name: string; quoted_amount_paise: number; paid_at: string | null; created_at: string }[]; total: number };

const VIEWS = [
  { key: "timeGridDay", label: "Day" },
  { key: "timeGridWeek", label: "Week" },
  { key: "dayGridMonth", label: "Month" },
  { key: "listWeek", label: "Agenda" },
] as const;

/** Visual class per appointment state. Each event also shows its state in text (never colour alone). */
function variant(a: Appointment) {
  if (a.kind === "FOLLOW_UP") return "followup";
  if (a.status === "CONFIRMED" && a.reschedule_count > 0) return "rescheduled";
  return a.status.toLowerCase();
}
const VARIANT_LABEL: Record<string, string> = {
  confirmed: "Confirmed",
  pending: "Tentative",
  completed: "Completed",
  cancelled: "Cancelled",
  rescheduled: "Rescheduled",
  followup: "Follow-up",
};

export default function CalendarPage() {
  const { can } = useAuth();
  const money = can("payments.view");
  const cal = useRef<FullCalendar>(null);
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const isMobile = typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  const [view, setView] = useState<string>(isMobile ? "listWeek" : "timeGridWeek");
  const [title, setTitle] = useState("");
  const [filters, setFilters] = useState({ q: "", status: "", category: "", consultantId: "", kind: "" });
  const [qInput, setQInput] = useState("");
  const [hours, setHours] = useState<Feed["businessHours"]>([]);
  const [create, setCreate] = useState<null | { date?: string; time?: string; booking?: Queue["items"][number] | null }>(null);
  const openId = params.get("appointment");

  const avail = useApi<Availability>("/api/admin/availability");
  const services = useApi<{ categories: { slug: string; name: string }[] }>("/api/admin/services");
  const queue = useApi<Queue>(`/api/admin/bookings${qs({ status: "AWAITING_ADMIN_SCHEDULING", pageSize: 50 })}`);

  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => ({ ...f, q: qInput.trim() })), 300);
    return () => clearTimeout(t);
  }, [qInput]);
  useEffect(() => {
    cal.current?.getApi().refetchEvents();
  }, [filters]);

  const fetchEvents = useCallback(
    (info: EventSourceFuncArg, success: (e: EventInput[]) => void, failure: (e: Error) => void) => {
      api
        .get<Feed>(`/api/admin/calendar${qs({ start: info.startStr, end: info.endStr, ...filters })}`)
        .then((d) => {
          setHours(d.businessHours);
          const events: EventInput[] = [
            ...d.appointments.map((a) => ({
              id: a.id,
              start: a.starts_at,
              end: a.ends_at,
              title: a.client_name,
              classNames: [`ev-${variant(a)}`],
              extendedProps: { a },
            })),
            ...d.blocks.map((b) => ({
              id: `block-${b.id}`,
              start: b.starts_at,
              end: b.ends_at,
              display: "background",
              classNames: [b.kind === "HOLIDAY" ? "bg-holiday" : "bg-blocked"],
              title: `${b.kind === "HOLIDAY" ? "Holiday" : "Blocked"}${b.reason ? ` · ${b.reason}` : ""}${b.consultant_name ? ` (${b.consultant_name})` : ""}`,
            })),
            ...d.pendingFollowUps.map((f) => ({
              id: `fu-${f.id}`,
              start: f.due_at.slice(0, 10),
              allDay: true,
              title: `Follow-up · ${f.client_name}`,
              classNames: ["ev-followup", "ev-task"],
              url: `/follow-ups?open=${f.id}`,
            })),
          ];
          success(events);
        }, failure);
    },
    [filters],
  );

  const businessHours = useMemo(() => hours.map((h) => ({ daysOfWeek: [h.weekday], startTime: h.start, endTime: h.end })), [hours]);
  const changeView = (v: string) => {
    setView(v);
    cal.current?.getApi().changeView(v);
  };
  const refresh = () => {
    cal.current?.getApi().refetchEvents();
    queue.reload();
  };

  const renderEvent = (arg: EventContentArg) => {
    const a = arg.event.extendedProps.a as Appointment | undefined;
    if (!a) return arg.event.display === "background" ? <span className="fc-bg-label">{arg.event.title}</span> : <span className="ev-inner"><span className="ev-title">{arg.event.title}</span></span>;
    const v = variant(a);
    const Icon = v === "rescheduled" ? Repeat : v === "followup" ? UserRoundCheck : v === "pending" ? Clock : null;
    return (
      <span className="ev-inner">
        <span className="ev-title">
          {Icon && <Icon aria-hidden className="mr-1 inline size-3 align-[-1px]" />}
          {a.client_name}
        </span>
        <span className="ev-meta">
          {arg.timeText} · {a.kind === "FOLLOW_UP" ? "Follow-up" : (a.service_name ?? "")}
        </span>
        <span className="ev-meta">
          {VARIANT_LABEL[v]} · {a.booking_reference ?? a.reference}
          {!filters.consultantId && (avail.data?.consultants.length ?? 0) > 1 ? ` · ${a.consultant_name}` : ""}
        </span>
      </span>
    );
  };

  const activeConsultants = (avail.data?.consultants ?? []).filter((c) => c.is_active);
  const noHours = avail.data && avail.data.rules.length === 0;

  return (
    <div>
      <PageHeader
        title="Appointments"
        subtitle="All times are Indian Standard Time. Drag across empty time to book; click an appointment for details."
        actions={
          <>
            <Link to="/availability" className="btn btn-ghost"><Settings2 aria-hidden className="size-4" /> Availability</Link>
            <button className="btn btn-primary" onClick={() => setCreate({})}><CalendarPlus aria-hidden className="size-4" /> New appointment</button>
          </>
        }
      />
      {noHours && (
        <p className="mb-4 rounded-xl border border-saffron/50 bg-butter px-4 py-3 text-sm">
          Working hours are not set up, so nothing can be scheduled yet. <Link to="/availability" className="font-semibold underline">Set working hours</Link>.
        </p>
      )}

      <div className="grid gap-6 2xl:grid-cols-[1fr_20rem]">
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-line-soft p-3 sm:p-4">
            <div className="flex items-center gap-1">
              <button className="btn btn-ghost btn-icon btn-sm" aria-label="Previous" onClick={() => cal.current?.getApi().prev()}><ChevronLeft aria-hidden className="size-4" /></button>
              <button className="btn btn-ghost btn-sm" onClick={() => cal.current?.getApi().today()}>Today</button>
              <button className="btn btn-ghost btn-icon btn-sm" aria-label="Next" onClick={() => cal.current?.getApi().next()}><ChevronRight aria-hidden className="size-4" /></button>
            </div>
            <h2 className="min-w-[10rem] flex-1 font-serif text-2xl" aria-live="polite">{title}</h2>
            <div className="flex gap-1" role="tablist" aria-label="Calendar view">
              {VIEWS.map((v) => (
                <button key={v.key} role="tab" aria-selected={view === v.key} className="chip" aria-pressed={view === v.key} onClick={() => changeView(v.key)}>{v.label}</button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-3 py-2.5 sm:px-4">
            <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
              <input type="search" className="input h-9 pl-9" placeholder="Search client, phone, reference" value={qInput} onChange={(e) => setQInput(e.target.value)} aria-label="Search appointments" />
            </div>
            <select className="select h-9 w-auto py-0" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} aria-label="Status">
              <option value="">Active (not cancelled)</option>
              {Object.entries(APPT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <select className="select h-9 w-auto py-0" value={filters.kind} onChange={(e) => setFilters({ ...filters, kind: e.target.value })} aria-label="Type">
              <option value="">Consultations & follow-ups</option>
              <option value="CONSULTATION">Consultations</option>
              <option value="FOLLOW_UP">Follow-ups</option>
            </select>
            <select className="select h-9 w-auto py-0" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} aria-label="Category">
              <option value="">All categories</option>
              {(services.data?.categories ?? []).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
            {activeConsultants.length > 1 && (
              <select className="select h-9 w-auto py-0" value={filters.consultantId} onChange={(e) => setFilters({ ...filters, consultantId: e.target.value })} aria-label="Consultant">
                <option value="">All consultants</option>
                {activeConsultants.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
              </select>
            )}
          </div>
          <div className="vaastava-cal p-2 sm:p-3">
            <FullCalendar
              ref={cal}
              plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin, luxonPlugin]}
              timeZone="Asia/Kolkata"
              initialView={view}
              headerToolbar={false}
              height={isMobile ? "auto" : 720}
              firstDay={1}
              slotMinTime="07:00:00"
              slotMaxTime="21:00:00"
              slotDuration="00:30:00"
              scrollTime="09:00:00"
              nowIndicator
              allDayText="Tasks"
              businessHours={businessHours}
              selectable
              selectMirror
              selectLongPressDelay={300}
              dayMaxEvents={3}
              events={fetchEvents}
              eventContent={renderEvent}
              datesSet={(d) => setTitle(d.view.title)}
              select={(info) => {
                info.view.calendar.unselect();
                if (info.allDay) return setCreate({ date: info.startStr.slice(0, 10) });
                setCreate({ date: info.startStr.slice(0, 10), time: info.startStr.slice(11, 16) });
              }}
              dateClick={(info) => {
                if (info.view.type === "dayGridMonth") {
                  cal.current?.getApi().changeView("timeGridDay", info.dateStr);
                  setView("timeGridDay");
                }
              }}
              eventClick={(info) => {
                const a = info.event.extendedProps.a as Appointment | undefined;
                if (a) {
                  info.jsEvent.preventDefault();
                  setParams((p) => (p.set("appointment", a.id), p), { replace: true });
                }
              }}
              noEventsContent="No appointments in this period"
            />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-line-soft px-4 py-3 text-xs text-ink-soft" aria-label="Legend">
            {Object.entries(VARIANT_LABEL).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1.5"><span aria-hidden className={`legend-swatch ev-${k}`} />{v}</span>
            ))}
            <span className="flex items-center gap-1.5"><span aria-hidden className="legend-swatch bg-holiday" />Holiday / blocked</span>
          </div>
        </section>

        <aside className="min-w-0 space-y-6">
          <section className="card">
            <div className="card-head">
              <h2 className="card-title">Awaiting scheduling</h2>
              <span className="tabular rounded-full bg-peach px-2 py-0.5 text-xs font-bold text-terracotta-ink">{queue.data?.total ?? "…"}</span>
            </div>
            {queue.data && queue.data.items.length === 0 ? (
              <p className="px-5 py-6 text-sm text-ink-faint">Every paid booking is scheduled.</p>
            ) : (
              <ul className="max-h-[32rem] divide-y divide-line-soft overflow-y-auto">
                {(queue.data?.items ?? []).map((b) => (
                  <li key={b.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link to={`/bookings/${b.id}`} className="block truncate text-sm font-semibold hover:underline">{b.full_name}</Link>
                        <p className="truncate text-xs text-ink-soft">{b.service_name}</p>
                        <p className="text-xs text-ink-faint"><span className="font-mono">{b.reference}</span> · paid {fmtDate(b.paid_at ?? b.created_at)}{money ? ` · ${inr(b.quoted_amount_paise)}` : ""}</p>
                      </div>
                      <button className="btn btn-primary btn-sm shrink-0" onClick={() => setCreate({ booking: b })}>Schedule</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {create && (
        <AppointmentDialog
          open
          booking={create.booking ? { ...create.booking } : null}
          initialDate={create.date}
          initialTime={create.time}
          onClose={() => setCreate(null)}
          onSaved={(m) => {
            setCreate(null);
            toast("success", m);
            refresh();
          }}
        />
      )}
      {openId && (
        <AppointmentDrawer
          id={openId}
          toast={toast}
          onChanged={refresh}
          onClose={() => setParams((p) => (p.delete("appointment"), p), { replace: true })}
        />
      )}
    </div>
  );
}
