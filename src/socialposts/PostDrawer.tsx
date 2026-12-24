import { useMemo, useState } from 'react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Hint, Label, TextArea, TextInput } from '@/components/Field'
import { MultiSelect } from '@/components/MultiSelect'
import { SearchSelect } from '@/components/SearchSelect'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { CHANNELS, fmtDay, PLATFORMS, STATUS, todayIso, TYPES, type PostStatus, type SmPost } from './api'

/** Add / edit a post. A new post can go to several platforms at once (one row each, as in the sheet). */
export function PostDrawer({
  post,
  day,
  time,
  channels,
  onClose,
  onSaved,
}: {
  post: SmPost | null
  /** a new post's date (the calendar day clicked) */
  day?: string
  /** a new post's time (the time-grid slot clicked) */
  time?: string
  /** account names already used (plus the usual ones) */
  channels: string[]
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const tenant = useTenant()
  const [f, setF] = useState({
    channel: post?.channel ?? '',
    platforms: post ? [post.platform] : ([] as string[]),
    type: post?.content_type ?? 'Reel / Short',
    title: post?.title ?? '',
    on: post?.post_on ?? day ?? todayIso(),
    time: post?.post_time?.slice(0, 5) ?? time ?? '',
    status: (post?.status ?? 'scheduled') as PostStatus,
    remark: post?.remark ?? '',
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const channelOpts = useMemo(() => [...new Set([...CHANNELS, ...channels])].map((c) => ({ value: c, label: c })), [channels])
  const platformOpts = useMemo(() => [...new Set([...PLATFORMS, ...(post ? [post.platform] : [])])].map((p) => ({ value: p, label: p })), [post])
  const typeOpts = useMemo(() => [...new Set([...TYPES, ...(post ? [post.content_type] : [])])].map((t) => ({ value: t, label: t })), [post])

  async function save() {
    if (!f.channel.trim()) return setError('Pick the account.')
    if (!f.platforms.length) return setError('Pick the platform.')
    if (!f.on) return setError('Pick the date.')
    setBusy(true)
    setError(null)
    const base = {
      channel: f.channel.trim(),
      content_type: f.type || 'Static Post',
      title: f.title.trim() || null,
      post_on: f.on,
      post_time: f.time || null,
      status: f.status,
      remark: f.remark.trim() || null,
    }
    const { error: e } = post
      ? await db()
          .from('sm_posts')
          .update({ ...base, platform: f.platforms[0] })
          .eq('id', post.id)
      : await db()
          .from('sm_posts')
          .insert(f.platforms.map((platform) => ({ ...base, platform, tenant_id: tenant.id })))
    setBusy(false)
    if (e) return setError(e.message)
    onSaved(post ? 'Post saved.' : `${f.platforms.length === 1 ? 'Post' : `${f.platforms.length} posts`} added for ${fmtDay(f.on)}.`)
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={post ? 'Edit post' : 'Add a post'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      {error && <div className="alert alert-error">{error}</div>}
      <div className="form-grid">
        <div>
          <Label htmlFor="sp-ch" required>
            Account
          </Label>
          <SearchSelect id="sp-ch" value={f.channel || null} onChange={(v) => set('channel', v ?? '')} options={channelOpts} allowCustom placeholder="Pick or type an account" />
        </div>
        <div>
          <Label htmlFor="sp-pl" required>
            {post ? 'Platform' : 'Platforms'}
          </Label>
          {post ? (
            <SearchSelect id="sp-pl" value={f.platforms[0] ?? null} onChange={(v) => set('platforms', v ? [v] : [])} options={platformOpts} placeholder="Pick the platform" />
          ) : (
            <MultiSelect value={f.platforms} onChange={(v) => set('platforms', v)} options={platformOpts} placeholder="Pick the platforms" noun="platforms" noAll />
          )}
        </div>
      </div>
      {!post && f.platforms.length > 1 && <Hint>One post is added for each platform, so each gets its own status.</Hint>}
      <div>
        <Label htmlFor="sp-title">Title / topic</Label>
        <TextInput id="sp-title" value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. The Power of Your Subconscious Mind" />
      </div>
      <div className="form-grid form-grid-3">
        <div>
          <Label htmlFor="sp-type">Type</Label>
          <SearchSelect id="sp-type" value={f.type || null} onChange={(v) => set('type', v ?? '')} options={typeOpts} allowCustom />
        </div>
        <div>
          <Label htmlFor="sp-on" required>
            Date
          </Label>
          <TextInput id="sp-on" type="date" value={f.on} onChange={(e) => set('on', e.target.value)} />
        </div>
        <div>
          <Label htmlFor="sp-time">Time</Label>
          <TextInput id="sp-time" type="time" value={f.time} onChange={(e) => set('time', e.target.value)} />
        </div>
      </div>
      <div>
        <Label htmlFor="sp-st">Status</Label>
        <SearchSelect
          id="sp-st"
          value={f.status}
          onChange={(v) => set('status', (v ?? 'scheduled') as PostStatus)}
          options={(Object.keys(STATUS) as PostStatus[]).map((k) => ({ value: k, label: STATUS[k].label }))}
        />
        <Hint>A post still Scheduled after its time shows as Missed.</Hint>
      </div>
      <div>
        <Label htmlFor="sp-rm">Remark</Label>
        <TextArea id="sp-rm" rows={2} value={f.remark} onChange={(e) => set('remark', e.target.value)} placeholder="e.g. Published @ 9 PM" />
      </div>
    </Drawer>
  )
}
