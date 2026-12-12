import { useCallback, useEffect, useMemo, useState } from 'react'
import { PlatformTags } from '@/courses/PlatformTags'
import { Link, useSearchParams } from 'react-router'
import { Package, Pencil, Plus } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { useBusiness } from '@/business/useBusiness'
import { Empty, PageHead, Paged } from '@/components/ui'
import { money } from '@/leads/labels'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { useTerm } from '@/tenant/useTerm'
import { listProducts } from './api'
import { BusinessTypesTab } from './BusinessTypesTab'
import { CompaniesTab } from './CompaniesTab'
import { PodcastStudiosTab } from './PodcastStudiosTab'
import { isStudioType } from '@/business/activeType'
import { BT } from '@/auth/auth-context'
import { ProductDrawer } from './ProductDrawer'
import { Drawer } from '@/components/Drawer'
import { Button } from '@/components/Button'
import { SearchSelect } from '@/components/SearchSelect'
import { FormSection, Hint, Label, TextInput } from '@/components/Field'
import { SimpleList } from './SimpleList'
import { TemplatesTab } from './TemplatesTab'
import type { ProductRow, SimpleTable } from './types'
import { Flash } from '@/components/Flash'

type Tab = 'overview' | 'companies' | 'business_types' | 'products' | 'goods' | 'podcast_studios' | 'whatsapp' | SimpleTable

const SIMPLE: Partial<Record<SimpleTable, { title: string; purpose: string }>> = {
  payment_modes: { title: 'Payment modes', purpose: 'How money was received.' },
  lead_sources: { title: 'Lead sources', purpose: 'Where a lead came from.' },
  follow_up_outcomes: { title: 'Follow-up outcomes', purpose: 'The result of a call or follow-up.' },
  deal_steps: { title: 'Brand deal steps', purpose: 'The steps of a Brand Deal, in order (ticked in the deal and in the Brand Deals list).' },
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'companies', label: 'Company Master' },
  { id: 'business_types', label: 'Business types' },
  { id: 'products', label: 'Services' },
  { id: 'payment_modes', label: 'Payment modes' },
  { id: 'lead_sources', label: 'Lead sources' },
  { id: 'follow_up_outcomes', label: 'Follow-up outcomes' },
  { id: 'deal_steps', label: 'Brand deal steps' },
  { id: 'goods', label: 'Products' },
  { id: 'podcast_studios', label: 'Podcast Studios' },
  { id: 'whatsapp', label: 'WhatsApp messages' },
]
/** hidden in one-business workspaces (extra_pages 'single-business') */
const SINGLE_HIDDEN: Tab[] = ['business_types', 'products', 'whatsapp']
/** only with a Webinar business */
const WEBINAR_TABS: Tab[] = ['goods']

