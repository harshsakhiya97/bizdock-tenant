import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { useNavigate } from 'react-router'
import { ArrowUp, ChevronRight, Download, MessageCircle, Mic, Plus, Sparkles, Square, Trash2, Workflow } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { useTenant } from '@/tenant/useTenant'
import { ConfirmModal } from '@/components/ui'
import { Flash } from '@/components/Flash'
import { cn } from '@/lib/cn'
import { toHinglish } from '@/lib/hinglish'
import { NewCampaignDrawer } from '@/whatsapp/NewCampaignDrawer'
import { createWorkflow } from '@/workflows/api'
import { askPrideAi, cleanSpeech, deleteChat, downloadCsv, getChat, leadIdsOf, listChats, type AiChat, type AiMessage, type AiStep, type AiTable } from './prideAi'

const EXAMPLES = ['Aaj VSL funnel mein kitni leads aayi?', 'Aaj kitne follow-ups hue, kis team member ne kitne kiye?', 'Kal ki calls team member wise', 'Last 7 din: FB vs Google spend aur leads']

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
  const [deleting, setDeleting] = useState<AiChat | null>(null)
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
  const composer = <Composer tenantId={tenant.id} inputRef={inputRef} value={text} onChange={setText} onSend={(t) => void send(t)} busy={busy} placeholder={empty ? 'How can I help you today?' : 'Reply to Pride AI…'} />

  return (
    <div className="pai">
      <aside className="pai-side">
        <button type="button" className="pai-side-new" onClick={newChat} disabled={busy}>
          <Plus size={15} /> New chat
        </button>
        {chats.length > 0 && <div className="pai-side-label">Recents</div>}
        <nav className="pai-side-list">
          {chats.map((c) => (
            <div key={c.id} className={cn('pai-side-item', c.id === chatId && 'is-on')}>
              <button type="button" onClick={() => void openChat(c.id)} title={c.title}>
                {c.title}
              </button>
              <button type="button" className="pai-side-hide" title="Delete chat" onClick={() => setDeleting(c)}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </nav>
      </aside>

      <section className="pai-main">
        {notice?.error && (
          <div className="alert alert-error pai-alert" onClick={() => setNotice(null)}>
            {notice.error}
          </div>
        )}
        <Flash msg={notice?.ok} dep={notice} />

        {empty ? (
          <div className="pai-hello">
            <h2>
              <Sparkles size={26} className="pai-mark" /> How can I help, {first}?
            </h2>
            {composer}
            <div className="pai-examples">
              {EXAMPLES.map((e) => (
                <button key={e} type="button" onClick={() => void send(e)} disabled={busy}>
                  {e}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="pai-thread">
              <div className="pai-col">
                {messages.map((m, i) =>
                  m.role === 'user' ? (
                    <div key={i} className="pai-user">
                      <div>{m.text}</div>
                    </div>
                  ) : (
                    <div key={i} className={cn('pai-bot', m.error && 'is-error')}>
                      {(m.steps?.length ?? 0) > 0 && <Steps steps={m.steps!} ms={m.ms} />}
                      <RichText text={m.text} />
                      {(m.tables ?? []).map((t, k) => (
                        <ResultTable key={k} table={t} onWhatsApp={(ids) => setCampaignFor(ids)} onWorkflow={(ids) => void workflowFor(ids)} makingFlow={makingFlow} />
                      ))}
                    </div>
                  ),
                )}
                {busy && <Working />}
                <div ref={endRef} />
              </div>
            </div>
            <div className="pai-foot">
              <div className="pai-col">
                {composer}
                <div className="pai-note">Pride AI reads only the data you can see. Check important numbers.</div>
              </div>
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
      {deleting && (
        <ConfirmModal
          open
          danger
          icon={Trash2}
          title="Delete this chat?"
          message={`“${deleting.title}” will be removed from your chats.`}
          confirmLabel="Delete"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const c = deleting
            setDeleting(null)
            deleteChat(c.id).then(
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

// ---------- while it works: a quiet line with the time taken ----------

function Working() {
  const [s, setS] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => setS((x) => x + 1), 1000)
    return () => window.clearInterval(t)
  }, [])
  return (
    <div className="pai-working">
      <Sparkles size={15} className="pai-spin" />
      <span>Checking your data</span>
      <span className="pai-dim">{s}s</span>
    </div>
  )
}

const took = (ms?: number) => {
  if (!ms) return ''
  const s = Math.round(ms / 1000)
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

/** "Checked 2 things ›": what was looked at, folded */
function Steps({ steps, ms }: { steps: AiStep[]; ms?: number }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="pai-steps">
      <button type="button" onClick={() => setOpen((v) => !v)}>
        Checked {steps.length} {steps.length === 1 ? 'thing' : 'things'}
        {ms ? <span className="pai-dim"> · {took(ms)}</span> : null}
        <ChevronRight size={14} className={cn('pai-chev', open && 'is-open')} />
      </button>
      {open && (
        <ul>
          {steps.map((s, i) => (
            <li key={i} className={cn(s.error && 'is-error')}>
              {s.title}
              <span className="pai-dim"> · {s.error ? 'retried' : `${s.rows.toLocaleString('en-IN')} row${s.rows === 1 ? '' : 's'}`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ---------- the message box: type, speak, send ----------

type SpeechRec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }

function Composer({ tenantId, inputRef, value, onChange, onSend, busy, placeholder }: { tenantId: string; inputRef: RefObject<HTMLTextAreaElement | null>; value: string; onChange: (v: string) => void; onSend: (text?: string) => void; busy: boolean; placeholder: string }) {
  const [listening, setListening] = useState(false)
  const [cleaning, setCleaning] = useState(false)
  const [micError, setMicError] = useState<string | null>(null)
  const rec = useRef<SpeechRec | null>(null)
  // the text that was in the box before speaking
  const before = useRef('')
  // what was heard and is final, as the browser wrote it (Hindi model: Devanagari with English words); kept across pauses
  const heard = useRef('')
  // words heard but not final yet: kept if the session ends before the browser makes them final
  const pending = useRef('')
  // still listening until the person taps stop (a session that ends by itself after a silence starts again)
  const want = useRef(false)
  // Send was pressed while speaking: send once the text is cleaned
  const sendAfter = useRef(false)
  const Rec = useMemo(() => {
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }
    return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
  }, [])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [value, inputRef])
  useEffect(
    () => () => {
      want.current = false
      rec.current?.stop()
    },
    [],
  )

  const join = (a: string, b: string) => (a && b ? `${a} ${b}` : a || b)

  /** speaking ended: what was heard → English letters (English words spelled in English), then send if asked */
  async function finish() {
    setListening(false)
    const raw = heard.current.trim()
    heard.current = ''
    const thenSend = sendAfter.current
    sendAfter.current = false
    if (!raw) {
      if (thenSend) onSend()
      return
    }
    setCleaning(true)
    const text = join(before.current, toHinglish(await cleanSpeech(tenantId, raw).catch(() => raw)))
    setCleaning(false)
    onChange(text)
    if (thenSend) onSend(text)
  }

  function stopMic() {
    want.current = false
    rec.current?.stop()
  }
  function startMic() {
    setMicError(null)
    if (!Rec) {
      setMicError('Speaking needs Chrome or Edge.')
      return
    }
    const r = new Rec()
    // Chrome / Edge speech (Google): the Hindi model also hears the English words of Hinglish
    r.lang = 'hi-IN'
    r.interimResults = true
    r.continuous = true
    before.current = value.trim()
    heard.current = ''
    pending.current = ''
    r.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript
        if (e.results[i].isFinal) heard.current = join(heard.current, t.trim())
        else interim += t
      }
      pending.current = interim
      onChange(join(before.current, toHinglish(join(heard.current, interim.trim()))))
    }
    r.onerror = (e) => {
      // a silence is not an error: it keeps listening
      if (e.error === 'no-speech' || e.error === 'aborted') return
      want.current = false
      setMicError(e.error === 'not-allowed' ? 'Allow the microphone for this site.' : `Mic: ${e.error}`)
    }
    r.onend = () => {
      // keep the words that were still being heard
      if (pending.current.trim()) heard.current = join(heard.current, pending.current.trim())
      pending.current = ''
      if (want.current) {
        // the browser stops after a silence: listen again, the text so far stays
        window.setTimeout(() => {
          if (!want.current) return void finish()
          try {
            r.start()
          } catch {
            want.current = false
            void finish()
          }
        }, 120)
        return
      }
      void finish()
    }
    rec.current = r
    want.current = true
    r.start()
    setListening(true)
  }
  function go() {
    if (cleaning) return
    if (listening) {
      sendAfter.current = true
      stopMic()
      return
    }
    onSend()
  }
  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      go()
    }
  }

  return (
    <div className={cn('pai-box', listening && 'is-listening')} onClick={() => inputRef.current?.focus()}>
      <textarea ref={inputRef} rows={1} value={value} placeholder={listening ? 'Listening… speak now' : placeholder} onChange={(e) => onChange(e.target.value)} onKeyDown={onKey} readOnly={listening || cleaning} />
      <div className="pai-box-row">
        <span className="pai-dim pai-box-hint">{micError ?? (cleaning ? 'Writing what you said…' : listening ? 'Listening — tap the square to stop' : '')}</span>
        <button type="button" className={cn('pai-icon', listening && 'is-on')} onClick={() => (listening ? stopMic() : startMic())} disabled={cleaning} title={listening ? 'Stop' : 'Speak'}>
          {listening ? <Square size={14} /> : <Mic size={17} />}
        </button>
        <button type="button" className="pai-send" disabled={busy || cleaning || (!value.trim() && !listening)} onClick={go} title="Send">
          <ArrowUp size={17} />
        </button>
      </div>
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
  if (typeof v === 'number') return /amount|spend|paid|price|revenue|cost|\bcpl|\bcpc|\bcpm|budget/i.test(col) ? `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : v.toLocaleString('en-IN', { maximumFractionDigits: 2 })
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
  const rows = all ? table.rows : table.rows.slice(0, 10)
  const numCol = (c: string) => table.rows.some((r) => isNum(r[c]))
  return (
    <div className="pai-table">
      <div className="pai-table-head">
        <span className="pai-table-title">{table.title}</span>
        <span className="pai-dim">
          {table.rows.length.toLocaleString('en-IN')} row{table.rows.length === 1 ? '' : 's'}
          {table.truncated ? ' (first 500)' : ''}
        </span>
        <span className="pai-table-acts">
          {ids.length > 0 && (
            <>
              <button type="button" onClick={() => onWhatsApp(ids)} title={`Send a WhatsApp to these ${ids.length} leads`}>
                <MessageCircle size={13} /> WhatsApp
              </button>
              <button type="button" onClick={() => onWorkflow(ids)} disabled={makingFlow} title="Start a workflow for these leads">
                <Workflow size={13} /> {makingFlow ? 'Creating…' : 'Workflow'}
              </button>
            </>
          )}
          <button type="button" onClick={() => downloadCsv(table)} title="Download CSV">
            <Download size={13} /> CSV
          </button>
        </span>
      </div>
      <div className="pai-table-scroll">
        <table>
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
                <tr key={i} className={lead ? 'is-link' : undefined} onClick={lead ? () => navigate(`/leads/${lead}`) : undefined} title={lead ? 'Open the lead' : undefined}>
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
      {table.rows.length > 10 && (
        <button type="button" className="pai-more" onClick={() => setAll((v) => !v)}>
          {all ? 'Show less' : `Show all ${table.rows.length.toLocaleString('en-IN')} rows`}
        </button>
      )}
    </div>
  )
}
