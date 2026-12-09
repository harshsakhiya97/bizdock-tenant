import { useEffect, useMemo, useState } from 'react'
import { Eye, EyeOff, Pencil, Plus, Tags, Trash2 } from 'lucide-react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Hint, Label, Select, TextInput } from '@/components/Field'
import { ConfirmModal } from '@/components/ui'
import { listFunnels } from '@/funnels/api'
import { loadAddedCategories } from '@/leads/categories'
import { TEMPERATURES, addedCategories, useCategoriesVersion, type AddedCategory } from '@/leads/labels'
import type { BuiltinTemperature } from '@/leads/types'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

const TONES = [
  { value: 'badge-brand', label: 'Purple' },
  { value: 'badge-danger', label: 'Red' },
  { value: 'badge-warning', label: 'Orange' },
  { value: 'badge-info', label: 'Blue' },
  { value: 'badge-success', label: 'Green' },
  { value: 'badge-muted', label: 'Grey' },
]
type Form = { id: string | null; label: string; tone: string; after: BuiltinTemperature }

/**
 * Masters → Follow-up outcomes → Lead categories: pick a funnel, then add your own categories to its leads' category
 * pick-list (next to New, Hot, Warm, Cold, Not interested, Closed, which stay for every funnel). Only this workspace
 * and only that funnel's leads see them. A category leads have can be hidden, not deleted.
 */
