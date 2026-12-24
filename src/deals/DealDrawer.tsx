import { useEffect, useMemo, useState } from 'react'
import { BT } from '@/auth/auth-context'
import { useAuth } from '@/auth/useAuth'
import { useBusiness } from '@/business/useBusiness'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Hint, Label, TextArea, TextInput } from '@/components/Field'
import { MultiSelect } from '@/components/MultiSelect'
import { SearchSelect } from '@/components/SearchSelect'
import { listCreators, type Creator } from '@/creators/api'
import { categoryOptions, todayIso } from '@/creators/format'
import { listLeads, listMemberOptions } from '@/leads/api'
import { fullName, money } from '@/leads/labels'
import type { LeadRow, MemberOption } from '@/leads/types'
import { useTenant } from '@/tenant/useTenant'
import { saveDeal, type Deal } from './api'

/** Add / edit a brand deal: the lead it came from, brand, agency, creators and value */
export function DealDrawer({
  deal: d,
  lead,
  onClose,
  onSaved,
}: {
  deal: Deal | null
  /** a new deal of this lead (else pick one) */
  lead?: { id: string; name: string; owner_id?: string | null }
  onClose: () => void
  onSaved: (msg: string, id: string) => void
}) {
  const tenant = useTenant()
  const { membership, businesses } = useAuth()
  const { inScope } = useBusiness()
  const [leads, setLeads] = useState<LeadRow[]>([])
  const [members, setMembers] = useState<MemberOption[]>([])
  const [creators, setCreators] = useState<Creator[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState({
    lead_id: d?.booking.lead_id ?? lead?.id ?? '',
    brand_name: d?.brand_name ?? '',
    agency: d?.agency ?? '',
    category: d?.category ?? '',
    campaign: d?.campaign ?? '',
    amount: d ? String(d.booking.amount) : '',
    won_on: d?.booking.booking_date ?? todayIso(),
    owner_id: d?.booking.owner_id ?? lead?.owner_id ?? membership?.id ?? '',
    creators: d?.brand_deal_creators.map((c) => c.creator_id) ?? [],
    notes: d?.booking.notes ?? '',
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))

  const pickLead = !d && !lead
  useEffect(() => {
    void listMemberOptions(tenant.id).then(setMembers)
    listCreators(tenant.id).then(setCreators, (e: Error) => setError(e.message))
    if (pickLead) listLeads(tenant.id, undefined, { cached: true }).then(setLeads, (e: Error) => setError(e.message))
  }, [tenant.id, pickLead])

  const leadOptions = useMemo(() => {
    const brand = new Set(businesses.filter((b) => b.type === BT.BRAND_DEALS).map((b) => b.id))
    return leads
      .filter((l) => !l.is_archived && brand.has(l.business_id) && inScope(l.business_id, l.sub_business_id))
      .map((l) => ({ value: l.id, label: [fullName(l), l.phone].filter(Boolean).join(' · ') }))
  }, [leads, businesses, inScope])
  const amount = Number(f.amount) || 0

  async function save() {
    if (!d && !f.lead_id) return setError('Pick the lead this deal is for.')
    if (!f.brand_name.trim()) return setError('Enter the brand.')
    if (!(amount > 0)) return setError('Enter the deal value.')
    setBusy(true)
    setError(null)
    try {
      const id = await saveDeal({ ...f, id: d?.booking_id })
      onSaved(d ? 'Deal saved.' : `${f.brand_name.trim()} · ${money(amount)} added to Closed Deals.`, id)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={d ? `Edit deal · ${d.brand_name}` : lead ? `Add brand deal · ${lead.name}` : 'Add brand deal'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving…' : d ? 'Save' : 'Add deal'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Brand">
        <div className="form-grid">
          {pickLead && (
            <div className="span-2">
              <Label htmlFor="dl-lead" required>
                Lead
              </Label>
              <SearchSelect
                id="dl-lead"
                value={f.lead_id || null}
                onChange={(v) => {
                  const l = leads.find((x) => x.id === v)
                  setF((x) => ({ ...x, lead_id: v ?? '', owner_id: l?.owner_id ?? x.owner_id }))
                }}
                options={leadOptions}
                placeholder="Pick the lead you closed"
                emptyText="No leads in Influencer Marketing"
              />
              <Hint>The lead moves to Customers.</Hint>
            </div>
          )}
          <div>
            <Label htmlFor="dl-brand" required>
              Brand
            </Label>
            <TextInput id="dl-brand" value={f.brand_name} onChange={(e) => set('brand_name', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="dl-agency">Agency</Label>
            <TextInput id="dl-agency" value={f.agency} placeholder="Leave empty if direct" onChange={(e) => set('agency', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="dl-cat">Category</Label>
            <SearchSelect id="dl-cat" value={f.category || null} onChange={(v) => set('category', v ?? '')} options={categoryOptions([f.category])} allowCustom placeholder="Pick or type one" />
          </div>
          <div>
            <Label htmlFor="dl-camp">Campaign</Label>
            <TextInput id="dl-camp" value={f.campaign} onChange={(e) => set('campaign', e.target.value)} />
          </div>
        </div>
      </FormSection>
      <FormSection title="Deal">
        <div className="form-grid">
          <div className="span-2">
            <Label>Creators</Label>
            <MultiSelect
              value={f.creators}
              onChange={(v) => set('creators', v)}
              options={creators.filter((c) => c.is_active || f.creators.includes(c.id)).map((c) => ({ value: c.id, label: c.category ? `${c.name} · ${c.category}` : c.name }))}
              placeholder="Pick creators"
              noun="creators"
              ariaLabel="Creators"
              noAll
            />
            {f.creators.length > 1 && amount > 0 && <Hint>Counted equally: {money(amount / f.creators.length)} for each creator.</Hint>}
          </div>
          <div>
            <Label htmlFor="dl-amt" required>
              Deal value (₹, without GST)
            </Label>
            <TextInput id="dl-amt" type="number" min={0} value={f.amount} onChange={(e) => set('amount', e.target.value)} />
            {amount > 0 && <Hint>+ GST {money((amount * Number(d?.gst_rate ?? 18)) / 100)}</Hint>}
          </div>
          <div>
            <Label htmlFor="dl-won" required>
              Won on
            </Label>
            <TextInput id="dl-won" type="date" max={todayIso()} value={f.won_on} onChange={(e) => set('won_on', e.target.value)} />
          </div>
          <div className="span-2">
            <Label htmlFor="dl-by">Won by</Label>
            <SearchSelect id="dl-by" value={f.owner_id || null} onChange={(v) => set('owner_id', v ?? '')} options={members.map((m) => ({ value: m.id, label: m.name }))} />
          </div>
          <div className="span-2">
            <Label htmlFor="dl-notes">Notes</Label>
            <TextArea id="dl-notes" rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} />
          </div>
        </div>
      </FormSection>
    </Drawer>
  )
}
