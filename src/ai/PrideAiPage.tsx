import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { useNavigate } from 'react-router'
import { ArrowUp, Bot, Download, EyeOff, MessageCircle, Mic, MicOff, PanelLeft, Plus, Workflow } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { useTenant } from '@/tenant/useTenant'
import { ConfirmModal } from '@/components/ui'
import { Flash } from '@/components/Flash'
import { cn } from '@/lib/cn'
import { NewCampaignDrawer } from '@/whatsapp/NewCampaignDrawer'
import { createWorkflow } from '@/workflows/api'
import { askPrideAi, downloadCsv, getChat, hideChat, leadIdsOf, listChats, type AiChat, type AiMessage, type AiTable } from './prideAi'

const EXAMPLES = [
  'Aaj VSL funnel mein kitni leads aayi?',
  'Aaj kitne follow-ups hue, kis team member ne kitne kiye?',
  'Kal ki calls team member wise: total aur connected',
  'Last 7 din: FB vs Google spend aur leads, funnel wise',
  'Aaj ke Hot leads ki list do',
  'Is mahine kitni closings hui aur kitna payment aaya?',
]

/**
 * Overview → Pride AI: ask about the workspace's data in plain words (typed or spoken).
 * Claude reads the data with the asker's own access and answers in words or tables; a table of leads can be sent a
 * WhatsApp (campaign), start a workflow or be downloaded as CSV. Chats are kept per person.
 */
