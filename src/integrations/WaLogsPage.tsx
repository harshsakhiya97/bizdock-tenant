import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Check, CheckCheck, LayoutTemplate, MessageCircle, RefreshCw, Send, Smile, X } from 'lucide-react'
import { FormSection, Label, TextInput, Select } from '@/components/Field'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { SearchSelect } from '@/components/SearchSelect'
import { WaBubble } from './WaBubble'
import { bubbleOf } from './WaTemplatesPage'
import { Empty, PageHead, Paged, SearchInput } from '@/components/ui'
import { cn } from '@/lib/cn'
import { DateRangePicker, type Range } from '@/components/DateRange'
import { useTenant } from '@/tenant/useTenant'
import { templateOptions, useWatiTemplates, watiVars } from '@/workflows/WhatsAppFields'
import { pickWaAccount, useWaAccounts, WaAccountSelect, waAccountName } from '@/whatsapp/accounts'
import { at, leadName, listChat, msgMedia, listWaChatsLive, listWaLogs, nicePhone, sendWaTemplate, sendWaText, STATUS_META, type WaChat, type WaLog, type WaLogStatus } from './waLogs'

const day = (d: Date) => d.toLocaleDateString('en-CA')
const ago = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return day(d)
}
const short = (iso: string) => {
  const d = new Date(iso)
  return day(d) === day(new Date()) ? d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

/** WhatsApp → History logs (every message sent, and the replies) / Individual chat (a chat window per number). */
export function WaLogsPage({ view }: { view: 'logs' | 'chats' }) {
  const tenant = useTenant()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [range, setRange] = useState<Range>(() => ({ key: 'custom', from: ago(view === 'chats' ? 90 : 30), to: day(new Date()) }))
  const { from, to } = range
  const [rows, setRows] = useState<WaLog[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    setError(null)
    // Individual chat loads its own list (20 at a time)
    if (view === 'chats') return
    listWaLogs(tenant.id, from, to).then(setRows, (e: Error) => setError(e.message))
  }, [tenant.id, from, to, view])
  useEffect(load, [load])

  return (
    <>
      <PageHead
        title={view === 'chats' ? 'Individual chat' : 'History logs'}
        subtitle={
          view === 'chats'
            ? 'A conversation per number (last 90 days), and send an approved template.'
            : 'Every message sent from BizDock (workflows, campaigns and chats), with delivered and read times, and the replies.'
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      {view === 'logs' ? (
        <LogsTab rows={rows} range={range} setRange={setRange} reload={load} openChat={(p) => navigate(`/whatsapp/chats?phone=${p}`)} />
      ) : (
        <ChatsTab
          from={from}
          to={to}
          phone={params.get('phone')}
          chatAccount={params.get('acc')}
          filter={params.get('account')}
          setFilter={(a) => setParams(a ? { account: a } : {}, { replace: true })}
          pick={(p, acc) => setParams({ ...(params.get('account') ? { account: params.get('account')! } : {}), phone: p, ...(acc ? { acc } : {}) }, { replace: true })}
        />
      )}
    </>
  )
}

function LogsTab({
  rows,
  range,
  setRange,
  reload,
  openChat,
}: {
  rows: WaLog[] | null
  range: Range
  setRange: (r: Range) => void
  reload: () => void
  openChat: (phone: string) => void
}) {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'' | WaLogStatus>('')
  const [source, setSource] = useState('')
  const [template, setTemplate] = useState('')
  // only one WhatsApp account's messages ('' = all)
  const [account, setAccount] = useState('')
  const waAccounts = useWaAccounts()
  const templates = useMemo(() => [...new Set((rows ?? []).map((r) => r.template).filter(Boolean) as string[])].sort(), [rows])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    const digits = s.replace(/\D/g, '')
    return (rows ?? []).filter(
      (r) =>
        (!status || r.status === status) &&
        (!source || r.source === source) &&
        (!template || r.template === template) &&
        (!account || r.account_id === account) &&
        (!s || `${leadName(r)} ${r.template ?? ''} ${r.body ?? ''} ${r.workflows?.name ?? ''}`.toLowerCase().includes(s) || (digits.length >= 3 && r.phone.includes(digits))),
    )
  }, [rows, q, status, source, template, account])
  const count = (st: WaLogStatus) => (rows ?? []).filter((r) => r.status === st).length

  return (
    <section className="panel">
      <div className="panel-filters">
        <SearchInput placeholder="Name, number or template" value={q} onChange={setQ} width={240} />
        <Select className="input input-sm filter-select" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as '' | WaLogStatus)}>
          <option value="">All statuses</option>
          {(Object.keys(STATUS_META) as WaLogStatus[]).map((k) => (
            <option key={k} value={k}>
              {STATUS_META[k].label} ({count(k)})
            </option>
          ))}
        </Select>
        <Select className="input input-sm filter-select" aria-label="Source" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">All sources</option>
          <option value="workflow">Workflows</option>
          <option value="campaign">Campaigns</option>
          <option value="app">Chats</option>
          <option value="reply">Replies</option>
        </Select>
        <Select className="input input-sm filter-select" aria-label="Template" value={template} onChange={(e) => setTemplate(e.target.value)}>
          <option value="">All templates</option>
          {templates.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
        {waAccounts && waAccounts.length > 1 && (
          <div style={{ width: 240 }}>
            <WaAccountSelect compact all id="log-acc" value={account} onChange={setAccount} />
          </div>
        )}
        <DateRangePicker value={range} onChange={setRange} />
        {(q || status || source || template || account) && (
          <button
            type="button"
            className="clear-btn"
            onClick={() => {
              setQ('')
              setStatus('')
              setSource('')
              setTemplate('')
              setAccount('')
            }}
          >
            Reset
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={reload} title="Refresh" aria-label="Refresh" style={{ marginLeft: 'auto' }}>
          <RefreshCw size={14} />
        </button>
      </div>
      {!rows ? (
        <div className="empty">Loading…</div>
      ) : !shown.length ? (
        <Empty icon={MessageCircle}>No messages for these filters.</Empty>
      ) : (
        <Paged rows={shown}>
          {(paged) => (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Sent on</th>
                    <th>Contact</th>
                    <th>Message</th>
                    <th>From</th>
                    <th>Status</th>
                    <th>Delivered</th>
                    <th>Read</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((r) => (
                    <tr key={r.id} className="is-clickable" onClick={() => openChat(r.phone)} title="Open the chat">
                      <td className="nowrap">{at(r.sent_at)}</td>
                      <td>
                        <b>{leadName(r) || nicePhone(r.phone)}</b>
                        {leadName(r) && <div className="muted small">{nicePhone(r.phone)}</div>}
                      </td>
                      <td style={{ maxWidth: 340 }}>
                        {r.template && <code>{r.template}</code>}
                        {r.body && <div className="muted small wa-log-body">{r.body}</div>}
                      </td>
                      <td className="small">{r.source === 'workflow' ? r.workflows?.name ?? 'Workflow' : r.source === 'reply' ? 'Reply' : r.source === 'campaign' ? (r.wa_campaigns?.name ? `Campaign · ${r.wa_campaigns.name}` : 'Campaign') : 'Chat'}</td>
                      <td>
                        <span className={cn('badge', STATUS_META[r.status].cls)} title={r.error ?? undefined}>
                          {STATUS_META[r.status].label}
                        </span>
                        {r.error && <div className="small danger-text wa-log-body">{r.error}</div>}
                      </td>
                      <td className="nowrap small">{at(r.delivered_at) || <span className="muted">—</span>}</td>
                      <td className="nowrap small">{at(r.read_at) || <span className="muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Paged>
      )}
    </section>
  )
}

const CHAT_PAGE = 20
/** the emoji picker in a chat (WhatsApp shows them as typed) */
const EMOJIS = ['😊', '🙂', '😀', '😄', '😁', '🤗', '🙏', '👍', '👌', '👏', '🙌', '💪', '❤️', '💖', '✨', '🌟', '🔥', '🎉', '🎊', '💯', '✅', '☑️', '📌', '📅', '⏰', '🕉️', '🧘', '🌸', '🌼', '🌞', '😇', '🥰', '😍', '🤩', '😅', '😂', '🤔', '😔', '😢', '👋', '📞', '💬', '📖', '🎥', '🔗', '➡️', '⭐', '💐']

/** Individual chat: the numbers 20 at a time (Show more); search asks the server, then 20 at a time too */
function ChatsTab({
  from,
  to,
  phone,
  chatAccount,
  filter,
  setFilter,
  pick,
}: {
  from: string
  to: string
  phone: string | null
  /** the open chat's WhatsApp account */
  chatAccount: string | null
  /** only the chats of this WhatsApp account ('' / null = all) */
  filter: string | null
  setFilter: (account: string) => void
  pick: (p: string, account: string | null) => void
}) {
  const tenant = useTenant()
  const accounts = useWaAccounts()
  const many = (accounts?.length ?? 0) > 1
  const accountOf = (id: string | null | undefined) => accounts?.find((a) => a.id === id) ?? null
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [chats, setChats] = useState<WaChat[] | null>(null)
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // All chats, or Live: the person wrote in the last 24 hours (free replies allowed)
  const [show, setShow] = useState<'all' | 'live'>('all')
  const [counts, setCounts] = useState<{ all: number; live: number } | null>(null)
  // search after a short pause in typing
  useEffect(() => {
    const t = window.setTimeout(() => setTerm(q.trim()), 300)
    return () => window.clearTimeout(t)
  }, [q])
  const page = useCallback(
    (offset: number) => {
      setBusy(true)
      setError(null)
      // one extra row tells whether there are more
      return listWaChatsLive(tenant.id, from, to, term, offset, CHAT_PAGE + 1, show === 'live', filter || null)
        .then(({ rows: r, all, live }) => {
          setCounts({ all, live })
          setMore(r.length > CHAT_PAGE)
          const got = r.slice(0, CHAT_PAGE)
          setChats((c) => (offset === 0 ? got : [...(c ?? []), ...got]))
        })
        .catch((e: Error) => setError(e.message))
        .finally(() => setBusy(false))
    },
    [tenant.id, from, to, term, show, filter],
  )
  useEffect(() => {
    setChats(null)
    void page(0)
  }, [page])
  const reload = () => void page(0)
  const first = chats?.[0]
  const active = phone ?? first?.phone ?? null
  // the open chat's account: the one in the link, else the chat's in the list (each number has a chat per account)
  const activeAccount = phone ? (chatAccount ?? chats?.find((c) => c.phone === phone)?.account_id ?? null) : (first?.account_id ?? null)
  const chatKey = (c: { phone: string; account_id?: string | null }) => `${c.phone}|${c.account_id ?? ''}`

  return (
    <div className="wa-chats">
      <aside className="wa-chat-list">
        <div style={{ padding: 10 }}>
          {many && (
            <div style={{ marginBottom: 8 }}>
              <WaAccountSelect compact all id="wa-chat-acc" value={filter} onChange={setFilter} />
            </div>
          )}
          <SearchInput placeholder="Search chats" value={q} onChange={setQ} />
          <div className="seg" style={{ marginTop: 8 }}>
            <button type="button" className={cn(show === 'all' && 'is-active')} onClick={() => setShow('all')}>
              All <span className="muted small">{counts?.all ?? ''}</span>
            </button>
            <button type="button" className={cn(show === 'live' && 'is-active')} onClick={() => setShow('live')} title="They wrote in the last 24 hours: you can reply freely">
              Live chat <span className="muted small">{counts?.live ?? ''}</span>
            </button>
          </div>
        </div>
        {error && <div className="alert alert-error" style={{ margin: 10 }}>{error}</div>}
        {!chats ? (
          <div className="muted small" style={{ padding: 12 }}>
            Loading…
          </div>
        ) : !chats.length ? (
          <div className="muted small" style={{ padding: 12 }}>
            {show === 'live' ? 'No live chats: nobody wrote in the last 24 hours.' : term ? 'No chats match.' : 'No chats in these dates.'}
          </div>
        ) : (
          chats.map((c) => (
            <button
              key={chatKey(c)}
              type="button"
              className={cn('wa-chat-item', c.phone === active && (c.account_id ?? null) === activeAccount && 'is-active')}
              onClick={() => pick(c.phone, c.account_id ?? null)}
            >
              <span className="wa-avatar">{(c.name || '#').slice(0, 1).toUpperCase()}</span>
              <span className="wa-chat-main">
                <span className="wa-chat-top">
                  <b>
                    {c.name || nicePhone(c.phone)}
                    {c.last_in && Date.now() - new Date(c.last_in).getTime() < 24 * 3_600_000 && <span className="badge badge-success wa-live-tag" title="They wrote in the last 24 hours: you can reply freely">Live</span>}
                  </b>
                  <small className="muted">{short(c.last.sent_at)}</small>
                </span>
                <span className="muted small wa-log-body">
                  {c.last.direction === 'in' ? '↩ ' : ''}
                  {c.last.body || c.last.template || ''}
                </span>
                {many && (
                  <span className="wa-acc-tag" title="WhatsApp account">
                    {(() => {
                      const a = accountOf(c.account_id)
                      return a ? a.business_number || a.label || 'WhatsApp' : 'Removed account'
                    })()}
                  </span>
                )}
              </span>
            </button>
          ))
        )}
        {chats && more && (
          <div style={{ padding: 10 }}>
            <button type="button" className="btn btn-ghost btn-sm" style={{ width: '100%' }} disabled={busy} onClick={() => void page(chats.length)}>
              {busy ? 'Loading…' : 'Show more'}
            </button>
          </div>
        )}
      </aside>
      <section className="wa-chat-pane">
        {active ? (
          <Conversation key={`${active}|${activeAccount ?? ''}`} tenantId={tenant.id} phone={active} accountId={activeAccount} onSent={reload} />
        ) : (
          <Empty icon={MessageCircle}>Pick a chat.</Empty>
        )}
      </section>
    </div>
  )
}

/** a message to show in the chat that isn't in WATI's log (e.g. sent from the lead page), as an outgoing bubble */
export type ChatExtra = { id: string; at: string; title: string | null; body: string; by: string | null }

/**
 * One WhatsApp chat (WATI): the messages as bubbles, then Send a template. On the lead page (Follow-ups → WhatsApp):
 * phones = the lead's number in both forms, leadId, hideHead, and extra = the lead's other WhatsApp messages.
 */
export function Conversation({
  tenantId,
  phone,
  onSent,
  phones,
  leadId: fixedLead,
  hideHead,
  extra,
  accountId,
}: {
  tenantId: string
  phone: string
  /** the chat's WhatsApp account (Individual chat): its messages only, replies go from it. None (lead page): every account, sent from the one picked */
  accountId?: string | null
  onSent: () => void
  phones?: string[]
  leadId?: string
  hideHead?: boolean
  extra?: ChatExtra[]
}) {
  const [logs, setMsgs] = useState<WaLog[] | null>(null)
  const accounts = useWaAccounts()
  const [fromPicked, setFromPicked] = useState<string | null>(null)
  // the account replies and templates go from
  const sendFrom = pickWaAccount(accounts, accountId ?? fromPicked)
  const sendFromId = sendFrom?.id ?? null
  const { list, error: tplError } = useWatiTemplates(sendFromId)
  const [pickedKey, setPickedKey] = useState<string | null>(null)
  const [vals, setVals] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reply, setReply] = useState('')
  const [emojiOpen, setEmojiOpen] = useState(false)
  // a picked template opens on the right: its fields and a preview
  const [tplOpen, setTplOpen] = useState(false)
  const replyBox = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)

  const load = useCallback(() => {
    listChat(tenantId, phones ?? phone, accountId ?? null).then(setMsgs, (e: Error) => setError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, phone, (phones ?? []).join(','), accountId])
  // WATI's messages and the extra ones, oldest first
  const msgs = useMemo(
    () =>
      logs &&
      [
        ...logs,
        ...(extra ?? []).map(
          (x) => ({ id: `x${x.id}`, direction: 'out', phone, lead_id: fixedLead ?? null, template: x.title, body: x.body, source: 'chat', workflow_id: null, status: 'sent', error: null, sent_at: x.at, delivered_at: null, read_at: null, by: x.by }) as unknown as WaLog & { by?: string | null },
        ),
      ].sort((a, b) => a.sent_at.localeCompare(b.sent_at)),
    [logs, extra, phone, fixedLead],
  )
  useEffect(load, [load])
  // (newer browsers return a promise from scrollIntoView: an effect must not return it)
  // to the newest message: the chat scrolls, not the page
  useEffect(() => {
    const box = end.current?.parentElement
    if (box) box.scrollTop = box.scrollHeight
  }, [msgs])

  const name = msgs?.map(leadName).find(Boolean) ?? ''
  const leadId = fixedLead ?? msgs?.map((m) => m.lead_id).filter(Boolean).at(-1) ?? null
  const approved = useMemo(() => (list ?? []).filter((t) => (t.status ?? '').toUpperCase() === 'APPROVED'), [list])
  const picked = approved.find((t) => `${t.elementName}|${t.language?.value ?? ''}` === pickedKey) ?? null
  const vars = picked ? watiVars(picked).vars : []
  const body = picked ? picked.bodyOriginal || picked.body || '' : ''

  // WhatsApp's 24-hour window: open while the person's last message is under 24 hours old (free text allowed)
  // (per account: the window is with the number the person wrote to)
  const lastIn = msgs?.filter((m) => m.direction === 'in' && (!sendFromId || !m.account_id || m.account_id === sendFromId)).at(-1)?.sent_at ?? null
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(t)
  }, [])
  const closesAt = lastIn ? new Date(lastIn).getTime() + 24 * 3_600_000 : 0
  // HelloRix sends approved templates only: no free replies from its accounts
  const open = closesAt > now && sendFrom?.vendor !== 'hellorix'
  const left = Math.max(0, closesAt - now)
  const leftText = `${Math.floor(left / 3_600_000)}h ${Math.floor((left % 3_600_000) / 60_000)}m`
  // the compose bar: Live chat (free text, only while open) or Template; it follows the window until changed by hand
  const [modePicked, setModePicked] = useState<'chat' | 'template' | null>(null)
  const mode: 'chat' | 'template' = !open ? 'template' : (modePicked ?? 'chat')
  const setMode = (m: 'chat' | 'template') => setModePicked(m)
  /** an emoji at the cursor */
  function addEmoji(em: string) {
    const el = replyBox.current
    const at0 = el ? el.selectionStart : reply.length
    const at1 = el ? el.selectionEnd : reply.length
    setReply((r) => r.slice(0, at0) + em + r.slice(at1))
    window.setTimeout(() => {
      el?.focus()
      el?.setSelectionRange(at0 + em.length, at0 + em.length)
    }, 0)
  }
  async function sendReply() {
    const text = reply.trim()
    if (!text) return
    setBusy(true)
    setError(null)
    try {
      await sendWaText(tenantId, { phone, text, lead_id: leadId, account_id: sendFromId })
      setReply('')
      load()
      onSent()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  /** the template's text with the values typed so far ({{name}} stays until filled) */
  const fillVars = (t: string) => t.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (m, k: string) => (vals[k] ?? '').trim() || m)
  async function send() {
    if (!picked) return
    setBusy(true)
    setError(null)
    try {
      await sendWaTemplate(tenantId, { phone, template: picked.elementName, params: Object.fromEntries(vars.map((v) => [v, vals[v] ?? ''])), body, lead_id: leadId, account_id: sendFromId })
      setPickedKey(null)
      setTplOpen(false)
      setVals({})
      load()
      onSent()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <>
      {!hideHead && (
      <header className="wa-chat-head">
        <span className="wa-avatar">{(name || '#').slice(0, 1).toUpperCase()}</span>
        <div>
          <b>{name || nicePhone(phone)}</b>
          <div className="muted small">
            {nicePhone(phone)}
            {accountId && (accounts?.length ?? 0) > 1 && sendFrom && <> · with {waAccountName(sendFrom)}</>}
          </div>
        </div>
        {leadId && (
          <Link to={`/leads/${leadId}`} className="btn btn-outline btn-sm" style={{ marginLeft: 'auto' }}>
            Open lead
          </Link>
        )}
      </header>
      )}
      <div className="wa-chat-body">
        {!msgs ? (
          <div className="muted small">Loading…</div>
        ) : !msgs.length ? (
          <div className="muted small" style={{ margin: 'auto' }}>No WhatsApp messages yet.</div>
        ) : (
          msgs.map((m) => (
            <div key={m.id} className={cn('wa-msg', m.direction === 'in' ? 'is-in' : 'is-out', m.status === 'failed' && 'is-failed')}>
              {m.template && m.direction === 'out' && <div className="wa-msg-tpl">{m.template}</div>}
              <MsgMedia m={m} />
              <div className="wa-msg-text">{m.body || (m.template ? '' : '—')}</div>
              <div className="wa-msg-meta">
                {at(m.sent_at)}
                {m.direction === 'out' &&
                  (m.status === 'read' ? (
                    <CheckCheck size={14} className="is-read" aria-label="Read" />
                  ) : m.status === 'delivered' ? (
                    <CheckCheck size={14} aria-label="Delivered" />
                  ) : m.status === 'failed' ? (
                    <X size={14} aria-label="Failed" />
                  ) : (
                    <Check size={14} aria-label="Sent" />
                  ))}
              </div>
              {m.direction === 'out' && (m.read_at || m.delivered_at) && (
                <div className="wa-msg-meta">{m.read_at ? `Read ${at(m.read_at)}` : `Delivered ${at(m.delivered_at)}`}</div>
              )}
              {m.error && <div className="wa-msg-meta danger-text">{m.error}</div>}
            </div>
          ))
        )}
        <div ref={end} />
      </div>
      <footer className="wa-chat-foot">
        {error && <div className="alert alert-error small">{error}</div>}
        {tplError && <div className="alert alert-error small">{tplError}</div>}
        {!accountId && (accounts?.length ?? 0) > 1 && (
          <div className="row nowrap" style={{ gap: 8, marginBottom: 8, alignItems: 'center' }}>
            <span className="muted small nowrap">Send from</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <WaAccountSelect
                compact
                id="wa-send-from"
                value={sendFromId}
                onChange={(v) => {
                  setFromPicked(v)
                  setPickedKey(null)
                  setVals({})
                }}
              />
            </div>
          </div>
        )}
        <div className="wa-compose">
          {/* Live chat ⇄ Template: only while the chat is open (otherwise templates only) */}
          {open && (
            <div className="wa-mode" role="group" aria-label="Message type">
              <button type="button" className={cn('wa-mode-btn', mode === 'chat' && 'is-active')} title="Live chat: type freely" onClick={() => setMode('chat')}>
                <MessageCircle size={16} />
              </button>
              <button type="button" className={cn('wa-mode-btn', mode === 'template' && 'is-active')} title="Send an approved template" onClick={() => setMode('template')}>
                <LayoutTemplate size={16} />
              </button>
            </div>
          )}
          {mode === 'chat' ? (
            <>
              <textarea
                ref={replyBox}
                id="wa-reply"
                rows={1}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void sendReply()
                  }
                }}
                placeholder="Type a message"
                className="input wa-compose-input"
              />
              <div className="wa-emoji-wrap">
                <button type="button" className="wa-mode-btn" title="Emoji" onClick={() => setEmojiOpen((x) => !x)}>
                  <Smile size={18} />
                </button>
                {emojiOpen && (
                  <div className="wa-emoji-pop" onMouseLeave={() => setEmojiOpen(false)}>
                    {EMOJIS.map((em) => (
                      <button key={em} type="button" onClick={() => addEmoji(em)}>
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button type="button" className="btn btn-primary btn-icon wa-send" title="Send (Enter)" disabled={busy || !reply.trim()} onClick={() => void sendReply()}>
                <Send size={16} />
              </button>
            </>
          ) : (
            <>
              <div style={{ flex: 1, minWidth: 0 }}>
                <SearchSelect
                  id="wa-tpl"
                  value={pickedKey}
                  onChange={(v) => {
                    setPickedKey(v || null)
                    setVals({})
                    if (v) setTplOpen(true)
                  }}
                  options={templateOptions(approved, null, '— pick an approved template —')}
                  placeholder="Pick an approved template"
                />
              </div>
              <button type="button" className="btn btn-primary btn-icon wa-send" title="Preview and send" disabled={busy || !picked} onClick={() => setTplOpen(true)}>
                <Send size={16} />
              </button>
            </>
          )}
        </div>
        {open && (
          <div className="muted small" style={{ marginTop: 6 }}>
            <span className="wa-live-dot" style={{ marginLeft: 0, marginRight: 6 }} />
            Chat open · {leftText} left
          </div>
        )}
      </footer>
      {tplOpen && picked && (
        <Drawer
          open
          width={520}
          onClose={() => setTplOpen(false)}
          title={`Send template · ${picked.elementName}`}
          footer={
            <>
              <Button variant="outline" onClick={() => setTplOpen(false)}>
                Cancel
              </Button>
              <div className="foot-end">
                {error && <p className="err-text">{error}</p>}
                <Button disabled={busy || vars.some((v) => !(vals[v] ?? '').trim())} onClick={() => void send()}>
                  <Send size={15} /> {busy ? 'Sending…' : 'Send'}
                </Button>
              </div>
            </>
          }
        >
          <FormSection title="Preview" description={`To ${name || nicePhone(phone)}`}>
            <div className="wa-preview-pane">
              <WaBubble {...bubbleOf(picked)} body={fillVars(body)} headerText={picked.header?.text ? fillVars(picked.header.text) : null} />
            </div>
          </FormSection>
          {vars.length > 0 && (
            <FormSection title="Fill in" description="These go into the template where the {{…}} are.">
              <div className="form-grid">
                {vars.map((v) => (
                  <div key={v}>
                    <Label htmlFor={`wa-v-${v}`} required>
                      {v}
                    </Label>
                    <TextInput id={`wa-v-${v}`} value={vals[v] ?? ''} onChange={(e) => setVals((x) => ({ ...x, [v]: e.target.value }))} />
                  </div>
                ))}
              </div>
            </FormSection>
          )}
        </Drawer>
      )}
    </>
  )
}

/** a sent message's image / video / PDF, small, above its text */
function MsgMedia({ m }: { m: WaLog }) {
  const md = msgMedia(m)
  if (!md) return null
  return (
    <div className="wa-msg-media">
      {md.kind === 'video' ? (
        <video src={md.url} controls preload="metadata" />
      ) : md.kind === 'image' ? (
        <a href={md.url} target="_blank" rel="noreferrer">
          <img src={md.url} alt="" loading="lazy" />
        </a>
      ) : (
        <a href={md.url} target="_blank" rel="noreferrer" className="wa-doc-link">
          📄 PDF
        </a>
      )}
    </div>
  )
}
