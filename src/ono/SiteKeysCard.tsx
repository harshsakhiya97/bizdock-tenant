import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormPromptTabs, PromptBox } from '@/integrations/PromptBox'
import { Keys } from './pages/index.js'
import { Shadow } from './Shadow'

const STEPS: [string, string][] = [
  ['Gemini (Google AI)', 'aistudio.google.com → Get API key. Turn on billing there to avoid the free daily limit.'],
  ['Apify', 'console.apify.com → Settings → API & Integrations → Personal API token.'],
  ['YouTube Data API', 'console.cloud.google.com → APIs → YouTube Data API v3 → Credentials → API key.'],
  ['Meta (Instagram)', 'A System User token of your Meta app with instagram_basic, pages_show_list and business_management, and the ID of its Instagram account.'],
  ['Influencers.club', 'dashboard.influencers.club → API → Your API key.'],
]
const PROMPT = `In Chrome I'm logged in to the services our creator site uses. Help me get their API keys, one at a time. Never read out, copy or paste a key into this chat: when it's on screen, stop and tell me to copy it myself. Ask me before any final Create / Save click. Don't change billing or anything else. If a screen doesn't match, stop and tell me what you see.

${STEPS.map(([k, v], i) => `${i + 1}. ${k}: ${v}`).join('\n')}`

/** System Connections → Creator site: the API keys the public site, its creator data and Listening use */
export function SiteKeysCard() {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'keys' | 'prompt'>('keys')
  return (
    <section className="card int-card">
      <div className="int-top">
        <div className="int-icon" style={{ ['--c' as string]: '#4d7c0f' }}>
          <KeyRound size={20} />
        </div>
        <div className="int-title">
          <b>Creator site</b>
        </div>
      </div>
      <p className="int-desc">The API keys of the public creator site: Gemini, Apify, YouTube, Meta, Influencers.club, Reddit and news.</p>
      <div className="int-used">
        <span>Used for</span> Creators & Data, Listening and the site’s search
      </div>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Manage keys
      </Button>
      <Drawer open={open} onClose={() => setOpen(false)} title="Creator site: API keys">
        <FormPromptTabs tabs={[['keys', 'Keys'], ['prompt', 'Prompt & steps']] as const} value={tab} onChange={setTab} />
        {tab === 'keys' ? (
          <Shadow>
            <Keys adm="/oi-panel" />
          </Shadow>
        ) : (
          <>
            <PromptBox title="Prompt for Claude in Chrome" note="Opens each service and stops when a key is on screen, so you copy it yourself." text={PROMPT} />
            <ol className="small" style={{ paddingLeft: 18, marginTop: 14, display: 'grid', gap: 8, listStyle: 'decimal' }}>
              {STEPS.map(([k, v]) => (
                <li key={k}>
                  <b>{k}:</b> {v}
                </li>
              ))}
            </ol>
          </>
        )}
      </Drawer>
    </section>
  )
}