/** Masters: the editable lists every module picks from. */
export function MastersPage() {
  const { can, businesses } = useAuth()
  const canEdit = can('masters', 'edit')
  const [params, setParams] = useSearchParams()
  const webinar = businesses.some((b) => b.type === BT.WEBINAR || b.subs.some((x) => x.type === BT.WEBINAR))
  // Brand deal steps: only with a Brand Deals business
  const brandDeals = businesses.some((b) => b.type === BT.BRAND_DEALS || b.subs.some((x) => x.type === BT.BRAND_DEALS))
  const term = useTerm()
  // a one-business workspace (e.g. Dr. Amiett Kumar): no business types, services or WhatsApp messages tabs
  const single = !!useTenant().extra_pages?.includes('single-business')
  // Podcast Studios: only with a Paid Podcast / Studio Rental business (Dr. Amiett Kumar's Personal Branding has no studio)
  const studios = !single && businesses.some((b) => isStudioType(b.type))
  // its Paid Podcast business sells services (podcast packages)
  const podcast = businesses.some((b) => b.type === BT.PAID_PODCAST)
  // the courses (TagMango services) have their own page in the side menu (Courses → Services): not here
  const ownServices = !!useTenant().extra_pages?.includes('/services')
  const tabs = TABS.map((t) => (t.id === 'goods' ? { ...t, label: term(t.label) } : t)).filter((t) => (webinar || !WEBINAR_TABS.includes(t.id)) && (brandDeals || t.id !== 'deal_steps') && (studios || t.id !== 'podcast_studios') && !(single && SINGLE_HIDDEN.includes(t.id) && !(podcast && t.id === 'products')) && !(ownServices && t.id === 'goods'))
  const tab = (tabs.find((t) => t.id === params.get('tab'))?.id ?? 'overview') as Tab
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  const go = (t: Tab) => {
    setNotice({})
    setParams(t === 'overview' ? {} : { tab: t })
  }
  const onNotice = useCallback((n: { ok?: string; error?: string }) => setNotice(n), [])

  return (
    <>
      <PageHead title="Masters" subtitle="The lists the rest of the app picks from. Changes apply everywhere straight away." />
      {notice.error && <div className="alert alert-error">{notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} />

      <div className="panel">
        <div className="panel-tabs">
          <div className="tabs">
            {tabs.map((t) => (
              <button key={t.id} type="button" className={cn('tab', tab === t.id && 'is-active')} onClick={() => go(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
        {tab === 'overview' && <Overview go={go} webinar={webinar && !ownServices} brandDeals={brandDeals} studios={studios} />}
        {tab === 'companies' && <CompaniesTab canEdit={canEdit} onNotice={onNotice} />}
        {tab === 'business_types' && <BusinessTypesTab canEdit={canEdit} onNotice={onNotice} />}
        {tab === 'products' && <ProductsTab key="services" canEdit={canEdit} onNotice={onNotice} />}
        {tab === 'goods' && <ProductsTab key="goods" kind="product" canEdit={canEdit} onNotice={onNotice} />}
        {tab === 'podcast_studios' && <PodcastStudiosTab canEdit={canEdit} onNotice={onNotice} />}
        {tab === 'whatsapp' && <TemplatesTab canEdit={canEdit} onNotice={onNotice} />}
        {tab in SIMPLE && (
          <SimpleList
            key={tab}
            table={tab as SimpleTable}
            title={SIMPLE[tab as SimpleTable]!.title}
            description={SIMPLE[tab as SimpleTable]!.purpose}
            canEdit={canEdit}
            onNotice={onNotice}
            reorder={tab === 'deal_steps' || tab === 'follow_up_outcomes'}
          />
        )}
      </div>
    </>
  )
}

/** what each tab is for (Overview), with the table its count comes from */
const ABOUT: Partial<Record<Tab, { table: string; purpose: string }>> = {
  companies: { table: 'billing_companies', purpose: 'Who invoices are issued from: address, GSTIN, state, CIN, PAN, bank details and the invoice number series.' },
  business_types: { table: 'business_types', purpose: 'What a business or sub-business does: a name everyone sees and a fixed code the app works by.' },
  products: { table: 'products', purpose: 'Services offered on a booking: price, GST, name on the GST bill and HSN / SAC, per business.' },
  goods: { table: 'goods', purpose: 'What webinar leads buy (entered by hand on the lead): price and GST, per business.' },
  podcast_studios: { table: 'podcast_studios', purpose: 'Where Paid Podcast and Studio Rental bookings take place; one is the default.' },
  whatsapp: { table: 'message_templates', purpose: 'Ready WhatsApp messages sent from a lead (call not received, booking, follow-up…).' },
  ...Object.fromEntries((Object.keys(SIMPLE) as SimpleTable[]).map((t) => [t, { table: t, purpose: SIMPLE[t]!.purpose }])),
}

function Overview({ go, webinar, brandDeals, studios }: { go: (t: Tab) => void; webinar: boolean; brandDeals: boolean; studios: boolean }) {
  const tenant = useTenant()
  const term = useTerm()
  const single = !!tenant.extra_pages?.includes('single-business')
  const podcast = useAuth().businesses.some((b) => b.type === BT.PAID_PODCAST)
  const [counts, setCounts] = useState<Record<string, number>>({})
  // the same lists, in the same order, as the tabs
  const rows = TABS.filter((t) => t.id !== 'overview' && (webinar || !WEBINAR_TABS.includes(t.id)) && (brandDeals || t.id !== 'deal_steps') && (studios || t.id !== 'podcast_studios') && !(single && SINGLE_HIDDEN.includes(t.id) && !(podcast && t.id === 'products')) && ABOUT[t.id]).map((t) => ({ tab: t.id, label: t.id === 'goods' ? term(t.label) : t.label, ...ABOUT[t.id]! }))
  useEffect(() => {
    void Promise.all(
      Object.values(ABOUT).map(({ table: t }) => {
        let q = db()
          .from(t === 'goods' ? 'products' : t)
          .select('id', { count: 'exact', head: true })
          .eq('tenant_id', tenant.id)
          .eq('is_active', true)
        if (t === 'products') q = q.neq('kind', 'product')
        if (t === 'goods') q = q.eq('kind', 'product')
        if (t === 'podcast_studios') q = db().from(t).select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id)
        return q.then(({ count }) => [t, count ?? 0] as const)
      }),
    ).then((r) => setCounts(Object.fromEntries(r)))
  }, [tenant.id])

  return (
    <Paged rows={rows}>
{(paged) => (
<div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Master list</th>
            <th>Active entries</th>
            <th>Used for</th>
          </tr>
        </thead>
        <tbody>
          {paged.map((r) => (
            <tr key={r.tab} className="is-clickable" onClick={() => go(r.tab)}>
              <td>
                <button type="button" className="link-btn">
                  {r.label}
                </button>
              </td>
              <td>{counts[r.table] ?? '…'}</td>
              <td className="muted">{r.purpose}</td>
            </tr>
          ))}
          {!tenant.extra_pages?.includes('no-funnels') && (
            <tr>
              <td>
                <Link to="/funnels" className="link-btn">
                  Funnels & stages
                </Link>
              </td>
              <td className="muted">—</td>
              <td className="muted">Lead stages are set per funnel on the Funnels page.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
)}
</Paged>
  )
}

export function ProductsTab({
  canEdit,
  onNotice,
  kind = 'service',
  names,
  opens,
}: {
  canEdit: boolean
  onNotice: (n: { ok?: string; error?: string }) => void
  kind?: ProductRow['kind']
  /** other words for the list (Courses → Services: "service" / "Services") */
  names?: { one: string; many: string }
  /** how many courses each one opens (Courses → Services) */
  opens?: Map<string, number>
}) {
  const term = useTerm()
  const word = names?.one ?? (kind === 'product' ? term('product') : 'service')
  const Words = names?.many ?? (kind === 'product' ? term('Products') : 'Services')
  const One = word.charAt(0).toUpperCase() + word.slice(1)
  const tenant = useTenant()
  const { businesses } = useAuth()
  const { selected, sub } = useBusiness()
  const [rows, setRows] = useState<ProductRow[] | null>(null)
  const [drawer, setDrawer] = useState<{ product: ProductRow | null } | null>(null)
  const [showOff, setShowOff] = useState(false)
  // workspaces whose courses come only from TagMango: no adding here, synced courses can't be edited
  const fromTagMango = kind === 'product' && (tenant.extra_pages ?? []).includes('courses-from-tagmango')
  const locked = (p: ProductRow) => p.source === 'tagmango' || p.source === 'rigi'
  // a TagMango course: only its level is set here
  const [levelFor, setLevelFor] = useState<ProductRow | null>(null)
  const courses = kind === 'product'

  const load = useCallback(() => {
    listProducts(tenant.id)
      .then(setRows)
      .catch((e: Error) => onNotice({ error: e.message }))
  }, [tenant.id, onNotice])
  useEffect(load, [load])

  const bizName = useMemo(() => new Map(businesses.map((b) => [b.id, b.name])), [businesses])
  const visible = (rows ?? [])
    .filter((p) => (kind === 'product' ? p.kind === 'product' : p.kind !== 'product'))
    .filter((p) => (selected ? p.business_id === selected.id : bizName.has(p.business_id)))
    .filter((p) => !sub || !p.sub_business_id || p.sub_business_id === sub.id)
    .filter((p) => showOff || p.is_active)

  return (
    <>
      <div className="panel-bar">
        <div>
          <b>{Words}</b>
          <div className="muted small">
            {fromTagMango
              ? `${Words} come from TagMango: each one is added here the first time someone signs up for or buys it.`
              : `${selected ? `${Words} of ${selected.name}${sub ? ` · ${sub.name}` : ''}.` : `${Words} of every business.`} Pick the business in the top bar to narrow the list.`}
          </div>
        </div>
        <div className="row">
          <label className="check-inline">
            <input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} /> Show inactive
          </label>
          {canEdit && !fromTagMango && (
            <button type="button" className="btn btn-primary" onClick={() => setDrawer({ product: null })} disabled={!businesses.length}>
              <Plus size={16} /> Add {word}
            </button>
          )}
        </div>
      </div>
      {!rows ? (
        <div className="empty">Loading…</div>
      ) : visible.length === 0 ? (
        <Empty icon={Package}>
          {fromTagMango
            ? `No ${term('products')} yet. They appear here from TagMango as soon as someone signs up for or buys one (System Connections → TagMango).`
            : kind === 'product'
            ? `No ${term('products')} yet. Add what webinar leads buy so a purchase can be entered on the lead.`
            : 'No services yet. Add the services you offer (studio, editing, host…) so they can be picked on a booking.'}
        </Empty>
      ) : (
        <Paged rows={visible}>
{(paged) => (
<div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{names ? One : kind === 'product' ? term('Product') : 'Service'}</th>
                {!selected && <th>Business</th>}
                <th className="right">Price</th>
                <th>GST</th>
                <th className="right">With GST</th>
                {opens && <th className="right" title="Courses (recordings) this service opens on TagMango">Courses</th>}
                {courses && <th>Major course</th>}
                {courses && <th className="right">Level</th>}
                <th>Status</th>
                {canEdit && <th />}
              </tr>
            </thead>
            <tbody>
              {paged.map((p) => {
                const total = Number(p.price) * (1 + (p.gst_applicable ? Number(p.gst_rate) : 0) / 100)
                return (
                  <tr
                    key={p.id}
                    className={canEdit && (!locked(p) || courses) ? 'is-clickable' : undefined}
                    onClick={() => canEdit && (locked(p) ? courses && setLevelFor(p) : setDrawer({ product: p }))}
                  >
                    <td>
                      <b>{p.name}</b>
                      <PlatformTags p={p} />
                      {p.sub_business_id && <div className="muted small">{businesses.find((b) => b.id === p.business_id)?.subs.find((x) => x.id === p.sub_business_id)?.name}</div>}
                    </td>
                    {!selected && <td>{bizName.get(p.business_id) ?? '—'}</td>}
                    <td className="right nowrap">{money(p.price)}</td>
                    <td>{p.gst_applicable ? `${Number(p.gst_rate)}%` : <span className="muted">No GST</span>}</td>
                    <td className="right nowrap">{money(total)}</td>
                    {opens && <td className="right">{opens.get(p.id) ?? <span className="muted">0</span>}</td>}
                    {courses && <td>{p.course_group ?? <span className="muted">—</span>}</td>}
                    {courses && <td className="right">L{p.level ?? 0}</td>}
                    <td>
                      <span className={cn('badge', p.is_active ? 'badge-success' : 'badge-muted')}>{p.is_active ? 'Active' : 'Inactive'}</span>
                    </td>
                    {canEdit && (
                      <td className="right">
                        {(!locked(p) || courses) && <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Edit ${p.name}`}>
                          <Pencil size={15} />
                        </button>}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
)}
</Paged>
      )}
      {levelFor && (
        <LevelDrawer
          course={levelFor}
          groups={[...new Set((rows ?? []).map((r) => r.course_group).filter(Boolean) as string[])].sort()}
          onClose={() => setLevelFor(null)}
          onSaved={(msg) => {
            setLevelFor(null)
            onNotice({ ok: msg })
            load()
          }}
        />
      )}
      {drawer && (
        <ProductDrawer
          product={drawer.product}
          kind={kind}
          businesses={businesses}
          defaultBusinessId={selected?.id ?? null}
          nextOrder={Math.max(0, ...(rows ?? []).map((r) => r.sort_order)) + 1}
          onClose={() => setDrawer(null)}
          onSaved={(msg) => {
            setDrawer(null)
            onNotice({ ok: msg })
            load()
          }}
        />
      )}
    </>
  )
}

/** A TagMango course's level (its other details come from TagMango and stay read only here) */
export function LevelDrawer({ course, groups, onClose, onSaved }: { course: ProductRow; groups: string[]; onClose: () => void; onSaved: (msg: string) => void }) {
  const [level, setLevel] = useState(String(course.level ?? 0))
  const [group, setGroup] = useState<string | null>(course.course_group ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save() {
    const n = Number(level)
    if (level.trim() === '' || !Number.isInteger(n) || n < 0) return setError('Enter a whole number, 0 or more.')
    setBusy(true)
    setError(null)
    const { error: e } = await db().from('products').update({ level: n, course_group: group?.trim() || null }).eq('id', course.id)
    if (e) {
      setBusy(false)
      return setError(e.message)
    }
    onSaved(`${course.name}: level ${n}${group?.trim() ? ` · ${group.trim()}` : ''}.`)
  }
  return (
    <Drawer
      open
      width={480}
      onClose={onClose}
      title={course.name}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Course level" description="This course comes from TagMango: its name and price are set there. Only its level and major course are set here.">
        <Label htmlFor="c-level">Level</Label>
        <TextInput id="c-level" type="number" min={0} step={1} value={level} onChange={(e) => setLevel(e.target.value)} autoFocus />
        <Hint>0 by default. A student shows under the highest level they’ve bought (Students → Board).</Hint>
      </FormSection>
      <FormSection title="Major course" description="Courses in the same major course (every batch / season) are counted together on the Dashboard. New TagMango courses join by name.">
        <Label htmlFor="c-group">Major course</Label>
        <SearchSelect id="c-group" value={group} onChange={setGroup} options={groups.map((g) => ({ value: g, label: g }))} placeholder="None" allowCustom />
        <Hint>Pick one, type a new name, or leave empty.</Hint>
      </FormSection>
    </Drawer>
  )
}
