import { useState } from "react";
import { Eye, EyeOff, Pencil, Plus, Trash2, X } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useApi } from "../lib/useApi";
import { inrRupees } from "../lib/format";
import { Empty, ErrorState, Field, Modal, PageHeader, Section } from "../components/ui/Kit";
import { Badge } from "../components/ui/Status";
import { useToast } from "../components/ui/Toast";

/* ═════════════════ Testimonials ═════════════════ */

type Testimonial = { id: string; customerName: string; body: string; serviceCategory: string | null; isPublished: boolean; sortOrder: number };
const blankT = { customerName: "", body: "", serviceCategory: "", isPublished: false, sortOrder: 0 };

export function TestimonialsPage() {
  const d = useApi<{ testimonials: Testimonial[] }>("/api/admin/website/testimonials");
  const [edit, setEdit] = useState<(typeof blankT & { id?: string }) | null>(null);
  const toast = useToast();
  const save = async (t: typeof blankT & { id?: string }, quiet = false) => {
    const body = { ...t, serviceCategory: t.serviceCategory || null };
    try {
      if (t.id) await api.patch(`/api/admin/website/testimonials/${t.id}`, body);
      else await api.post("/api/admin/website/testimonials", body);
      if (!quiet) toast("success", "Testimonial saved.");
      setEdit(null);
      d.reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };
  const remove = async (t: Testimonial) => {
    if (!window.confirm(`Delete the testimonial from ${t.customerName}?`)) return;
    await api.del(`/api/admin/website/testimonials/${t.id}`).then(() => (toast("success", "Deleted."), d.reload()), (e: ApiError) => toast("error", e.message));
  };
  const items = d.data?.testimonials ?? [];

  return (
    <div>
      <PageHeader
        title="Testimonials"
        subtitle="Shown on the homepage after “Your consultant”. Publish only real quotes the customer has agreed to share — the section is hidden while nothing is published."
        actions={<button className="btn btn-primary" onClick={() => setEdit({ ...blankT, sortOrder: items.length })}><Plus aria-hidden className="size-4" /> Add testimonial</button>}
      />
      {d.error ? (
        <ErrorState error={d.error} onRetry={d.reload} />
      ) : !d.data ? (
        <div className="skeleton h-48" />
      ) : items.length === 0 ? (
        <div className="card"><Empty title="No testimonials yet">Add a customer’s quote, then publish it when they have given consent.</Empty></div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {items.map((t) => (
            <li key={t.id} className="card flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{t.customerName}</p>
                  {t.serviceCategory && <p className="text-xs text-ink-faint">{t.serviceCategory}</p>}
                </div>
                <Badge tone={t.isPublished ? "success" : "neutral"}>{t.isPublished ? "Published" : "Draft"}</Badge>
              </div>
              <p className="mt-3 flex-1 whitespace-pre-line text-sm text-ink-soft">“{t.body}”</p>
              <div className="mt-4 flex flex-wrap gap-2 border-t border-line-soft pt-3">
                <button className="btn btn-ghost btn-sm" onClick={() => save({ ...t, serviceCategory: t.serviceCategory ?? "", isPublished: !t.isPublished }, true)}>
                  {t.isPublished ? <><EyeOff aria-hidden className="size-4" /> Unpublish</> : <><Eye aria-hidden className="size-4" /> Publish</>}
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => setEdit({ ...t, serviceCategory: t.serviceCategory ?? "" })}><Pencil aria-hidden className="size-4" /> Edit</button>
                <button className="btn btn-ghost btn-sm ml-auto text-danger" onClick={() => remove(t)}><Trash2 aria-hidden className="size-4" /> Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={edit?.id ? "Edit testimonial" : "New testimonial"}
        wide
        footer={<><button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" onClick={() => edit && save(edit)}>Save</button></>}
      >
        {edit && (
          <div className="grid gap-4">
            <Field label="Customer name (as they agreed to be shown)"><input className="input" maxLength={120} value={edit.customerName} onChange={(e) => setEdit({ ...edit, customerName: e.target.value })} /></Field>
            <Field label="Testimonial" hint="10–1,200 characters, in the customer’s own words."><textarea className="textarea" rows={5} maxLength={1200} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></Field>
            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <Field label="Service category (optional)"><input className="input" maxLength={80} placeholder="e.g. Home Vastu" value={edit.serviceCategory} onChange={(e) => setEdit({ ...edit, serviceCategory: e.target.value })} /></Field>
              <Field label="Order"><input className="input" type="number" min={0} max={9999} value={edit.sortOrder} onChange={(e) => setEdit({ ...edit, sortOrder: Number(e.target.value) || 0 })} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.isPublished} onChange={(e) => setEdit({ ...edit, isPublished: e.target.checked })} /> Published on the website (customer consent confirmed)</label>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ═════════════════ Informational price list ═════════════════ */

type Tier = { id: string; name: string; priceInr: number; features: string[]; isActive: boolean; sortOrder: number };
const MIN = 5000;
const blankP = { name: "", priceInr: MIN, features: [""], isActive: true, sortOrder: 0 };

/** The tier the public slider shows at a price: the highest active tier at or below it (same rule as the website). */
const tierAt = <X extends { priceInr: number }>(tiers: X[], price: number) => tiers.filter((t) => t.priceInr <= price).sort((a, b) => b.priceInr - a.priceInr)[0] ?? null;

export function PriceListPage() {
  const d = useApi<{ tiers: Tier[]; stepInr: number }>("/api/admin/website/price-list");
  const [edit, setEdit] = useState<(typeof blankP & { id?: string }) | null>(null);
  const [step, setStep] = useState<number | null>(null);
  const toast = useToast();
  const tiers = d.data?.tiers ?? [];

  const save = async (t: typeof blankP & { id?: string }) => {
    const body = { ...t, features: t.features.map((f) => f.trim()).filter(Boolean) };
    try {
      if (t.id) await api.patch(`/api/admin/website/price-list/tiers/${t.id}`, body);
      else await api.post("/api/admin/website/price-list/tiers", body);
      toast("success", "Tier saved — the public price list updates within a minute.");
      setEdit(null);
      d.reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };
  const remove = async (t: Tier) => {
    if (!window.confirm(`Delete the “${t.name}” tier?`)) return;
    await api.del(`/api/admin/website/price-list/tiers/${t.id}`).then(() => (toast("success", "Deleted."), d.reload()), (e: ApiError) => toast("error", e.message));
  };
  const saveStep = async () => {
    if (step === null) return;
    await api.patch("/api/admin/website/price-list/config", { stepInr: step }).then(() => (toast("success", "Slider step saved."), setStep(null), d.reload()), (e: ApiError) => toast("error", e.message));
  };

  return (
    <div>
      <PageHeader
        title="Price list"
        subtitle="Informational packages for the public price-list slider. They never change what a booking costs — consultation fees stay in CRM → Pricing."
        actions={<button className="btn btn-primary" onClick={() => setEdit({ ...blankP, sortOrder: tiers.length })}><Plus aria-hidden className="size-4" /> Add tier</button>}
      />
      {d.error ? (
        <ErrorState error={d.error} onRetry={d.reload} />
      ) : !d.data ? (
        <div className="skeleton h-48" />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_26rem]">
          <Section title="Tiers" actions={<span className="text-xs text-ink-faint">Slider: ₹5,000 → highest active tier</span>}>
            {tiers.length === 0 ? (
              <Empty title="No tiers yet">The public slider is hidden until at least one active tier exists.</Empty>
            ) : (
              <ul className="divide-y divide-line-soft">
                {tiers.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-start gap-3 px-5 py-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{t.name} <span className="tabular ml-1 font-normal text-ink-soft">{inrRupees(t.priceInr)}</span></p>
                      <ul className="mt-1 list-disc pl-5 text-sm text-ink-soft">{t.features.map((f) => <li key={f}>{f}</li>)}</ul>
                    </div>
                    <Badge tone={t.isActive ? "success" : "neutral"}>{t.isActive ? "Active" : "Inactive"}</Badge>
                    <button className="btn btn-ghost btn-sm" onClick={() => setEdit({ ...t, features: t.features.length ? t.features : [""] })}><Pencil aria-hidden className="size-4" /> Edit</button>
                    <button className="btn btn-ghost btn-sm text-danger" onClick={() => remove(t)} aria-label={`Delete ${t.name}`}><Trash2 aria-hidden className="size-4" /></button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-end gap-3 border-t border-line-soft px-5 py-4">
              <Field label="Slider step (₹)" hint="How far one notch of the slider moves.">
                <input className="input w-36" type="number" min={100} max={100000} step={100} value={step ?? d.data.stepInr} onChange={(e) => setStep(Number(e.target.value))} />
              </Field>
              {step !== null && step !== d.data.stepInr && <button className="btn btn-primary btn-sm mb-0.5" onClick={saveStep}>Save step</button>}
            </div>
          </Section>
          <Preview tiers={tiers.filter((t) => t.isActive)} step={step ?? d.data.stepInr} />
        </div>
      )}

      <Modal
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={edit?.id ? "Edit tier" : "New tier"}
        wide
        footer={<><button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" onClick={() => edit && save(edit)}>Save</button></>}
      >
        {edit && (
          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-[1fr_10rem_6rem]">
              <Field label="Name"><input className="input" maxLength={80} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
              <Field label="Price (₹)" hint="From ₹5,000"><input className="input" type="number" min={MIN} step={100} value={edit.priceInr} onChange={(e) => setEdit({ ...edit, priceInr: Number(e.target.value) || 0 })} /></Field>
              <Field label="Order"><input className="input" type="number" min={0} value={edit.sortOrder} onChange={(e) => setEdit({ ...edit, sortOrder: Number(e.target.value) || 0 })} /></Field>
            </div>
            <fieldset>
              <legend className="field-label">Included benefits</legend>
              <div className="grid gap-2">
                {edit.features.map((f, i) => (
                  <div key={i} className="flex gap-2">
                    <input className="input" maxLength={200} value={f} aria-label={`Benefit ${i + 1}`} onChange={(e) => setEdit({ ...edit, features: edit.features.map((x, j) => (j === i ? e.target.value : x)) })} />
                    <button className="btn btn-ghost btn-icon" aria-label={`Remove benefit ${i + 1}`} onClick={() => setEdit({ ...edit, features: edit.features.filter((_, j) => j !== i) })}><X aria-hidden className="size-4" /></button>
                  </div>
                ))}
                {edit.features.length < 30 && <button className="btn btn-ghost btn-sm w-fit" onClick={() => setEdit({ ...edit, features: [...edit.features, ""] })}><Plus aria-hidden className="size-4" /> Add benefit</button>}
              </div>
            </fieldset>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} /> Active (shown on the website)</label>
          </div>
        )}
      </Modal>
    </div>
  );
}

/** A faithful preview of the public slider, using only active tiers. */
function Preview({ tiers, step }: { tiers: Tier[]; step: number }) {
  const max = Math.max(MIN, ...tiers.map((t) => t.priceInr));
  const [value, setValue] = useState(MIN);
  const v = Math.min(value, max);
  const tier = tierAt(tiers, v);
  return (
    <Section title="Public preview">
      {tiers.length === 0 ? (
        <Empty title="Nothing to preview">Activate a tier to see the slider.</Empty>
      ) : (
        <div className="p-5">
          <p className="tabular font-serif text-4xl text-teal-ink">{inrRupees(v)}</p>
          <input type="range" className="range mt-4 w-full" min={MIN} max={max} step={step} value={v} onChange={(e) => setValue(Number(e.target.value))} aria-label="Preview price" />
          <div className="tabular mt-1 flex justify-between text-xs text-ink-faint"><span>{inrRupees(MIN)}</span><span>{inrRupees(max)}</span></div>
          {tier ? (
            <div className="mt-5 rounded-xl border border-line bg-cream p-4">
              <p className="font-semibold">{tier.name}</p>
              <ul className="mt-2 list-disc pl-5 text-sm text-ink-soft">{tier.features.map((f) => <li key={f}>{f}</li>)}</ul>
            </div>
          ) : (
            <p className="mt-5 text-sm text-ink-soft">Packages start at {inrRupees(Math.min(...tiers.map((t) => t.priceInr)))}.</p>
          )}
        </div>
      )}
    </Section>
  );
}
