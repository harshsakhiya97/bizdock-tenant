import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Eye, Power, TrendingDown } from 'lucide-react'
import { Button } from '@/components/Button'
import { StatRecords, type StatShow } from '@/components/StatRecords'
import { ConfirmModal } from '@/components/ui'
import { tempOf } from '@/leads/labels'
import type { Temperature } from '@/leads/types'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

/** auto_category_rules: the times (empty = that rule off) and the switch (turned on at deploy) */
type Rules = { enabled: boolean; hot_to_warm_hours: number | null; warm_to_cold_hours: number | null; cold_to_ni_days: number | null }
/** a lead a rule would move now (auto_category_preview) */
type Candidate = {
  lead_id: string
  name: string | null
  phone: string | null
  funnel: string | null
  owner: string | null
  from_temp: Temperature
  to_temp: Temperature
  rule: string
  limit_value: number
  last_contact_at: string
  idle_hours: number
}

const RULES: { key: 'hot_to_warm_hours' | 'warm_to_cold_hours' | 'cold_to_ni_days'; rule: string; from: Temperature; to: Temperature; unit: 'hours' | 'days'; when: string }[] = [
  { key: 'hot_to_warm_hours', rule: 'hot_to_warm', from: 'hot', to: 'warm', unit: 'hours', when: 'no follow-up marked done (call or WhatsApp call)' },
  { key: 'warm_to_cold_hours', rule: 'warm_to_cold', from: 'warm', to: 'cold', unit: 'hours', when: 'no follow-up marked done (call or WhatsApp call)' },
  { key: 'cold_to_ni_days', rule: 'cold_to_not_interested', from: 'cold', to: 'not_interested', unit: 'days', when: 'no reply: no WhatsApp from the lead and no connected call' },
]
const badge = (t: Temperature) => {
  const x = tempOf(t)
  return <span className={cn('badge', x?.tone)}>{x?.label ?? t}</span>
}
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const idle = (h: number) => (h >= 48 ? `${Math.floor(h / 24)} days` : `${h} hours`)

/**
 * Masters → Follow-up outcomes → Auto category: the times after which a lead's category goes down by itself
 * (Hot → Warm → Cold → Not interested), a Preview of what they would do now (nothing is changed), and the switch.
 * The owner is never changed. Every automatic change is kept on the lead (its Activity tab).
 */
