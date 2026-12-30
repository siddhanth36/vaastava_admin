import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useApi } from "../lib/useApi";
import { inrRupees } from "../lib/format";
import { Badge } from "../components/ui/Status";
import { Empty, ErrorState, Field, Modal, PageHeader } from "../components/ui/Kit";
import { useToast } from "../components/ui/Toast";

type FieldType = "text" | "textarea" | "date" | "select" | "number";
type FormField = { key: string; label: string; type: FieldType; required: boolean; help?: string; options?: string[]; maxLength?: number; past?: boolean };
type Catalogue = "vastu" | "general";
type Service = {
  id: string; category_id: string; code: string; name: string; description: string | null; floor_plan: "required" | "optional" | "hidden";
  is_active: boolean; sort_order: number; price_inr: string | null; booking_count: number;
  pricing_type: "FIXED" | "ON_REQUEST"; duration_minutes: number; form_fields: FormField[]; document_label: string | null; document_hint: string | null;
};
type Category = { id: string; slug: string; name: string; description: string | null; unavailable_message: string | null; is_active: boolean; sort_order: number; booking_count: number; catalogue: Catalogue; services: Service[] };

const FLOOR: Record<Service["floor_plan"], string> = { required: "Floor plan required", optional: "Floor plan optional", hidden: "No floor plan" };
const DOC: Record<Service["floor_plan"], string> = { required: "Document required", optional: "Document optional", hidden: "No upload" };
const GROUPS: { key: Catalogue; title: string; hint: string; path: (slug: string) => string }[] = [
  { key: "vastu", title: "Vastu consultations", hint: "Tabs on the website's /book page.", path: (slug) => `/book/${slug}` },
  { key: "general", title: "General consultations", hint: "Sections on the website's General Consultation page.", path: () => "/general-consultation" },
];

