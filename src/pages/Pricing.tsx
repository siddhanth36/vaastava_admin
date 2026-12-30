import { useMemo, useState } from "react";
import { History, IndianRupee } from "lucide-react";
import { api, ApiError, qs } from "../lib/api";
import { useApi } from "../lib/useApi";
import { dateTime, humanize, inrRupees } from "../lib/format";
import { Badge } from "../components/ui/Status";
import { Empty, ErrorState, Field, Modal, PageHeader, Pagination, Section, TableShell } from "../components/ui/Kit";
import { useToast } from "../components/ui/Toast";

type Item = {
  service_id: string; code: string; name: string; service_active: boolean;
  category_id: string; category_slug: string; category_name: string; category_active: boolean;
  pricing_id: string | null; price_inr: string | null; price_since: string | null;
  previous_price_inr: string | null; last_changed_at: string | null; last_changed_by: string | null; last_change_source: string | null;
  inactive_prices: { id: string; price_inr: string; created_at: string }[] | null;
  pricing_type?: "FIXED" | "ON_REQUEST"; catalogue?: "vastu" | "general";
};
type Hist = { items: { id: number; action: string; previous_price_inr: string | null; new_price_inr: string | null; source: string; created_at: string; changed_by: string | null; service_name: string; category_name: string }[]; page: number; pageSize: number; total: number; pages: number };