export function PrideAiPage() {
  const tenant = useTenant()
  const { profile, membership } = useAuth()
  const navigate = useNavigate()
  const first = (profile?.full_name ?? '').trim().split(/\s+/)[0] || 'there'

  const [chats, setChats] = useState<AiChat[]>([])
  const [chatId, setChatId] = useState<string | null>(null)
  const [messages, setMessages] = useState<AiMessage[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [showList, setShowList] = useState(true)
  const [hiding, setHiding] = useState<AiChat | null>(null)
  const [notice, setNotice] = useState<{ ok?: string; error?: string } | null>(null)
  const [campaignFor, setCampaignFor] = useState<string[] | null>(null)
  const [makingFlow, setMakingFlow] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const loadChats = useCallback(() => {
    listChats(tenant.id).then(setChats, () => setChats([]))
  }, [tenant.id])
  useEffect(loadChats, [loadChats])
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy])

  async function openChat(id: string) {
    if (busy) return
    setChatId(id)
    setMessages([])
    try {
      setMessages(await getChat(id))
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
  }
  function newChat() {
    if (busy) return
    setChatId(null)
    setMessages([])
    setText('')
    inputRef.current?.focus()
  }

  async function send(q?: string) {
    const msg = (q ?? text).trim()
    if (!msg || busy) return
    setText('')
    setBusy(true)
    setMessages((m) => [...m, { role: 'user', text: msg, at: new Date().toISOString() }])
    try {
      const r = await askPrideAi(tenant.id, chatId, msg)
      setMessages((m) => [...m, r.reply])
      if (r.chat_id && r.chat_id !== chatId) setChatId(r.chat_id)
      loadChats()
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', text: (e as Error).message, at: new Date().toISOString(), error: true }])
    } finally {
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  async function workflowFor(ids: string[]) {
    setMakingFlow(true)
    try {
      const day = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
      const id = await createWorkflow(tenant.id, membership?.id, `Pride AI leads (${ids.length}) · ${day}`, 'existing_leads', undefined, undefined, { audience: 'picked', lead_ids: ids })
      navigate(`/workflows/${id}`)
    } catch (e) {
      setNotice({ error: (e as Error).message })
      setMakingFlow(false)
    }
  }

  const empty = messages.length === 0
  const composer = (
    <Composer
      inputRef={inputRef}
      value={text}
      onChange={setText}
      onSend={() => void send()}
      busy={busy}
      placeholder={empty ? 'Ask Pride AI about your leads, follow-ups, calls, ads…' : 'Ask a follow-up…'}
    />
  )

  return (
    <div className={cn('pai', !showList && 'pai-nolist')}>
      {showList && (
        <aside className="pai-list">
          <button type="button" className="btn btn-outline btn-sm pai-new" onClick={newChat}>
            <Plus size={14} /> New chat
          </button>
          <div className="pai-list-head">Chats</div>
          {chats.length === 0 && <div className="pai-list-empty">Your chats will show here.</div>}
          {chats.map((c) => (
            <div key={c.id} className={cn('pai-chat', c.id === chatId && 'is-on')}>
              <button type="button" className="pai-chat-name" onClick={() => void openChat(c.id)} title={c.title}>
                {c.title}
              </button>
              <button type="button" className="btn-icon pai-chat-hide" title="Hide from the list" onClick={() => setHiding(c)}>
                <EyeOff size={13} />
              </button>
            </div>
          ))}
        </aside>
      )}

      <section className="pai-main">
        <div className="pai-bar">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowList((v) => !v)} title={showList ? 'Hide chats' : 'Show chats'}>
            <PanelLeft size={15} />
          </button>
          <span className="pai-bar-title">{chatId ? chats.find((c) => c.id === chatId)?.title ?? 'Chat' : 'New chat'}</span>
          {!empty && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={newChat} disabled={busy}>
              <Plus size={14} /> New chat
            </button>
          )}
        </div>

        {notice?.error && (
          <div className="alert alert-error" onClick={() => setNotice(null)}>
            {notice.error}
          </div>
        )}
        <Flash msg={notice?.ok} dep={notice} />

        {empty ? (
          <div className="pai-hello">
            <div className="pai-hello-icon">
              <Bot size={26} />
            </div>
            <h2>How can I help, {first}?</h2>
            <p>Ask anything about your data: leads, follow-ups, calls, meetings, bookings, payments, ads and WhatsApp.</p>
            {composer}
            <div className="pai-examples">
              {EXAMPLES.map((e) => (
                <button key={e} type="button" className="pai-example" onClick={() => void send(e)} disabled={busy}>
                  {e}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="pai-thread">
              {messages.map((m, i) =>
                m.role === 'user' ? (
                  <div key={i} className="pai-msg pai-user">
                    <div className="pai-bubble">{m.text}</div>
                  </div>
                ) : (
                  <div key={i} className={cn('pai-msg pai-bot', m.error && 'is-error')}>
                    <div className="pai-avatar">
                      <Bot size={15} />
                    </div>
                    <div className="pai-answer">
                      <RichText text={m.text} />
                      {(m.tables ?? []).map((t, k) => (
                        <ResultTable key={k} table={t} onWhatsApp={(ids) => setCampaignFor(ids)} onWorkflow={(ids) => void workflowFor(ids)} makingFlow={makingFlow} />
                      ))}
                    </div>
                  </div>
                ),
              )}
              {busy && (
                <div className="pai-msg pai-bot">
                  <div className="pai-avatar">
                    <Bot size={15} />
                  </div>
                  <div className="pai-answer pai-thinking">
                    <span />
                    <span />
                    <span /> Checking your data…
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>
            <div className="pai-foot">
              {composer}
              <div className="pai-note">Pride AI only reads data you can see. Check important numbers.</div>
            </div>
          </>
        )}
      </section>

      {campaignFor && (
        <NewCampaignDrawer
          leadIds={campaignFor}
          onClose={() => setCampaignFor(null)}
          onDone={(msg) => {
            setCampaignFor(null)
            setNotice({ ok: msg })
          }}
        />
      )}
      {hiding && (
        <ConfirmModal
          open
          icon={EyeOff}
          title="Hide this chat?"
          message={`“${hiding.title}” leaves your list. It is kept, not deleted.`}
          confirmLabel="Hide"
          onCancel={() => setHiding(null)}
          onConfirm={() => {
            const c = hiding
            setHiding(null)
            hideChat(c.id).then(
              () => {
                if (c.id === chatId) newChat()
                loadChats()
              },
              (e: Error) => setNotice({ error: e.message }),
            )
          }}
        />
      )}
    </div>
  )
}

// ---------- the message box: type, speak, send ----------

type SpeechRec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }

function Composer({ inputRef, value, onChange, onSend, busy, placeholder }: { inputRef: RefObject<HTMLTextAreaElement | null>; value: string; onChange: (v: string) => void; onSend: () => void; busy: boolean; placeholder: string }) {
  const [listening, setListening] = useState(false)
  const [micError, setMicError] = useState<string | null>(null)
  const rec = useRef<SpeechRec | null>(null)
  const base = useRef('')
  const Rec = useMemo(() => {
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }
    return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
  }, [])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [value, inputRef])
  useEffect(() => () => rec.current?.stop(), [])

  function toggleMic() {
    setMicError(null)
    if (listening) {
      rec.current?.stop()
      return
    }
    if (!Rec) {
      setMicError('Speaking needs Chrome or Edge.')
      return
    }
    const r = new Rec()
    // Hindi + English speech (India); it writes what it hears
    r.lang = 'en-IN'
    r.interimResults = true
    r.continuous = true
    base.current = value ? `${value.trim()} ` : ''
    r.onresult = (e) => {
      let said = ''
      for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript
      onChange(base.current + said)
    }
    r.onerror = (e) => setMicError(e.error === 'not-allowed' ? 'Allow the microphone for this site.' : `Mic: ${e.error}`)
    r.onend = () => setListening(false)
    rec.current = r
    r.start()
    setListening(true)
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (listening) rec.current?.stop()
      onSend()
    }
  }

  return (
    <div className="pai-composer-wrap">
      <div className={cn('pai-composer', listening && 'is-listening')}>
        <textarea ref={inputRef} rows={1} value={value} placeholder={listening ? 'Listening… speak now' : placeholder} onChange={(e) => onChange(e.target.value)} onKeyDown={onKey} />
        <button type="button" className={cn('pai-mic', listening && 'is-on')} onClick={toggleMic} title={listening ? 'Stop listening' : 'Speak'}>
          {listening ? <MicOff size={17} /> : <Mic size={17} />}
        </button>
        <button
          type="button"
          className="pai-send"
          disabled={busy || !value.trim()}
          onClick={() => {
            if (listening) rec.current?.stop()
            onSend()
          }}
          title="Send"
        >
          <ArrowUp size={17} />
        </button>
      </div>
      {micError && <div className="err-text small pai-mic-err">{micError}</div>}
    </div>
  )
}

// ---------- the answer: light markdown (bold, lists, line breaks) ----------

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <b key={i}>{part.slice(2, -2)}</b> : <Fragment key={i}>{part}</Fragment>))
}
function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  let list: string[] = []
  const flush = () => {
    if (!list.length) return
    blocks.push(
      <ul key={`l${blocks.length}`}>
        {list.map((li, i) => (
          <li key={i}>{inline(li)}</li>
        ))}
      </ul>,
    )
    list = []
  }
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd()
    const li = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/)
    if (li) {
      list.push(li[1])
      continue
    }
    flush()
    if (!line.trim()) continue
    const h = line.match(/^#{1,4}\s+(.*)$/)
    blocks.push(h ? <h4 key={blocks.length}>{inline(h[1])}</h4> : <p key={blocks.length}>{inline(line)}</p>)
  }
  flush()
  return <div className="pai-text">{blocks}</div>
}