export default function ServicesPage() {
  const s = useApi<{ categories: Category[] }>("/api/admin/services");
  const toast = useToast();
  const [svcModal, setSvcModal] = useState<{ category: Category; service?: Service } | null>(null);
  const [catModal, setCatModal] = useState<{ category?: Category; catalogue: Catalogue } | null>(null);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast("success", ok);
      s.reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };

  const move = (c: Category, i: number, dir: -1 | 1) => {
    const ids = c.services.map((x) => x.id);
    const j = i + dir;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    return run(() => api.post("/api/admin/services/reorder", { categoryId: c.id, serviceIds: ids }), "Order saved.");
  };
  const moveCategory = (cats: Category[], i: number, dir: -1 | 1) => {
    const ids = cats.map((x) => x.id);
    const j = i + dir;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    return run(() => api.post("/api/admin/services/categories/reorder", { catalogue: cats[0]!.catalogue, categoryIds: ids }), "Category order saved.");
  };

  return (
    <div>
      <PageHeader
        title="Services"
        subtitle="Consultation categories and options shown on the website. Changes are live immediately and audited; existing bookings keep their own details."
      />
      {s.error && <div className="card"><ErrorState error={s.error} onRetry={s.reload} /></div>}
      {!s.data && !s.error && <div className="space-y-4">{[0, 1].map((i) => <div key={i} className="skeleton h-56" />)}</div>}
      {s.data &&
        GROUPS.map((g) => {
          const cats = s.data!.categories.filter((c) => (c.catalogue ?? "vastu") === g.key);
          return (
            <div key={g.key} className="mb-10">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-serif text-3xl">{g.title}</h2>
                  <p className="text-xs text-ink-soft">{g.hint}</p>
                </div>
                <button className="btn btn-primary" onClick={() => setCatModal({ catalogue: g.key })}>
                  <Plus aria-hidden className="size-4" /> New category
                </button>
              </div>
              <div className="space-y-6">
                {cats.length === 0 && <div className="card"><Empty title="No categories yet" /></div>}
                {cats.map((c, ci) => (
                  <section key={c.id} className={`card ${c.is_active ? "" : "opacity-75"}`}>
                    <div className="card-head flex-wrap">
                      <div className="flex min-w-0 items-start gap-2">
                        <span className="flex flex-col pt-1">
                          <button className="rounded p-0.5 text-ink-faint hover:text-ink disabled:opacity-25" disabled={ci === 0} onClick={() => moveCategory(cats, ci, -1)} aria-label={`Move ${c.name} up`}>
                            <ArrowUp aria-hidden className="size-3.5" />
                          </button>
                          <button className="rounded p-0.5 text-ink-faint hover:text-ink disabled:opacity-25" disabled={ci === cats.length - 1} onClick={() => moveCategory(cats, ci, 1)} aria-label={`Move ${c.name} down`}>
                            <ArrowDown aria-hidden className="size-3.5" />
                          </button>
                        </span>
                        <div className="min-w-0">
                          <h3 className="flex flex-wrap items-center gap-2 font-serif text-2xl">
                            {c.name}
                            {c.is_active ? <Badge tone="success">Live</Badge> : <Badge tone="neutral">Hidden</Badge>}
                          </h3>
                          <p className="mt-0.5 text-xs text-ink-soft">
                            <span className="font-mono">{g.path(c.slug)}</span> · {c.services.length} option{c.services.length === 1 ? "" : "s"} · {c.booking_count} booking{c.booking_count === 1 ? "" : "s"}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button className="btn btn-ghost btn-sm" onClick={() => setCatModal({ category: c, catalogue: c.catalogue })}>
                          <Pencil aria-hidden className="size-3.5" /> Edit category
                        </button>
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => run(() => api.patch(`/api/admin/services/categories/${c.id}`, { isActive: !c.is_active }), c.is_active ? `${c.name} hidden from the website.` : `${c.name} is live.`)}
                        >
                          {c.is_active ? "Disable" : "Enable"}
                        </button>
                        <button className="btn btn-primary btn-sm" onClick={() => setSvcModal({ category: c })}>
                          <Plus aria-hidden className="size-3.5" /> Add option
                        </button>
                      </div>
                    </div>
                    {c.services.length === 0 ? (
                      <Empty title="No consultation options yet">
                        {c.unavailable_message ?? "Add the options for this category. Until then, visitors see a contact placeholder instead of a booking form."}
                      </Empty>
                    ) : (
                      <ul className="divide-y divide-line-soft">
                        {c.services.map((sv, i) => (
                          <li key={sv.id} className={`flex flex-wrap items-center gap-3 px-5 py-3 ${sv.is_active ? "" : "bg-cream/40"}`}>
                            <span className="flex flex-col">
                              <button className="rounded p-0.5 text-ink-faint hover:text-ink disabled:opacity-25" disabled={i === 0} onClick={() => move(c, i, -1)} aria-label={`Move ${sv.name} up`}>
                                <ArrowUp aria-hidden className="size-3.5" />
                              </button>
                              <button className="rounded p-0.5 text-ink-faint hover:text-ink disabled:opacity-25" disabled={i === c.services.length - 1} onClick={() => move(c, i, 1)} aria-label={`Move ${sv.name} down`}>
                                <ArrowDown aria-hidden className="size-3.5" />
                              </button>
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className={`block font-semibold ${sv.is_active ? "" : "text-ink-soft line-through decoration-ink-faint/50"}`}>{sv.name}</span>
                              <span className="block text-xs text-ink-soft">
                                <span className="font-mono">{sv.code}</span> · {sv.duration_minutes} min · {c.catalogue === "general" ? DOC[sv.floor_plan] : FLOOR[sv.floor_plan]}
                                {sv.form_fields?.length ? ` · ${sv.form_fields.length} question${sv.form_fields.length === 1 ? "" : "s"}` : ""} · {sv.booking_count} booking{sv.booking_count === 1 ? "" : "s"}
                              </span>
                            </span>
                            {sv.pricing_type === "ON_REQUEST" ? (
                              <Badge tone="accent">On request</Badge>
                            ) : (
                              <Link to="/pricing" className={`tabular text-sm ${sv.price_inr ? "font-semibold" : "text-ink-faint"}`}>
                                {sv.price_inr ? inrRupees(sv.price_inr) : "No price"}
                              </Link>
                            )}
                            {sv.is_active ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Inactive</Badge>}
                            <span className="flex gap-1.5">
                              <button className="btn btn-ghost btn-sm" onClick={() => setSvcModal({ category: c, service: sv })} aria-label={`Edit ${sv.name}`}>
                                <Pencil aria-hidden className="size-3.5" />
                              </button>
                              <button className="btn btn-ghost btn-sm" onClick={() => run(() => api.patch(`/api/admin/services/${sv.id}`, { isActive: !sv.is_active }), sv.is_active ? "Option disabled." : "Option enabled.")}>
                                {sv.is_active ? "Disable" : "Enable"}
                              </button>
                              {sv.booking_count === 0 && !sv.price_inr && (
                                <button
                                  className="btn btn-danger btn-sm"
                                  aria-label={`Delete ${sv.name}`}
                                  onClick={() => confirm(`Delete “${sv.name}”? It has no bookings or prices.`) && run(() => api.del(`/api/admin/services/${sv.id}`), "Option deleted.")}
                                >
                                  <Trash2 aria-hidden className="size-3.5" />
                                </button>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))}
              </div>
            </div>
          );
        })}
      <p className="mt-6 text-xs text-ink-faint">Options with bookings or price history can’t be deleted — disable them instead, so past bookings keep their references.</p>

      {svcModal && <ServiceModal key={svcModal.service?.id ?? "new"} {...svcModal} onClose={() => setSvcModal(null)} onSaved={(m) => (setSvcModal(null), toast("success", m), s.reload())} />}
      {catModal && <CategoryModal key={catModal.category?.id ?? "new"} {...catModal} onClose={() => setCatModal(null)} onSaved={(m) => (setCatModal(null), toast("success", m), s.reload())} />}
    </div>
  );
}

function ServiceModal({ category, service, onClose, onSaved }: { category: Category; service?: Service; onClose: () => void; onSaved: (msg: string) => void }) {
  const general = category.catalogue === "general";
  const [f, setF] = useState({
    name: service?.name ?? "",
    code: service?.code ?? "",
    description: service?.description ?? "",
    floorPlan: service?.floor_plan ?? (general ? "hidden" : "required"),
    isActive: service?.is_active ?? true,
    pricingType: service?.pricing_type ?? "FIXED",
    durationMinutes: service?.duration_minutes ?? 60,
    documentLabel: service?.document_label ?? "",
    documentHint: service?.document_hint ?? "",
  });
  const [fields, setFields] = useState<FormField[]>(service?.form_fields ?? []);
  const [err, setErr] = useState<ApiError | null>(null);
  const slugify = (v: string, sep = "-") => v.toLowerCase().replace(/[^a-z0-9]+/g, sep).replace(new RegExp(`^\\${sep}|\\${sep}$`, "g"), "").slice(0, sep === "_" ? 40 : 60);

  const save = async () => {
    setErr(null);
    const body = {
      name: f.name,
      description: f.description,
      floorPlan: f.floorPlan,
      isActive: f.isActive,
      pricingType: f.pricingType,
      durationMinutes: Number(f.durationMinutes),
      ...(general
        ? {
            documentLabel: f.documentLabel,
            documentHint: f.documentHint,
            formFields: fields.map((x) => ({
              key: x.key,
              label: x.label,
              type: x.type,
              required: x.required,
              ...(x.help ? { help: x.help } : {}),
              ...(x.type === "select" ? { options: (x.options ?? []).map((o) => o.trim()).filter(Boolean) } : {}),
              ...(x.type === "date" && x.past ? { past: true } : {}),
              ...((x.type === "text" || x.type === "textarea") && x.maxLength ? { maxLength: x.maxLength } : {}),
            })),
          }
        : {}),
    };
    try {
      if (service) await api.patch(`/api/admin/services/${service.id}`, body);
      else await api.post("/api/admin/services", { categoryId: category.id, code: f.code, ...body });
      onSaved(
        service ? "Option updated." : f.pricingType === "FIXED" ? "Option added. Set its price on the Pricing page to make it bookable." : "Option added. Customers can request a quote for it.",
      );
    } catch (e) {
      setErr(e as ApiError);
    }
  };
  const fieldErr = (i: number) => Object.entries(err?.fields ?? {}).find(([k]) => k.startsWith(`formFields.${i}.`))?.[1];
  const setField = (i: number, patch: Partial<FormField>) => setFields(fields.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const moveField = (i: number, d: -1 | 1) => {
    const next = [...fields];
    [next[i], next[i + d]] = [next[i + d]!, next[i]!];
    setFields(next);
  };

  return (
    <Modal
      open
      wide={general}
      onClose={onClose}
      title={service ? `Edit ${service.name}` : `New option in ${category.name}`}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={f.name.trim().length < 2 || !f.code}>Save</button></>}
    >
      <div className="grid gap-4">
        <Field label="Name shown to customers" error={err?.fields.name}>
          <input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value, code: service ? f.code : slugify(e.target.value) })} />
        </Field>
        <Field label="Code" hint={service ? "Fixed after creation (used in booking links)." : "Lowercase, used in booking links. Cannot be changed later."} error={err?.fields.code}>
          <input className="input font-mono text-sm" value={f.code} disabled={!!service} onChange={(e) => setF({ ...f, code: slugify(e.target.value) })} />
        </Field>
        <Field label="Description (optional)">
          <textarea className="textarea" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={500} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Pricing" hint={f.pricingType === "ON_REQUEST" ? "No online price: the team sends each customer a quote, then they pay online." : "Price set on the Pricing page."} error={err?.fields.pricingType}>
            <select className="select" value={f.pricingType} onChange={(e) => setF({ ...f, pricingType: e.target.value as Service["pricing_type"] })}>
              <option value="FIXED">Fixed price</option>
              <option value="ON_REQUEST">On request (quote)</option>
            </select>
          </Field>
          <Field label="Duration (minutes)" error={err?.fields.durationMinutes}>
            <input className="input" type="number" min={15} max={480} step={5} value={f.durationMinutes} onChange={(e) => setF({ ...f, durationMinutes: Number(e.target.value) })} />
          </Field>
        </div>
        <Field label={general ? "Document upload" : "Floor plan"}>
          <select className="select" value={f.floorPlan} onChange={(e) => setF({ ...f, floorPlan: e.target.value as Service["floor_plan"] })}>
            <option value="required">Required before payment</option>
            <option value="optional">Optional upload</option>
            <option value="hidden">Not asked for</option>
          </select>
        </Field>
        {general && f.floorPlan !== "hidden" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Document name" hint='Shown to the customer, e.g. "Floor plan or property document".' error={err?.fields.documentLabel}>
              <input className="input" value={f.documentLabel} maxLength={80} onChange={(e) => setF({ ...f, documentLabel: e.target.value })} placeholder="Supporting document" />
            </Field>
            <Field label="Upload hint (optional)" error={err?.fields.documentHint}>
              <input className="input" value={f.documentHint} maxLength={300} onChange={(e) => setF({ ...f, documentHint: e.target.value })} />
            </Field>
            <p className="text-xs text-ink-soft sm:col-span-2">PDF, JPG or PNG, up to the server's upload limit. Files are stored privately.</p>
          </div>
        )}

        {general && (
          <div className="rounded-xl border border-line p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold">Booking form questions</p>
                <p className="text-xs text-ink-soft">Asked in addition to name, mobile, email, city/state/country and the consultation question. Ask only what the consultation needs.</p>
              </div>
              <button className="btn btn-ghost btn-sm" disabled={fields.length >= 15} onClick={() => setFields([...fields, { key: "", label: "", type: "text", required: false }])}>
                <Plus aria-hidden className="size-3.5" /> Add question
              </button>
            </div>
            {fields.length === 0 && <p className="text-sm text-ink-faint">No extra questions.</p>}
            <ol className="space-y-3">
              {fields.map((x, i) => (
                <li key={i} className="rounded-lg bg-cream/50 p-3">
                  <div className="grid gap-2 sm:grid-cols-[1fr_9rem_auto]">
                    <input className="input" aria-label="Question" placeholder="Question, e.g. Date of birth" value={x.label} maxLength={80}
                      onChange={(e) => setField(i, { label: e.target.value, ...(service?.form_fields?.some((o) => o.key === x.key) ? {} : { key: slugify(e.target.value, "_") }) })} />
                    <select className="select" aria-label="Answer type" value={x.type} onChange={(e) => setField(i, { type: e.target.value as FieldType })}>
                      <option value="text">Short text</option>
                      <option value="textarea">Long text</option>
                      <option value="date">Date</option>
                      <option value="select">Choice list</option>
                      <option value="number">Number</option>
                    </select>
                    <span className="flex items-center gap-1">
                      <button className="rounded p-1 text-ink-faint hover:text-ink disabled:opacity-25" disabled={i === 0} onClick={() => moveField(i, -1)} aria-label="Move question up"><ArrowUp aria-hidden className="size-3.5" /></button>
                      <button className="rounded p-1 text-ink-faint hover:text-ink disabled:opacity-25" disabled={i === fields.length - 1} onClick={() => moveField(i, 1)} aria-label="Move question down"><ArrowDown aria-hidden className="size-3.5" /></button>
                      <button className="rounded p-1 text-ink-faint hover:text-danger" onClick={() => setFields(fields.filter((_, j) => j !== i))} aria-label="Remove question"><X aria-hidden className="size-4" /></button>
                    </span>
                  </div>
                  {x.type === "select" && (
                    <input className="input mt-2" aria-label="Choices" placeholder="Choices, separated by commas" value={(x.options ?? []).join(", ")}
                      onChange={(e) => setField(i, { options: e.target.value.split(",").map((o) => o.trimStart()) })} />
                  )}
                  <input className="input mt-2" aria-label="Help text" placeholder="Help text (optional)" value={x.help ?? ""} maxLength={200} onChange={(e) => setField(i, { help: e.target.value })} />
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={x.required} onChange={(e) => setField(i, { required: e.target.checked })} /> Required</label>
                    {x.type === "date" && <label className="flex items-center gap-2"><input type="checkbox" checked={!!x.past} onChange={(e) => setField(i, { past: e.target.checked })} /> Not in the future</label>}
                    <span className="font-mono text-xs text-ink-faint">{x.key || "key"}</span>
                  </div>
                  {fieldErr(i) && <p className="mt-1 text-xs text-danger">{fieldErr(i)}</p>}
                </li>
              ))}
            </ol>
          </div>
        )}

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Active (visible on the website{f.pricingType === "FIXED" ? " once priced" : ""})
        </label>
        {err && <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{err.message}</p>}
      </div>
    </Modal>
  );
}

function CategoryModal({ category, catalogue, onClose, onSaved }: { category?: Category; catalogue: Catalogue; onClose: () => void; onSaved: (msg: string) => void }) {
  const [f, setF] = useState({ name: category?.name ?? "", slug: category?.slug ?? "", description: category?.description ?? "", unavailableMessage: category?.unavailable_message ?? "", isActive: category?.is_active ?? false });
  const [err, setErr] = useState<ApiError | null>(null);
  const save = async () => {
    setErr(null);
    try {
      if (category) await api.patch(`/api/admin/services/categories/${category.id}`, { name: f.name, description: f.description, unavailableMessage: f.unavailableMessage, isActive: f.isActive });
      else await api.post("/api/admin/services/categories", { ...f, catalogue });
      onSaved(category ? "Category updated." : "Category created.");
    } catch (e) {
      setErr(e as ApiError);
    }
  };
  return (
    <Modal open onClose={onClose} title={category ? `Edit ${category.name}` : catalogue === "general" ? "New general consultation category" : "New Vastu category"} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Save</button></>}>
      <div className="grid gap-4">
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value, slug: category ? f.slug : e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") })} /></Field>
        <Field label="Web address" hint={category ? "Fixed after creation." : catalogue === "general" ? "Used in booking links: /general-consultation/<this>/<option>. Cannot be changed later." : "Booking page: /book/<this>. Cannot be changed later."}>
          <input className="input font-mono text-sm" value={f.slug} disabled={!!category} onChange={(e) => setF({ ...f, slug: e.target.value })} />
        </Field>
        <Field label="Short description"><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={300} /></Field>
        <Field label="Message when no options are available" hint="Shown instead of the booking form, e.g. while Factory options are being finalised.">
          <textarea className="textarea" rows={2} value={f.unavailableMessage} onChange={(e) => setF({ ...f, unavailableMessage: e.target.value })} maxLength={300} />
        </Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Live on the website</label>
        {err && <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{err.message}</p>}
      </div>
    </Modal>
  );
}