export default function PricingPage() {
  const p = useApi<{ items: Item[] }>("/api/admin/pricing");
  const toast = useToast();
  const [edit, setEdit] = useState<Item | null>(null);
  const [historyFor, setHistoryFor] = useState<Item | null>(null);
  const [hPage, setHPage] = useState(1);
  const hist = useApi<Hist>(`/api/admin/pricing/history${qs({ page: hPage, pageSize: 10 })}`);

  const groups = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of p.data?.items ?? []) {
      const k = `${i.category_name}${i.catalogue === "general" ? " · General consultation" : ""}`;
      m.set(k, [...(m.get(k) ?? []), i]);
    }
    return [...m.entries()];
  }, [p.data]);

  const toggle = async (pricingId: string, isActive: boolean, msg: string) => {
    try {
      await api.patch(`/api/admin/pricing/${pricingId}`, { isActive });
      toast("success", msg);
      p.reload();
      hist.reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };

  /** Pricing type lives on the service (CRM → Services); this is the same update, offered where the price is set. */
  const makeFixed = async (i: Item) => {
    if (!confirm(`Charge ${inrRupees(i.price_inr)} online for “${i.name}”?\n\nCustomers will pay this fee when they book instead of requesting a quote. Bookings already made keep their current terms.`)) return;
    try {
      await api.patch(`/api/admin/services/${i.service_id}`, { pricingType: "FIXED" });
      toast("success", `${i.name} is now a fixed-price consultation at ${inrRupees(i.price_inr)}.`);
      p.reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };

  return (
    <div>
      <PageHeader title="Pricing" subtitle="Fees charged online, in INR. The website and payment orders always read these prices from the server; changing a price never alters past bookings or payments." />
      {p.error && <div className="card"><ErrorState error={p.error} onRetry={p.reload} /></div>}
      {!p.data && !p.error && <div className="skeleton h-80" />}
      <div className="space-y-6">
        {groups.map(([cat, items]) => (
          <Section key={cat} title={cat}>
            <TableShell
              loading={false}
              error={null}
              rows={items.length}
              cols={6}
              empty={<Empty title="No options in this category yet" />}
              head={<tr><th>Consultation option</th><th className="num">Current price</th><th className="num">Previous</th><th>Last changed</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr>}
            >
              {items.map((i) => (
                <tr key={i.service_id}>
                  <td>
                    <span className="block font-semibold">{i.name}</span>
                    {!i.service_active && <span className="text-xs text-ink-faint">Option disabled</span>}
                  </td>
                  <td className="num">
                    {i.price_inr ? <span className={`font-semibold ${i.pricing_type === "ON_REQUEST" ? "text-ink-faint line-through" : ""}`}>{inrRupees(i.price_inr)}</span> : <span className="text-ink-faint">Not set</span>}
                    {i.pricing_type === "ON_REQUEST" && <span className="block text-xs text-ink-soft">{i.price_inr ? "Not charged — the service is set to On request" : "Quoted on request"}</span>}
                  </td>
                  <td className="num text-ink-soft">{inrRupees(i.previous_price_inr)}</td>
                  <td className="text-xs text-ink-soft">{i.last_changed_at ? <>{dateTime(i.last_changed_at)}<span className="block">{i.last_changed_by ?? (i.last_change_source === "cli" ? "Command line" : i.last_change_source === "migration" ? "Initial import" : "—")}</span></> : "—"}</td>
                  <td>{i.pricing_type === "ON_REQUEST" ? <Badge tone="accent">On request</Badge> : i.price_inr ? <Badge tone="success">Bookable</Badge> : <Badge tone="warning">Not bookable</Badge>}</td>
                  <td>
                    <span className="flex flex-wrap justify-end gap-1.5">
                      {i.pricing_type === "ON_REQUEST" && i.pricing_id && (
                        <button className="btn btn-ghost btn-sm" onClick={() => makeFixed(i)}>
                          Charge this price
                        </button>
                      )}
                      <button className="btn btn-primary btn-sm" onClick={() => setEdit(i)}>
                        <IndianRupee aria-hidden className="size-3.5" /> {i.price_inr ? "Change" : "Set price"}
                      </button>
                      {i.pricing_id && (
                        <button className="btn btn-ghost btn-sm" onClick={() => confirm(`Deactivate the price for “${i.name}”? It will not be bookable online until a price is active again.`) && toggle(i.pricing_id!, false, "Price deactivated.")}>
                          Deactivate
                        </button>
                      )}
                      <button className="btn btn-ghost btn-sm" onClick={() => setHistoryFor(i)} aria-label={`Price history for ${i.name}`}>
                        <History aria-hidden className="size-3.5" />
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </TableShell>
          </Section>
        ))}

        <Section title="Recent price changes">
          <HistoryTable data={hist.data} loading={hist.loading} error={hist.error} />
          {hist.data && hist.data.total > 0 && <Pagination {...hist.data} onPage={setHPage} />}
        </Section>
      </div>

      {edit && (
        <PriceModal
          item={edit}
          onClose={() => setEdit(null)}
          onSaved={(msg) => (setEdit(null), toast("success", msg), p.reload(), hist.reload())}
          onActivate={(id, price) => (setEdit(null), toggle(id, true, `₹${Number(price).toLocaleString("en-IN")} re-activated.`))}
        />
      )}
      {historyFor && <ServiceHistory item={historyFor} onClose={() => setHistoryFor(null)} />}
    </div>
  );
}

function HistoryTable({ data, loading, error }: { data: Hist | null; loading: boolean; error: ApiError | null }) {
  return (
    <TableShell
      loading={loading}
      error={error}
      rows={data?.items.length ?? 0}
      cols={6}
      empty={<Empty title="No price changes yet" />}
      head={<tr><th>When</th><th>Option</th><th>Change</th><th className="num">Previous</th><th className="num">New</th><th>By</th></tr>}
    >
      {data?.items.map((h) => (
        <tr key={h.id}>
          <td className="whitespace-nowrap text-xs">{dateTime(h.created_at)}</td>
          <td><span className="block">{h.service_name}</span><span className="block text-xs text-ink-soft">{h.category_name}</span></td>
          <td>{humanize(h.action)}</td>
          <td className="num text-ink-soft">{inrRupees(h.previous_price_inr)}</td>
          <td className="num font-semibold">{inrRupees(h.new_price_inr)}</td>
          <td className="text-xs">{h.changed_by ?? (h.source === "cli" ? "Command line" : h.source === "migration" ? "Initial import" : "—")}</td>
        </tr>
      ))}
    </TableShell>
  );
}

function ServiceHistory({ item, onClose }: { item: Item; onClose: () => void }) {
  const h = useApi<Hist>(`/api/admin/pricing/history${qs({ serviceId: item.service_id, pageSize: 50 })}`);
  return (
    <Modal open onClose={onClose} title={`${item.name} · price history`} wide>
      <div className="-mx-5 -my-5">
        <HistoryTable data={h.data} loading={h.loading} error={h.error} />
      </div>
    </Modal>
  );
}

function PriceModal({ item, onClose, onSaved, onActivate }: { item: Item; onClose: () => void; onSaved: (msg: string) => void; onActivate: (pricingId: string, price: string) => void }) {
  const [v, setV] = useState(item.price_inr ? String(Number(item.price_inr)) : "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const onRequest = item.pricing_type === "ON_REQUEST";
  const [fixed, setFixed] = useState(false);
  const n = Number(v);
  const valid = v !== "" && Number.isFinite(n) && n > 0 && /^\d+(\.\d{1,2})?$/.test(v);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.post("/api/admin/pricing", { serviceId: item.service_id, priceInr: n });
      if (onRequest && fixed) {
        try {
          await api.patch(`/api/admin/services/${item.service_id}`, { pricingType: "FIXED" });
        } catch (e) {
          setErr(`The price was saved, but the service is still On request: ${(e as ApiError).message}`);
          return;
        }
        return onSaved(`${item.name} is now a fixed-price consultation at ${inrRupees(n)}.`);
      }
      onSaved(onRequest ? "Price saved. The service is still On request, so customers are not charged it." : "Price saved.");
    } catch (e) {
      setErr((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={item.price_inr ? "Change price" : "Set price"} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!valid || busy} onClick={save}>{busy ? "Saving…" : "Save price"}</button></>}>
      <p className="mb-4 text-sm">
        <strong>{item.category_name}</strong> · {item.name}
      </p>
      <Field label="Price in INR" hint="Applies to new payments only. Existing bookings keep the amount they were charged." error={v && !valid ? "Enter a positive amount with up to two decimals." : undefined}>
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft">₹</span>
          <input className="input pl-7 tabular" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value.trim())} autoFocus aria-invalid={!!v && !valid} />
        </div>
      </Field>
      {item.price_inr && valid && n !== Number(item.price_inr) && (
        <p className="mt-3 rounded-lg bg-cream px-3 py-2 text-sm">
          {inrRupees(item.price_inr)} → <strong>{inrRupees(n)}</strong>
        </p>
      )}
      {onRequest && (
        <div className="mt-4 rounded-lg bg-cream px-3 py-3 text-sm">
          <p>
            This service is set to <strong>On request</strong>: customers ask for a quote and this price is not charged.
          </p>
          <label className="mt-2 flex items-start gap-2 font-semibold">
            <input type="checkbox" className="mt-1" checked={fixed} onChange={(e) => setFixed(e.target.checked)} />
            <span>Make it a fixed-price consultation: customers pay this fee online when they book.</span>
          </label>
        </div>
      )}
      {!!item.inactive_prices?.length && (
        <div className="mt-5">
          <p className="field-label">Or re-activate an earlier price</p>
          <div className="flex flex-wrap gap-2">
            {item.inactive_prices.slice(0, 6).map((pr) => (
              <button key={pr.id} className="chip" onClick={() => onActivate(pr.id, pr.price_inr)} title={`Set ${dateTime(pr.created_at)}`}>
                {inrRupees(pr.price_inr)}
              </button>
            ))}
          </div>
        </div>
      )}
      {err && <p role="alert" className="mt-3 rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{err}</p>}
    </Modal>
  );
}
