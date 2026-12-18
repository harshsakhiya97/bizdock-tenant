import { useState } from 'react'
import { AlertTriangle, ArrowRightLeft, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/Button'
import { Modal } from '@/components/Modal'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { sameTemplateIn } from '@/workflows/WhatsAppFields'
import { listWatiTemplates } from './watiApi'
import type { IntegrationRow } from './api'

type Node = { id: string; type: string; data: Record<string, unknown> }
type Wf = { id: string; name: string; nodes: Node[] }
/** a template a workflow step uses and whether the new account has it */
type Use = { name: string; workflows: string[]; found: boolean }
type Plan = { workflows: Wf[]; uses: Use[]; nextNodes: Map<string, Node[]> }

const WA_STEPS = new Set(['whatsapp', 'bulk_whatsapp'])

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
      const [wfs, all] = await Promise.all([loadWorkflows(), listWatiTemplates(tenant.id, to.id)])
      const list = all.filter((t) => (t.status ?? '').toUpperCase() === 'APPROVED')
      const uses = new Map<string, Use>()
      const moving: Wf[] = []
      const nextNodes = new Map<string, Node[]>()
      const remap = (d: Record<string, unknown>, wf: string) => {
        const tpl = String(d.template ?? '').trim()
        if (!tpl) return d
        const t = sameTemplateIn(list, d, [])
        const u = uses.get(tpl) ?? { name: tpl, workflows: [], found: !!t }
        if (!u.workflows.includes(wf)) u.workflows.push(wf)
        uses.set(tpl, u)
        return t ? { ...d, ...t } : d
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
      setPlan({ workflows: moving, uses: [...uses.values()].sort((a, b) => Number(a.found) - Number(b.found) || a.name.localeCompare(b.name)), nextNodes })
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
      const missing = plan.uses.filter((u) => !u.found).length
      onDone(
        `${to.label} is now the default WhatsApp account; ${plan.workflows.length} workflow${plan.workflows.length === 1 ? '' : 's'} switched to it.` +
          (missing ? ` ${missing} template${missing === 1 ? ' is' : 's are'} missing there: pick ${missing === 1 ? 'it' : 'them'} in the workflow (shown red).` : ''),
      )
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const missing = plan?.uses.filter((u) => !u.found) ?? []
  const found = plan?.uses.filter((u) => u.found) ?? []
  return (
    <Modal
      open
      onClose={busy ? () => {} : onClose}
      title={step === 'ask' ? `Make ${to.label} the default WhatsApp account?` : `Switch existing workflows to ${to.label}?`}
      width={620}
      footer={
        step === 'ask' ? (
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        ) : (
          <>
            <Button variant="outline" onClick={() => setStep('ask')} disabled={busy}>
              Back
            </Button>
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={() => void switchAll()} disabled={busy || !plan}>
              {busy ? 'Switching…' : missing.length ? 'Switch anyway' : 'Switch'}
            </Button>
          </>
        )
      }
    >
      {error && <div className="alert alert-error small">{error}</div>}
      {step === 'ask' ? (
        <div className="stack">
          <p className="muted small" style={{ margin: 0 }}>
            New workflow steps will send from {to.label}. What about the workflows you already have (they send from {name(from)} now)?
          </p>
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
            <div className={missing.length ? 'is-bad' : 'is-ok'}>
              <b>{missing.length}</b>
              <span>missing in {to.label}</span>
            </div>
          </div>
          {missing.length > 0 ? (
            <div className="wa-tcheck is-bad">
              <AlertTriangle size={14} style={{ verticalAlign: -2 }} /> These templates aren’t approved in {to.label} with the same name. After switching, their messages show red in the workflow: pick a template there.
            </div>
          ) : (
            plan.uses.length > 0 && <div className="wa-tcheck is-ok">All templates are in {to.label}.</div>
          )}
          {missing.length > 0 && (
            <ul className="wa-sw-list">
              {missing.map((u) => (
                <li key={u.name} className="is-bad">
                  <b>{u.name}</b>
                  <span className="muted small">{u.workflows.join(', ')}</span>
                </li>
              ))}
            </ul>
          )}
          {found.length > 0 && (
            <details>
              <summary className="small">Found in {to.label} ({found.length})</summary>
              <ul className="wa-sw-list">
                {found.map((u) => (
                  <li key={u.name} className="is-ok">
                    <b>{u.name}</b>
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
