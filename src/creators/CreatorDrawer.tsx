import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Checkbox, FormSection, Hint, Label, TextArea, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import { deleteCreator, saveCreator, type Creator } from './api'
import { categoryOptions, parseCount } from './format'

const AGE_GROUPS = ['18-24', '25-34', '35-44', '45-54', '55+']
const text = (n: number | null | undefined) => (n == null ? '' : String(n))

/** Add / edit a creator, in the right-side panel */
export function CreatorDrawer({ creator: c, categories, onClose, onSaved }: { creator: Creator | null; categories: (string | null)[]; onClose: () => void; onSaved: (msg: string) => void }) {
  const tenant = useTenant()
  const { can, membership } = useAuth()
  const [f, setF] = useState({
    name: c?.name ?? '',
    page_url: c?.page_url ?? '',
    category: c?.category ?? '',
    followers: c ? text(c.followers) : '',
    avg_views: c ? text(c.avg_views) : '',
    engagement: c ? text(c.engagement) : '',
    rating: text(c?.rating),
    phone: c?.phone ?? '',
    email: c?.email ?? '',
    men_pct: text(c?.men_pct),
    age_group: c?.age_group ?? '25-34',
    age_pct: text(c?.age_pct),
    top_cities: c?.top_cities ?? '',
    monthly_reach: text(c?.monthly_reach),
    insights_on: c?.insights_on ?? '',
    last_reels: (c?.last_reels ?? []).join(', '),
    notes: c?.notes ?? '',
    is_active: c?.is_active ?? true,
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((d) => ({ ...d, [k]: v }))
  const bind = (k: Exclude<keyof typeof f, 'is_active'>) => ({ id: `cr-${k}`, value: f[k], onChange: (e: { target: { value: string } }) => set(k, e.target.value) })

  async function save() {
    if (!f.name.trim()) return setError('Enter the creator’s name.')
    const followers = parseCount(f.followers)
    const views = parseCount(f.avg_views)
    const reach = parseCount(f.monthly_reach)
    if (followers == null || views == null || reach == null) return setError('Followers, views and reach should be numbers, e.g. 820K or 1.2M.')
    const reels = f.last_reels.split(/[,\s]+/).filter(Boolean).map(parseCount)
    if (reels.some((x) => x == null)) return setError('Last 8 reels: write the views separated by commas, e.g. 410K, 385K.')
    const pct = (s: string, max: number) => (s.trim() ? (Number(s) >= 0 && Number(s) <= max ? Number(s) : NaN) : null)
    const [er, men, age, rating] = [pct(f.engagement, 100), pct(f.men_pct, 100), pct(f.age_pct, 100), pct(f.rating, 5)]
    if ([er, men, age].some(Number.isNaN)) return setError('Percentages should be between 0 and 100.')
    if (Number.isNaN(rating)) return setError('Rating should be between 0 and 5.')
    const t = (s: string) => s.trim() || null
    setBusy(true)
    setError(null)
    try {
      await saveCreator(tenant.id, membership?.id, c?.id ?? null, {
        name: f.name.trim(),
        page_url: t(f.page_url),
        category: t(f.category),
        followers,
        avg_views: views,
        engagement: er ?? 0,
        rating,
        phone: t(f.phone),
        email: t(f.email),
        men_pct: men,
        age_group: age == null ? null : t(f.age_group),
        age_pct: age,
        top_cities: t(f.top_cities),
        monthly_reach: reach || null,
        insights_on: f.insights_on || null,
        last_reels: (reels as number[]).slice(-8),
        notes: t(f.notes),
        is_active: f.is_active,
      })
      onSaved(c ? 'Creator saved.' : `${f.name.trim()} added.`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={c ? 'Edit creator' : 'Add creator'}
      footer={
        <>
          {c && can('creators', 'delete') ? (
            <Button variant="danger" onClick={() => setRemoving(true)} disabled={busy}>
              <Trash2 size={15} /> Delete
            </Button>
          ) : (
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
          )}
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving…' : c ? 'Save' : 'Add creator'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Creator">
        <div className="form-grid">
          <div>
            <Label htmlFor="cr-name" required>
              Name
            </Label>
            <TextInput {...bind('name')} />
          </div>
          <div>
            <Label htmlFor="cr-category">Category</Label>
            <SearchSelect id="cr-category" value={f.category || null} onChange={(v) => set('category', v ?? '')} options={categoryOptions(categories)} allowCustom placeholder="Pick or type one" />
          </div>
          <div className="span-2">
            <Label htmlFor="cr-page_url">Instagram page</Label>
            <TextInput {...bind('page_url')} placeholder="instagram.com/handle or @handle" />
          </div>
          <div>
            <Label htmlFor="cr-phone">Phone</Label>
            <TextInput {...bind('phone')} type="tel" />
          </div>
          <div>
            <Label htmlFor="cr-email">Email</Label>
            <TextInput {...bind('email')} type="email" />
          </div>
          <div className="span-2">
            <Checkbox id="cr-active" checked={f.is_active} onChange={(v) => set('is_active', v)} label="Working with OnO" description="Off: not in the roster or this month’s deal list; past deals stay." />
          </div>
        </div>
      </FormSection>
      <FormSection title="Page numbers" description="Public numbers on the page. 820K, 1.2M or 3L work too.">
        <div className="form-grid">
          <div>
            <Label htmlFor="cr-followers">Followers</Label>
            <TextInput {...bind('followers')} placeholder="820K" />
          </div>
          <div>
            <Label htmlFor="cr-avg_views">Avg views per reel</Label>
            <TextInput {...bind('avg_views')} placeholder="410K" />
          </div>
          <div>
            <Label htmlFor="cr-engagement">Engagement rate (%)</Label>
            <TextInput {...bind('engagement')} type="number" min={0} max={100} step="0.1" />
          </div>
          <div>
            <Label htmlFor="cr-rating">Brand rating (out of 5)</Label>
            <TextInput {...bind('rating')} type="number" min={0} max={5} step="0.1" />
          </div>
          <div className="span-2">
            <Label htmlFor="cr-last_reels">Last 8 reels (views)</Label>
            <TextInput {...bind('last_reels')} placeholder="410K, 385K, 520K…" />
            <Hint>Oldest first, separated by commas.</Hint>
          </div>
        </div>
      </FormSection>
      <FormSection title="Private insights" description="From the creator’s own Instagram insights; shown on the media kit.">
        <div className="form-grid">
          <div>
            <Label htmlFor="cr-men_pct">Men (%)</Label>
            <TextInput {...bind('men_pct')} type="number" min={0} max={100} />
          </div>
          <div>
            <Label htmlFor="cr-monthly_reach">Monthly reach</Label>
            <TextInput {...bind('monthly_reach')} placeholder="6.2M" />
          </div>
          <div>
            <Label htmlFor="cr-age_group">Biggest age group</Label>
            <SearchSelect id="cr-age_group" value={f.age_group || null} onChange={(v) => set('age_group', v ?? '')} options={AGE_GROUPS.map((a) => ({ value: a, label: a }))} />
          </div>
          <div>
            <Label htmlFor="cr-age_pct">Share of that age group (%)</Label>
            <TextInput {...bind('age_pct')} type="number" min={0} max={100} />
          </div>
          <div>
            <Label htmlFor="cr-top_cities">Top cities</Label>
            <TextInput {...bind('top_cities')} placeholder="Delhi, Mumbai, Pune" />
          </div>
          <div>
            <Label htmlFor="cr-insights_on">Insights received on</Label>
            <TextInput {...bind('insights_on')} type="date" />
          </div>
          <div className="span-2">
            <Label htmlFor="cr-notes">Notes</Label>
            <TextArea {...bind('notes')} rows={2} />
          </div>
        </div>
      </FormSection>
      <ConfirmModal
        open={removing}
        danger
        icon={Trash2}
        busy={busy}
        title={`Delete ${c?.name ?? 'creator'}?`}
        message="The creator is removed for good. This can’t be undone."
        confirmLabel="Delete"
        onCancel={() => setRemoving(false)}
        onConfirm={async () => {
          setBusy(true)
          try {
            await deleteCreator(c!.id)
            onSaved(`${c!.name} deleted.`)
          } catch (e) {
            setError((e as Error).message)
            setBusy(false)
            setRemoving(false)
          }
        }}
      />
    </Drawer>
  )
}