export function LeadCategoriesPanel({ canEdit, onNotice }: { canEdit: boolean; onNotice: (n: { ok?: string; error?: string }) => void }) {
  const tenant = useTenant()
  useCategoriesVersion()
  const [funnels, setFunnels] = useState<{ id: string; name: string }[]>([])
  const [funnelId, setFunnelId] = useState<string>('')
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [del, setDel] = useState<AddedCategory | null>(null)

  useEffect(() => {
    void listFunnels(tenant.id).then((f) => {
      setFunnels(f.map((x) => ({ id: x.id, name: x.name })))
      setFunnelId((cur) => cur || f[0]?.id || '')
    })
  }, [tenant.id])
  const refresh = async () => {
    await loadAddedCategories(tenant.id)
    const { data } = await db().rpc('lead_category_counts', { p_tenant: tenant.id })
    setCounts(Object.fromEntries(((data ?? []) as { id: string; leads: number }[]).map((r) => [r.id, Number(r.leads)])))
  }
  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant.id])

  const mine = addedCategories().filter((a) => a.funnel_id === funnelId)
  /** built-ins in order, each followed by the funnel's added ones (hidden ones too, marked) */
  const rows = useMemo(() => {
    const out: ({ builtin: true; value: BuiltinTemperature; label: string; tone: string } | ({ builtin: false } & AddedCategory))[] = []
    for (const b of TEMPERATURES) {
      out.push({ builtin: true, ...b })
      for (const a of mine) if (a.after_key === b.value) out.push({ builtin: false, ...a })
    }
    return out
  }, [mine])

  async function save() {
    if (!form) return
    if (!form.label.trim()) return onNotice({ error: 'Give the category a name.' })
    setBusy(true)
    const { error } = await db().rpc('lead_category_save', { p_tenant: tenant.id, p_id: form.id, p_funnel: funnelId, p_label: form.label.trim(), p_tone: form.tone, p_after: form.after })
    setBusy(false)
    if (error) return onNotice({ error: error.message })
    onNotice({ ok: form.id ? 'Category saved.' : `“${form.label.trim()}” added to this funnel’s categories.` })
    setForm(null)
    void refresh()
  }
  async function setActive(a: AddedCategory, on: boolean) {
    const { error } = await db().rpc('lead_category_set_active', { p_tenant: tenant.id, p_id: a.id, p_on: on })
    if (error) return onNotice({ error: error.message })
    onNotice({ ok: on ? `“${a.label}” shows in the pick-list again.` : `“${a.label}” is hidden from the pick-list. Leads that have it keep it.` })
    void refresh()
  }
  async function remove() {
    if (!del) return
    setBusy(true)
    const { error } = await db().rpc('lead_category_delete', { p_tenant: tenant.id, p_id: del.id })
    setBusy(false)
    if (error) return onNotice({ error: error.message })
    onNotice({ ok: `“${del.label}” deleted.` })
    setDel(null)
    void refresh()
  }

  const funnelName = funnels.find((f) => f.id === funnelId)?.name ?? ''
  return (
    <section className="auto-cat">
      <div className="row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h3 className="row" style={{ gap: 8, margin: 0 }}>
            <Tags size={18} /> Lead categories
          </h3>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            The category pick-list on a lead (and when a follow-up or meeting is marked done). Pick a funnel and add your own categories: only that funnel’s leads get them. New, Hot, Warm, Cold, Not interested and Closed stay for every funnel.
          </p>
        </div>
      </div>

      <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ minWidth: 260 }}>
          <Label htmlFor="lc-funnel">Funnel</Label>
          <Select id="lc-funnel" value={funnelId} onChange={(e) => setFunnelId(e.target.value)}>
            {funnels.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>
        </div>
        {canEdit && funnelId && (
          <Button onClick={() => setForm({ id: null, label: '', tone: 'badge-brand', after: 'cold' })}>
            <Plus size={14} /> Add category
          </Button>
        )}
      </div>

      <div className="lc-list">
        {rows.map((r) =>
          r.builtin ? (
            <div key={r.value} className="lc-row">
              <span className={cn('badge', r.tone)}>{r.label}</span>
              <span className="muted small">Built-in · every funnel</span>
            </div>
          ) : (
            <div key={r.id} className={cn('lc-row lc-added', !r.is_active && 'is-hidden')}>
              <span className={cn('badge', r.tone)}>{r.label}</span>
              <span className="muted small">
                Added · {(counts[r.id] ?? 0).toLocaleString('en-IN')} lead{counts[r.id] === 1 ? '' : 's'}
                {!r.is_active && ' · hidden from the pick-list'}
              </span>
              {canEdit && (
                <span className="row lc-acts" style={{ gap: 4 }}>
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Edit" onClick={() => setForm({ id: r.id, label: r.label, tone: r.tone, after: r.after_key as BuiltinTemperature })}>
                    <Pencil size={14} />
                  </button>
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" title={r.is_active ? 'Hide from the pick-list' : 'Show in the pick-list'} onClick={() => void setActive(r, !r.is_active)}>
                    {r.is_active ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm danger-text"
                    title={counts[r.id] ? 'Leads have this category: hide it instead' : 'Delete'}
                    disabled={!!counts[r.id]}
                    onClick={() => setDel(r)}
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              )}
            </div>
          ),
        )}
      </div>
      <div className="muted small">Added categories don’t count as Hot / Warm / Cold in Auto category and the reports.</div>

      <Drawer
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit category' : `Add a category · ${funnelName}`}
        width={460}
        footer={
          <>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </>
        }
      >
        {form && (
          <div className="stack">
            <div>
              <Label htmlFor="lc-name" required>
                Name
              </Label>
              <TextInput id="lc-name" maxLength={40} placeholder="e.g. Call back later" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="lc-tone">Colour</Label>
              <Select id="lc-tone" value={form.tone} onChange={(e) => setForm({ ...form, tone: e.target.value })}>
                {TONES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
              <div style={{ marginTop: 6 }}>
                <span className={cn('badge', form.tone)}>{form.label.trim() || 'Preview'}</span>
              </div>
            </div>
            <div>
              <Label htmlFor="lc-after">Show it after</Label>
              <Select id="lc-after" value={form.after} onChange={(e) => setForm({ ...form, after: e.target.value as BuiltinTemperature })}>
                {TEMPERATURES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
              <Hint>Where it sits in the pick-list.</Hint>
            </div>
            <Hint>Only leads of {funnelName || 'this funnel'} get this category.</Hint>
          </div>
        )}
      </Drawer>

      <ConfirmModal
        open={!!del}
        icon={Trash2}
        title="Delete this category?"
        message={`“${del?.label ?? ''}” is removed from ${funnelName}’s pick-list. No lead has it.`}
        confirmLabel="Delete"
        danger
        busy={busy}
        onConfirm={() => void remove()}
        onCancel={() => setDel(null)}
      />
    </section>
  )
}
