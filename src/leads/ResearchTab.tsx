import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Briefcase, Building2, ExternalLink, Globe, Link2, Loader2, RefreshCw, Search, UserRound } from 'lucide-react'
import { cn } from '@/lib/cn'
import { updateLeads } from './api'
import type { LeadRow } from './types'
import { isGoing, latestDoneResearch, latestResearch, startResearch, type Research } from './research'

type Sub = 'basic' | 'business' | 'professional' | 'personal' | 'links'
const SUBS: { id: Sub; label: string; icon: typeof Globe }[] = [
  { id: 'basic', label: 'Basic', icon: UserRound },
  { id: 'business', label: 'Business', icon: Building2 },
  { id: 'professional', label: 'Professional', icon: Briefcase },
  { id: 'personal', label: 'Personal', icon: Globe },
  { id: 'links', label: 'Links & sources', icon: Link2 },
]

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const has = (v: unknown) => (Array.isArray(v) ? v.length > 0 : v != null && String(v).trim() !== '')
const digits = (v: string | null | undefined) => String(v ?? '').replace(/\D/g, '').slice(-10)

/** a label / value row, left out when there's no value */
function Row({ label, value }: { label: string; value: unknown }) {
  if (!has(value)) return null
  return (
    <div className="rs-row">
      <span>{label}</span>
      <span>{Array.isArray(value) ? value.join(', ') : String(value)}</span>
    </div>
  )
}
function Card({ title, children, empty }: { title: string; children: ReactNode; empty?: boolean }) {
  return (
    <section className="rs-card">
      <h4>{title}</h4>
      {empty ? <div className="muted small">Nothing public found.</div> : children}
    </section>
  )
}
function Chips({ items }: { items: string[] }) {
  if (!items?.length) return null
  return (
    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
      {items.map((x) => (
        <span key={x} className="tag-chip tag-chip-sm">
          {x}
        </span>
      ))}
    </div>
  )
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function Profiles({ list }: { list: any[] }) {
  if (!list?.length) return <div className="muted small">No public profile found.</div>
  return (
    <div className="rs-profiles">
      {list.map((p, i) => (
        <a key={i} className="rs-profile" href={p.url} target="_blank" rel="noreferrer">
          <b>{p.platform || 'Profile'}</b>
          <span className="small">
            {p.handle || p.url}
            {p.followers ? ` · ${p.followers} followers` : ''}
          </span>
          {p.note && <span className="muted small">{p.note}</span>}
          <ExternalLink size={13} className="rs-ext" />
        </a>
      ))}
    </div>
  )
}

/**
 * Lead → Research: the lead's public business profile (their website + Google, by Gemini), in sub-tabs: Basic,

 * Business, Professional, Personal (only what they say in public), Links & sources. Only their public data.
 */
export function ResearchTab({ lead, canEdit, onLeadChanged }: { lead: LeadRow; canEdit: boolean; onLeadChanged: (patch: Partial<LeadRow>) => void }) {
  const [sub, setSub] = useState<Sub>('basic')
  const [last, setLast] = useState<Research | null | undefined>(undefined)
  const [shown, setShown] = useState<Research | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const l = await latestResearch(lead.id)
    setLast(l)
    setShown(l?.status === 'done' ? l : await latestDoneResearch(lead.id))
  }, [lead.id])
  useEffect(() => {
    void load()
  }, [load])
  // while a research runs: look again every 4 seconds
  const going = isGoing(last ?? null)
  useEffect(() => {
    if (!going) return
    const t = window.setInterval(() => void load(), 4000)
    return () => window.clearInterval(t)
  }, [going, load])

  async function again() {
    setError(null)
    const r = await startResearch(lead.id)
    if ('error' in r) return setError(r.error)
    void load()
  }

  const r = shown?.result ?? null

  // emails / phones found (their site + the AI), not on the lead yet
  const leadPhones = new Set([digits(lead.phone), digits(lead.whatsapp)].filter(Boolean))
  const foundEmails = [...new Set([...(shown?.website?.emails ?? []), ...((r?.basic?.public_emails as string[]) ?? [])].map((e) => e.toLowerCase()))].filter((e) => e && e !== (lead.email ?? '').toLowerCase())
  const foundPhones = [...new Set([...(shown?.website?.phones ?? []), ...((r?.basic?.public_phones as string[]) ?? [])])].filter((p) => digits(p).length === 10 && !leadPhones.has(digits(p)))
  async function addToLead(field: 'email' | 'whatsapp', value: string) {
    try {
      await updateLeads([lead.id], { [field]: value })
      onLeadChanged({ [field]: value } as Partial<LeadRow>)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="stack rs">
      <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
        <div className="stack" style={{ gap: 2 }}>
          <h3 className="lead-sec-title" style={{ margin: 0 }}>
            <Search size={17} /> Research
          </h3>
          <span className="muted small">
            Public information only — from their website and the web.
            {shown?.finished_at ? ` Researched ${when(shown.finished_at)}.` : ''}
          </span>
        </div>
        {canEdit && (
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void again()} disabled={going}>
              <RefreshCw size={14} /> {shown ? 'Research again' : 'Research now'}
            </button>
          </div>
        )}
      </div>

      {error && <div className="alert alert-error small">{error}</div>}
      {going && (
        <div className="rs-going">
          <Loader2 size={16} className="spin" /> Researching this lead (their website and Google)… usually 30 seconds to 3 minutes. You can keep working; it fills in by itself.
        </div>
      )}
      {last?.status === 'failed' && !going && <div className="alert alert-error small">Last research failed: {last.error ?? 'unknown error'}</div>}
      {last === undefined ? (
        <div className="muted small">Loading…</div>
      ) : !shown ? (
        !going && <div className="muted small">No research yet.</div>
      ) : (
        <>
          {shown.search_used === false && <div className="alert small">Web search was not used for this research (the AI key isn’t allowed to search): only their website and what the AI already knows.</div>}

          <div className="seg seg-sm rs-tabs" role="tablist" aria-label="Research">
            {SUBS.map((s) => (
              <button key={s.id} type="button" role="tab" aria-selected={sub === s.id} className={sub === s.id ? 'is-active' : ''} onClick={() => setSub(s.id)}>
                <s.icon size={13} /> {s.label}
              </button>
            ))}
          </div>

          {sub === 'basic' && (
            <div className="rs-grid">
              <section className="rs-card span-all">
                <h4>Summary</h4>
                <div className="rs-summary">
                  <div>
                    {shown.headline && r?.match_confidence !== 'low' && <div className="rs-summary-head">{shown.headline}</div>}
                    <p>{r?.summary || '—'}</p>
                  </div>
                  <div className="rs-match">
                    <span className={cn('badge', r?.match_confidence === 'high' ? 'badge-success' : r?.match_confidence === 'medium' ? 'badge-warning' : 'badge-muted')} style={{ alignSelf: 'flex-start' }}>
                      Match: {r?.match_confidence ?? '—'}
                    </span>
                    {r?.match_note && <span>{r.match_note}</span>}
                  </div>
                </div>
              </section>
              <Card title="Basic details" empty={!has(r?.basic?.name) && !has(r?.basic?.city) && !has(r?.basic?.website)}>
                <Row label="Name" value={r?.basic?.name || r?.person?.name} />
                <Row label="City" value={r?.basic?.city || r?.person?.city} />
                <Row label="Languages" value={r?.basic?.languages} />
                <Row label="Website" value={r?.basic?.website || r?.business?.website} />
              </Card>
              <Card title="Contact found in public" empty={!foundEmails.length && !foundPhones.length}>
                {foundEmails.map((e) => (
                  <div key={e} className="rs-contact">
                    <span>{e}</span>
                    {canEdit && !lead.email && (
                      <button type="button" className="link-btn small" onClick={() => void addToLead('email', e)}>
                        Add to lead
                      </button>
                    )}
                  </div>
                ))}
                {foundPhones.map((p) => (
                  <div key={p} className="rs-contact">
                    <span>{p}</span>
                    {canEdit && !lead.whatsapp && (
                      <button type="button" className="link-btn small" onClick={() => void addToLead('whatsapp', p)}>
                        Add as WhatsApp
                      </button>
                    )}
                  </div>
                ))}
                <div className="muted small">Never added by itself — only when you click.</div>
              </Card>
              <Card title="Not found" empty={!r?.not_found?.length}>
                <ul className="rs-notfound">
                  {(r?.not_found ?? []).map((x: string) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </Card>
            </div>
          )}

          {sub === 'business' && (
            <div className="rs-grid">
              <Card title="Business" empty={!has(r?.business?.name) && !has(r?.business?.what_they_do)}>
                <Row label="Name" value={r?.business?.name} />
                <Row label="What they do" value={r?.business?.what_they_do} />
                <Row label="Customers" value={r?.business?.customers} />
                <Row label="City" value={r?.business?.city} />
                <Row label="Founded" value={r?.business?.founded} />
                <Row label="Team size" value={r?.business?.team_size} />
                <Row label="Price range" value={r?.business?.price_range} />
                <Row label="Website" value={r?.business?.website} />
              </Card>
              <Card title="Products / services" empty={!r?.business?.products?.length}>
                <Chips items={r?.business?.products ?? []} />
              </Card>
              <Card title="Ads running">
                <span className={cn('badge', r?.ads?.running === 'yes' ? 'badge-success' : r?.ads?.running === 'no' ? 'badge-muted' : 'badge-info')}>Ads: {r?.ads?.running ?? 'unknown'}</span>
                <Row label="Where" value={r?.ads?.where} />
                <Row label="Details" value={r?.ads?.details} />
              </Card>
              <Card title="Reviews" empty={!has(r?.reviews?.google_rating) && !has(r?.reviews?.notes)}>
                <Row label="Google rating" value={r?.reviews?.google_rating} />
                <Row label="Reviews" value={r?.reviews?.review_count} />
                <Row label="Notes" value={r?.reviews?.notes} />
              </Card>
              <Card title="Listings (Google Maps, Justdial, IndiaMART)" empty={!r?.business?.listings?.length}>
                <Profiles list={r?.business?.listings ?? []} />
              </Card>
            </div>
          )}

          {sub === 'professional' && (
            <div className="rs-grid">
              <Card title="Work" empty={!has(r?.person?.role) && !has(r?.person?.company) && !has(r?.person?.experience)}>
                <Row label="Role" value={r?.person?.role} />
                <Row label="Company" value={r?.person?.company} />
                <Row label="Experience" value={r?.person?.experience} />
                <Row label="Education" value={r?.person?.education} />
                <Row label="About" value={r?.person?.about} />
              </Card>
              <Card title="Skills" empty={!r?.person?.skills?.length}>
                <Chips items={r?.person?.skills ?? []} />
              </Card>
              <Card title="Achievements / awards" empty={!r?.person?.achievements?.length}>
                <ul className="rs-list">
                  {(r?.person?.achievements ?? []).map((t: string) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </Card>
              <Card title="LinkedIn" empty={!(r?.profiles ?? []).some((p: { platform: string }) => /linkedin/i.test(p.platform))}>
                <Profiles list={(r?.profiles ?? []).filter((p: { platform: string }) => /linkedin/i.test(p.platform))} />
              </Card>
              <Card title="News, talks and podcasts" empty={!r?.news?.length}>
                {(r?.news ?? []).map((n: { title: string; url: string; date: string; note: string }, i: number) => (
                  <div key={i} className="rs-news">
                    {n.url ? (
                      <a href={n.url} target="_blank" rel="noreferrer">
                        {n.title}
                      </a>
                    ) : (
                      <b>{n.title}</b>
                    )}
                    <span className="muted small">{[n.date, n.note].filter(Boolean).join(' · ')}</span>
                  </div>
                ))}
              </Card>
            </div>
          )}

          {sub === 'personal' && (
            <div className="rs-grid">
              <Card title="In their own words (public)" empty={!has(r?.personal?.public_bio) && !has(r?.personal?.audience)}>
                <Row label="Public bio" value={r?.personal?.public_bio} />
                <Row label="Audience" value={r?.personal?.audience} />
              </Card>
              <Card title="What they post about" empty={!r?.personal?.content_topics?.length}>
                <Chips items={r?.personal?.content_topics ?? []} />
              </Card>
              <Card title="Public interests" empty={!r?.personal?.public_interests?.length}>
                <Chips items={r?.personal?.public_interests ?? []} />
              </Card>
              <Card title="Social profiles" empty={!(r?.profiles ?? []).some((p: { platform: string }) => /instagram|facebook|youtube|^x$|twitter/i.test(p.platform))}>
                <Profiles list={(r?.profiles ?? []).filter((p: { platform: string }) => /instagram|facebook|youtube|^x$|twitter/i.test(p.platform))} />
              </Card>
              <Card title="Interviews / media" empty={!r?.personal?.media_mentions?.length}>
                <ul className="rs-list">
                  {(r?.personal?.media_mentions ?? []).map((t: string) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </Card>
              <div className="muted small span-all">Only what they share in public. Home address, family, health, religion, caste, politics and money are never looked for or kept.</div>
            </div>
          )}

          {sub === 'links' && (
            <div className="rs-grid">
              <Card title="All profiles found">
                <Profiles list={r?.profiles ?? []} />
              </Card>
              <Card title="Their website" empty={!shown.website}>
                {shown.website?.ok ? (
                  <>
                    <Row label="Opened" value={shown.website.url} />
                    <Row label="Title" value={shown.website.title} />
                    <Row label="Description" value={shown.website.description} />
                    <Row label="Links on it" value={shown.website.links} />
                  </>
                ) : (
                  <div className="muted small">{shown.website ? `${shown.website.url}: ${shown.website.error}` : 'No website given.'}</div>
                )}
              </Card>
              <Card title="Quick links (open and check yourself)" empty={!shown.quick_links?.length}>
                <div className="rs-links">
                  {(shown.quick_links ?? []).map((q) => (
                    <a key={q.url} href={q.url} target="_blank" rel="noreferrer" className="link-btn small">
                      {q.label} <ExternalLink size={12} />
                    </a>
                  ))}
                </div>
              </Card>
              <Card title="Sources Google used" empty={!shown.sources?.length}>
                <ul className="rs-list">
                  {(shown.sources ?? []).map((s) => (
                    <li key={s.url}>
                      <a href={s.url} target="_blank" rel="noreferrer">
                        {s.title || s.url}
                      </a>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  )
}
