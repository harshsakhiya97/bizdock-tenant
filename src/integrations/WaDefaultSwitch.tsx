import { useState } from 'react'
import { AlertTriangle, ArrowRightLeft, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/Button'
import { Modal } from '@/components/Modal'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { sameTemplateIn, watiVars } from '@/workflows/WhatsAppFields'
import { listWatiTemplates, type WatiTemplate } from './watiApi'
import type { IntegrationRow } from './api'

type Node = { id: string; type: string; data: Record<string, unknown> }
type Wf = { id: string; name: string; nodes: Node[] }
/**
 * a template a workflow step uses, and what would stop it in the new account:
 * missing = no approved template with that name; media = its header is a video / image / document, which the
 * new account needs sent with every message (WATI sends the template's own); button = the old step filled a
 * variable outside the message (a button link like ?{{utr_suffix}}) that the new template doesn't take
 */
type Use = { name: string; workflows: string[]; found: boolean; media: string | null; button: string[]; mediaAdded: boolean; buttonFilled: boolean }
/** a template's header file (our copy) and URL-button count in the new account (table wa_template_extras) */
type Extra = { template: string; media_url: string | null; button_count: number }
type Plan = { workflows: Wf[]; uses: Use[]; nextNodes: Map<string, Node[]> }

const WA_STEPS = new Set(['whatsapp', 'bulk_whatsapp'])
const MEDIA = new Set(['image', 'video', 'document'])
const varsIn = (s: string) => [...new Set([...s.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map((m) => m[1]))]
/** the same template in the new account, by name (the same language first) */
const byName = (list: WatiTemplate[], d: Record<string, unknown>) => {
  const name = String(d.template ?? '').trim()
  return list.find((x) => x.elementName === name && x.language?.value === d.template_language) ?? list.find((x) => x.elementName === name) ?? list.find((x) => x.elementName.toLowerCase() === name.toLowerCase()) ?? null
}

/** the steps on the old account: the ones saved with it, or with no account saved (they went from the default) */
const onOld = (d: Record<string, unknown>, fromId: string) => !d.wa_account || d.wa_account === fromId

/**
 * Making another WhatsApp account the default (System Connections → WhatsApp): asks first whether the existing
 * workflows keep sending from the account they use now, or switch to the new default. Switching shows how many
 * workflows and templates move and which templates the new account doesn't have (those steps show red in the
 * workflow until a template is picked). Cancel changes nothing.
 */
export function WaDefaultSwitch({
  from,
  to,
  onClose,
  onDone,
}: {
  /** the default now */
  from: IntegrationRow | null
  /** the account to make the default */
  to: IntegrationRow
  onClose: () => void
  /** after the default (and maybe the workflows) changed */
  onDone: (message: string) => void
  // the default itself is set by the caller
}) {
  const tenant = useTenant()
  const [step, setStep] = useState<'ask' | 'check'>('ask')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = (r: IntegrationRow | null) => r?.label || 'the current account'

  async function setDefault() {
    const { data: rows, error: e1 } = await db().from('integrations').select('id, config').eq('tenant_id', tenant.id).eq('provider', 'whatsapp')
    if (e1) throw new Error(e1.message)
    for (const r of (rows ?? []) as { id: string; config: Record<string, string> | null }[]) {
      const want = r.id === to.id ? 'Yes' : 'No'
      if ((r.config?.is_default ?? 'No') === want) continue
      const { error } = await db().from('integrations').update({ config: { ...(r.config ?? {}), is_default: want } }).eq('id', r.id)
      if (error) throw new Error(error.message)
    }
  }

  /** option 1: only the default changes; every existing workflow step is saved with the account it uses now */
  async function keep() {
    setBusy(true)
    setError(null)
    try {
      // steps with no account saved went from the default: save it on them first, so they don't move
      if (from) {
        const wfs = await loadWorkflows()
        for (const w of wfs) {
          let changed = false
          const nodes = w.nodes.map((n) => {
            if (!WA_STEPS.has(n.type) || n.data?.wa_account) return n
            changed = true
            return { ...n, data: { ...n.data, wa_account: from.id } }
          })
          if (changed) await saveNodes(w.id, nodes)
        }
      }
      await setDefault()
      onDone(`${to.label} is now the default WhatsApp account. Existing workflows keep sending from the account they use.`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  async function loadWorkflows(): Promise<Wf[]> {
    const { data, error } = await db().from('workflows').select('id, name, nodes').eq('tenant_id', tenant.id).is('archived_at', null).order('name')
    if (error) throw new Error(error.message)
    return ((data ?? []) as Wf[]).filter((w) => Array.isArray(w.nodes))
  }
  async function saveNodes(id: string, nodes: Node[]) {
    const { error } = await db().from('workflows').update({ nodes }).eq('id', id)
    if (error) throw new Error(error.message)
  }

  /** option 2, first: what would move, and which templates the new account doesn't have */
  async function check() {
    setStep('check')
    setPlan(null)
    setError(null)
    try {
      const fromId = from?.id ?? ''
      const [wfs, all, ex] = await Promise.all([
        loadWorkflows(),
        listWatiTemplates(tenant.id, to.id),
        db().from('wa_template_extras').select('template, media_url, button_count').eq('account_id', to.id),
      ])
      const list = all.filter((t) => (t.status ?? '').toUpperCase() === 'APPROVED')
      const extras = new Map(((ex.data ?? []) as Extra[]).map((e) => [e.template, e]))
      const uses = new Map<string, Use>()
      const moving: Wf[] = []
      const nextNodes = new Map<string, Node[]>()
      const remap = (d: Record<string, unknown>, wf: string) => {
        const tpl = String(d.template ?? '').trim()
        if (!tpl) return d
        const t = sameTemplateIn(list, d, [])
        const raw = byName(list, d)
        const head = (raw?.header?.typeString ?? raw?.header?.headerTypeString ?? '').toLowerCase()
        const extra = extras.get(raw?.elementName ?? tpl)
        const params = (d.params ?? {}) as Record<string, string>
        // the header file: our copy of it goes with every message (header_url)
        const isMedia = !!raw && MEDIA.has(head)
        const mediaUrl = isMedia ? (extra?.media_url ?? null) : null
        // the URL button: filled from the old step's link variable ({{link}}) or its short-link code
        const linkFrom =
          params.link ??
          Object.entries(params).find(([k, v]) => !/^\d+$/.test(k) && !varsIn(String(d.template_body ?? '')).includes(k) && String(v ?? '').trim())?.[1] ??
          Object.values(params).find((v) => /link_code/i.test(String(v ?? '')))
        const needsButton = extra ? extra.button_count > 0 : false
        const buttonValue = needsButton && linkFrom ? String(linkFrom) : null
        // without the account's template details: the old step's variables outside its message are a button we can't place
        const inBody = varsIn(String(d.template_body ?? ''))
        const newVars = raw ? watiVars(raw).vars : []
        const button =
          extra
            ? needsButton && !buttonValue ? ['link'] : []
            : raw && newVars.every((v) => /^\d+$/.test(v))
              ? Object.keys(params).filter((k) => !/^\d+$/.test(k) && !inBody.includes(k) && String(params[k] ?? '').trim())
              : []
        const u =
          uses.get(tpl) ?? { name: tpl, workflows: [], found: !!t, media: isMedia && !mediaUrl ? head : null, button: [], mediaAdded: !!mediaUrl, buttonFilled: !!buttonValue }
        for (const b of button) if (!u.button.includes(b)) u.button.push(b)
        if (!u.workflows.includes(wf)) u.workflows.push(wf)
        uses.set(tpl, u)
        if (!t) return d
        const np = { ...(t.params as Record<string, string>), ...(mediaUrl ? { header_url: mediaUrl } : {}), ...(buttonValue ? { button_1: buttonValue } : {}) }
        return { ...d, ...t, params: np }
      }
      for (const w of wfs) {
        let moves = false
        const nodes = w.nodes.map((n) => {
          if (!WA_STEPS.has(n.type) || !onOld(n.data ?? {}, fromId)) return n
          moves = true
          let data: Record<string, unknown> = { ...n.data, wa_account: to.id }
          if (n.type === 'bulk_whatsapp') {
            const rows = Array.isArray(data.rows) ? (data.rows as Record<string, unknown>[]) : []
            data = { ...data, rows: rows.map((r) => (r.wa_account && r.wa_account !== fromId ? r : remap({ ...r, wa_account: undefined }, w.name))) }
          } else data = remap(data, w.name)
          return { ...n, data }
        })
        if (moves) {
          moving.push(w)
          nextNodes.set(w.id, nodes)
        }
      }
      const bad = (u: Use) => (!u.found ? 0 : u.media || u.button.length ? 1 : 2)
      setPlan({ workflows: moving, uses: [...uses.values()].sort((a, b) => bad(a) - bad(b) || a.name.localeCompare(b.name)), nextNodes })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  /** option 2, then: switch the workflows and make it the default */
  async function switchAll() {
    if (!plan) return
    setBusy(true)
    setError(null)
    try {
      for (const w of plan.workflows) await saveNodes(w.id, JSON.parse(JSON.stringify(plan.nextNodes.get(w.id) ?? w.nodes)) as Node[])
      await setDefault()
      const missing = plan.uses.filter((u) => !u.found || u.media || u.button.length).length
      onDone(
        `${to.label} is now the default WhatsApp account; ${plan.workflows.length} workflow${plan.workflows.length === 1 ? '' : 's'} switched to it.` +
          (missing ? ` ${missing} template${missing === 1 ? ' has' : 's have'} a problem there (missing, video or button link): their messages fail until it's fixed.` : ''),
      )
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const missing = plan?.uses.filter((u) => !u.found) ?? []
  const media = plan?.uses.filter((u) => u.found && u.media) ?? []
  const buttons = plan?.uses.filter((u) => u.found && u.button.length) ?? []
  const problems = plan?.uses.filter((u) => !u.found || u.media || u.button.length) ?? []
  const fine = plan?.uses.filter((u) => u.found && !u.media && !u.button.length) ?? []
  const mediaAdded = fine.filter((u) => u.mediaAdded).length
  const buttonFilled = fine.filter((u) => u.buttonFilled).length
  /** one problem list: template name, why, and the workflows using it */
  const list = (title: string, rows: Use[], why: (u: Use) => string) =>
    rows.length > 0 && (
      <div>
        <div className="field-label">
          {title} ({rows.length})
        </div>
        <ul className="wa-sw-list">
          {rows.map((u) => (
            <li key={u.name} className="is-bad">
              <b>{u.name}</b>
              <span className="small">{why(u)}</span>
              <span className="muted small">{u.workflows.join(', ')}</span>
            </li>
          ))}
        </ul>
      </div>
    )
  return (
    <Modal
      open
      onClose={busy ? () => {} : onClose}
      title={step === 'ask' ? `Make ${to.label} the default WhatsApp account?` : `Switch existing workflows to ${to.label}?`}
      width={620}
      // the × in the corner cancels; the foot only has Back and Switch (on the check step)
      footer={
        step === 'check' ? (
          <>
            <Button variant="outline" onClick={() => setStep('ask')} disabled={busy}>
              Back
            </Button>
            <Button onClick={() => void switchAll()} disabled={busy || !plan}>
              {busy ? 'Switching…' : problems.length ? 'Switch anyway' : 'Switch'}
            </Button>
          </>
        ) : undefined
      }
    >
      {error && <div className="alert alert-error small">{error}</div>}
      {step === 'ask' ? (
        <div className="stack">
          <p className="muted small" style={{ margin: 0 }}>
            New workflow steps will send from {to.label}. What about the workflows you already have (they send from {name(from)} now)?
          </p>
          <div className="wa-sw-opts">
          <button type="button" className="wa-sw-opt" onClick={() => void keep()} disabled={busy}>
            <CheckCircle2 size={18} />
            <span>
              <b>Keep them on {name(from)}</b>
              <span className="muted small">Only the default changes. Existing workflows go on sending as they do now.</span>
            </span>
          </button>
          <button type="button" className="wa-sw-opt" onClick={() => void check()} disabled={busy}>
            <ArrowRightLeft size={18} />
            <span>
              <b>Switch them to {to.label}</b>
              <span className="muted small">Their messages stay the same; each template is matched by name in {to.label}. You see what’s missing before anything changes.</span>
            </span>
          </button>
          </div>
        </div>
      ) : !plan ? (
        !error && <div className="muted small">Checking your workflows and {to.label}’s templates…</div>
      ) : (
        <div className="stack">
          <div className="wa-sw-stats">
            <div>
              <b>{plan.workflows.length}</b>
              <span>workflow{plan.workflows.length === 1 ? '' : 's'} switch</span>
            </div>
            <div>
              <b>{plan.uses.length}</b>
              <span>template{plan.uses.length === 1 ? '' : 's'} used</span>
            </div>
            <div className="is-ok">
              <b>{fine.length}</b>
              <span>ready</span>
            </div>
          </div>
          <div className="wa-sw-stats">
            <div className={missing.length ? 'is-bad' : 'is-ok'}>
              <b>{missing.length}</b>
              <span>missing in {to.label}</span>
            </div>
            <div className={media.length ? 'is-bad' : 'is-ok'}>
              <b>{media.length}</b>
              <span>need a video / image{mediaAdded ? ` · ${mediaAdded} added` : ''}</span>
            </div>
            <div className={buttons.length ? 'is-bad' : 'is-ok'}>
              <b>{buttons.length}</b>
              <span>button link missing{buttonFilled ? ` · ${buttonFilled} filled` : ''}</span>
            </div>
          </div>
          {fine.length > 0 && (
            <div className="wa-tcheck is-ok">
              {fine.length} of {plan.uses.length} template{plan.uses.length === 1 ? '' : 's'} ready in {to.label}
              {mediaAdded || buttonFilled ? ` (video / image added to ${mediaAdded}, button link filled in ${buttonFilled})` : ''}.
            </div>
          )}
          {problems.length > 0 ? (
            <div className="wa-tcheck is-bad">
              <AlertTriangle size={14} style={{ verticalAlign: -2 }} /> {problems.length} template{problems.length === 1 ? '' : 's'} won’t send from {to.label} as it is. Their messages fail after switching until each problem is fixed.
            </div>
          ) : (
            plan.uses.length > 0 && <div className="wa-tcheck is-ok">Nothing pending: every template sends from {to.label}.</div>
          )}
          {list('Missing', missing, () => `No approved template with this name in ${to.label}.`)}
          {list('Need a video / image', media, (u) => `Its header is a ${u.media}: ${to.label} needs the ${u.media} sent with every message (add a sample to the template in ${to.label}).`)}
          {list('Button link not carried', buttons, (u) => `The old step filled ${u.button.map((b) => `{{${b}}}`).join(', ')} outside the message (a button link); the ${to.label} template doesn’t take it.`)}
          {fine.length > 0 && (
            <details open={!problems.length}>
              <summary className="small">Ready in {to.label} ({fine.length})</summary>
              <ul className="wa-sw-list">
                {fine.map((u) => (
                  <li key={u.name} className="is-ok">
                    <b>{u.name}</b>
                    {(u.mediaAdded || u.buttonFilled) && (
                      <span className="small">{[u.mediaAdded && 'video / image added', u.buttonFilled && 'button link filled'].filter(Boolean).join(' · ')}</span>
                    )}
                    <span className="muted small">{u.workflows.join(', ')}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {plan.workflows.length > 0 && <div className="muted small">Workflows: {plan.workflows.map((w) => w.name).join(', ')}</div>}
        </div>
      )}
    </Modal>
  )
}
