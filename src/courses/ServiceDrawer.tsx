import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Hint, Label, TextArea, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import { listPlans, type Plan } from '@/subscriptions/api'
import { PERIODS, TYPE_LABEL, tmCall, type Mango, type TmType } from './tm'

/** a switch like TagMango's (Enable GST, OTP-less checkout…) */
function Switch({ on, onChange, label, disabled, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; hint?: string }) {
  return (
    <label className={cn('tgl', on && 'is-on')} title={hint} style={disabled ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}>
      <input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="tgl-track" aria-hidden="true">
        <span className="tgl-knob" />
      </span>
      {label}
    </label>
  )
}

const num = (v: string) => (v.trim() === '' ? null : Number(v))
const str = (v: number | null | undefined) => (v == null ? '' : String(v))

/**
 * Courses → Services → Add / Edit / Clone a service, on TagMango (as TagMango's "Create service": Service details).
 * Type, currency and start date are set when it's made; a subscription's price, period and GST can't change after.
 * mango: the service being edited (or cloned, with `clone`).
 */
export function ServiceDrawer({
  tenantId,
  productId,
  mango,
  clone,
  onClose,
  onSaved,
}: {
  tenantId: string
  productId: string | null
  mango: Mango | null
  clone?: boolean
  onClose: () => void
  onSaved: (productId: string | null, msg: string) => void
}) {
  const editing = !!mango && !clone
  const locked = editing && mango?.type === 'recurring'
  const [title, setTitle] = useState(clone && mango ? `${mango.title} (copy)`.slice(0, 100) : (mango?.title ?? ''))
  const [description, setDescription] = useState(mango?.description ?? '')
  const [cover, setCover] = useState(mango?.coverContents?.[0] ?? '')
  const [type, setType] = useState<TmType>(mango?.type ?? 'onetime')
  const [period, setPeriod] = useState<string | null>(mango?.recurringType && mango.recurringType !== 'onetime' ? mango.recurringType : 'monthly')
  const [gst, setGst] = useState(!!mango?.settings?.includeGST)
  const [gstIn, setGstIn] = useState(mango?.settings?.priceIncludesGST ?? true)
  // TagMango: the price charged, and a higher "selling" price shown struck through when there's a discount
  const strikeInr = mango?.pricing?.strikeThrough?.inr ?? null
  const [discount, setDiscount] = useState(!!strikeInr && strikeInr > Number(mango?.price ?? 0))
  const [selling, setSelling] = useState(str(discount ? strikeInr : (mango?.price ?? null)))
  const [discounted, setDiscounted] = useState(str(discount ? (mango?.price ?? null) : null))
  const [intl, setIntl] = useState(!!(mango?.differentialPricing?.usd || mango?.differentialPricing?.eur))
  const [usd, setUsd] = useState(str(mango?.differentialPricing?.usd))
  const [eur, setEur] = useState(str(mango?.differentialPricing?.eur))
  const [otpless, setOtpless] = useState(!!mango?.settings?.otpless)
  const [validity, setValidity] = useState(str(mango?.access?.validityDays))
  const [seats, setSeats] = useState(str(mango?.access?.seatLimit))
  const [start, setStart] = useState(mango?.access?.startsAt && clone ? '' : (mango?.access?.startsAt?.slice(0, 10) ?? ''))
  const [hidden, setHidden] = useState(!!mango?.isHidden)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // subscription based: purchases of this service become subscriptions of a plan, for a number of days
  const [plans, setPlans] = useState<Plan[]>([])
  const [subOn, setSubOn] = useState(false)
  const [subPlan, setSubPlan] = useState<string | null>(null)
  const [subDays, setSubDays] = useState('')
  const [subWas, setSubWas] = useState<{ plan: string | null; days: number | null }>({ plan: null, days: null })
  useEffect(() => {
    listPlans(tenantId).then(setPlans, () => undefined)
    if (!editing && !clone) return
    const pid = productId
    if (!pid) return
    void db()
      .from('products')
      .select('sub_days')
      .eq('id', pid)
      .maybeSingle()
      .then(({ data }) => {
        const days = (data as { sub_days: number | null } | null)?.sub_days ?? null
        void listPlans(tenantId).then((ps) => {
          const pl = ps.find((x) => x.tm_products.includes(pid)) ?? null
          if (!clone) setSubWas({ plan: pl?.id ?? null, days })
          setSubOn(!!pl)
          setSubPlan(pl?.id ?? null)
          setSubDays(str(days ?? mango?.access?.validityDays ?? (pl ? pl.months * 30 : null)))
        })
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, productId])

  const charged = useMemo(() => num(discount ? discounted : selling), [discount, discounted, selling])

  async function save() {
    setError(null)
    if (!title.trim()) return setError('Enter the service title.')
    if (title.trim().length > 100) return setError('The title can be 100 characters at most.')
    if (!description.trim()) return setError('Enter the service description.')
    if (type !== 'free' && !locked) {
      const sell = num(selling)
      if (!sell || sell < 50) return setError('Enter the selling price (₹50 or more).')
      if (sell > 1200000) return setError('The price can be ₹12,00,000 at most.')
      if (discount && (!num(discounted) || num(discounted)! < 50 || num(discounted)! >= sell)) return setError('The discounted price must be ₹50 or more and below the selling price.')
    }
    const data: Record<string, unknown> = { title: title.trim(), isHidden: hidden }
    // the description only when it changed (TagMango's formatted text stays otherwise)
    if (!editing || description !== (mango?.description ?? '')) data.description = description.trim()
    if (cover.trim() !== (mango?.coverContents?.[0] ?? '')) data.coverContents = cover.trim() ? [cover.trim()] : []
    if (!editing) {
      data.type = type
      data.currency = 'INR'
      if (type === 'recurring') data.recurringType = period
    }
    if (type !== 'free' && !locked) {
      data.price = charged
      data.settings = { includeGST: gst, priceIncludesGST: gst ? gstIn : false, otpless }
      data.pricing = { strikeThrough: discount ? { inr: num(selling) } : {} }
      if (intl && (num(usd) || num(eur))) data.differentialPricing = { inr: charged, ...(num(usd) ? { usd: num(usd) } : {}), ...(num(eur) ? { eur: num(eur) } : {}) }
    } else data.settings = { ...(mango?.settings ?? {}), otpless }
    const access: Record<string, unknown> = {}
    if (type === 'onetime') access.validityDays = num(validity)
    access.seatLimit = num(seats)
    if (!editing && start) access.startsAt = new Date(`${start}T00:00:00`).toISOString()
    data.access = access

    if (subOn && !subPlan) return setError('Pick the subscription plan.')
    if (subOn && !(Number(subDays) > 0)) return setError('Enter the subscription days.')
    setBusy(true)
    try {
      const r = await tmCall<{ product_id: string | null }>({ action: 'service_save', tenant_id: tenantId, product_id: editing ? productId : null, data })
      const pid = r.product_id ?? productId
      const plan = subOn ? subPlan : null
      const days = subOn ? num(subDays) : null
      if (pid && (plan !== subWas.plan || days !== subWas.days)) {
        const { error: se } = await db().rpc('service_subscription_set', { p_tenant: tenantId, p_product: pid, p_plan: plan, p_days: days })
        if (se) throw new Error(`Saved on TagMango, but the subscription setting wasn’t saved: ${se.message}`)
      }
      onSaved(r.product_id ?? productId, editing ? `${title.trim()} saved on TagMango.` : `${title.trim()} created on TagMango.`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Drawer
      open
      width={620}
      onClose={onClose}
      title={editing ? `Edit service` : clone ? 'Clone service' : 'Create service'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving on TagMango…' : 'Save'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Service details">
        <Label htmlFor="sv-title" required>
          Service title
        </Label>
        <TextInput id="sv-title" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Sampann Sadhana: Batch 30" />
        <Hint>{title.length} / 100</Hint>
        <Label htmlFor="sv-cover">Service cover (image link)</Label>
        <TextInput id="sv-cover" value={cover} onChange={(e) => setCover(e.target.value)} placeholder="https://… (horizontal, at least 1280×720)" />
        {cover.trim() && <img src={cover.trim()} alt="" className="sv-cover-preview" />}
        <Label htmlFor="sv-desc" required>
          Service description
        </Label>
        <TextArea id="sv-desc" rows={6} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Add service description here…" />
        {editing && mango?.descriptionHtml && <Hint>Saving a changed description replaces TagMango’s formatted text with this plain text.</Hint>}
      </FormSection>

      <FormSection title="Service type" description={editing ? 'Set when the service was made: TagMango doesn’t allow changing it.' : undefined}>
        <div className="seg" role="group" aria-label="Service type">
          {(['onetime', 'recurring', 'free'] as TmType[]).map((t) => (
            <button key={t} type="button" className={cn(type === t && 'is-active')} disabled={editing} onClick={() => setType(t)}>
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
        {type === 'recurring' && (
          <div style={{ marginTop: 10 }}>
            <Label htmlFor="sv-period">Billing period</Label>
            <SearchSelect id="sv-period" value={period} onChange={setPeriod} options={PERIODS} disabled={editing} />
          </div>
        )}
      </FormSection>

      {type !== 'free' && (
        <FormSection title="Pricing" description={locked ? 'A subscription’s price, period and GST can’t change once people pay for it (their payment mandates).' : undefined}>
          <Switch on={gst} onChange={setGst} label="Enable GST" disabled={locked} />
          {gst && (
            <label className="check-inline" style={{ marginLeft: 4 }}>
              <input type="checkbox" checked={gstIn} disabled={locked} onChange={(e) => setGstIn(e.target.checked)} /> The price includes GST
            </label>
          )}
          <div className="form-grid form-grid-3" style={{ marginTop: 10 }}>
            <div>
              <Label>Currency</Label>
              <TextInput value="INR" disabled />
            </div>
            <div>
              <Label htmlFor="sv-sell">Selling price (₹)</Label>
              <TextInput id="sv-sell" type="number" min={0} value={selling} disabled={locked} onChange={(e) => setSelling(e.target.value)} placeholder="Enter amount" />
            </div>
            <div>
              <label className="check-inline" style={{ height: 22 }}>
                <input type="checkbox" checked={discount} disabled={locked} onChange={(e) => setDiscount(e.target.checked)} /> Discounted price (₹)
              </label>
              <TextInput type="number" min={0} value={discounted} disabled={locked || !discount} onChange={(e) => setDiscounted(e.target.value)} placeholder="Enter amount" />
            </div>
          </div>
          {discount && charged ? <Hint>Shown as ₹{num(selling)?.toLocaleString('en-IN')} struck through, charged ₹{charged.toLocaleString('en-IN')}.</Hint> : null}
          <div style={{ marginTop: 10 }}>
            {!intl ? (
              <Button variant="outline" size="sm" disabled={locked} onClick={() => setIntl(true)}>
                + Add different price for international customers
              </Button>
            ) : (
              <div className="form-grid">
                <div>
                  <Label htmlFor="sv-usd">USD price ($)</Label>
                  <TextInput id="sv-usd" type="number" min={0} value={usd} disabled={locked} onChange={(e) => setUsd(e.target.value)} placeholder="1 or more" />
                </div>
                <div>
                  <Label htmlFor="sv-eur">EUR price (€)</Label>
                  <TextInput id="sv-eur" type="number" min={0} value={eur} disabled={locked} onChange={(e) => setEur(e.target.value)} placeholder="1 or more" />
                </div>
              </div>
            )}
          </div>
        </FormSection>
      )}

      <FormSection title="Subscription" description="A subscription based service: each purchase becomes a subscription of the plan (Subscriptions page), ending after these days.">
        <Switch on={subOn} onChange={setSubOn} label="Subscription based" />
        {subOn && (
          <div className="form-grid" style={{ marginTop: 10 }}>
            <div>
              <Label required>Plan</Label>
              <SearchSelect value={subPlan} onChange={setSubPlan} options={plans.map((p) => ({ value: p.id, label: p.name }))} placeholder="Pick a plan" />
            </div>
            <div>
              <Label htmlFor="sv-subdays" required>
                Days
              </Label>
              <TextInput id="sv-subdays" type="number" min={1} value={subDays} onChange={(e) => setSubDays(e.target.value)} placeholder="e.g. 180" />
              {type === 'onetime' && (
                <button type="button" className="btn btn-link btn-sm" style={{ padding: 0 }} onClick={() => setValidity(subDays)} disabled={!subDays || subDays === validity}>
                  Use as the TagMango validity too
                </button>
              )}
            </div>
          </div>
        )}
        {subOn && <Hint>New purchases from now on. Existing subscriptions keep their dates.</Hint>}
      </FormSection>

      <FormSection title="Advance settings">
        <div className="stack" style={{ gap: 4 }}>
          <Switch on={otpless} onChange={setOtpless} label="Enable OTP less checkout" />
          <Switch on={hidden} onChange={setHidden} label="Hide this service from customers" />
        </div>
        <div className="form-grid" style={{ marginTop: 10 }}>
          {type === 'onetime' && (
            <div>
              <Label htmlFor="sv-valid">Service validity (days)</Label>
              <TextInput id="sv-valid" type="number" min={1} value={validity} onChange={(e) => setValidity(e.target.value)} placeholder="Empty = lifetime" />
            </div>
          )}
          <div>
            <Label htmlFor="sv-seats">Limit the seats available for sale</Label>
            <TextInput id="sv-seats" type="number" min={1} value={seats} onChange={(e) => setSeats(e.target.value)} placeholder="Empty = no limit" />
          </div>
          <div>
            <Label htmlFor="sv-start">Start date</Label>
            <TextInput id="sv-start" type="date" value={start} disabled={editing} onChange={(e) => setStart(e.target.value)} />
            {editing && <Hint>Set when the service was made.</Hint>}
          </div>
        </div>
        <Hint>Payment page options (custom fields, timer, terms, pay-what-you-want, EMI, coupons, thank-you page…) stay in TagMango.</Hint>
      </FormSection>
    </Drawer>
  )
}
