import { useEffect, useState } from "react";
import { Plus, Printer, Trash2 } from "lucide-react";
import { tmInvoiceHref } from "@/tagmango/TmInvoicePage";
import { useAuth } from "@/auth/useAuth";
import { partState } from "@/bookings/types";
import type { BookingRefs } from "@/bookings/useBookingRefs";
import { Button } from "@/components/Button";
import { Drawer } from "@/components/Drawer";
import { SearchSelect } from "@/components/SearchSelect";
import {
  Checkbox,
  FormSection,
  Hint,
  Label,
  Select,
  TextArea,
  TextInput,
} from "@/components/Field";
import { money } from "@/leads/labels";
import { useTenant } from "@/tenant/useTenant";
import { useTerm } from "@/tenant/useTerm";
import {
  listWebinars,
  pushToTagMango,
  savePurchase,
  type PartDraft,
  type Purchase,
  type WebinarRow,
} from "./api";

const today = () => new Date().toLocaleDateString("en-CA");
let seq = 0;
const key = () => `p${++seq}`;
const num = (v: string) => Number(String(v).replace(/[,\s₹]/g, "")) || 0;
const PART_LABELS = ["Advance", "Second payment", "Final payment"];
const r2 = (n: number) => Math.round(n * 100) / 100;
const totalOf = (price: number, gstOn: boolean, rate: number) =>
  price + (gstOn ? Math.round(price * rate) / 100 : 0);
/** what TagMango charges: price + GST to the whole rupee (1,694.07 + 18% = ₹1,999) */
const tmTotal = (price: number, gstOn: boolean, rate: number) =>
  gstOn ? Math.round(price * (1 + rate / 100)) : price;
/** a new purchase starts with one part for the whole amount; it follows the total until the parts are changed by hand */
const followTotal = <T extends { parts: PartDraft[] }>(
  d: T,
  total: number,
  auto: boolean,
): T =>
  auto && d.parts.length === 1 && !d.parts[0].id
    ? {
        ...d,
        parts: [{ ...d.parts[0], amount: total ? String(r2(total)) : "" }],
      }
    : d;

