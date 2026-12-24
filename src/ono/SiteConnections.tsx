import { useCallback, useEffect, useState } from 'react'
import { AtSign, Bot, CirclePlay, MessagesSquare, Newspaper, PlugZap, Rss, Trash2, Users, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Hint, Label, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { ConfirmModal } from '@/components/ui'
import { FormPromptTabs, PromptBox } from '@/integrations/PromptBox'
import { SavedKey as SavedKeyBox } from '@/integrations/SavedKey'
import { cn } from '@/lib/cn'
import { api } from './api.js'
import './login'

/** a key as the site's server sends it: never in full, only masked */
type SavedKey = { key: string; text: boolean; set: boolean; shown: string; fallback: boolean }
type AppField = { key: string; label: string; secret?: boolean; hint: string; placeholder?: string }
type SiteApp = {
  id: string
  name: string
  icon: LucideIcon
  color: string
  description: string
  usedFor: string
  /** the steps to get the keys, also given to Claude in Chrome */
  guide: string[]
  open: string
  fields: AppField[]
}

const APPS: SiteApp[] = [
  {
    id: 'instagram',
    name: 'Instagram (Meta)',
    icon: AtSign,
    color: '#c13584',
    description: 'Reads public creator profiles: reels, views, followers and audience. Free, with an hourly limit. Only reads: it never posts or messages.',
    usedFor: 'Creators & Data, creator pages on the site, Listening (hashtags)',
    open: 'https://developers.facebook.com/apps',
    guide: [
      'Open your Meta app (developers.facebook.com/apps) and Business Settings → System users.',
      'Marketplace token: the token of the app that has Instagram Creator Marketplace access. It reads reels, audience and finds new creators.',
      'Profile token: a System User token with instagram_basic, instagram_manage_insights, pages_show_list, pages_read_engagement and business_management.',
      'Instagram account ID: the 17841… number of the Instagram account linked to the token.',
    ],
    fields: [
      { key: 'meta_cm_token', label: 'Creator Marketplace token', secret: true, hint: 'Reels, views, audience and finding creators.' },
      { key: 'meta_cm_ig_id', label: 'Instagram account ID (Marketplace)', placeholder: '17841…', hint: 'The account linked to the Marketplace token.' },
      { key: 'meta_ig_token', label: 'Profile token', secret: true, hint: 'Creators who are not in the Marketplace, and hashtags for Listening.' },
      { key: 'meta_ig_user_id', label: 'Instagram account ID (profile token)', placeholder: '17841…', hint: 'The account linked to the profile token.' },
    ],
  },
  {
    id: 'youtube',
    name: 'YouTube',
    icon: CirclePlay,
    color: '#ff0000',
    description: 'YouTube Data API: channels, videos, views and comments. Free, with a daily limit.',
    usedFor: 'YouTube creators on the site, Listening (videos and comments)',
    open: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com',
    guide: ['Open console.cloud.google.com and pick or make a project.', 'APIs & Services → Library → YouTube Data API v3 → Enable.', 'APIs & Services → Credentials → Create credentials → API key. Copy it.'],
    fields: [{ key: 'youtube_api_key', label: 'API key', secret: true, hint: 'Google Cloud → APIs & Services → Credentials.' }],
  },
  {
    id: 'apify',
    name: 'Apify',
    icon: Bot,
    color: '#1d9e5a',
    description: 'Your Apify account: public posts from X, Facebook and Instagram, and creators Meta cannot read. Uses your Apify credit.',
    usedFor: 'Listening (X, Facebook, Instagram), paid reading in Creators & Data',
    open: 'https://console.apify.com/settings/integrations',
    guide: ['Open console.apify.com → Settings → API & Integrations.', 'Personal API tokens → copy the token.'],
    fields: [{ key: 'apify_token', label: 'Apify API token', secret: true, placeholder: 'apify_api_…', hint: 'console.apify.com → Settings → API & Integrations.' }],
  },
  {
    id: 'influencers_club',
    name: 'Influencers.club',
    icon: Users,
    color: '#7c3aed',
    description: 'A paid list of creators: find creators in India and read their audience. Each lookup uses credits.',
    usedFor: 'Creators & Data → Influencers.club',
    open: 'https://dashboard.influencers.club',
    guide: ['Open dashboard.influencers.club → API.', 'Copy “Your API key”.'],
    fields: [{ key: 'iclub_api_key', label: 'API key', secret: true, hint: 'dashboard.influencers.club → API.' }],
  },
  {
    id: 'reddit',
    name: 'Reddit',
    icon: MessagesSquare,
    color: '#ff4500',
    description: 'Public Reddit posts about your watchlists. Free.',
    usedFor: 'Listening (Reddit)',
    open: 'https://www.reddit.com/prefs/apps',
    guide: ['Open reddit.com/prefs/apps → create app → type “script”.', 'Client ID: the text under the app’s name. Secret: next to “secret”.'],
    fields: [
      { key: 'reddit_client_id', label: 'Client ID', hint: 'The text under the app’s name.' },
      { key: 'reddit_client_secret', label: 'Client secret', secret: true, hint: 'Next to “secret” on the same app.' },
    ],
  },
  {
    id: 'newsdata',
    name: 'NewsData.io',
    icon: Newspaper,
    color: '#0f766e',
    description: 'More Indian news for Listening. Optional: Google News already works without a key.',
    usedFor: 'Listening (news)',
    open: 'https://newsdata.io',
    guide: ['Open newsdata.io and log in → Dashboard.', 'Copy the API key.'],
    fields: [{ key: 'newsdata_api_key', label: 'API key', secret: true, hint: 'newsdata.io → Dashboard.' }],
  },
  {
    id: 'gnews',
    name: 'GNews',
    icon: Rss,
    color: '#b45309',
    description: 'More news search by keyword for Listening. Optional: Google News already works without a key.',
    usedFor: 'Listening (news)',
    open: 'https://gnews.io/dashboard',
    guide: ['Open gnews.io and log in → Dashboard.', 'Copy the API key.'],
    fields: [{ key: 'gnews_api_key', label: 'API key', secret: true, hint: 'gnews.io → Dashboard.' }],
  },
]

/** the account ID (or client ID) that is checked together with a key */
const PAIR: Record<string, { field: string; as: 'igId' | 'clientId' }> = {
  meta_cm_token: { field: 'meta_cm_ig_id', as: 'igId' },
  meta_ig_token: { field: 'meta_ig_user_id', as: 'igId' },
  reddit_client_secret: { field: 'reddit_client_id', as: 'clientId' },
}

const prompt = (a: SiteApp) => `In Chrome I'm logged in to the account that should own our ${a.name} key. Help me get it for our creator site. Never read out, copy or paste a key, token or secret into this chat: when it's on screen, stop and tell me to copy it myself. Ask me before any final Create / Save / Upgrade click. Don't change billing or anything else. If a screen doesn't match, stop and tell me what you see.

Start at ${a.open}
${a.guide.map((g, i) => `${i + 1}. ${g}`).join('\n')}`

const isOn = (k?: SavedKey) => !!k && (k.set || k.fallback)

/**
 * System Connections: the services of the public creator site and Listening, one card each (same look as the other cards).
 * Gemini isn't here: the workspace's own Gemini AI card is used for the site too (database trigger private.ono_gemini_sync).
 */
export function SiteConnections({ onCount }: { onCount: (connected: number, total: number) => void }) {
  const [keys, setKeys] = useState<SavedKey[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [open, setOpen] = useState<SiteApp | null>(null)
  const [removing, setRemoving] = useState<SiteApp | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    api('/oi-panel/keys').then(
      (r: { keys: SavedKey[] }) => {
        setKeys(r.keys)
        setError(null)
      },
      (e: Error) => setError(e.message),
    )
  }, [])
  useEffect(load, [load])

  const of = (f: AppField) => keys?.find((k) => k.key === f.key)
  /** only the boxes the server knows */
  const fieldsOf = (a: SiteApp) => a.fields.filter((f) => !keys || of(f))
  const stateOf = (a: SiteApp) => (!keys ? null : fieldsOf(a).filter((f) => f.secret).some((f) => isOn(of(f))))
  const connected = keys ? APPS.filter((a) => stateOf(a)).length : 0
  useEffect(() => onCount(connected, APPS.length), [connected, onCount])

  async function remove(a: SiteApp) {
    setBusy(true)
    try {
      const r = await api('/oi-panel/keys', { method: 'POST', body: { values: Object.fromEntries(fieldsOf(a).map((f) => [f.key, '-'])) } })
      setKeys(r.keys)
      setNotice(`${a.name} disconnected.`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
      setRemoving(null)
    }
  }

  return (
    <>
      {error && <div className="alert alert-error" style={{ gridColumn: '1 / -1' }}>{error}</div>}
      <Flash msg={notice} dep={notice} />
      {APPS.map((a) => {
        const on = stateOf(a)
        const Icon = a.icon
        return (
          <section key={a.id} className="card int-card">
            <div className="int-top">
              <div className="int-icon" style={{ ['--c' as string]: a.color }}>
                <Icon size={20} />
              </div>
              <div className="int-title">
                <b>{a.name}</b>
                {on !== null && <span className={cn('badge', on ? 'badge-success' : 'badge-muted')}>{on ? 'Connected' : 'Not connected'}</span>}
              </div>
            </div>
            <p className="int-desc">{a.description}</p>
            <div className="int-used">
              <span>Used for</span> {a.usedFor}
            </div>
            <div className="int-foot">
              <span className="muted small">{on === null ? (error ? '' : 'Loading…') : on ? 'Creator site' : 'Not set up yet'}</span>
              <div className="row">
                {on && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRemoving(a)}>
                    Disconnect
                  </button>
                )}
                <button type="button" className={cn('btn btn-sm', on ? 'btn-outline' : 'btn-primary')} disabled={on === null} onClick={() => setOpen(a)}>
                  {on ? (
                    'Settings'
                  ) : (
                    <>
                      <PlugZap size={14} /> Add with keys
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>
        )
      })}
      {open && (
        <AppDrawer
          app={{ ...open, fields: fieldsOf(open) }}
          saved={keys ?? []}
          onClose={() => setOpen(null)}
          onSaved={(k, msg) => {
            setKeys(k)
            setNotice(msg)
            setOpen(null)
          }}
        />
      )}
      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        busy={busy}
        title={`Disconnect ${removing?.name ?? ''}?`}
        message={`Its saved keys are removed and this stops: ${removing?.usedFor ?? ''}. What was read before stays.`}
        confirmLabel="Disconnect"
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && void remove(removing)}
      />
    </>
  )
}

