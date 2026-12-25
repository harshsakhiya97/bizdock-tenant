import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MessageCircle } from 'lucide-react'
import { fillTemplate, listTemplates } from '@/bookings/api'
import { CATEGORY_LABEL, type MessageTemplate, type TemplateCategory } from '@/bookings/types'
import { db } from '@/lib/supabase'
import { Modal } from '@/components/Modal'
import { Label, TextArea, TextInput } from '@/components/Field'

// the active WhatsApp messages (Masters → WhatsApp messages), loaded once per workspace
const cache = new Map<string, Promise<MessageTemplate[]>>()
const templatesOf = (tenantId: string) => {
  if (!cache.has(tenantId)) cache.set(tenantId, listTemplates(tenantId).then((t) => t.filter((x) => x.is_active), () => []))
  return cache.get(tenantId)!
}

/** opens WhatsApp (the app if installed, else WhatsApp Web) with the lead's number and the message, and keeps the message on the lead */
async function openWhatsApp(tenantId: string, memberId: string | undefined, lead: { id: string; phone: string }, t: MessageTemplate | null, body: string) {
  const d = lead.phone.replace(/\D/g, '')
  const to = d.length === 10 ? `91${d}` : d
  // wa.me's own page (api.whatsapp.com): opens the WhatsApp app when it's installed, else WhatsApp Web;
  // used directly because wa.me's redirect turns emojis into ◆
  window.open(`https://api.whatsapp.com/send?phone=${to}${body ? `&text=${encodeURIComponent(body)}` : ''}`, '_blank', 'noopener')
  if (body)
    await db().from('lead_messages').insert({ tenant_id: tenantId, lead_id: lead.id, template_id: t?.id ?? null, title: t?.title ?? null, body, sent_by: memberId ?? null })
}

/**
 * The row's WhatsApp button: a pop-up of the ready messages (title, type, the message filled in with the lead's
 * name); picking one opens WhatsApp Web with it. With no messages in Masters, it opens the chat straight away.
 */
export function WaTemplatePicker({
  tenantId,
  memberId,
  lead,
}: {
  tenantId: string
  memberId: string | undefined
  lead: { id: string; first_name: string; last_name: string | null; phone: string }
}) {
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<MessageTemplate[] | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const name = [lead.first_name, lead.last_name].filter(Boolean).join(' ')
  const vars = { first_name: lead.first_name, name }

  useEffect(() => {
    if (!open) return
    const out = (e: MouseEvent) => !pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', out)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', out)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  // under the button, kept inside the window
  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const b = btn.current.getBoundingClientRect()
    const w = Math.min(460, window.innerWidth - 16)
    const h = pop.current?.offsetHeight ?? 0
    const below = b.bottom + 6
    const top = below + h > window.innerHeight - 8 ? Math.max(8, b.top - 6 - h) : below
    setPos({ top, left: Math.max(8, Math.min(b.right - w, window.innerWidth - 8 - w)) })
  }, [open, list])

  const click = async () => {
    const t = list ?? (await templatesOf(tenantId))
    setList(t)
    if (!t.length) return void openWhatsApp(tenantId, memberId, lead, null, '')
    setOpen((o) => !o)
  }
  // a template opens the message pop-up: its blanks ({{booking_date}} …) filled in, the message checked, then Send
  const [picked, setPicked] = useState<MessageTemplate | null>(null)
  const pick = (t: MessageTemplate | null) => {
    setOpen(false)
    if (t) setPicked(t)
    else void openWhatsApp(tenantId, memberId, lead, null, '')
  }

  return (
    <>
      <button ref={btn} type="button" className="btn btn-ghost btn-icon" title="WhatsApp" onClick={() => void click()}>
        <MessageCircle size={17} />
      </button>
      {open &&
        list &&
        createPortal(
          <div ref={pop} className="wa-pick" data-popover style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden' }}>
            <div className="wa-pick-head">Choose a template</div>
            <div className="wa-pick-list">
              {list.map((t) => (
                <button key={t.id} type="button" className="wa-pick-item" onClick={() => pick(t)}>
                  <span className="wa-pick-top">
                    <strong>{t.title}</strong>
                    <span className="wa-pick-tag">{CATEGORY_LABEL[t.category as TemplateCategory] ?? t.category}</span>
                  </span>
                  <span className="wa-pick-body">{fillTemplate(t.body, vars)}</span>
                </button>
              ))}
            </div>
            <button type="button" className="wa-pick-plain" onClick={() => pick(null)}>
              Open chat without a message
            </button>
          </div>,
          document.body,
        )}
      {picked && (
        <SendModal
          template={picked}
          vars={vars}
          name={name}
          onClose={() => setPicked(null)}
          onSend={(body) => {
            setPicked(null)
            void openWhatsApp(tenantId, memberId, lead, picked, body)
          }}
        />
      )}
    </>
  )
}

const LABELS: Record<string, string> = {
  required_on: 'Required on',
  booking_date: 'Booking date',
  booking_time: 'Booking time',
  purpose: 'Purpose',
  business: 'Business',
  first_name: 'First name',
  name: 'Name',
}
const labelOf = (k: string) => LABELS[k] ?? k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

/** the message pop-up: a box for each blank the lead can't fill, the message (editable), Send → WhatsApp */
function SendModal({
  template,
  vars,
  name,
  onClose,
  onSend,
}: {
  template: MessageTemplate
  vars: Record<string, string>
  name: string
  onClose: () => void
  onSend: (body: string) => void
}) {
  const blanks = [...new Set([...template.body.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))].filter((k) => !vars[k])
  const [vals, setVals] = useState<Record<string, string>>({})
  const filled = fillTemplate(template.body, { ...vars, ...vals })
  // typed in the message itself: kept as typed (the blanks no longer change it)
  const [own, setOwn] = useState<string | null>(null)
  const text = own ?? filled
  const missing = blanks.filter((k) => !(vals[k] ?? '').trim())
  return (
    <Modal
      open
      onClose={onClose}
      title={template.title}
      width={560}
      footer={
        <>
          <span className="muted small">To {name}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" disabled={!text.trim() || (own === null && missing.length > 0)} onClick={() => onSend(text.trim())}>
              <MessageCircle size={15} /> Send
            </button>
          </div>
        </>
      }
    >
      <Label htmlFor="wa-msg">Message</Label>
      <TextArea id="wa-msg" rows={6} value={text} onChange={(e) => setOwn(e.target.value)} />
      {own !== null && blanks.length > 0 && (
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => setOwn(null)}>
          Undo my changes
        </button>
      )}
      {blanks.length > 0 && (
        <div className="form-grid" style={{ marginTop: 12 }}>
          {blanks.map((k) => (
            <div key={k}>
              <Label htmlFor={`wa-v-${k}`} required>
                {labelOf(k)}
              </Label>
              <TextInput
                id={`wa-v-${k}`}
                value={vals[k] ?? ''}
                disabled={own !== null}
                onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))}
              />
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}
