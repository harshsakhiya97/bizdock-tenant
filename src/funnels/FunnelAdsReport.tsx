import { rpcAll } from '@/lib/fetchAll'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Modal } from '@/components/Modal'
import { Filter, List, Table2, Waypoints, TrendingDown, TrendingUp } from 'lucide-react'
import { funnelAdsReport, funnelFlow, funnelFlowDetail, type AdsReport, type FlowAd, type FlowDetail, type FunnelFlow as Flow } from '@/meta/api'
import { funnelGoogleDays } from '@/google/api'
import { FunnelFlow } from './FunnelFlow'
import { FunnelScorecard, type MarketingOpen, type PodRow } from './FunnelScorecard'
import { listPodBoard, POD_STEPS, STUDIO_VISIT_KEYS, type PodFacts, type PodStep } from './podSteps'
import { listStudioVisits, type StudioVisitFacts } from '@/meetings/api'
import { StatRecords, type StatShow } from '@/components/StatRecords'
import { FunnelLeadFlow, type FlowLead } from './FunnelLeadFlow'
import { MetaSync } from './MetaSync'
import { DateRangePicker, type Range } from '@/components/DateRange'
import { useTenant } from '@/tenant/useTenant'
import { db } from '@/lib/supabase'
import { Select } from '@/components/Field'