export function AutoCategoryPanel({ canEdit, onNotice }: { canEdit: boolean; onNotice: (n: { ok?: string; error?: string }) => void }) {
  const tenant = useTenant()
  const navigate = useNavigate()
  const [rules, setRules] = useState<Rules | null>(null)
  const [form, setForm] = useState<Record<string, string>>({ hot_to_warm_hours: '', warm_to_cold_hours: '', cold_to_ni_days: '' })
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<Candidate[] | null>(null)
  const [show, setShow] = useState<StatShow<Candidate> | null>(null)
  /** the On / Off popup: how many leads move at the first run (null = still counting) */
  const [ask, setAsk] = useState<{ on: boolean; count: number | null } | null>(null)

  useEffect(() => {
    void db()
      .from('auto_category_rules')
      .select('enabled, hot_to_warm_hours, warm_to_cold_hours, cold_to_ni_days')
      .eq('tenant_id', tenant.id)
      .maybeSingle()
      .then(({ data }) => {
        const r = (data as Rules | null) ?? { enabled: false, hot_to_warm_hours: null, warm_to_cold_hours: null, cold_to_ni_days: null }
        setRules(r)
        setForm({
          hot_to_warm_hours: r.hot_to_warm_hours ? String(r.hot_to_warm_hours) : '',
          warm_to_cold_hours: r.warm_to_cold_hours ? String(r.warm_to_cold_hours) : '',
          cold_to_ni_days: r.cold_to_ni_days ? String(r.cold_to_ni_days) : '',
        })
      })
  }, [tenant.id])

  /** a typed time, or null (empty = that rule off) */
  const val = (k: string) => {
    const n = Number(form[k])
    return form[k].trim() && Number.isFinite(n) && n > 0 ? Math.round(n) : null
  }
  const bad = RULES.find((r) => form[r.key].trim() && val(r.key) == null)

  async function runPreview() {
    if (bad) return onNotice({ error: 'Times must be whole numbers above 0 (or empty).' })
    setBusy(true)
    const { data, error } = await db().rpc('auto_category_preview', { p_tenant: tenant.id, p_hot: val('hot_to_warm_hours'), p_warm: val('warm_to_cold_hours'), p_cold_days: val('cold_to_ni_days') })
    setBusy(false)
    if (error) return onNotice({ error: error.message })
    setPreview((data ?? []) as Candidate[])
  }

  async function save() {
    if (bad) return onNotice({ error: 'Times must be whole numbers above 0 (or empty).' })
    setBusy(true)
    const { error } = await db().rpc('auto_category_rules_save', { p_tenant: tenant.id, p_hot: val('hot_to_warm_hours'), p_warm: val('warm_to_cold_hours'), p_cold_days: val('cold_to_ni_days') })
    setBusy(false)
    if (error) return onNotice({ error: error.message })
    setRules((r) => ({ ...(r ?? { enabled: false }), hot_to_warm_hours: val('hot_to_warm_hours'), warm_to_cold_hours: val('warm_to_cold_hours'), cold_to_ni_days: val('cold_to_ni_days') }))
    onNotice({ ok: 'Auto category times saved. Nothing changes on the leads while Auto category is Off.' })
  }

  /** the saved times (the switch works on these, not on unsaved typing) */
  const saved = !!rules && (rules.hot_to_warm_hours != null || rules.warm_to_cold_hours != null || rules.cold_to_ni_days != null)
  const unsaved = !!rules && RULES.some((r) => val(r.key) !== (rules[r.key] ?? null))

  async function askSwitch() {
    if (!rules) return
    const on = !rules.enabled
    if (on && !saved) return onNotice({ error: 'Save at least one time before switching auto category on.' })
    if (on && unsaved) return onNotice({ error: 'Save the times first — the switch uses the saved times.' })
    setAsk({ on, count: null })
    if (on) {
      const { data } = await db().rpc('auto_category_preview', { p_tenant: tenant.id, p_hot: rules.hot_to_warm_hours, p_warm: rules.warm_to_cold_hours, p_cold_days: rules.cold_to_ni_days })
      setAsk({ on, count: ((data ?? []) as Candidate[]).length })
    }
  }
  async function doSwitch() {
    if (!ask) return
    setBusy(true)
    const { error } = await db().rpc('auto_category_set_enabled', { p_tenant: tenant.id, p_on: ask.on })
    setBusy(false)
    if (error) return onNotice({ error: error.message })
    setRules((r) => (r ? { ...r, enabled: ask.on } : r))
    onNotice({ ok: ask.on ? 'Auto category is On. It checks the leads every hour (at minute 7).' : 'Auto category is Off. No lead’s category changes by itself now.' })
    setAsk(null)
  }

  const open = (title: string, rows: Candidate[]) =>
    setShow({
      title,
      rows,
      cols: [
        {
          label: 'Lead',
          render: (c) => (
            <>
              <b>{c.name ?? c.phone ?? 'Lead'}</b>
              {c.name && c.phone && <div className="muted small">{c.phone}</div>}
            </>
          ),
        },
        { label: 'Funnel', render: (c) => c.funnel ?? '—' },
        { label: 'Owner', render: (c) => c.owner ?? 'Unassigned' },
        {
          label: 'Would change',
          render: (c) => (
            <span className="row" style={{ gap: 6 }}>
              {badge(c.from_temp)} → {badge(c.to_temp)}
            </span>
          ),
        },
        { label: 'Last follow-up / reply', render: (c) => `${when(c.last_contact_at)} · ${idle(c.idle_hours)} ago` },
      ],
    })

  return (
    <section className="auto-cat">
      <div className="row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h3 className="row" style={{ gap: 8, margin: 0 }}>
            <TrendingDown size={18} /> Auto category
          </h3>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            A lead’s category goes down by itself when nobody follows it up in time. The owner never changes. Each change is kept on the lead (its Activity tab).
          </p>
        </div>
        {canEdit ? (
          <label className={cn('tgl', rules?.enabled && 'is-on')} title={rules?.enabled ? 'Turn auto category off' : 'Turn auto category on'}>
            <input type="checkbox" role="switch" checked={!!rules?.enabled} disabled={!rules || busy} onChange={() => void askSwitch()} aria-label="Auto category on" />
            <span className="tgl-track" aria-hidden="true">
              <span className="tgl-knob" />
            </span>
            {rules?.enabled ? 'On' : 'Off'}
          </label>
        ) : (
          <span className={cn('badge', rules?.enabled ? 'badge-success' : 'badge-muted')}>{rules?.enabled ? 'On' : 'Off'}</span>
        )}
      </div>

      <div className="auto-cat-rules">
        {RULES.map((r) => (
          <div key={r.key} className="auto-cat-rule">
            <span className="row" style={{ gap: 6 }}>
              {badge(r.from)} → {badge(r.to)}
            </span>
            <span className="small">after</span>
            <input
              className="input input-sm"
              style={{ width: 90 }}
              inputMode="numeric"
              placeholder="not set"
              value={form[r.key]}
              disabled={!canEdit}
              onChange={(e) => setForm((f) => ({ ...f, [r.key]: e.target.value.replace(/[^0-9]/g, '') }))}
              aria-label={`${r.from} to ${r.to}: ${r.unit}`}
            />
            <span className="small">
              {r.unit} with {r.when}
            </span>
          </div>
        ))}
        <div className="muted small">Leave a time empty to keep that step off. Leads in a Won / Lost stage, archived leads and Closed / Not interested leads are never moved.</div>
      </div>

      <div className="row" style={{ gap: 8 }}>
        <Button variant="outline" onClick={runPreview} disabled={busy}>
          <Eye size={14} /> Preview — what would change now
        </Button>
        {canEdit && (
          <Button onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save times'}
          </Button>
        )}
      </div>

      {preview && (
        <div className="auto-cat-preview">
          <b>Preview · right now</b> <span className="muted small">(nothing is changed — this is what the system would do with the times above)</span>
          <div className="auto-cat-counts">
            {RULES.map((r) => {
              const rows = preview.filter((c) => c.rule === r.rule)
              const on = val(r.key) != null
              return (
                <button key={r.rule} type="button" className="tp-part" disabled={!rows.length} onClick={() => open(`${tempOf(r.from)?.label} → ${tempOf(r.to)?.label} · would move`, rows)}>
                  <span className="row" style={{ gap: 6 }}>
                    {badge(r.from)} → {badge(r.to)}
                  </span>
                  <b>{on ? `${rows.length.toLocaleString('en-IN')} leads` : 'off'}</b>
                </button>
              )
            })}
          </div>
        </div>
      )}
      <ConfirmModal
        open={!!ask}
        icon={Power}
        title={ask?.on ? 'Switch auto category on?' : 'Switch auto category off?'}
        message={
          ask?.on ? (
            <>
              From now on, every hour, a lead’s category goes down by itself when nobody follows it up in the saved time. The owner never changes, and each change is kept on the lead (its Activity tab).
              <br />
              <br />
              <b>{ask.count == null ? 'Counting the leads that move at the first run…' : `${ask.count.toLocaleString('en-IN')} leads move at the first run`}</b> (within the next hour) — the ones already past the time today. This is the live system.
            </>
          ) : (
            'No lead’s category will change by itself any more. Changes already made stay as they are.'
          )
        }
        confirmLabel={ask?.on ? 'Switch on' : 'Switch off'}
        danger={!ask?.on}
        busy={busy || (ask?.on && ask.count == null)}
        onConfirm={() => void doSwitch()}
        onCancel={() => setAsk(null)}
      />
      <StatRecords show={show} onClose={() => setShow(null)} rowKey={(c) => c.lead_id} onRow={(c) => navigate(`/leads/${c.lead_id}`)} />
    </section>
  )
}