function AppDrawer({ app, saved, onClose, onSaved }: { app: SiteApp; saved: SavedKey[]; onClose: () => void; onSaved: (keys: SavedKey[], msg: string) => void }) {
  const [tab, setTab] = useState<'keys' | 'prompt'>('keys')
  const [f, setF] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const of = (k: string) => saved.find((s) => s.key === k)
  const filled = app.fields.filter((x) => (f[x.key] ?? '').trim())
  const on = app.fields.some((x) => x.secret && isOn(of(x.key)))

  async function check(key: string, value: string) {
    const p = PAIR[key]
    const r = await api('/oi-panel/keys/test', { method: 'POST', body: { key, value, ...(p ? { [p.as]: (f[p.field] ?? '').trim() } : {}) } })
    return String(r.message)
  }
  async function save() {
    if (!filled.length) return setError('Paste a key first.')
    const missing = app.fields.find((x) => !(f[x.key] ?? '').trim() && !isOn(of(x.key)) && filled.some((y) => PAIR[y.key]?.field === x.key || PAIR[x.key]?.field === y.key))
    if (missing) return setError(`Fill in ${missing.label} too.`)
    setBusy('save')
    setError(null)
    setOk(null)
    try {
      // every new key is checked with its service before it is saved
      let msg = ''
      for (const x of filled.filter((y) => y.secret)) msg = await check(x.key, f[x.key].trim())
      const r = await api('/oi-panel/keys', { method: 'POST', body: { values: Object.fromEntries(filled.map((x) => [x.key, f[x.key].trim()])) } })
      onSaved(r.keys, msg || 'Saved.')
    } catch (e) {
      setError((e as Error).message)
      setBusy('')
    }
  }
  async function test() {
    setBusy('test')
    setError(null)
    setOk(null)
    try {
      const out: string[] = []
      for (const x of app.fields.filter((y) => y.secret && isOn(of(y.key)))) out.push(await check(x.key, ''))
      setOk(out.join(' ') || 'Nothing to test.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const Icon = app.icon
  return (
    <Drawer
      open
      onClose={onClose}
      width={520}
      title={on ? `${app.name} settings` : `Connect ${app.name}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            {on && (
              <Button variant="outline" disabled={!!busy} onClick={() => void test()}>
                {busy === 'test' ? 'Testing…' : 'Test connection'}
              </Button>
            )}
            <Button disabled={!!busy || !filled.length} onClick={() => void save()}>
              {busy === 'save' ? 'Checking…' : on ? 'Save' : 'Connect'}
            </Button>
          </div>
        </>
      }
    >
      <FormPromptTabs tabs={[['keys', 'Keys'], ['prompt', 'Prompt & steps']] as const} value={tab} onChange={setTab} />
      {ok && <div className="alert alert-info">{ok}</div>}
      {tab === 'keys' ? (
        <div className="stack">
          <div className="int-top">
            <div className="int-icon" style={{ ['--c' as string]: app.color }}>
              <Icon size={20} />
            </div>
            <div>
              <b>{app.name}</b>
              <div className="muted small">{app.description}</div>
            </div>
          </div>
          <Hint>No keys yet? See Prompt &amp; steps.</Hint>
          {app.fields.map((x) => {
            const s = of(x.key)
            return (
              <div key={x.key}>
                <Label htmlFor={`site-${x.key}`} required={!isOn(s)}>
                  {x.label}
                </Label>
                {isOn(s) && (
                  <SavedKeyBox
                    integrationId=""
                    field={x.key}
                    masked={s?.shown || 'Saved'}
                    load={async (password) => String((await api('/oi-panel/keys/copy', { method: 'POST', body: { key: x.key, password } })).value)}
                  />
                )}
                <TextInput
                  id={`site-${x.key}`}
                  type={x.secret ? 'password' : 'text'}
                  autoComplete="new-password"
                  value={f[x.key] ?? ''}
                  placeholder={isOn(s) ? 'Saved. Paste a new one to replace it' : x.placeholder}
                  onChange={(e) => setF((o) => ({ ...o, [x.key]: e.target.value }))}
                />
                <Hint>{x.hint}</Hint>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="stack">
          <PromptBox title={`Let Claude in Chrome open the ${app.name} keys`} note="Log in there, open Claude in Chrome and paste this. It stops when a key is on screen, and you copy the key into the Keys tab yourself." text={prompt(app)} />
          <div className="int-guide">
            <b>How to get these keys</b>
            <ol>
              {app.guide.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Drawer>
  )
}