/** A lead's purchase of a product (Masters → Products), entered by hand, paid in parts. The first paid part makes them a customer. */
export function PurchaseDrawer({
  purchase,
  lead,
  refs,
  onClose,
  onSaved,
}: {
  purchase: Purchase | null;
  lead: { id: string; name: string; business_id: string };
  refs: BookingRefs;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const tenant = useTenant();
  const term = useTerm();
  const { membership, can } = useAuth();
  const canEdit = can("leads", "edit");
  // course workspaces (TagMango): a purchase is a Course (TagMango price, locked) or a Webinar (any price)
  const tmMode = !!tenant.extra_pages?.includes("courses-from-tagmango");
  const [kind, setKind] = useState<"course" | "webinar">(
    purchase && !purchase.product_id ? "webinar" : "course",
  );
  const [webinars, setWebinars] = useState<WebinarRow[]>([]);
  const [webinarId, setWebinarId] = useState<string | null>(null);
  useEffect(() => {
    if (!tmMode) return;
    listWebinars(tenant.id)
      .then((w) =>
        setWebinars(w.filter((x) => x.business_id === lead.business_id)),
      )
      .catch(() => setWebinars([]));
  }, [tmMode, tenant.id, lead.business_id]);
  const products = refs.goods.filter(
    (p) =>
      p.business_id === lead.business_id &&
      (p.is_active || p.id === purchase?.product_id),
  );
  const [f, setF] = useState(() => ({
    product_id: purchase?.product_id ?? "",
    name: purchase?.name ?? "",
    price: purchase ? String(purchase.price) : "",
    gst_applicable: purchase?.gst_applicable ?? false,
    gst_rate: String(purchase?.gst_rate ?? 18),
    purchase_date: purchase?.purchase_date ?? today(),
    notes: purchase?.notes ?? "",
    refund_amount: purchase?.refund_amount
      ? String(purchase.refund_amount)
      : "",
    refund_reason: purchase?.refund_reason ?? "",
    refunded_on: purchase?.refunded_on ?? "",
    parts: (purchase?.purchase_payments ?? [])
      .slice()
      .sort((a, b) =>
        (a.due_on ?? a.paid_on ?? "").localeCompare(
          b.due_on ?? b.paid_on ?? "",
        ),
      )
      .map<PartDraft>((p) => ({
        key: p.id,
        id: p.id,
        label: p.label ?? "Payment",
        due_on: p.due_on ?? p.paid_on ?? "",
        amount: String(p.amount),
        mode: p.payment_mode_id ?? "",
        note: p.note ?? "",
        status: p.status,
        paid_on: p.paid_on ?? "",
      })),
  }));
  // a new purchase: one payment part for the whole amount until the parts are edited by hand
  const [autoPart, setAutoPart] = useState(!purchase);
  useEffect(() => {
    if (!purchase)
      setF((d) =>
        d.parts.length
          ? d
          : {
              ...d,
              parts: [
                {
                  key: key(),
                  label: "Full payment",
                  due_on: today(),
                  amount: "",
                  mode: "",
                  note: "",
                  status: "pending",
                  paid_on: "",
                },
              ],
            },
      );
  }, [purchase]);
  // a TagMango course: the amount comes from TagMango and can't be changed here
  const locked = tmMode && kind === "course";
  // …except at ₹0: a course given free (a new purchase only)
  const [free, setFree] = useState(false);
  function toggleFree(on: boolean) {
    setFree(on);
    const p = products.find((x) => x.id === f.product_id);
    setAutoPart(!on);
    setF((d) =>
      on
        ? { ...d, price: "0", gst_applicable: false, parts: [] }
        : followTotal(
            {
              ...d,
              price: String(p?.price ?? ""),
              gst_applicable: p?.gst_applicable ?? d.gst_applicable,
              gst_rate: String(p?.gst_rate ?? d.gst_rate),
              parts: [
                {
                  key: key(),
                  label: "Full payment",
                  due_on: today(),
                  amount: "",
                  mode: "",
                  note: "",
                  status: "pending",
                  paid_on: "",
                },
              ],
            },
            p
              ? (tmMode ? tmTotal : totalOf)(
                  Number(p.price),
                  p.gst_applicable,
                  Number(p.gst_rate),
                )
              : 0,
            true,
          ),
    );
  }
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) =>
    setF((d) => ({ ...d, [k]: v }));
  const setPart = (k: string, patch: Partial<PartDraft>) => {
    if ("amount" in patch) setAutoPart(false);
    setF((d) => ({
      ...d,
      parts: d.parts.map((p) => (p.key === k ? { ...p, ...patch } : p)),
    }));
  };
  // price / GST typed by hand (webinars): the single payment part follows
  const setMoney = (
    patch: Partial<Pick<typeof f, "price" | "gst_applicable" | "gst_rate">>,
  ) =>
    setF((d) => {
      const n = { ...d, ...patch };
      return followTotal(
        n,
        totalOf(num(n.price), n.gst_applicable, Number(n.gst_rate) || 0),
        autoPart,
      );
    });

  const price = num(f.price);
  // an existing purchase keeps its GST as saved (imported ones carry TagMango's own figures)
  const gst = free
    ? 0
    : locked && purchase
      ? Number(purchase.gst_amount)
      : locked
        ? r2(tmTotal(price, f.gst_applicable, Number(f.gst_rate) || 0) - price)
        : f.gst_applicable
          ? Math.round(price * (Number(f.gst_rate) || 0)) / 100
          : 0;
  const total = price + gst;
  const planned = f.parts.reduce((s, p) => s + num(p.amount), 0);
  const paid = f.parts
    .filter((p) => p.status === "paid")
    .reduce((s, p) => s + num(p.amount), 0);

  function pickProduct(id: string) {
    const p = products.find((x) => x.id === id);
    setFree(false);
    setF((d) =>
      p
        ? followTotal(
            {
              ...d,
              product_id: id,
              name: p.name,
              price: String(p.price),
              gst_applicable: p.gst_applicable,
              gst_rate: String(p.gst_rate),
            },
            (tmMode ? tmTotal : totalOf)(
              Number(p.price),
              p.gst_applicable,
              Number(p.gst_rate),
            ),
            autoPart,
          )
        : { ...d, product_id: "" },
    );
  }
  function pickWebinar(id: string | null) {
    const w = webinars.find((x) => x.id === id);
    setWebinarId(id);
    if (w) setF((d) => ({ ...d, product_id: "", name: w.title }));
  }
  function switchKind(k: "course" | "webinar") {
    if (k === kind) return;
    setKind(k);
    setWebinarId(null);
    setF((d) =>
      followTotal(
        {
          ...d,
          product_id: "",
          name: "",
          price: "",
          gst_applicable: k === "course" ? d.gst_applicable : false,
        },
        0,
        autoPart,
      ),
    );
  }
  // Full payment (one part, the whole amount) or in parts
  const [payMode, setPayMode] = useState<"full" | "part">(
    () => ((purchase?.purchase_payments ?? []).length > 1 ? "part" : "full"),
  );
  // back to Full only while no saved part would be dropped (payments are never deleted from here)
  const canFull = f.parts.filter((p) => p.id).length <= 1;
  function switchPay(m: "full" | "part") {
    if (m === payMode) return;
    if (m === "full") {
      if (!canFull) return;
      setPayMode("full");
      setAutoPart(true);
      setF((d) => {
        const first = d.parts.find((p) => p.id) ?? d.parts[0];
        return {
          ...d,
          parts: [
            {
              ...(first ?? {
                key: key(),
                due_on: today(),
                mode: "",
                note: "",
                status: "pending" as const,
                paid_on: "",
              }),
              label: "Full payment",
              amount: total ? String(r2(total)) : "",
            } as PartDraft,
          ],
        };
      });
      return;
    }
    setPayMode("part");
    setAutoPart(false);
    const used = new Set<string>();
    setF((d) => {
      const parts = d.parts.map((p, i) => {
        const label = p.label === "Full payment" ? PART_LABELS[i] ?? "Payment" : p.label;
        used.add(label);
        return { ...p, label };
      });
      if (parts.length < 2)
        parts.push({
          key: key(),
          label: PART_LABELS.find((l) => !used.has(l)) ?? "Payment",
          due_on: today(),
          amount: "",
          mode: "",
          note: "",
          status: "pending",
          paid_on: "",
        });
      return { ...d, parts };
    });
  }
  function addPart() {
    setAutoPart(false);
    const left = Math.max(0, Math.round((total - planned) * 100) / 100);
    const used = new Set(f.parts.map((p) => p.label));
    setF((d) => ({
      ...d,
      parts: [
        ...d.parts,
        {
          key: key(),
          label: PART_LABELS.find((l) => !used.has(l)) ?? "Payment",
          due_on: today(),
          amount: left ? String(left) : "",
          mode: "",
          note: "",
          status: "pending",
          paid_on: "",
        },
      ],
    }));
  }

  async function save() {
    if (tmMode && kind === "course" && !f.product_id)
      return setError(`Pick the ${term("product")}.`);
    if (tmMode && kind === "webinar" && !f.name.trim())
      return setError("Pick the webinar (or type its name).");
    if (!f.name.trim())
      return setError(`Pick the ${term("product")} (or type its name).`);
    if (f.price.trim() === "" || price < 0) return setError("Enter the price.");
    if (f.parts.some((p) => !(num(p.amount) > 0)))
      return setError("Enter an amount for every payment part, or remove it.");
    if (num(f.refund_amount) > paid + 0.01)
      return setError(
        `The refund ${money(num(f.refund_amount))} is more than what was paid (${money(paid)}).`,
      );
    if (num(f.refund_amount) > 0 && !f.refund_reason.trim())
      return setError("Enter the reason for the refund.");
    if (planned > total + 0.01)
      return setError(
        `The payment parts add up to ${money(planned)}, more than the total ${money(total)}.`,
      );
    setBusy(true);
    setError(null);
    try {
      const savedId = await savePurchase(tenant.id, membership?.id, purchase, {
        business_id: lead.business_id,
        lead_id: lead.id,
        product_id: f.product_id,
        name: f.name,
        price,
        gst_applicable: f.gst_applicable,
        gst_rate: Number(f.gst_rate) || 0,
        gst_amount: locked ? gst : undefined,
        purchase_date: f.purchase_date || today(),
        notes:
          free && !/free/i.test(f.notes)
            ? ["Given free (₹0)", f.notes.trim()].filter(Boolean).join(" · ")
            : f.notes,
        parts: free ? [] : f.parts,
        refund_amount: num(f.refund_amount),
        refund_reason: f.refund_reason,
        refunded_on: f.refunded_on || today(),
      });
      // TagMango workspaces: a new course purchase is ordered on TagMango too (only TagMango courses)
      let tmNote = "";
      if (
        !purchase &&
        tenant.extra_pages?.includes("courses-from-tagmango") &&
        f.product_id
      ) {
        const r = await pushToTagMango(savedId);
        if (!/isn’t a TagMango course/.test(r.message))
          tmNote = r.ok
            ? " Ordered on TagMango too."
            : ` Not ordered on TagMango: ${r.message} (Retry from the Purchases tab.)`;
      }
      onSaved(
        (purchase
          ? "Purchase saved."
          : `${f.name.trim()} added for ${lead.name}.${tmMode ? ` They’re a ${term("customer")} now.` : paid > 0 ? " They’re a customer now." : ""}`) +
          tmNote,
      );
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Drawer
      open
      width={720}
      onClose={onClose}
      title={purchase ? `Purchase · ${purchase.name}` : "New purchase"}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {canEdit ? "Cancel" : "Close"}
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            {purchase && (
              <Button
                variant="outline"
                onClick={() =>
                  window.open(tmInvoiceHref(purchase.id), "_blank")
                }
              >
                <Printer size={15} /> Print invoice
              </Button>
            )}
            {canEdit && (
              <Button onClick={() => void save()} disabled={busy}>
                {busy ? "Saving…" : purchase ? "Save purchase" : "Add purchase"}
              </Button>
            )}
          </div>
        </>
      }
    >
      <div className="stack">
        <FormSection
          title="Purchase"
          description={`What ${lead.name} bought. No payment gateway: enter it by hand once they pay.`}
        >
          {tmMode && !purchase && (
            <div
              className="seg"
              role="tablist"
              aria-label="Purchase of"
              style={{ marginBottom: 14 }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={kind === "course"}
                className={kind === "course" ? "is-active" : undefined}
                onClick={() => switchKind("course")}
              >
                {term("Product")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={kind === "webinar"}
                className={kind === "webinar" ? "is-active" : undefined}
                onClick={() => switchKind("webinar")}
              >
                Webinar
              </button>
            </div>
          )}
          <div className="form-grid">
            {tmMode && kind === "webinar" ? (
              <div>
                <Label htmlFor="pu-webinar" required>
                  Webinar
                </Label>
                <SearchSelect
                  id="pu-webinar"
                  value={webinarId}
                  disabled={!canEdit}
                  placeholder="Select webinar…"
                  options={webinars.map((w) => ({
                    value: w.id,
                    label: w.title,
                  }))}
                  onChange={pickWebinar}
                  emptyText="No webinars yet"
                />
                <Hint>Webinars aren’t sent to TagMango.</Hint>
              </div>
            ) : (
              <div>
                <Label htmlFor="pu-product" required>
                  {term("Product")}
                </Label>
                <SearchSelect
                  id="pu-product"
                  value={f.product_id || null}
                  disabled={!canEdit || (tmMode && !!purchase)}
                  placeholder={`Select ${term("product")}…`}
                  options={products.map((p) => ({
                    value: p.id,
                    label: `${p.name} · ${money((tmMode ? tmTotal : totalOf)(Number(p.price), p.gst_applicable, Number(p.gst_rate)))}`,
                  }))}
                  onChange={(v) => pickProduct(v ?? "")}
                />
                {!products.length && (
                  <Hint>
                    No {term("products")} yet: add them in Masters →{" "}
                    {term("Products")}.
                  </Hint>
                )}
                {locked && f.product_id && !free && (
                  <Hint>
                    Same amount as on TagMango; it can’t be changed here.
                  </Hint>
                )}
              </div>
            )}
            <div>
              <Label htmlFor="pu-date" required>
                Purchase date
              </Label>
              <TextInput
                id="pu-date"
                type="date"
                value={f.purchase_date}
                disabled={!canEdit}
                onChange={(e) => set("purchase_date", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="pu-name" required>
                Name on the purchase
              </Label>
              <TextInput
                id="pu-name"
                value={f.name}
                disabled={!canEdit}
                onChange={(e) => set("name", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="pu-price" required>
                Price before GST (₹)
              </Label>
              <TextInput
                id="pu-price"
                type="number"
                min={0}
                step="0.01"
                value={f.price}
                disabled={!canEdit || locked}
                onChange={(e) => setMoney({ price: e.target.value })}
              />
            </div>
            <div className="span-2 bk-gst">
              <div
                className="row"
                style={{ alignItems: "center", gap: 10, flexWrap: "nowrap" }}
              >
                <Checkbox
                  id="pu-gst"
                  checked={f.gst_applicable}
                  onChange={(v) =>
                    canEdit && !locked && setMoney({ gst_applicable: v })
                  }
                  label="Add GST"
                />
                {f.gst_applicable && (
                  <TextInput
                    aria-label="GST %"
                    type="number"
                    min={0}
                    style={{ width: 80 }}
                    value={f.gst_rate}
                    disabled={!canEdit || locked}
                    onChange={(e) => setMoney({ gst_rate: e.target.value })}
                  />
                )}
              </div>
              <div className="bk-total">
                <span className="muted small">
                  Price {money(price)} · Total payable
                </span>
                <b>{price ? money(total) : "—"}</b>
                <span className="muted small">
                  {f.gst_applicable ? `incl. GST ${money(gst)}` : "No GST"}
                </span>
              </div>
            </div>
            <div className="span-2">
              <Label htmlFor="pu-notes">Notes</Label>
              <TextArea
                id="pu-notes"
                rows={2}
                value={f.notes}
                disabled={!canEdit}
                placeholder="e.g. access given on 5 Nov"
                onChange={(e) => set("notes", e.target.value)}
              />
            </div>
          </div>
        </FormSection>

        <FormSection
          title="Payment plan"
          description={
            tmMode
              ? `Split the amount into parts; mark each Paid when the money comes in. The purchase makes the lead a ${term("customer")}.`
              : "Split the amount into parts; mark each Paid when the money comes in. The first paid part makes the lead a customer."
          }
        >
          {locked && f.product_id && !purchase && canEdit && (
            <div>
              <Checkbox
                id="pu-free"
                checked={free}
                onChange={toggleFree}
                label="Give it free (₹0)"
              />
              {free && (
                <Hint>
                  Nothing to collect: no payment parts. It’s still ordered on
                  TagMango, at ₹0.
                </Hint>
              )}
            </div>
          )}
          {!free && canEdit && (
            <div
              className="seg"
              role="tablist"
              aria-label="Payment"
              style={{ marginBottom: 10 }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={payMode === "full"}
                className={payMode === "full" ? "is-active" : undefined}
                disabled={!canFull}
                title={
                  canFull
                    ? undefined
                    : "More than one part is already saved: payments aren’t deleted from here"
                }
                onClick={() => switchPay("full")}
              >
                Full payment
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={payMode === "part"}
                className={payMode === "part" ? "is-active" : undefined}
                onClick={() => switchPay("part")}
              >
                Part payment
              </button>
            </div>
          )}
          {!free && f.parts.length > 0 && (
            <div className="stack" style={{ gap: 8 }}>
              {f.parts.map((p) => {
                const st = partState({
                  status: p.status,
                  due_on: p.due_on || null,
                });
                return (
                  <div key={p.key} className={`bk-part is-${st}`}>
                    <div className="bk-part-row">
                      <label className="bk-cell">
                        <span>Part</span>
                        <TextInput
                          placeholder="e.g. Advance"
                          value={p.label}
                          disabled={!canEdit}
                          onChange={(e) =>
                            setPart(p.key, { label: e.target.value })
                          }
                        />
                      </label>
                      <label className="bk-cell">
                        <span>Due date</span>
                        <TextInput
                          type="date"
                          value={p.due_on}
                          disabled={!canEdit}
                          onChange={(e) =>
                            setPart(p.key, { due_on: e.target.value })
                          }
                        />
                      </label>
                      <label className="bk-cell">
                        <span>Amount (₹)</span>
                        <TextInput
                          type="number"
                          min={0}
                          value={p.amount}
                          disabled={!canEdit}
                          onChange={(e) =>
                            setPart(p.key, { amount: e.target.value })
                          }
                        />
                      </label>
                      <label className="bk-cell">
                        <span>Status</span>
                        <Select
                          className={
                            st === "overdue" ? "is-overdue" : undefined
                          }
                          value={p.status}
                          disabled={!canEdit}
                          onChange={(e) => {
                            const v = e.target.value as PartDraft["status"];
                            setPart(
                              p.key,
                              v === "paid"
                                ? {
                                    status: v,
                                    paid_on: p.paid_on || today(),
                                    mode: p.mode || refs.modes[0]?.id || "",
                                  }
                                : { status: v, paid_on: "", mode: "" },
                            );
                          }}
                        >
                          <option value="pending">
                            {st === "overdue" ? "Overdue" : "Pending"}
                          </option>
                          <option value="paid">Paid</option>
                        </Select>
                      </label>
                      {canEdit ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          aria-label="Remove part"
                          onClick={() => {
                            setAutoPart(false);
                            setF((d) => ({
                              ...d,
                              parts: d.parts.filter((x) => x.key !== p.key),
                            }));
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      ) : (
                        <span />
                      )}
                    </div>
                    {p.status === "paid" ? (
                      <div className="bk-part-row2">
                        <label className="bk-cell">
                          <span>Received on</span>
                          <TextInput
                            type="date"
                            value={p.paid_on}
                            disabled={!canEdit}
                            onChange={(e) =>
                              setPart(p.key, { paid_on: e.target.value })
                            }
                          />
                        </label>
                        <label className="bk-cell">
                          <span>Mode</span>
                          <Select
                            value={p.mode}
                            disabled={!canEdit}
                            onChange={(e) =>
                              setPart(p.key, { mode: e.target.value })
                            }
                          >
                            <option value="">—</option>
                            {refs.modes.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </Select>
                        </label>
                        <label className="bk-cell">
                          <span>Comment</span>
                          <TextInput
                            placeholder="UTR, who paid…"
                            value={p.note}
                            disabled={!canEdit}
                            onChange={(e) =>
                              setPart(p.key, { note: e.target.value })
                            }
                          />
                        </label>
                      </div>
                    ) : (
                      <label className="bk-cell">
                        <span>Comment</span>
                        <TextInput
                          placeholder="e.g. after the course starts"
                          value={p.note}
                          disabled={!canEdit}
                          onChange={(e) =>
                            setPart(p.key, { note: e.target.value })
                          }
                        />
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {!free && (
            <div className="row-between">
              {canEdit && payMode === "part" ? (
                <Button variant="outline" size="sm" onClick={addPart}>
                  <Plus /> Add payment part
                </Button>
              ) : (
                <span />
              )}
              <span className="small muted">
                Planned {money(planned)} of {money(total)} · paid{" "}
                <b className="tone-success">{money(paid)}</b> · balance{" "}
                <b>{money(Math.max(0, total - paid))}</b>
                {total - planned > 0.01 && f.parts.length > 0 && (
                  <span className="tone-warning">
                    {" "}
                    · {money(total - planned)} not planned yet
                  </span>
                )}
              </span>
            </div>
          )}
        </FormSection>

        {/* refunds come from TagMango with the sync (none is sent to TagMango from here): shown, not edited */}
        {purchase && Number(purchase.refund_amount) > 0 && (
          <FormSection
            title="Refund"
            description="Refunded on TagMango; it comes in with the sync."
          >
            <div className="note">
              {money(Number(purchase.refund_amount))} refunded
              {purchase.refunded_on
                ? ` on ${new Date(`${purchase.refunded_on}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
                : ""}
              {purchase.refund_reason ? ` · ${purchase.refund_reason}` : ""}
            </div>
          </FormSection>
        )}
      </div>
    </Drawer>
  );
}