const inr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const iso = (d: Date) => d.toLocaleDateString('en-CA')
const at = (s: string) => new Date(`${s}T00:00:00`)
const short = (s: string) => at(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
/** a lead's day: its creation date in India time */
/** '14:30' → '2:30 pm' */
const clockOf = (t: string) => (t ? new Date(2000, 0, 1, Number(t.slice(0, 2)), Number(t.slice(3, 5))).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '')
export const leadDay = (ts: string) => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

type By = 'day' | 'week' | 'month'
type Row = {
  key: string
  label: string
  sub?: string
  spend: number
  gst: number
  leads: number
  booked: number
  showed: number
  paid: number
  closed: number
  invoiced: number
  received: number
  ls: Lead[]
}
type Lead = { id: string; created_at: string; stage_id?: string | null; next_follow_up_at?: string | null; utm_source?: string | null; utm_campaign?: string | null; is_archived?: boolean; phone?: string | null; email?: string | null; temperature?: string | null; first_name?: string | null; last_name?: string | null }
/** what tells where a lead came from: its UTM fields, the page URL it filled the form on, the ad click ids, the ad campaign */
type AdLead = {
  utm_source?: string | null
  utm_medium?: string | null
  extra?: Record<string, unknown> | null
  fbclid?: string | null
  gclid?: string | null
  ad_campaign?: string | null
}
const FB_UTM = new Set(['fb', 'ig', 'facebook', 'instagram', 'meta', 'an', 'msg', 'messenger', 'threads', 'th'])
const GOOGLE_UTM = new Set(['google', 'adwords', 'gads', 'googleads', 'google_ads', 'youtube', 'yt', 'gdn'])
/** a UTM source → Facebook / Google (google-maps, google-business … are organic) */
const utmPlatform = (v: string | null | undefined): 'fb' | 'google' | null => {
  const x = String(v ?? '').trim().toLowerCase()
  if (!x) return null
  if (FB_UTM.has(x)) return 'fb'
  if (GOOGLE_UTM.has(x)) return 'google'
  return null
}
/** the ad campaigns by name: Meta or Google (Integrations → their campaigns), to place a lead that only has a campaign name */
const campaignPlatform = new Map<string, 'fb' | 'google'>()
let campaignsFor = ''
export async function loadCampaignPlatforms(tenantId: string) {
  if (campaignsFor === tenantId) return
  const [m, g] = await Promise.all([
    db().from('meta_campaigns').select('name').eq('tenant_id', tenantId),
    db().from('google_campaigns').select('name').eq('tenant_id', tenantId),
  ])
  campaignPlatform.clear()
  for (const r of (m.data ?? []) as { name: string | null }[]) if (r.name) campaignPlatform.set(r.name.trim().toLowerCase(), 'fb')
  for (const r of (g.data ?? []) as { name: string | null }[]) if (r.name) campaignPlatform.set(r.name.trim().toLowerCase(), 'google')
  campaignsFor = tenantId
}
/** the page URL the form was filled on (Webhooks: the "page" field) */
const pageUrl = (l: AdLead) => {
  const e = l.extra ?? {}
  const hit = Object.entries(e).find(([k, v]) => /^(page|page_url|url|landing_page|referrer)$/i.test(k.trim()) && typeof v === 'string' && /^https?:/i.test(v))
  return hit ? String(hit[1]) : ''
}
/**
 * Where a lead came from — an ad on Facebook / Instagram, an ad on Google, or organic (null). Any of these makes it an
 * ad lead: its UTM source; the UTM source / fbclid / gclid in the page URL it filled the form on; its own fbclid / gclid;
 * its ad campaign (by the campaign's platform); its UTM medium (paid_social → Facebook, cpc / ppc → Google).
 */
export function adPlatform(l: AdLead): 'fb' | 'google' | null {
  const own = utmPlatform(l.utm_source)
  if (own) return own
  const url = pageUrl(l)
  if (url) {
    try {
      const q = new URL(url).searchParams
      const fromPage = utmPlatform(q.get('utm_source'))
      if (fromPage) return fromPage
      if (q.get('fbclid')) return 'fb'
      if (q.get('gclid') || q.get('gbraid') || q.get('wbraid')) return 'google'
    } catch {
      /* not a URL */
    }
  }
  if (l.fbclid) return 'fb'
  if (l.gclid) return 'google'
  const camp = String(l.ad_campaign ?? '').trim().toLowerCase()
  if (camp && campaignPlatform.has(camp)) return campaignPlatform.get(camp)!
  const medium = String(l.utm_medium ?? '').trim().toLowerCase()
  if (medium === 'paid_social' || medium === 'paidsocial') return 'fb'
  if (medium === 'cpc' || medium === 'ppc' || medium === 'paid_search') return 'google'
  return null
}
/** an ad lead (Facebook / Instagram or Google) — see adPlatform */
const isAds = (l: AdLead) => adPlatform(l) !== null
export type Src = 'all' | 'fb' | 'google'
export const fromSrc = (l: AdLead, s: Src) => s === 'all' || adPlatform(l) === s
const who = (l: Lead) => [l.first_name, l.last_name].filter(Boolean).join(' ') || l.phone || 'Lead'
const last10 = (p: string | null | undefined) => {
  const d = (p ?? '').replace(/\D/g, '')
  return d.length >= 10 ? d.slice(-10) : ''
}
const mail = (e: string | null | undefined) => (e ?? '').trim().toLowerCase()
/** a % with its hover: a ÷ b */
const pct = (a: number, b: number, what: string) => <span title={`${what}: ${a} ÷ ${b}`}>{b ? `${((a / b) * 100).toFixed(1)}%` : '—'}</span>

/**
 * Funnel → Overview: the 3D funnel (Facebook reach → clicks → page views → leads → stages → revenue) and its numbers, for a
 * period; or the List: spend (without GST), leads (by their creation date) and CPL per day / week / month.
 */
export function FunnelAdsReport({
  funnelId,
  leads,
  range,
  setRange,
  src,
  setSrc,
  podcast,
  steps: stepList,
  wonIds,
}: {
  /** a Paid Podcast funnel: the Scorecard's Funnel section is opt-in → VSL → meetings → closed / not interested */
  podcast?: boolean
  /** the Funnel rows (default: Paid Podcast's) */
  steps?: PodStep[]
  /** the funnel's won stages */
  wonIds?: Set<string>
  funnelId: string
  leads?: Lead[] | null
  /** the period and the source: kept by the funnel page, so the Overview tiles follow them too */
  range: Range
  setRange: (r: Range) => void
  src: Src
  setSrc: (s: Src) => void
}) {
  const tenant = useTenant()
  const { from, to } = range
  const [reload, setReload] = useState(0)
  const [view, setView] = useState<'funnel' | 'scorecard' | 'flow' | 'list'>('funnel')
  const [by, setBy] = useState<By>('day')
  const [gDays, setGDays] = useState<{ day: string; spend: number; spend_gst: number }[]>([])
  useEffect(() => {
    funnelGoogleDays(tenant.id, funnelId, from, to).then(
      (g) => setGDays(g.days),
      () => setGDays([]),
    )
  }, [tenant.id, funnelId, from, to, reload])
  const [flow, setFlow] = useState<Flow | null | undefined>(undefined)
  const [report, setReport] = useState<AdsReport | null>(null)
  // with GST ÷ without, from Facebook's days (each ad account has its own GST %)
  const [gst, setGst] = useState(1.18)
  const navigate = useNavigate()
  const [show, setShow] = useState<{ r: Row; k: 'leads' | 'paid' | 'booked' | 'showed' | 'closed' | 'revenue' } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // the funnel's leads with a meeting (Booking) and with a meeting done (Showup)
  const [meet, setMeet] = useState<{ booked: Map<string, string>; showed: Map<string, string>; noshow?: Set<string> }>({ booked: new Map(), showed: new Map() })
  const ids = useMemo(() => (leads ?? []).map((l) => l.id), [leads])
  useEffect(() => {
    if (!ids.length) return
    let live = true
    void (async () => {
      // per lead: its first meeting (Booking) and its last meeting done (Show up), as 'YYYY-MM-DD HH:MM'
      const booked = new Map<string, string>()
      const showed = new Map<string, string>()
      const noshow = new Set<string>()
      for (let i = 0; i < ids.length; i += 300) {
        const { data } = await db()
          .from('meetings')
          .select('lead_id, status, meeting_date, start_time')
          .eq('tenant_id', tenant.id)
          .in('lead_id', ids.slice(i, i + 300))
        for (const m of (data ?? []) as { lead_id: string; status: string; meeting_date: string; start_time: string }[]) {
          if (m.status === 'cancelled') continue
          if (m.status === 'no_show') noshow.add(m.lead_id)
          const at = `${m.meeting_date} ${String(m.start_time).slice(0, 5)}`
          if (!booked.has(m.lead_id) || at < booked.get(m.lead_id)!) booked.set(m.lead_id, at)
          if (m.status === 'done' && (!showed.has(m.lead_id) || at > showed.get(m.lead_id)!)) showed.set(m.lead_id, at)
        }
      }
      if (live) setMeet({ booked, showed, noshow })
    })()
    return () => {
      live = false
    }
  }, [ids, tenant.id, reload])

  // Paid Podcast: the leads that sent a VSL form (Webhooks → Form step: VSL)
  // the leads with at least one follow-up done (Creative Studio's Follow-up step)
  const [fuDone, setFuDone] = useState<Set<string>>(new Set())
  const needFu = !!stepList?.some((s) => s.key === 'followup')
  useEffect(() => {
    if (!needFu) return
    let live = true
    listPodBoard(tenant.id).then(
      (m) => live && setFuDone(new Set([...m].filter(([, f]) => f.fu_done > 0).map(([id]) => id))),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [needFu, tenant.id, reload])
  // Studio Rental: each lead's Studio visits (planned / done / no-show), for its Studio visit steps
  const [visits, setVisits] = useState<Map<string, StudioVisitFacts>>(new Map())
  const needVisits = !!stepList?.some((s) => STUDIO_VISIT_KEYS.includes(s.key))
  useEffect(() => {
    if (!needVisits) return
    let live = true
    listStudioVisits(tenant.id).then(
      (m) => live && setVisits(m),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [needVisits, tenant.id, reload])
  const [vsl, setVsl] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!podcast) return
    let live = true
    void (async () => {
      const { data: hooks } = await db().from('funnel_webhooks').select('id').eq('funnel_id', funnelId).eq('step', 'vsl')
      const hookIds = ((hooks ?? []) as { id: string }[]).map((h) => h.id)
      const out = new Set<string>()
      if (hookIds.length) {
        for (let from = 0; ; from += 1000) {
          const { data } = await db().from('lead_submissions').select('lead_id').in('webhook_id', hookIds).not('lead_id', 'is', null).range(from, from + 999)
          for (const r of (data ?? []) as { lead_id: string }[]) out.add(r.lead_id)
          if (!data || data.length < 1000) break
        }
      }
      if (live) setVsl(out)
    })()
    return () => {
      live = false
    }
  }, [podcast, funnelId, reload])
  const [podShow, setPodShow] = useState<StatShow<Lead> | null>(null)

  // per lead: Razorpay payments (the funnel's products, else all) by phone / email, and invoice totals (bookings)
  const [money2, setMoney2] = useState<{ pays: Map<string, { n: number; amt: number; last: string }>; billed: Map<string, number> }>({ pays: new Map(), billed: new Map() })
  useEffect(() => {
    if (!ids.length) return
    let live = true
    void (async () => {
      const billed = new Map<string, number>()
      for (let i = 0; i < ids.length; i += 300) {
        const { data } = await db()
          .from('bookings')
          .select('lead_id, total_amount')
          .eq('tenant_id', tenant.id)
          .neq('status', 'cancelled')
          .in('lead_id', ids.slice(i, i + 300))
        for (const b of (data ?? []) as { lead_id: string; total_amount: number }[]) billed.set(b.lead_id, (billed.get(b.lead_id) ?? 0) + Number(b.total_amount || 0))
      }
      // every Razorpay payment (all accounts) from this funnel's leads, by phone or email (as Funnel → Payments)
      const rz = (await rpcAll<{ phone: string | null; email: string | null; amount: number; amount_refunded: number | null; description?: string | null; paid_at: string | null; status: string | null }>((offset, limit) => db().rpc('razorpay_payments_page', { p_tenant: tenant.id, p_offset: offset, p_limit: limit }))).filter((r) => r.status === 'captured' || r.status === 'refunded')
      const byPhone = new Map<string, string>()
      const byEmail = new Map<string, string>()
      for (const l of leads ?? []) {
        const p = last10(l.phone)
        if (p && !byPhone.has(p)) byPhone.set(p, l.id)
        const m = mail(l.email)
        if (m && !byEmail.has(m)) byEmail.set(m, l.id)
      }
      const pays = new Map<string, { n: number; amt: number; last: string }>()
      for (const x of (rz ?? []) as { phone: string | null; email: string | null; amount: number; amount_refunded: number; paid_at: string }[]) {
        const id = byPhone.get(last10(x.phone)) ?? byEmail.get(mail(x.email))
        if (!id) continue
        const c = pays.get(id) ?? { n: 0, amt: 0, last: '' }
        c.n++
        if (x.paid_at > c.last) c.last = x.paid_at
        c.amt += Number(x.amount || 0) - Number(x.amount_refunded || 0)
        pays.set(id, c)
      }
      if (live) setMoney2({ pays, billed })
    })()
    return () => {
      live = false
    }
  }, [ids, leads, funnelId, tenant.id, reload])

  useEffect(() => {
    setFlow(undefined)
    setReport(null)
    setError(null)
    funnelFlow(funnelId, from, to, src).then(setFlow, (e: Error) => setError(e.message))
    funnelAdsReport(funnelId, from, to).then(
      (r) => {
        setReport(r)
        const days = (r?.days ?? []).filter((d) => d.meta)
        const ex = days.reduce((t, d) => t + Number(d.spend), 0)
        const inc = days.reduce((t, d) => t + Number(d.spend_gst), 0)
        setGst(ex ? inc / ex : 1.18)
      },
      () => setGst(1.18),
    )
  }, [funnelId, from, to, reload, src])

  // every day / week (Mon–Sun) / month in the dates picked, with its spend and the leads created in it
  const rows = useMemo(() => {
    if (!from || !to) return [] as Row[]
    const spend = new Map<string, { s: number; g: number }>()
    const addSpend = (day: string, s: number, g: number) => {
      const x = spend.get(day) ?? { s: 0, g: 0 }
      x.s += s
      x.g += g
      spend.set(day, x)
    }
    if (src !== 'google') for (const d of report?.days ?? []) addSpend(d.day, Number(d.spend) || 0, Number(d.spend_gst) || 0)
    if (src !== 'fb') for (const d of gDays) addSpend(d.day, d.spend, d.spend_gst)
    const made = new Map<string, { n: number; b: number; s: number; p: number; c: number; inv: number; rec: number; ls: Lead[] }>()
    for (const l of leads ?? []) {
      if (l.is_archived || !fromSrc(l, src)) continue
      const d = leadDay(l.created_at)
      if (d < from || d > to) continue
      const c = made.get(d) ?? { n: 0, b: 0, s: 0, p: 0, c: 0, inv: 0, rec: 0, ls: [] as Lead[] }
      c.n++
      c.ls.push(l)
      c.p += money2.pays.get(l.id)?.n ?? 0
      c.rec += money2.pays.get(l.id)?.amt ?? 0
      c.inv += money2.billed.get(l.id) ?? 0
      if (l.temperature === 'closed') c.c++
      if (meet.booked.has(l.id)) c.b++
      if (meet.showed.has(l.id)) c.s++
      made.set(d, c)
    }
    const out = new Map<string, Row>()
    for (let d = at(from); iso(d) <= to; d.setDate(d.getDate() + 1)) {
      const day = iso(d)
      let key = day
      let label = at(day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
      let sub: string | undefined = at(day).toLocaleDateString('en-IN', { weekday: 'long' })
      if (by === 'week') {
        const mon = new Date(d)
        mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7))
        const sun = new Date(mon)
        sun.setDate(sun.getDate() + 6)
        const a = iso(mon) < from ? from : iso(mon)
        const b = iso(sun) > to ? to : iso(sun)
        key = iso(mon)
        label = `${short(a)} – ${short(b)}`
        sub = a.slice(0, 4) === b.slice(0, 4) ? a.slice(0, 4) : undefined
      } else if (by === 'month') {
        key = day.slice(0, 7)
        label = at(day).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
        sub = undefined
      }
      const r = out.get(key) ?? { key, label, sub, spend: 0, gst: 0, leads: 0, booked: 0, showed: 0, paid: 0, closed: 0, invoiced: 0, received: 0, ls: [] }
      r.spend += spend.get(day)?.s ?? 0
      r.gst += spend.get(day)?.g ?? 0
      r.leads += made.get(day)?.n ?? 0
      r.booked += made.get(day)?.b ?? 0
      r.showed += made.get(day)?.s ?? 0
      r.paid += made.get(day)?.p ?? 0
      r.closed += made.get(day)?.c ?? 0
      r.invoiced += made.get(day)?.inv ?? 0
      r.received += made.get(day)?.rec ?? 0
      r.ls = r.ls.concat(made.get(day)?.ls ?? [])
      out.set(key, r)
    }
    // newest first
    return [...out.values()].reverse()
  }, [report, gDays, src, leads, meet, money2, from, to, by])
  const total = rows.reduce(
    (t, r) => ({
      ...t,
      spend: t.spend + r.spend,
      gst: t.gst + r.gst,
      leads: t.leads + r.leads,
      booked: t.booked + r.booked,
      showed: t.showed + r.showed,
      paid: t.paid + r.paid,
      closed: t.closed + r.closed,
      invoiced: t.invoiced + r.invoiced,
      received: t.received + r.received,
      ls: t.ls.concat(r.ls),
    }),
    { key: 'total', label: 'Total', spend: 0, gst: 0, leads: 0, booked: 0, showed: 0, paid: 0, closed: 0, invoiced: 0, received: 0, ls: [] } as Row,
  )
  // leads vs the row before it in time (the next row down, newest first)
  const trend = (i: number) => {
    const prev = rows[i + 1]
    if (!prev) return <span className="muted">—</span>
    const a = rows[i].leads
    const b = prev.leads
    if (a === b) return <span className="muted">0%</span>
    if (!b)
      return (
        <span className="trend-up" title={`${b} → ${a} leads`}>
          <TrendingUp size={14} /> new
        </span>
      )
    const up = a > b
    return (
      <span className={up ? 'trend-up' : 'trend-down'} title={`${b} → ${a} leads`}>
        {up ? <TrendingUp size={14} /> : <TrendingDown size={14} />} {Math.abs(((a - b) / b) * 100).toFixed(0)}%
      </span>
    )
  }
  // hover: the leads behind a count / amount (with their amount where there is one)
  const MAX = 40
  const list = (lines: string[]) => (lines.length > MAX ? [...lines.slice(0, MAX), `… and ${lines.length - MAX} more`] : lines).join('\n')
  const rev = (l: Lead) => (money2.billed.get(l.id) ?? 0) + (money2.pays.get(l.id)?.amt ?? 0)
  type K = 'leads' | 'paid' | 'booked' | 'showed' | 'closed' | 'revenue'
  const pickOf = (k: K) =>
    ({
      leads: () => true,
      paid: (l: Lead) => !!money2.pays.get(l.id)?.n,
      booked: (l: Lead) => meet.booked.has(l.id),
      showed: (l: Lead) => meet.showed.has(l.id),
      closed: (l: Lead) => l.temperature === 'closed',
      revenue: (l: Lead) => rev(l) > 0,
    })[k]
  const tip = (r: Row, k: K) => {
    const pick = {
      leads: () => true,
      paid: (l: Lead) => !!money2.pays.get(l.id)?.n,
      booked: (l: Lead) => meet.booked.has(l.id),
      showed: (l: Lead) => meet.showed.has(l.id),
      closed: (l: Lead) => l.temperature === 'closed',
      revenue: (l: Lead) => rev(l) > 0,
    }[k]
    return list(
      r.ls.filter(pick).map((l) => {
        if (k === 'paid') {
          const p = money2.pays.get(l.id)!
          return `${who(l)} — ${p.n} payment${p.n === 1 ? '' : 's'}, ${inr(p.amt)}`
        }
        if (k === 'revenue') {
          const inv = money2.billed.get(l.id) ?? 0
          const rz = money2.pays.get(l.id)?.amt ?? 0
          return `${who(l)} — ${inr(inv + rz)}${inv && rz ? ` (${inr(inv)} invoices + ${inr(rz)} Razorpay)` : rz ? ' (Razorpay)' : ' (invoices)'}`
        }
        return rev(l) ? `${who(l)} — ${inr(rev(l))}` : who(l)
      }),
    )
  }
  // click: the same leads in a list
  const open = (r: Row, k: K) => () => setShow({ r, k })
  const n = (v: number, r: Row, k: K) =>
    v ? (
      <span title={tip(r, k)} onClick={open(r, k)}>
        {v}
      </span>
    ) : (
      <span className="muted">0</span>
    )
  const cells = (r: Row) => (
    <>
      <td className="num">{cpl(r.gst, r.spend, r.leads, open(r, 'leads'))}</td>
      <td className="num">{n(r.paid, r, 'paid')}</td>
      <td className="num">{cpl(r.gst, r.spend, r.paid, open(r, 'paid'))}</td>
      <td className="num">{n(r.booked, r, 'booked')}</td>
      <td className="num">{cpl(r.gst, r.spend, r.booked, open(r, 'booked'))}</td>
      <td className="num">{n(r.showed, r, 'showed')}</td>
      <td className="num">{cpl(r.gst, r.spend, r.showed, open(r, 'showed'))}</td>
      <td className="num">{n(r.closed, r, 'closed')}</td>
      <td className="num">
        {r.invoiced + r.received ? (
          <span title={`${inr(r.invoiced)} invoices + ${inr(r.received)} Razorpay\n\n${tip(r, 'revenue')}`} onClick={open(r, 'revenue')}>
            {inr(r.invoiced + r.received)}
          </span>
        ) : (
          <span className="muted">—</span>
        )}
      </td>
      <td className="num">{pct(r.paid, r.leads, 'Payments ÷ leads')}</td>
      <td className="num">{pct(r.booked, r.paid, 'Bookings ÷ payments')}</td>
      <td className="num">{pct(r.showed, r.booked, 'Show ups ÷ bookings')}</td>
    </>
  )
  // Lead flow: the period's leads (by creation date, the source picked)
  const periodLeads = useMemo(
    () => (leads ?? []).filter((l) => !l.is_archived && fromSrc(l, src) && leadDay(l.created_at) >= from && leadDay(l.created_at) <= to),
    [leads, src, from, to],
  )
  const podRows = useMemo<PodRow[] | undefined>(() => {
    if (!podcast) return undefined
    const won = wonIds ?? new Set<string>()
    const facts = (l: Lead): PodFacts => {
      const v = visits.get(l.id)
      return { vsl: vsl.has(l.id), booked: meet.booked.has(l.id), done: meet.showed.has(l.id), noshow: !!meet.noshow?.has(l.id), fu: fuDone.has(l.id), sv: !!v?.planned, svDone: !!v?.done, svNoShow: !!v?.noshow }
    }
    const steps: [string, (l: Lead) => boolean][] = (stepList ?? POD_STEPS).map((st) => [st.label, (l: Lead) => st.pick(l, facts(l), won)])
    const ads = periodLeads.filter((l) => isAds(l))
    const org = periodLeads.filter((l) => !isAds(l))
    const dt = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    const open = (title: string, rows: Lead[]) =>
      setPodShow({
        title,
        rows,
        cols: [
          { label: 'Lead', render: (l) => <><b>{who(l)}</b>{l.phone && <div className="muted small">{l.phone}</div>}</> },
          { label: 'Lead date', render: (l) => <span className="nowrap">{dt(l.created_at)}</span> },
          { label: 'Category', render: (l) => (l.temperature ? l.temperature.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '—') },
        ],
      })
    return steps.map(([label, pick]) => {
      const cell = (set: Lead[], col: string) => {
        const rows = set.filter(pick)
        return { n: rows.length, of: set.length, open: () => open(`${label} · ${col}`, rows) }
      }
      return { label, ads: cell(ads, 'Ads'), organic: cell(org, 'Organic'), total: cell(periodLeads, 'Total') }
    })
  }, [podcast, stepList, wonIds, vsl, meet, fuDone, visits, periodLeads])
  // Scorecard → Marketing: the ads and the leads behind each number (loaded when the Scorecard is open)
  const [detail, setDetail] = useState<FlowDetail | null>(null)
  const [adShow, setAdShow] = useState<StatShow<FlowAd> | null>(null)
  useEffect(() => {
    if (view !== 'scorecard') return
    let live = true
    setDetail(null)
    funnelFlowDetail(funnelId, from, to, src).then(
      (d) => live && setDetail(d),
      () => live && setDetail(null),
    )
    return () => {
      live = false
    }
  }, [view, funnelId, from, to, src, reload])
  const marketingOpen = useMemo<MarketingOpen | undefined>(() => {
    if (!detail) return undefined
    const byId = new Map((leads ?? []).map((l) => [l.id, l]))
    const dt = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    const n = (v: number | null) => (v == null ? '—' : Number(v).toLocaleString('en-IN'))
    const per = (a: number, b: number | null, k = 1) => (b ? inr((a / b) * k) : '—')
    const lpvCol = src === 'fb'
    return {
      ads: (metric) =>
        setAdShow({
          title: `${metric} · ${detail.ads.length === 1 ? 'the ad' : 'each ad'}`,
          rows: detail.ads,
          cols: [
            {
              label: 'Ad',
              render: (a) => (
                <>
                  <b>{a.ad || a.campaign || '—'}</b>
                  <div className="muted small">
                    {a.platform}
                    {a.ad && a.campaign ? ` · ${a.campaign}` : ''}
                    {a.group ? ` · ${a.group}` : ''}
                  </div>
                </>
              ),
            },
            { label: 'Spent', num: true, render: (a) => <span title={`${inr(a.spend_gst)} with GST`}>{inr(a.spend)}</span> },
            { label: 'Impressions', num: true, render: (a) => n(a.impressions) },
            { label: 'CPM', num: true, render: (a) => per(a.spend, a.impressions, 1000) },
            { label: 'Link clicks', num: true, render: (a) => n(a.clicks) },
            { label: 'CTR', num: true, render: (a) => (a.impressions ? `${((Number(a.clicks ?? 0) / a.impressions) * 100).toFixed(1)}%` : '—') },
            { label: 'CPC', num: true, render: (a) => per(a.spend, a.clicks) },
            ...(lpvCol ? [{ label: 'LP views', num: true, render: (a: FlowAd) => n(a.lpv) }] : []),
          ],
        }),
      leads: (col, metric) => {
        const rows = detail.leads
          .filter((x) => (col === 'total' ? true : col === 'ads' ? x.ads : !x.ads))
          .map((x) => byId.get(x.id))
          .filter((l): l is Lead => !!l)
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
        setPodShow({
          title: `${metric} · ${col === 'ads' ? 'Ads' : col === 'organic' ? 'Organic' : 'Total'}`,
          rows,
          cols: [
            { label: 'Lead', render: (l) => <><b>{who(l)}</b>{l.phone && <div className="muted small">{l.phone}</div>}</> },
            { label: 'Lead date', render: (l) => <span className="nowrap">{dt(l.created_at)}</span> },
            { label: 'Source', render: (l) => [l.utm_source, l.utm_campaign].filter(Boolean).join(' · ') || '—' },
            { label: 'Category', render: (l) => (l.temperature ? l.temperature.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '—') },
          ],
        })
      },
    }
  }, [detail, leads, src])
  const bookedSet = useMemo(() => new Set(meet.booked.keys()), [meet])
  const showedSet = useMemo(() => new Set(meet.showed.keys()), [meet])
  const revOf = useCallback((id: string) => (money2.billed.get(id) ?? 0) + (money2.pays.get(id)?.amt ?? 0), [money2])
  const money = (gstAmt: number, ex: number) => <span title={ex ? `${inr(gstAmt)} with GST (${inr(gstAmt - ex)} GST)` : undefined}>{ex ? inr(ex) : '—'}</span>
  const cpl = (gstAmt: number, ex: number, n: number, onClick?: () => void) =>
    n && gstAmt ? (
      <span title={`${inr(gstAmt / n)} with GST`} onClick={onClick}>
        {inr(ex / n)}
      </span>
    ) : (
      <span className="muted">—</span>
    )

  return (
    <section className="card card-pad stack" style={{ gap: 14 }}>
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <b>Funnel report</b>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          <MetaSync tenantId={tenant.id} onDone={() => setReload((n) => n + 1)} />
          {(
            <Select className="input input-sm filter-select" value={src} onChange={(e) => setSrc(e.target.value as Src)} aria-label="Ads">
              <option value="all">Overall (Facebook + Google)</option>
              <option value="fb">Facebook</option>
              <option value="google">Google</option>
            </Select>
          )}
          {view === 'list' && (
            <Select className="input input-sm filter-select" value={by} onChange={(e) => setBy(e.target.value as By)} aria-label="Group by">
              <option value="day">Day wise</option>
              <option value="week">Week wise</option>
              <option value="month">Month wise</option>
            </Select>
          )}
          <DateRangePicker value={range} onChange={setRange} />
          <div className="seg" role="group" aria-label="View">
            <button type="button" className={view === 'funnel' ? 'is-active' : undefined} onClick={() => setView('funnel')} title="Funnel">
              <Filter size={15} /> Funnel
            </button>
            <button type="button" className={view === 'scorecard' ? 'is-active' : undefined} onClick={() => setView('scorecard')} title="Scorecard">
              <Table2 size={15} /> Scorecard
            </button>
            <button type="button" className={view === 'flow' ? 'is-active' : undefined} onClick={() => setView('flow')} title="Lead flow">
              <Waypoints size={15} /> Lead flow
            </button>
            <button type="button" className={view === 'list' ? 'is-active' : undefined} onClick={() => setView('list')} title="List">
              <List size={15} /> List
            </button>
          </div>
        </div>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {view === 'funnel' && (
        <>
          {flow === undefined && !error && <div className="muted small">Loading…</div>}
          {flow === null && <div className="muted small">You can’t see this funnel’s report.</div>}
          {flow && (
            <>
              {!flow.linked && <div className="muted small">No {src === 'fb' ? 'Facebook' : src === 'google' ? 'Google' : 'Facebook or Google'} campaigns are added to this funnel yet ({src === 'google' ? 'Google Ads' : src === 'fb' ? 'Facebook Ads' : 'Facebook Ads / Google Ads'} tab), so there’s no ad reach or spend.</div>}
              {src !== 'all' && <div className="muted small">{src === 'fb' ? 'Facebook' : 'Google'}: the leads whose UTM source is {src === 'fb' ? 'fb / ig / facebook / instagram' : 'google / adwords / youtube'}.</div>}
              <FunnelFlow f={flow} gst={gst} />
            </>
          )}
        </>
      )}
      {view === 'scorecard' && (
        <>
          {flow === undefined && !error && <div className="muted small">Loading…</div>}
          {flow === null && <div className="muted small">You can’t see this funnel’s report.</div>}
          {flow && <FunnelScorecard f={flow} gst={gst} pod={podRows} open={marketingOpen} />}
          <StatRecords show={podShow} onClose={() => setPodShow(null)} rowKey={(l) => l.id} onRow={(l) => navigate(`/leads/${l.id}`)} />
          <StatRecords show={adShow} onClose={() => setAdShow(null)} rowKey={(a) => a.key} />
        </>
      )}
      {view === 'flow' && (
        <FunnelLeadFlow
          leads={periodLeads as FlowLead[]}
          isAds={isAds}
          booked={bookedSet}
          showed={showedSet}
          revenue={revOf}
        />
      )}
      {view === 'list' &&
        (!report && !error ? (
          <div className="muted small">Loading…</div>
        ) : (
          <>
            <div className="muted small">
              {src === 'all' ? 'Overall: Facebook + Google spend, every lead. ' : src === 'fb' ? 'Facebook: Facebook spend, the leads whose UTM source is fb / ig / facebook / instagram. ' : 'Google: Google spend, the leads whose UTM source is google / adwords / youtube. '}
              By the leads created in each row: Amount spent without GST (hover: with GST) · Lead trend = leads vs the row below · CPL / CPP / Cost per booking / Cost per show up = amount spent without GST ÷
              leads / payments / bookings / show ups · Payments = Razorpay payments (the funnel’s products in the Payments tab, else all) by those leads’ phone or email · Booking = those leads with a
              meeting · Show up = meeting done · Converted = marked Closed · Revenue = their invoices’ total + Razorpay received.
            </div>
            {/* every row, no paging */}
            {
              <div className="table-wrap">
                <table className="table table-compact funnel-list">
                  <thead>
                    <tr>
                      <th>{by === 'day' ? 'Date' : by === 'week' ? 'Week' : 'Month'}</th>
                      <th className="num">Amount</th>
                      <th className="num">Leads</th>
                      <th className="num">Lead trend</th>
                      <th className="num">CPL</th>
                      <th className="num">Payments</th>
                      <th className="num">CPP</th>
                      <th className="num">Booking</th>
                      <th className="num">Cost per booking</th>
                      <th className="num">Show up</th>
                      <th className="num">Cost per show up</th>
                      <th className="num">Converted</th>
                      <th className="num">Revenue</th>
                      <th className="num">Lead to payment</th>
                      <th className="num">Payment to booking</th>
                      <th className="num">Booking to show up</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={r.key}>
                        <td className="nowrap">
                          {r.label}
                          {r.sub && <div className="muted small">{r.sub}</div>}
                        </td>
                        <td className="num">{money(r.gst, r.spend)}</td>
                        <td className="num">{n(r.leads, r, 'leads')}</td>
                        <td className="num nowrap">{trend(i)}</td>
                        {cells(r)}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Total</th>
                      <th className="num">{money(total.gst, total.spend)}</th>
                      <th className="num">{n(total.leads, total, 'leads')}</th>
                      <th />
                      {cells(total)}
                    </tr>
                  </tfoot>
                </table>
              </div>
            }
          </>
        ))}
      {show && (
        <Modal
          open
          onClose={() => setShow(null)}
          width={820}
          title={`${{ leads: 'Leads', paid: 'Payments', booked: 'Booking', showed: 'Show up', closed: 'Converted', revenue: 'Revenue' }[show.k]} · ${show.r.label}`}
        >
          {(() => {
            const ls = show.r.ls.filter(pickOf(show.k))
            if (!ls.length) return <div className="muted small">No leads.</div>
            const sum = ls.reduce((t, l) => t + rev(l), 0)
            const dt = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
            const meetAt = (v?: string) =>
              v ? `${new Date(`${v.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · ${clockOf(v.slice(11))}` : '—'
            const none = <span className="muted">—</span>
            // the columns that matter for what was clicked
            type C = { label: string; num?: boolean; cell: (l: Lead) => ReactNode; foot?: ReactNode }
            const lead: C = {
              label: 'Lead',
              cell: (l) => (
                <>
                  <b>{who(l)}</b>
                  {(l.phone || l.email) && <div className="muted small">{[l.phone, l.email].filter(Boolean).join(' · ')}</div>}
                </>
              ),
              foot: `${ls.length} lead${ls.length === 1 ? '' : 's'}`,
            }
            const leadDate: C = { label: 'Lead date', cell: (l) => <span className="nowrap">{dt(l.created_at)}</span> }
            const revenue: C = { label: 'Revenue', num: true, cell: (l) => (rev(l) ? <b>{inr(rev(l))}</b> : none), foot: sum ? inr(sum) : '—' }
            const cols: C[] = {
              leads: [lead, leadDate],
              booked: [lead, leadDate, { label: 'Booking date', cell: (l: Lead) => <span className="nowrap">{meetAt(meet.booked.get(l.id))}</span> }],
              showed: [
                lead,
                leadDate,
                { label: 'Booking date', cell: (l: Lead) => <span className="nowrap">{meetAt(meet.booked.get(l.id))}</span> },
                { label: 'Show up date', cell: (l: Lead) => <span className="nowrap">{meetAt(meet.showed.get(l.id))}</span> },
              ],
              paid: [
                lead,
                leadDate,
                { label: 'Payment date', cell: (l: Lead) => <span className="nowrap">{money2.pays.get(l.id)?.last ? dt(money2.pays.get(l.id)!.last) : '—'}</span> },
                {
                  label: 'Paid',
                  num: true,
                  cell: (l: Lead) => {
                    const p = money2.pays.get(l.id)
                    return p?.n ? `${inr(p.amt)}${p.n > 1 ? ` · ${p.n}` : ''}` : none
                  },
                  foot: inr(ls.reduce((t, l) => t + (money2.pays.get(l.id)?.amt ?? 0), 0)),
                },
              ],
              closed: [lead, leadDate, revenue],
              revenue: [
                lead,
                leadDate,
                { label: 'Razorpay', num: true, cell: (l: Lead) => (money2.pays.get(l.id)?.n ? inr(money2.pays.get(l.id)!.amt) : none) },
                { label: 'Invoices', num: true, cell: (l: Lead) => (money2.billed.get(l.id) ? inr(money2.billed.get(l.id)!) : none) },
                revenue,
              ],
            }[show.k]
            return (
              <div className="table-wrap" style={{ maxHeight: '60vh', overflow: 'auto' }}>
                <table className="table table-compact">
                  <thead>
                    <tr>
                      {cols.map((c) => (
                        <th key={c.label} className={c.num ? 'num' : undefined}>
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ls.map((l) => (
                      <tr key={l.id} className="is-clickable" onClick={() => navigate(`/leads/${l.id}`)} title="Open the lead">
                        {cols.map((c) => (
                          <td key={c.label} className={c.num ? 'num nowrap' : undefined}>
                            {c.cell(l)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      {cols.map((c) => (
                        <th key={c.label} className={c.num ? 'num' : undefined}>
                          {c.foot}
                        </th>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )
          })()}
        </Modal>
      )}
    </section>
  )
}
