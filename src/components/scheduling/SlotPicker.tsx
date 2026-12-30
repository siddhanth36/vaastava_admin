import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { api, qs } from "../../lib/api";

/**
 * Date + free-slot picker. Slots come from the server (working hours, breaks, blocks and existing
 * appointments already applied); the server re-checks everything when the appointment is saved.
 */
export function SlotPicker({
  consultantId,
  durationMinutes,
  date,
  time,
  onDate,
  onTime,
  excludeAppointmentId,
}: {
  consultantId: string;
  durationMinutes: number;
  date: string;
  time: string;
  onDate: (d: string) => void;
  onTime: (t: string) => void;
  excludeAppointmentId?: string;
}) {
  const [state, setState] = useState<{ loading: boolean; slots: string[]; windows: { start: string; end: string }[]; configured: boolean; error?: string }>({
    loading: false,
    slots: [],
    windows: [],
    configured: true,
  });

  useEffect(() => {
    if (!date || !consultantId) return;
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: undefined }));
    api
      .get<{ slots: string[]; windows: { start: string; end: string }[]; configured: boolean }>(
        `/api/admin/availability/slots${qs({ date, consultantId, durationMinutes, excludeAppointmentId })}`,
        ctrl.signal,
      )
      .then(
        (r) => setState({ loading: false, ...r }),
        (e) => (e as Error).name !== "AbortError" && setState({ loading: false, slots: [], windows: [], configured: true, error: (e as Error).message }),
      );
    return () => ctrl.abort();
  }, [date, consultantId, durationMinutes, excludeAppointmentId]);

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="field-label">Date (IST)</span>
        <input type="date" className="input" value={date} onChange={(e) => (onDate(e.target.value), onTime(""))} />
      </label>
      {date && (
        <div>
          <p className="field-label">
            Available start times{state.windows.length > 0 && <span className="font-normal text-ink-faint"> · working hours {state.windows.map((w) => `${w.start}–${w.end}`).join(", ")}</span>}
          </p>
          {state.loading ? (
            <p className="flex items-center gap-2 text-sm text-ink-soft">
              <Loader2 aria-hidden className="size-4 animate-spin" /> Checking availability…
            </p>
          ) : state.error ? (
            <p className="text-sm text-danger">{state.error}</p>
          ) : !state.configured ? (
            <p className="rounded-lg bg-butter px-3 py-2 text-sm">Working hours are not set up yet. Add them under Availability.</p>
          ) : state.slots.length === 0 ? (
            <p className="rounded-lg bg-cream px-3 py-2 text-sm text-ink-soft">No free {durationMinutes}-minute slots on this day for this consultant.</p>
          ) : (
            <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto" role="radiogroup" aria-label="Start time">
              {state.slots.map((s) => (
                <button key={s} type="button" role="radio" aria-checked={time === s} className="chip tabular" aria-pressed={time === s} onClick={() => onTime(s)}>
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