// ---------- a result table ----------

const HIDDEN = new Set(['lead_id', 'owner_id', 'business_id', 'funnel_id', 'campaign_id', 'workflow_id', 'invoice_id', 'message_id', 'member_id'])
const label = (c: string) => c.replace(/_/g, ' ').replace(/^\w/, (x) => x.toUpperCase())
const CATS: Record<string, string> = { new: 'New', hot: 'Hot', warm: 'Warm', cold: 'Cold', not_interested: 'Not interested', closed: 'Closed', c_not_qualified: 'Not qualified' }
function show(col: string, v: unknown): string {
  if (v == null || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'number') return /amount|spend|paid|price|revenue|due|cost|cpl|total/i.test(col) ? `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : v.toLocaleString('en-IN', { maximumFractionDigits: 2 })
  if (Array.isArray(v)) return v.join(', ') || '—'
  if (typeof v === 'object') return JSON.stringify(v)
  const s = String(v)
  if (col === 'category' || col.endsWith('_category')) return CATS[s] ?? s
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) {
    const d = new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s}+05:30`)
    if (!Number.isNaN(d.getTime())) return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00+05:30`)
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
  }
  return s
}
const isNum = (v: unknown) => typeof v === 'number'

function ResultTable({ table, onWhatsApp, onWorkflow, makingFlow }: { table: AiTable; onWhatsApp: (ids: string[]) => void; onWorkflow: (ids: string[]) => void; makingFlow: boolean }) {
  const navigate = useNavigate()
  const [all, setAll] = useState(false)
  const cols = table.columns.filter((c) => !HIDDEN.has(c))
  const ids = useMemo(() => leadIdsOf(table), [table])
  const rows = all ? table.rows : table.rows.slice(0, 20)
  const numCol = (c: string) => table.rows.some((r) => isNum(r[c]))
  return (
    <div className="pai-table card">
      <div className="pai-table-head">
        <div>
          <b>{table.title}</b>
          <small>
            {table.rows.length.toLocaleString('en-IN')} row{table.rows.length === 1 ? '' : 's'}
            {table.truncated ? ' (first 500)' : ''}
          </small>
        </div>
        <div className="pai-table-acts">
          {ids.length > 0 && (
            <>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => onWhatsApp(ids)}>
                <MessageCircle size={14} /> Send WhatsApp ({ids.length})
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => onWorkflow(ids)} disabled={makingFlow}>
                <Workflow size={14} /> {makingFlow ? 'Creating…' : 'Create workflow'}
              </button>
            </>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => downloadCsv(table)} title="Download CSV">
            <Download size={14} /> CSV
          </button>
        </div>
      </div>
      <div className="table-wrap">
        <table className="table table-compact">
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c} className={numCol(c) ? 'num' : undefined}>
                  {label(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const lead = typeof r.lead_id === 'string' ? r.lead_id : null
              return (
                <tr key={i} className={lead ? 'is-clickable' : undefined} onClick={lead ? () => navigate(`/leads/${lead}`) : undefined} title={lead ? 'Open the lead' : undefined}>
                  {cols.map((c) => (
                    <td key={c} className={isNum(r[c]) ? 'num' : undefined}>
                      {show(c, r[c])}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {table.rows.length > 20 && (
        <button type="button" className="btn btn-ghost btn-sm pai-more" onClick={() => setAll((v) => !v)}>
          {all ? 'Show less' : `Show all ${table.rows.length.toLocaleString('en-IN')} rows`}
        </button>
      )}
    </div>
  )
}
