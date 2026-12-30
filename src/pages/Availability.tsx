import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useApi } from "../lib/useApi";
import { useAuth } from "../auth/AuthContext";
import { dateTime } from "../lib/format";
import { Empty, ErrorState, Field, Modal, PageHeader, Section } from "../components/ui/Kit";
import { Badge } from "../components/ui/Status";
import { useToast } from "../components/ui/Toast";
import { istIso, type Availability } from "../components/scheduling/shared";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
type Win = { weekday: number; start: string; end: string };
/** "14:30" → "2:30 PM" (IST wall-clock, as stored). */
const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h! + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h! < 12 ? "AM" : "PM"}`;
};

export default function AvailabilityPage() {
  const a = useApi<Availability>("/api/admin/availability");
  const toast = useToast();
  const [scope, setScope] = useState<string>("business");
  // View-only for accounts without availability.manage (the server refuses changes regardless).
  const { can } = useAuth();
  const manage = can("availability.manage");
  const [windows, setWindows] = useState<Win[]>([]);
  const [dirty, setDirty] = useState(false);
  const [slot, setSlot] = useState(30);
  const [dur, setDur] = useState(60);
  const [block, setBlock] = useState(false);
  const [newConsultant, setNewConsultant] = useState(false);

  useEffect(() => {
    if (!a.data) return;
    const id = scope === "business" ? null : scope;
    setWindows(a.data.rules.filter((r) => r.consultant_id === id).map((r) => ({ weekday: r.weekday, start: r.start_time, end: r.end_time })));
    setSlot(a.data.slotMinutes);
    setDur(a.data.defaultDurationMinutes);
    setDirty(false);
  }, [a.data, scope]);

  if (a.error) return <div className="card"><ErrorState error={a.error} onRetry={a.reload} /></div>;
  if (!a.data) return <div className="skeleton h-96" />;
  const d = a.data;
  const usesDefault = scope !== "business" && !d.rules.some((r) => r.consultant_id === scope);

  const save = async () => {
    try {
      await api.post("/api/admin/availability", { consultantId: scope === "business" ? null : scope, windows, slotMinutes: slot, defaultDurationMinutes: dur });
      toast("success", "Working hours saved.");
      a.reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };
  const edit = (fn: (w: Win[]) => Win[]) => (setWindows(fn), setDirty(true));

  return (
    <div>
      <PageHeader
        title="Availability"
        subtitle={`Working hours, breaks, holidays and consultants. Times are Indian Standard Time. Scheduling is refused outside these hours.${manage ? "" : " View only — an administrator changes these."}`}
      />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Section
          title="Weekly working hours"
          actions={
            <select className="select h-9 w-auto max-w-full py-0" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Whose hours">
              <option value="business">Business default</option>
              {d.consultants.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
            </select>
          }
        >
          <fieldset disabled={!manage} className="m-0 min-w-0 space-y-1 border-0 p-5">
            {usesDefault && <p className="mb-3 rounded-lg bg-cream px-3 py-2 text-sm">This consultant follows the business default. Adding hours here gives them their own schedule.</p>}
            {ORDER.map((wd) => {
              const day = windows.map((w, i) => ({ ...w, i })).filter((w) => w.weekday === wd).sort((x, y) => x.start.localeCompare(y.start));
              return (
                <div key={wd} className="grid grid-cols-[6.5rem_1fr] items-start gap-3 border-b border-line-soft py-2.5 last:border-0">
                  <p className="pt-1.5 text-sm font-semibold">{DAYS[wd]}</p>
                  <div className="space-y-1.5">
                    {day.length === 0 && <p className="pt-1.5 text-sm text-ink-faint">Closed</p>}
                    {!manage && day.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5 pt-1" aria-label={`${DAYS[wd]} hours`}>
                        {day.map((w) => <li key={w.i} className="rounded-lg bg-cream px-2.5 py-1 text-sm tabular-nums">{clock(w.start)} – {clock(w.end)}</li>)}
                      </ul>
                    )}
                    {manage && day.map((w) => (
                      <div key={w.i} className="flex flex-wrap items-center gap-2">
                        <input type="time" className="input h-9 w-[7.5rem] py-0" value={w.start} aria-label={`${DAYS[wd]} start`} onChange={(e) => edit((ws) => ws.map((x, j) => (j === w.i ? { ...x, start: e.target.value } : x)))} />
                        <span className="text-ink-faint">to</span>
                        <input type="time" className="input h-9 w-[7.5rem] py-0" value={w.end} aria-label={`${DAYS[wd]} end`} onChange={(e) => edit((ws) => ws.map((x, j) => (j === w.i ? { ...x, end: e.target.value } : x)))} />
                        <button className="btn btn-ghost btn-icon btn-sm" aria-label="Remove window" onClick={() => edit((ws) => ws.filter((_, j) => j !== w.i))}><Trash2 aria-hidden className="size-3.5" /></button>
                      </div>
                    ))}
                    {manage && <button className="text-xs font-semibold text-terracotta-ink hover:underline" onClick={() => edit((ws) => [...ws, { weekday: wd, start: day.at(-1)?.end && day.at(-1)!.end < "17:00" ? "14:00" : "10:00", end: day.at(-1)?.end && day.at(-1)!.end < "17:00" ? "18:00" : "13:00" }])}>
                      + Add {day.length ? "another window (time between windows is a break)" : "hours"}
                    </button>}
                  </div>
                </div>
              );
            })}
            {!manage ? (
              <dl className="grid gap-3 pt-4 text-sm sm:grid-cols-2">
                <div><dt className="field-label">Booking slot interval</dt><dd>Every {slot} min</dd></div>
                <div><dt className="field-label">Default appointment length</dt><dd>{dur} min</dd></div>
              </dl>
            ) : (
            <div className="grid gap-3 pt-4 sm:grid-cols-2">
              <Field label="Booking slot interval" hint="Start times offered in the slot picker.">
                <select className="select" value={slot} onChange={(e) => (setSlot(Number(e.target.value)), setDirty(true))}>{[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>Every {m} min</option>)}</select>
              </Field>
              <Field label="Default appointment length">
                <select className="select" value={dur} onChange={(e) => (setDur(Number(e.target.value)), setDirty(true))}>{[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}</select>
              </Field>
            </div>
            )}
            {manage && <div className="flex justify-end pt-3"><button className="btn btn-primary" disabled={!dirty} onClick={save}>Save working hours</button></div>}
          </fieldset>
        </Section>

        <div className="min-w-0 space-y-6">
          <Section title="Holidays & blocked time" actions={manage && <button className="btn btn-ghost btn-sm" onClick={() => setBlock(true)}><Plus aria-hidden className="size-3.5" /> Block time</button>}>
            {d.blocks.length === 0 ? <Empty title="Nothing blocked" /> : (
              <ul className="divide-y divide-line-soft">
                {d.blocks.map((b) => (
                  <li key={b.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <Badge tone={b.kind === "HOLIDAY" ? "accent" : "neutral"}>{b.kind.charAt(0) + b.kind.slice(1).toLowerCase()}</Badge>
                    <span className="min-w-0 flex-1"><span className="block">{dateTime(b.starts_at)} → {dateTime(b.ends_at)}</span><span className="text-xs text-ink-soft">{b.reason ?? ""}{b.consultant_name ? ` · ${b.consultant_name}` : " · everyone"}</span></span>
                    {manage && <button className="btn btn-ghost btn-icon btn-sm" aria-label="Remove" onClick={() => api.del(`/api/admin/availability/blocks/${b.id}`).then(() => (toast("success", "Unblocked."), a.reload()), (e) => toast("error", e.message))}><Trash2 aria-hidden className="size-3.5" /></button>}
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Consultants" actions={manage && <button className="btn btn-ghost btn-sm" onClick={() => setNewConsultant(true)}><Plus aria-hidden className="size-3.5" /> Add</button>}>
            <ul className="divide-y divide-line-soft">
              {d.consultants.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span className={c.is_active ? "font-semibold" : "text-ink-faint line-through"}>{c.full_name}</span>
                  {manage && <button className="btn btn-ghost btn-sm" onClick={() => api.patch(`/api/admin/consultants/${c.id}`, { isActive: !c.is_active }).then(() => a.reload(), (e) => toast("error", e.message))}>{c.is_active ? "Deactivate" : "Activate"}</button>}
                </li>
              ))}
            </ul>
            <p className="px-5 pb-4 text-xs text-ink-faint">Consultants are calendar resources used for scheduling.</p>
          </Section>
          <Section title="Appointment length per service">
            <ul className="max-h-80 divide-y divide-line-soft overflow-y-auto">
              {d.services.filter((s) => s.is_active).map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                  <span className="min-w-0"><span className="block truncate">{s.name}</span><span className="text-xs text-ink-faint">{s.category_name}</span></span>
                  {!manage ? <span className="shrink-0 text-sm tabular-nums text-ink-soft">{s.duration_minutes} min</span> : <select className="select h-8 w-auto py-0 text-xs" defaultValue={s.duration_minutes} aria-label={`Duration for ${s.name}`} onChange={(e) => api.patch(`/api/admin/availability/services/${s.id}/duration`, { durationMinutes: Number(e.target.value) }).then(() => toast("success", "Duration saved."), (er) => toast("error", er.message))}>
                    {[30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m} min</option>)}
                  </select>}
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
      {block && <BlockDialog consultants={d.consultants} onClose={() => setBlock(false)} onSaved={(warn) => (setBlock(false), a.reload(), toast("success", warn ? `Blocked. Existing appointments in this time: ${warn} — reschedule them if needed.` : "Time blocked."))} />}
      {newConsultant && <NewConsultant onClose={() => setNewConsultant(false)} onSaved={() => (setNewConsultant(false), a.reload())} />}
    </div>
  );
}

function BlockDialog({ consultants, onClose, onSaved }: { consultants: Availability["consultants"]; onClose: () => void; onSaved: (warn: string) => void }) {
  const [f, setF] = useState({ kind: "HOLIDAY", consultantId: "", from: "", to: "", fromTime: "00:00", toTime: "23:59", reason: "" });
  const [err, setErr] = useState<string | null>(null);
  const allDay = f.kind === "HOLIDAY" || f.kind === "LEAVE";
  const save = async () => {
    try {
      const startsAt = istIso(f.from, allDay ? "00:00" : f.fromTime);
      const endDate = f.to || f.from;
      const endsAt = allDay ? new Date(new Date(istIso(endDate, "00:00")).getTime() + 86400_000).toISOString() : istIso(endDate, f.toTime);
      const r = await api.post<{ overlappingAppointments: string[] }>("/api/admin/availability/blocks", { kind: f.kind, consultantId: f.consultantId || null, startsAt, endsAt, reason: f.reason || null });
      onSaved(r.overlappingAppointments.join(", "));
    } catch (e) {
      setErr((e as ApiError).message);
    }
  };
  return (
    <Modal open onClose={onClose} title="Block time" footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!f.from} onClick={save}>Block</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Type"><select className="select" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="HOLIDAY">Holiday (all day)</option><option value="LEAVE">Leave (all day)</option><option value="BLOCKED">Blocked time</option><option value="BREAK">One-off break</option></select></Field>
        <Field label="Who"><select className="select" value={f.consultantId} onChange={(e) => setF({ ...f, consultantId: e.target.value })}><option value="">Everyone</option>{consultants.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select></Field>
        <Field label={allDay ? "From date" : "Date"}><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
        {allDay ? <Field label="To date (inclusive)"><input type="date" className="input" value={f.to} min={f.from} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field> : (
          <div className="grid grid-cols-2 gap-2">
            <Field label="From"><input type="time" className="input" value={f.fromTime} onChange={(e) => setF({ ...f, fromTime: e.target.value })} /></Field>
            <Field label="To"><input type="time" className="input" value={f.toTime} onChange={(e) => setF({ ...f, toTime: e.target.value })} /></Field>
          </div>
        )}
        <div className="sm:col-span-2"><Field label="Reason (shown on the calendar)"><input className="input" value={f.reason} maxLength={200} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field></div>
      </div>
      {err && <p role="alert" className="mt-3 text-sm text-danger">{err}</p>}
    </Modal>
  );
}

function NewConsultant({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal open onClose={onClose} title="Add consultant" footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={name.trim().length < 2} onClick={() => api.post("/api/admin/consultants", { fullName: name }).then(onSaved, (e) => setErr(e.message))}>Add</button></>}>
      <Field label="Full name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      {err && <p role="alert" className="mt-3 text-sm text-danger">{err}</p>}
    </Modal>
  );
}
