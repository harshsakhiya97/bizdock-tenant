import { useCallback, useEffect, useMemo, useState } from 'react'
import { MultiSelect } from '@/components/MultiSelect'
import { useNavigate } from 'react-router'
import { BadgeIndianRupee, Check, Copy, Download, Link2, MousePointerClick, Pencil, Plus, RefreshCw, ShoppingBag, Trash2, Users } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { defaultRange, DateRangePicker, type Range } from '@/components/DateRange'
import { Drawer } from '@/components/Drawer'
import { FormSection, Hint, Label, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { StatRecords, type StatShow } from '@/components/StatRecords'
import { TagInput } from '@/components/TagInput'
import { ConfirmModal, Empty, PageHead, SearchInput, StatCard } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { freshRange, useKept } from '@/lib/useKept'
import { listProducts } from '@/masters/api'
import { listMembers } from '@/team/api'
import { useTenant } from '@/tenant/useTenant'
import {
  cleanCode,
  codeTaken,
  linkBase,
  linkPurchases,
  linkRecords,
  linkStats,
  listLinks,
  newCode,
  removeLink,
  saveLink,
  searchStudents,
  type AffiliateLink,
  type LinkInput,
  type LinkStats,
} from './api'
import { cn } from '@/lib/cn'

const rs = (n: number | null | undefined) => `₹${Number(n ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const day = (d: string) => new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const fullName = (l: { first_name: string; last_name: string | null } | null) => (l ? [l.first_name, l.last_name].filter(Boolean).join(' ') : '')
const UTM_FIELDS = [
  ['utm_source', 'Source', 'instagram'],
  ['utm_medium', 'Medium', 'reel'],
  ['utm_campaign', 'Campaign', 'diwali-offer'],
  ['utm_content', 'Content', 'story-1'],
  ['utm_term', 'Term', ''],
] as const
const NO_STATS: LinkStats = { link_id: '', clicks: 0, orders: 0, students: 0, new_students: 0, revenue: 0 }
type Kind = 'clicks' | 'orders' | 'students' | 'new' | 'revenue'
/** a row in a number's list: a click, a purchase or a student */
type Rec = {
  key: string
  lead_id: string | null
  when: string
  student: string
  phone: string
  link: string
  course: string
  amount: number
  orders: number
  isNew: boolean
  device: string
  from: string
  app?: string
  kind?: string
  place?: string
  visit?: boolean | null
  bought?: { name: string; amount: number; after: string } | null
}
const clock = (d: string) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
/** what a click's browser says: the app it was opened in (or the browser), mobile / tablet / desktop, and the system with its version */
function uaInfo(ua: string | null) {
  if (!ua) return { app: '—', kind: '—', os: '—' }
  const app = /Instagram/i.test(ua)
    ? 'Instagram'
    : /FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)
      ? 'Facebook'
      : /WhatsApp/i.test(ua)
        ? 'WhatsApp'
        : /Telegram/i.test(ua)
          ? 'Telegram'
          : /LinkedInApp/i.test(ua)
            ? 'LinkedIn'
            : /Snapchat/i.test(ua)
              ? 'Snapchat'
              : /Twitter/i.test(ua)
                ? 'X (Twitter)'
                : /YouTube/i.test(ua)
                  ? 'YouTube'
                  : null
  const browser = /EdgA?\/|EdgiOS|Edg\//.test(ua)
    ? 'Edge'
    : /SamsungBrowser/.test(ua)
      ? 'Samsung Internet'
      : /OPR\/|Opera/.test(ua)
        ? 'Opera'
        : /Firefox|FxiOS/.test(ua)
          ? 'Firefox'
          : /CriOS|Chrome\//.test(ua)
            ? 'Chrome'
            : /Safari/.test(ua)
              ? 'Safari'
              : 'Other browser'
  const ios = ua.match(/(?:iPhone|iPad|iPod).*?OS (\d+)[_.](\d+)/)
  const android = ua.match(/Android (\d+(?:\.\d+)?)/)
  const mac = ua.match(/Mac OS X (\d+)[_.](\d+)/)
  const win = ua.match(/Windows NT (\d+\.\d+)/)
  const os = ios
    ? `${/iPad/.test(ua) ? 'iPad' : 'iPhone'} · iOS ${ios[1]}.${ios[2]}`
    : android
      ? `Android ${android[1]}`
      : mac
        ? `Mac · macOS ${mac[1]}.${mac[2]}`
        : win
          ? `Windows ${win[1] === '10.0' ? '10 / 11' : win[1]}`
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Other'
  const kind = /iPad|Tablet/i.test(ua) ? 'Tablet' : /Mobi|iPhone|Android/i.test(ua) ? 'Mobile' : 'Desktop'
  return { app: app ? `${app} app` : browser, kind, os }
}
/** how long after the click */
function after(from: string, to: string) {
  const m = Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60000))
  if (m < 60) return `${m} min`
  if (m < 60 * 24) return `${Math.round(m / 60)} h`
  return `${Math.round(m / 1440)} days`
}

/** Billing → Affiliate links: a link per course (+ tags, a team member or student, UTMs). A click opens TagMango's
 *  checkout with the UTMs and utm_id=<code>; TagMango keeps them on the order and the sync connects the purchase. */
export function AffiliateLinksPage() {
  const tenant = useTenant()
  const navigate = useNavigate()
  const { can, membership } = useAuth()
  const [links, setLinks] = useState<AffiliateLink[] | null>(null)
  const [stats, setStats] = useState<Map<string, LinkStats>>(new Map())
  const [members, setMembers] = useState<{ id: string; name: string }[]>([])
  const [courses, setCourses] = useState<{ id: string; name: string }[]>([])
  const [base, setBase] = useState('')
  const [q, setQ] = useKept(`aff.${tenant.id}.q`, '')
  const [course, setCourse] = useKept<string[]>(`aff.${tenant.id}.courses`, [])
  const [range, setRange] = useKept<Range>(`aff.${tenant.id}.range`, defaultRange, freshRange)
  const [editing, setEditing] = useState<AffiliateLink | 'new' | null>(null)
  const [report, setReport] = useState<AffiliateLink | null>(null)
  const [removing, setRemoving] = useState<AffiliateLink | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [nums, setNums] = useState<StatShow<Rec> | null>(null)

  const load = useCallback(() => {
    listLinks(tenant.id).then(setLinks, (e: Error) => setError(e.message))
  }, [tenant.id])
  useEffect(load, [load])
  useEffect(() => {
    linkStats(tenant.id, range.from || null, range.to || null).then(setStats, (e: Error) => setError(e.message))
  }, [tenant.id, range, links])
  useEffect(() => {
    void linkBase(tenant.id).then(setBase)
    listMembers(tenant.id).then(
      (m) => setMembers(m.filter((x) => !x.is_support && x.status === 'active').map((x) => ({ id: x.id, name: x.name }))),
      () => setMembers([]),
    )
    listProducts(tenant.id).then(
      (p) => setCourses(p.filter((x) => x.kind === 'product' && x.source === 'tagmango' && x.is_active).map((x) => ({ id: x.id, name: x.name }))),
      () => setCourses([]),
    )
  }, [tenant.id])

  const memberName = useMemo(() => new Map(members.map((m) => [m.id, m.name])), [members])
  const personOf = (l: AffiliateLink) => (l.member_id ? (memberName.get(l.member_id) ?? 'Team member') : l.lead_id ? fullName(l.leads) || 'Student' : '')
  const urlOf = (l: AffiliateLink) => `${base}${l.code}`
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (links ?? []).filter(
      (l) =>
        (!course.length || course.includes(l.product_id)) &&
        (!t ||
          [l.code, l.products?.name, personOf(l), ...l.tags, l.utm_source, l.utm_medium, l.utm_campaign, l.utm_content, l.utm_term].some((v) =>
            String(v ?? '')
              .toLowerCase()
              .includes(t),
          )),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [links, q, course, memberName])
  const st = (l: AffiliateLink) => stats.get(l.id) ?? NO_STATS
  const sum = shown.reduce(
    (a, l) => {
      const s = st(l)
      return {
        clicks: a.clicks + Number(s.clicks),
        orders: a.orders + Number(s.orders),
        students: a.students + Number(s.students),
        news: a.news + Number(s.new_students),
        revenue: a.revenue + Number(s.revenue),
      }
    },
    { clicks: 0, orders: 0, students: 0, news: 0, revenue: 0 },
  )

  /** click a number: what it counts (clicks, orders, students, new students, revenue), for one link or all shown */
  async function openNums(kind: Kind, only?: AffiliateLink) {
    const list = only ? [only] : shown
    const byId = new Map(list.map((l) => [l.id, l]))
    try {
      const { clicks, orders } = await linkRecords([...byId.keys()], range.from || null, range.to || null)
      const name = (o: (typeof orders)[number]) => fullName(o.leads) || '—'
      const head = only ? ` · ${only.code}` : ''
      const linkCol = only ? [] : [{ label: 'Link', render: (r: Rec) => <b>{r.link}</b> }]
      if (kind === 'clicks') {
        const rows: Rec[] = clicks.map((c) => ({
          key: String(c.id),
          lead_id: null,
          when: c.clicked_at,
          student: '',
          phone: '',
          link: byId.get(c.link_id)?.code ?? '',
          course: byId.get(c.link_id)?.products?.name ?? '',
          amount: 0,
          orders: 0,
          isNew: false,
          device: uaInfo(c.user_agent).os,
          from: c.referrer ? c.referrer.replace(/^https?:\/\//, '').replace(/\/.*$/, '') : 'Direct',
          app: uaInfo(c.user_agent).app,
          kind: uaInfo(c.user_agent).kind,
          place: [c.city, c.region, c.country].filter(Boolean).join(', ') || (c.geo_pending ? 'Finding…' : '—'),
          visit: c.first_visit,
          bought: c.bought ? { name: c.bought.name, amount: c.bought.amount, after: after(c.clicked_at, c.bought.at) } : null,
        }))
        // a click with a purchase opens the student
        rows.forEach((r, i) => (r.lead_id = clicks[i].bought?.lead_id ?? null))
        return setNums({
          title: `Clicks${head}`,
          rows,
          cols: [
            { label: 'Time', render: (r) => <span className="nowrap small">{when(r.when)}</span> },
            ...linkCol,

            { label: 'App / browser', render: (r) => <span className="small nowrap">{r.app}</span> },
            {
              label: 'Device',
              render: (r) => (
                <>
                  <span className="small nowrap">{r.kind}</span>
                  <div className="muted small nowrap">{r.device}</div>
                </>
              ),
            },
            { label: 'Location', render: (r) => <span className={r.place === '—' || r.place === 'Finding…' ? 'muted small' : 'small'}>{r.place}</span> },
            {
              label: 'Visitor',
              render: (r) =>
                r.visit == null ? <span className="muted small">—</span> : r.visit ? <span className="badge badge-success">New</span> : <span className="badge badge-muted">Repeat</span>,
            },
            {
              label: 'Bought',
              render: (r) =>
                r.bought ? (
                  <>
                    <b className="small">{r.bought.name}</b>
                    <div className="muted small nowrap">
                      {rs(r.bought.amount)} · {r.bought.after} after
                    </div>
                  </>
                ) : (
                  <span className="muted small">{r.visit == null ? '—' : 'No'}</span>
                ),
            },
            { label: 'From', render: (r) => <span className="small">{r.from}</span> },
          ],
          foot: 'Location, visitor and bought are known for clicks from now on; older clicks show —. A row with a purchase opens the student.',
        })
      }
      if (kind === 'students' || kind === 'new') {
        const m = new Map<string, Rec>()
        for (const o of orders) {
          const k = o.lead_id ?? o.id
          const r = m.get(k) ?? {
            key: k,
            lead_id: o.lead_id,
            when: o.purchase_date,
            student: name(o),
            phone: o.leads?.phone ?? o.leads?.email ?? '',
            link: byId.get(o.affiliate_link_id)?.code ?? '',
            course: o.name,
            amount: 0,
            orders: 0,
            isNew: false,
            device: '',
            from: '',
          }
          r.orders += 1
          r.amount += Number(o.total_amount)
          r.isNew ||= !!o.is_first
          if (o.purchase_date > r.when) r.when = o.purchase_date
          m.set(k, r)
        }
        const rows = [...m.values()].filter((r) => kind === 'students' || r.isNew)
        return setNums({
          title: `${kind === 'new' ? 'New students' : 'Students'}${head}`,
          rows,
          cols: [
            {
              label: 'Student',
              render: (r) => (
                <>
                  <b>{r.student}</b>
                  <div className="muted small">{r.phone}</div>
                </>
              ),
            },
            { label: '', render: (r) => (r.isNew ? <span className="badge badge-success">New</span> : <span className="badge badge-muted">Returning</span>) },
            ...linkCol,
            { label: 'Last purchase', render: (r) => <span className="nowrap small">{day(r.when)}</span> },
            { label: 'Orders', num: true, render: (r) => r.orders },
            { label: 'Amount', num: true, render: (r) => rs(r.amount) },
          ],
          foot: 'New: their first paid purchase came through the link.',
        })
      }
      const rows: Rec[] = orders.map((o) => ({
        key: o.id,
        lead_id: o.lead_id,
        when: o.purchase_date,
        student: name(o),
        phone: o.leads?.phone ?? o.leads?.email ?? '',
        link: byId.get(o.affiliate_link_id)?.code ?? '',
        course: o.name,
        amount: Number(o.total_amount),
        orders: 1,
        isNew: !!o.is_first,
        device: '',
        from: '',
      }))
      setNums({
        title: `${kind === 'revenue' ? 'Revenue' : 'Orders'}${head}`,
        rows,
        cols: [
          { label: 'Date', render: (r) => <span className="nowrap small">{day(r.when)}</span> },
          {
            label: 'Student',
            render: (r) => (
              <>
                <b>{r.student}</b>
                {r.isNew && (
                  <span className="badge badge-success" style={{ marginLeft: 6 }}>
                    New
                  </span>
                )}
                <div className="muted small">{r.phone}</div>
              </>
            ),
          },
          ...linkCol,
          { label: 'Course', render: (r) => <span className="small">{r.course}</span> },
          { label: 'Amount', num: true, render: (r) => rs(r.amount) },
        ],
        foot: kind === 'revenue' ? `Total ${rs(rows.reduce((a, r) => a + r.amount, 0))} (with GST)` : undefined,
      })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function copy(l: AffiliateLink) {
    void navigator.clipboard.writeText(urlOf(l))
    setCopied(l.id)
    window.setTimeout(() => setCopied((c) => (c === l.id ? null : c)), 1500)
  }
  /** one link's clicks as a file: who clicked (app, device, place, new or repeat), what they bought, new student or not, the amount.
      Purchases made through the link without a recorded click come after them. */
  async function exportLink(l: AffiliateLink) {
    try {
      const { clicks, orders } = await linkRecords([l.id], range.from || null, range.to || null)
      const byLead = new Map<string, (typeof orders)[number][]>()
      for (const o of orders) if (o.lead_id) byLead.set(o.lead_id, [...(byLead.get(o.lead_id) ?? []), o])
      const out: unknown[][] = [
        ['Clicked at', 'App / browser', 'Device', 'System', 'Location', 'Visitor', 'From', 'Bought', 'Student', 'Phone', 'Email', 'Student type', 'Revenue', 'Bought after'],
      ]
      const used = new Set<string>()
      for (const c of clicks) {
        const u = uaInfo(c.user_agent)
        const b = c.bought
        const os = b?.lead_id ? (byLead.get(b.lead_id) ?? []) : []
        os.forEach((o) => used.add(o.id))
        const lead = os[0]?.leads
        out.push([
          when(c.clicked_at),
          u.app,
          u.kind,
          u.os,
          [c.city, c.region, c.country].filter(Boolean).join(', '),
          c.first_visit == null ? '' : c.first_visit ? 'New' : 'Repeat',
          c.referrer ? c.referrer.replace(/^https?:\/\//, '').replace(/\/.*$/, '') : 'Direct',
          b ? 'Yes' : 'No',
          b?.name ?? '',
          lead?.phone ?? '',
          lead?.email ?? '',
          b ? (os.some((o) => o.is_first) ? 'New student' : 'Existing student') : '',
          b ? b.amount : '',
          b ? after(c.clicked_at, b.at) : '',
        ])
      }
      for (const o of orders) {
        if (used.has(o.id)) continue
        out.push(['', '', '', '', '', '', 'No click recorded', 'Yes', fullName(o.leads), o.leads?.phone ?? '', o.leads?.email ?? '', o.is_first ? 'New student' : 'Existing student', Number(o.total_amount), ''])
      }
      downloadCsv(out, `affiliate-${l.code}`)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  function exportCsv() {
    const out: unknown[][] = [
      ['Link', 'Code', 'Course', 'Person', 'Tags', 'UTM source', 'UTM medium', 'UTM campaign', 'UTM content', 'UTM term', 'Clicks', 'Orders', 'Students', 'New students', 'Revenue', 'Created'],
    ]
    for (const l of shown) {
      const s = st(l)
      out.push([
        urlOf(l),
        l.code,
        l.products?.name ?? '',
        personOf(l),
        l.tags.join(', '),
        l.utm_source,
        l.utm_medium,
        l.utm_campaign,
        l.utm_content,
        l.utm_term,
        s.clicks,
        s.orders,
        s.students,
        s.new_students,
        s.revenue,
        day(l.created_at),
      ])
    }
    downloadCsv(out, 'affiliate-links')
  }

  return (
    <>
      <PageHead
        title="Affiliate links"
        subtitle="A link for a course, with tags, a team member or student and UTMs. Purchases made through it are connected to it."
        onExport={exportCsv}
        actions={
          can('affiliates', 'add') && (
            <Button onClick={() => setEditing('new')}>
              <Plus size={15} /> New link
            </Button>
          )
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      {ok && <div className="alert alert-success">{ok}</div>}
      <div className="stat-grid">
        <StatCard
          icon={MousePointerClick}
          tone="info"
          value={sum.clicks.toLocaleString('en-IN')}
          label="Clicks"
          hint={`${shown.length} link${shown.length === 1 ? '' : 's'}`}
          onClick={() => void openNums('clicks')}
        />
        <StatCard
          icon={ShoppingBag}
          tone="brand"
          value={sum.orders.toLocaleString('en-IN')}
          label="Orders"
          hint={sum.clicks ? `${((sum.orders / sum.clicks) * 100).toFixed(1)}% of clicks` : 'through these links'}
          onClick={() => void openNums('orders')}
        />
        <StatCard
          icon={Users}
          tone="warning"
          value={sum.students.toLocaleString('en-IN')}
          label="Students"
          hint={`${sum.news.toLocaleString('en-IN')} new`}
          onClick={() => void openNums('students')}
        />
        <StatCard icon={BadgeIndianRupee} tone="success" value={rs(sum.revenue)} label="Revenue" hint="with GST" onClick={() => void openNums('revenue')} />
      </div>
      <section className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Code, course, person, tag or UTM" value={q} onChange={setQ} width={280} />
          <div style={{ width: 260 }}>
            <MultiSelect value={course} onChange={setCourse} placeholder="All courses" noun="courses" options={courses.map((c) => ({ value: c.id, label: c.name }))} />
          </div>
          <DateRangePicker value={range} onChange={setRange} allDates />
        </div>
        {!links ? (
          <div className="empty">Loading…</div>
        ) : !shown.length ? (
          <Empty icon={Link2}>{links.length ? 'No links match these filters.' : 'No affiliate links yet.'}</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Link</th>
                  <th>Created</th>
                  <th>Course</th>
                  <th>Person</th>
                  <th>Tags &amp; UTMs</th>
                  <th className="num">Clicks</th>
                  <th className="num">Orders</th>
                  <th className="num">Students</th>
                  <th className="num">Revenue</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((l) => {
                  const s = st(l)
                  const utms = UTM_FIELDS.map(([k]) => l[k]).filter(Boolean)
                  return (
                    <tr key={l.id} className="is-clickable" onClick={() => setReport(l)}>
                      <td>
                        {/* the link (opens in a new tab) with a copy button, the code below in grey */}
                        <div className="nowrap" style={{ display: 'flex', alignItems: 'center', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                          <a href={urlOf(l)} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>
                            {urlOf(l).replace(/^https?:\/\//, '')}
                          </a>
                          <button type="button" className="btn btn-ghost btn-sm" title="Copy link" onClick={() => copy(l)}>
                            {copied === l.id ? <Check size={14} /> : <Copy size={14} />}
                          </button>
                        </div>
                        <div className="muted small">{l.code}</div>
                      </td>
                      <td className="nowrap">
                        {day(l.created_at)}
                        <div className="muted small">{clock(l.created_at)}</div>
                      </td>
                      <td className="small">{l.products?.name ?? '—'}</td>
                      <td className="small">
                        {personOf(l) || '—'}
                        {(l.member_id || l.lead_id) && <div className="muted small">{l.member_id ? 'Team member' : 'Student'}</div>}
                      </td>
                      <td className="small">
                        {l.tags.map((t) => (
                          <span key={t} className="badge badge-brand" style={{ marginRight: 4 }}>
                            {t}
                          </span>
                        ))}
                        {!!utms.length && <div className="muted small">{utms.join(' · ')}</div>}
                        {!l.tags.length && !utms.length && '—'}
                      </td>
                      <td className="num" onClick={(e) => e.stopPropagation()}>
                        <NumBtn n={s.clicks} onClick={() => void openNums('clicks', l)}>
                          {Number(s.clicks).toLocaleString('en-IN')}
                        </NumBtn>
                      </td>
                      <td className="num" onClick={(e) => e.stopPropagation()}>
                        <NumBtn n={s.orders} onClick={() => void openNums('orders', l)}>
                          {Number(s.orders).toLocaleString('en-IN')}
                        </NumBtn>
                      </td>
                      <td className="num" onClick={(e) => e.stopPropagation()}>
                        <NumBtn n={s.students} onClick={() => void openNums('students', l)}>
                          {Number(s.students).toLocaleString('en-IN')}
                        </NumBtn>
                        {Number(s.new_students) > 0 && (
                          <div className="small">
                            <NumBtn n={s.new_students} onClick={() => void openNums('new', l)}>
                              {s.new_students} new
                            </NumBtn>
                          </div>
                        )}
                      </td>
                      <td className="num" onClick={(e) => e.stopPropagation()}>
                        <NumBtn n={s.revenue} onClick={() => void openNums('revenue', l)}>
                          <b>{rs(s.revenue)}</b>
                        </NumBtn>
                      </td>
                      <td className="nowrap" onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="btn btn-ghost btn-sm" title="Export clicks & purchases" onClick={() => void exportLink(l)}>
                          <Download size={14} />
                        </button>
                        {can('affiliates', 'edit') && (
                          <button type="button" className="btn btn-ghost btn-sm" title="Edit" onClick={() => setEditing(l)}>
                            <Pencil size={14} />
                          </button>
                        )}
                        {can('affiliates', 'delete') && (
                          <button type="button" className="btn btn-ghost btn-sm" title="Delete" onClick={() => setRemoving(l)}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && (
        <LinkDrawer
          link={editing === 'new' ? null : editing}
          tenantId={tenant.id}
          base={base}
          memberId={membership?.id ?? null}
          courses={courses}
          members={members}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null)
            setOk(msg)
            load()
          }}
        />
      )}
      <StatRecords show={nums} onClose={() => setNums(null)} rowKey={(r) => r.key} onRow={(r) => r.lead_id && navigate(`/leads/${r.lead_id}`)} />
      {report && <ReportDrawer link={report} url={urlOf(report)} person={personOf(report)} stats={st(report)} onClose={() => setReport(null)} onOpenLead={(id) => navigate(`/leads/${id}`)} />}
      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        busy={busy}
        title="Delete this link?"
        message={removing ? `${removing.code} stops working and leaves the list. Its clicks and the purchases it brought stay.` : ''}
        confirmLabel="Delete"
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return
          setBusy(true)
          try {
            await removeLink(removing.id)
            setOk(`Deleted ${removing.code}.`)
            setRemoving(null)
            load()
          } catch (e) {
            setError((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      />
    </>
  )
}

/** a number in the table that opens its list (0 stays plain) */
function NumBtn({ n, onClick, children }: { n: number; onClick: () => void; children: React.ReactNode }) {
  if (!Number(n)) return <span className="muted">{children}</span>
  return (
    <button type="button" className="link-btn" title="See the list" onClick={onClick}>
      {children}
    </button>
  )
}

function LinkDrawer({
  link,
  tenantId,
  base,
  memberId,
  courses,
  members,
  onClose,
  onSaved,
}: {
  link: AffiliateLink | null
  tenantId: string
  /** the fixed start of the link (domain/) */
  base: string
  memberId: string | null
  courses: { id: string; name: string }[]
  members: { id: string; name: string }[]
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const [f, setF] = useState<LinkInput>(() => ({
    code: link?.code ?? newCode(),
    product_id: link?.product_id ?? '',
    tags: link?.tags ?? [],
    member_id: link?.member_id ?? null,
    lead_id: link?.lead_id ?? null,
    utm_source: link?.utm_source ?? null,
    utm_medium: link?.utm_medium ?? null,
    utm_campaign: link?.utm_campaign ?? null,
    utm_content: link?.utm_content ?? null,
    utm_term: link?.utm_term ?? null,
  }))
  // the link's code: checked when the field is left (and before saving)
  const [check, setCheck] = useState<'idle' | 'checking' | 'ok' | 'taken' | 'short'>('idle')
  async function checkCode(raw: string) {
    const c = cleanCode(raw)
    setF((x) => ({ ...x, code: c }))
    if (link && c === link.code) return (setCheck('idle'), true)
    if (c.length < 3) return (setCheck('short'), false)
    setCheck('checking')
    try {
      const taken = await codeTaken(tenantId, c, link?.id)
      setCheck(taken ? 'taken' : 'ok')
      return !taken
    } catch {
      setCheck('idle')
      return true
    }
  }
  const [who, setWho] = useState<'none' | 'member' | 'student'>(link?.member_id ? 'member' : link?.lead_id ? 'student' : 'none')
  const [studentName, setStudentName] = useState(link?.lead_id ? `${fullName(link.leads)}${link.leads?.phone ? ` · ${link.leads.phone}` : ''}` : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<LinkInput>) => setF((x) => ({ ...x, ...patch }))
  // a course no longer active stays pickable on its own link
  const options = courses.some((c) => c.id === f.product_id) || !link ? courses : [{ id: link.product_id, name: link.products?.name ?? 'Course' }, ...courses]

  async function save() {
    if (!f.product_id) return setError('Pick the course.')
    if (!(await checkCode(f.code))) return setError('Pick another link: this one is already used or too short.')
    if (who === 'member' && !f.member_id) return setError('Pick the team member, or choose No one.')
    if (who === 'student' && !f.lead_id) return setError('Pick the student, or choose No one.')
    setBusy(true)
    setError(null)
    try {
      const clean = (v: string | null) => (v ?? '').trim() || null
      await saveLink(
        tenantId,
        memberId,
        {
          ...f,
          code: cleanCode(f.code),
          member_id: who === 'member' ? f.member_id : null,
          lead_id: who === 'student' ? f.lead_id : null,
          utm_source: clean(f.utm_source),
          utm_medium: clean(f.utm_medium),
          utm_campaign: clean(f.utm_campaign),
          utm_content: clean(f.utm_content),
          utm_term: clean(f.utm_term),
        },
        link?.id,
      )
      onSaved(link ? `Saved ${cleanCode(f.code)}.` : 'Link created. Copy it from the list.')
    } catch (e) {
      const m = (e as Error).message
      setError(/duplicate key|affiliate_links_code_key/.test(m) ? 'This link is already used. Try another.' : m)
      setBusy(false)
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      width={560}
      title={link ? `Edit link ${link.code}` : 'New affiliate link'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : link ? 'Save' : 'Create link'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Link">
        <Label htmlFor="aff-code" required>
          Link
        </Label>
        <div className={cn('wb-link', (check === 'taken' || check === 'short') && 'is-bad')}>
          <span className="wb-link-base">{base.replace(/^https?:\/\//, '')}</span>
          <input
            id="aff-code"
            className="wb-link-slug"
            value={f.code}
            maxLength={60}
            placeholder="diwali-offer"
            onChange={(e) => {
              setCheck('idle')
              set({ code: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-') })
            }}
            onBlur={() => void checkCode(f.code)}
          />
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            title="Make a new code"
            onClick={() => {
              const c = newCode()
              set({ code: c })
              void checkCode(c)
            }}
          >
            <RefreshCw size={14} /> Generate
          </button>
        </div>
        {check !== 'idle' && (
          <div className={cn('link-status', check === 'ok' && 'is-ok', (check === 'taken' || check === 'short') && 'is-bad')}>
            {check === 'checking'
              ? 'Checking…'
              : check === 'ok'
                ? '✓ Available'
                : check === 'short'
                  ? 'Too short: use at least 3 letters or numbers.'
                  : '✗ This link is already used. Try something else.'}
          </div>
        )}
        {link && f.code !== link.code && <Hint>Changing it stops the old link ({link.code}) from working.</Hint>}
        <Label htmlFor="aff-course" required>
          Course
        </Label>
        <SearchSelect
          id="aff-course"
          value={f.product_id || null}
          onChange={(v) => set({ product_id: v ?? '' })}
          placeholder="Pick a TagMango course"
          options={options.map((c) => ({ value: c.id, label: c.name }))}
        />
        <Label htmlFor="aff-tags">Tags</Label>
        <TagInput id="aff-tags" value={f.tags} onChange={(tags) => set({ tags })} />
      </FormSection>
      <FormSection title="Person" description="Optional: the team member or student who shares this link.">
        <div className="seg" style={{ marginBottom: 10 }}>
          {(
            [
              ['none', 'No one'],
              ['member', 'Team member'],
              ['student', 'Student'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" className={who === k ? 'is-active' : undefined} onClick={() => setWho(k)}>
              {label}
            </button>
          ))}
        </div>
        {who === 'member' && (
          <SearchSelect value={f.member_id} onChange={(v) => set({ member_id: v })} placeholder="Pick a team member" options={members.map((m) => ({ value: m.id, label: m.name }))} />
        )}
        {who === 'student' && (
          <StudentPick
            tenantId={tenantId}
            label={studentName}
            onPick={(id, label) => {
              set({ lead_id: id })
              setStudentName(label)
            }}
          />
        )}
      </FormSection>
      <FormSection title="UTMs" description="Optional. TagMango keeps them on the order, so each purchase shows where it came from.">
        <div className="form-grid">
          {UTM_FIELDS.map(([k, label, ph]) => (
            <div key={k}>
              <Label htmlFor={`aff-${k}`}>{label}</Label>
              <TextInput id={`aff-${k}`} value={f[k] ?? ''} placeholder={ph} onChange={(e) => set({ [k]: e.target.value } as Partial<LinkInput>)} />
            </div>
          ))}
        </div>
      </FormSection>
    </Drawer>
  )
}

/** A student by name, phone or email (searched as you type) */
export function StudentPick({ tenantId, label, onPick }: { tenantId: string; label: string; onPick: (id: string, label: string) => void }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Awaited<ReturnType<typeof searchStudents>>>([])
  useEffect(() => {
    if (q.trim().length < 2) return setRows([])
    const t = window.setTimeout(() => void searchStudents(tenantId, q).then(setRows, () => setRows([])), 300)
    return () => window.clearTimeout(t)
  }, [q, tenantId])
  return (
    <div className="stack" style={{ gap: 6 }}>
      {label && (
        <div className="small">
          Picked: <b>{label}</b>
        </div>
      )}
      <SearchInput placeholder="Search a student by name, phone or email" value={q} onChange={setQ} />
      {!!rows.length && (
        <div className="link-rows">
          {rows.map((r) => {
            const name = fullName(r) || 'Student'
            const text = `${name}${r.phone ? ` · ${r.phone}` : ''}`
            return (
              <div
                key={r.id}
                className="is-clickable"
                onClick={() => {
                  onPick(r.id, text)
                  setQ('')
                  setRows([])
                }}
              >
                <span>
                  <b>{name}</b> <span className="muted">{r.phone ?? r.email ?? ''}</span>
                </span>
                <span className="muted small">Pick</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** One link: its address, details and every purchase that came through it */
function ReportDrawer({
  link,
  url,
  person,
  stats,
  onClose,
  onOpenLead,
}: {
  link: AffiliateLink
  url: string
  person: string
  stats: LinkStats
  onClose: () => void
  onOpenLead: (id: string) => void
}) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof linkPurchases>> | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    linkPurchases(link.id).then(setRows, () => setRows([]))
  }, [link.id])
  const utms = UTM_FIELDS.filter(([k]) => link[k]).map(([k, label]) => [label, link[k]] as const)
  return (
    <Drawer open onClose={onClose} width={620} title={`Link ${link.code}`}>
      <FormSection title="Link">
        <div className="row" style={{ gap: 8 }}>
          <TextInput readOnly value={url} onFocus={(e) => e.target.select()} />
          <Button
            variant="outline"
            onClick={() => {
              void navigator.clipboard.writeText(url)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1500)
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <div className="link-rows" style={{ marginTop: 10 }}>
          <div>
            <span className="muted">Course</span>
            <b>{link.products?.name ?? '—'}</b>
          </div>
          {person && (
            <div>
              <span className="muted">{link.member_id ? 'Team member' : 'Student'}</span>
              <b>{person}</b>
            </div>
          )}
          {!!link.tags.length && (
            <div>
              <span className="muted">Tags</span>
              <b>{link.tags.join(', ')}</b>
            </div>
          )}
          {utms.map(([label, v]) => (
            <div key={label}>
              <span className="muted">UTM {label.toLowerCase()}</span>
              <b>{v}</b>
            </div>
          ))}
          <div>
            <span className="muted">Created</span>
            <b>{day(link.created_at)}</b>
          </div>
        </div>
      </FormSection>
      <FormSection title="In the dates picked">
        <div className="link-rows">
          <div>
            <span className="muted">Clicks</span>
            <b>{Number(stats.clicks).toLocaleString('en-IN')}</b>
          </div>
          <div>
            <span className="muted">Orders</span>
            <b>{Number(stats.orders).toLocaleString('en-IN')}</b>
          </div>
          <div>
            <span className="muted">Students</span>
            <b>
              {Number(stats.students).toLocaleString('en-IN')} ({stats.new_students} new)
            </b>
          </div>
          <div>
            <span className="muted">Revenue</span>
            <b>{rs(stats.revenue)}</b>
          </div>
        </div>
      </FormSection>
      <FormSection title="Purchases through this link" description="All dates.">
        {!rows ? (
          <div className="muted small">Loading…</div>
        ) : !rows.length ? (
          <div className="muted small">No purchases yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Student</th>
                  <th>Course</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.lead_id ? 'is-clickable' : undefined} onClick={() => r.lead_id && onOpenLead(r.lead_id)}>
                    <td className="nowrap small">{day(r.purchase_date)}</td>
                    <td>
                      <b>{fullName(r.leads) || '—'}</b>
                      <div className="muted small">{r.leads?.phone ?? ''}</div>
                    </td>
                    <td className="small">
                      {r.name}
                      {r.status === 'cancelled' && <div className="small tone-danger">Cancelled</div>}
                    </td>
                    <td className="num">{rs(r.total_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FormSection>
    </Drawer>
  )
}
