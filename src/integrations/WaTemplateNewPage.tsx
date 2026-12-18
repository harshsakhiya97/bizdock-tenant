import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { pickWaAccount, useWaAccounts, WA_VENDOR_LABEL, waAccountName, type WaAccount } from '@/whatsapp/accounts'
import { ArrowLeft, Bold, Italic, Loader2, Plus, Strikethrough, Trash2, Upload } from 'lucide-react'
import { Hint, Label, Select, TextInput } from '@/components/Field'
import { cn } from '@/lib/cn'
import { useTenant } from '@/tenant/useTenant'
import { WaBubble } from './WaBubble'
import { createHellorixTemplate, createWatiTemplate, listWatiTemplates, uploadWaMedia, type WatiTemplate, type WatiTemplateInput } from './watiApi'

const CATEGORIES = [
  { value: 'MARKETING', label: 'Marketing', hint: 'Offers, reminders to book, announcements' },
  { value: 'UTILITY', label: 'Utility', hint: 'Booking confirmations, payment receipts, updates' },
  { value: 'AUTHENTICATION', label: 'Authentication', hint: 'One-time passwords' },
]
const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'en_US', label: 'English (US)' },
  { value: 'en_GB', label: 'English (UK)' },
  { value: 'hi', label: 'Hindi' },
  { value: 'gu', label: 'Gujarati' },
  { value: 'mr', label: 'Marathi' },
]
const HEADERS = ['none', 'text', 'image', 'video', 'document'] as const
type HeaderType = (typeof HEADERS)[number]
/** header files WhatsApp takes, and their size limits (MB) */
const MEDIA = {
  image: { types: ['image/jpeg', 'image/png'], accept: '.jpg,.jpeg,.png', label: '.jpg or .png', max: 5 },
  video: { types: ['video/mp4', 'video/3gpp'], accept: '.mp4,.3gp', label: '.mp4', max: 16 },
  document: { types: ['application/pdf'], accept: '.pdf', label: '.pdf', max: 16 },
} as const
const SUGGESTED_VARS = ['name', 'purpose', 'booking_date', 'booking_time', 'business', 'amount']

type BtnKind = 'url' | 'call' | 'copy_offer_code' | 'quick_reply'
type Btn = { kind: BtnKind; text: string; value: string }
const BTN: Record<BtnKind, { label: string; valueLabel?: string; placeholder?: string; max: number }> = {
  url: { label: 'Visit website', valueLabel: 'Website URL', placeholder: 'https://', max: 2 },
  call: { label: 'Call phone number', valueLabel: 'Phone number', placeholder: '+91 98765 43210', max: 1 },
  copy_offer_code: { label: 'Copy offer code', valueLabel: 'Offer code', placeholder: 'STUDIO10', max: 1 },
  quick_reply: { label: 'Quick reply', max: 10 },
}

const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+/, '').slice(0, 512)
const varsIn = (s: string) => [...new Set([...s.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map((m) => m[1]))]

/** an existing template's parts, to start a new one from (Duplicate) */
function fromTemplate(t: WatiTemplate | null | undefined) {
  if (!t) return null
  const h = String(t.header?.typeString ?? t.header?.headerTypeString ?? 'none').toLowerCase()
  const kind = (b: string): BtnKind | null =>
    b === 'url' ? 'url' : b === 'call' || b === 'phone_number' ? 'call' : b === 'copy_offer_code' ? 'copy_offer_code' : b === 'quick_reply' ? 'quick_reply' : null
  return {
    name: slug(`${t.elementName}_copy`),
    category: String(t.category ?? 'MARKETING').toUpperCase(),
    // WATI lists the code as language.value (e.g. en_US); .key is the name ("English (US)")
    language: t.language?.value || 'en',
    headerType: ((HEADERS as readonly string[]).includes(h) ? h : 'none') as HeaderType,
    headerText: t.header?.text ?? '',
    headerLink: t.header?.link ?? '',
    body: t.bodyOriginal || t.body || '',
    samples: Object.fromEntries((t.customParams ?? []).map((p) => [p.paramName, p.paramValue ?? ''])),
    footer: t.footer ?? '',
    buttons: (t.buttons ?? []).flatMap((b): Btn[] => {
      const k = kind(String(b.type ?? '').toLowerCase())
      if (!k) return []
      const p = b.parameter ?? {}
      return [{ kind: k, text: p.text ?? '', value: k === 'url' ? (p.url ?? '') : k === 'call' ? (p.phoneNumber ?? '') : k === 'copy_offer_code' ? (p.copyOfferCode ?? '') : '' }]
    }),
  }
}

/** New WhatsApp template (WATI): same parts as WATI's own form, with a live preview. Opened from Duplicate: prefilled. */
export function WaTemplateNewPage() {
  const tenant = useTenant()
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: WatiTemplate } | null)?.from
  // the WhatsApp account it's made in (?account=…; none = the default account)
  const [sp] = useSearchParams()
  const accounts = useWaAccounts()
  const account = pickWaAccount(accounts, sp.get('account'))
  const accountId = account?.id ?? null
  const backTo = `/whatsapp/templates${accountId ? `?account=${accountId}` : ''}`
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const copy = useMemo(() => fromTemplate(from), [])
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const [name, setName] = useState(copy?.name ?? '')
  const [category, setCategory] = useState(copy?.category ?? 'MARKETING')
  const [language, setLanguage] = useState(copy?.language ?? 'en')
  const [headerType, setHeaderType] = useState<HeaderType>(copy?.headerType ?? 'none')
  const [headerText, setHeaderText] = useState(copy?.headerText ?? '')
  const [headerLink, setHeaderLink] = useState(copy?.headerLink ?? '')
  const [body, setBody] = useState(copy?.body ?? '')
  const [samples, setSamples] = useState<Record<string, string>>(copy?.samples ?? {})
  const [footer, setFooter] = useState(copy?.footer ?? '')
  const [buttons, setButtons] = useState<Btn[]>(copy?.buttons ?? [])
  const [newVar, setNewVar] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // the accounts to make it in (ticked; starts with the page's account) — the same template in each, in one go
  const [targets, setTargets] = useState<string[]>([])
  useEffect(() => {
    if (accountId && !targets.length) setTargets([accountId])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId])
  const toggleTarget = (id: string) => setTargets((ts) => (ts.includes(id) ? ts.filter((x) => x !== id) : [...ts, id]))
  // the header's sample file: uploaded to our storage, its public link used for WATI
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)
  async function uploadHeader(file: File | undefined) {
    if (!file) return
    const rule = MEDIA[headerType as keyof typeof MEDIA]
    if (rule && !(rule.types as readonly string[]).includes(file.type)) return setError(`Pick a ${rule.label} file.`)
    if (rule && file.size > rule.max * 1024 * 1024) return setError(`That file is over ${rule.max} MB (WhatsApp’s limit for a ${headerType}).`)
    setError(null)
    setUploading(true)
    try {
      setHeaderLink(await uploadWaMedia(tenant.id, file))
      setFileName(file.name)
    } catch (e) {
      setError(`Upload failed: ${(e as Error).message}`)
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  // the body's variables, then a button link's (each needs a sample value)
  const vars = useMemo(() => varsIn([body, ...buttons.filter((b) => b.kind === 'url').map((b) => b.value)].join(' ')), [body, buttons])
  const quick = buttons.filter((b) => b.kind === 'quick_reply').length
  const cta = buttons.length - quick

  function wrap(mark: string) {
    const el = bodyRef.current
    if (!el) return
    const { selectionStart: a, selectionEnd: b } = el
    const sel = body.slice(a, b) || 'text'
    const next = `${body.slice(0, a)}${mark}${sel}${mark}${body.slice(b)}`
    setBody(next.slice(0, 1024))
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(a + 1, a + 1 + sel.length)
    })
  }
  function insertVar(v: string) {
    const key = slug(v)
    if (!key) return
    const el = bodyRef.current
    const at = el ? el.selectionStart : body.length
    const token = `{{${key}}}`
    setBody(`${body.slice(0, at)}${token}${body.slice(at)}`.slice(0, 1024))
    setNewVar('')
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(at + token.length, at + token.length)
    })
  }
  const canAdd = (k: BtnKind) => buttons.length < 10 && buttons.filter((b) => b.kind === k).length < BTN[k].max
  const setBtn = (i: number, patch: Partial<Btn>) => setButtons((bs) => bs.map((b, j) => (j === i ? { ...b, ...patch } : b)))

  async function submit() {
    setError(null)
    const element = slug(name)
    if (!element) return setError('Give the template a name (lowercase letters, numbers and _).')
    if (!body.trim()) return setError('Write the message body.')
    if (headerType === 'text' && !headerText.trim()) return setError('Write the header text, or pick None.')
    if (['image', 'video', 'document'].includes(headerType) && !/^https?:\/\//.test(headerLink.trim()))
      return setError('Give a sample file link (https://…) for the header.')
    const missing = vars.find((v) => !samples[v]?.trim())
    if (missing) return setError(`Give a sample value for {{${missing}}} — Meta needs it to review the template.`)
    for (const b of buttons) {
      if (b.kind !== 'copy_offer_code' && !b.text.trim()) return setError('Every button needs its text.')
      if (BTN[b.kind].valueLabel && !b.value.trim()) return setError(`${BTN[b.kind].valueLabel} is missing on a button.`)
      if (b.kind === 'url') {
        const u = b.value.trim()
        const n = (u.match(/\{\{/g) ?? []).length
        if (!/^https?:\/\/[^\s{}]+/.test(u)) return setError(`The “${b.text || 'website'}” button needs a full link starting with https://`)
        if (n > 1 || (n === 1 && !/\{\{\s*[a-zA-Z0-9_]+\s*\}\}$/.test(u)))
          return setError(`The “${b.text || 'website'}” button link can have one {{variable}}, and only at the very end (e.g. https://site.com/page/{{2}}).`)
      }
    }
    const template: WatiTemplateInput = {
      type: 'template',
      category,
      subCategory: 'STANDARD',
      buttonsType: !buttons.length ? 'NONE' : quick && cta ? 'quick_reply_and_call_to_action' : quick ? 'quick_reply' : 'call_to_action',
      buttons: buttons.map((b): { type: string; parameter: Record<string, string> } =>
        b.kind === 'url'
          ? // a URL with a {{variable}} (only at the very end, as Meta allows) is a dynamic URL
            { type: 'url', parameter: { text: b.text.trim(), phoneNumber: '', url: b.value.trim(), urlType: /\{\{\s*[a-zA-Z0-9_]+\s*\}\}/.test(b.value) ? 'dynamic' : 'static' } }
          : b.kind === 'call'
            ? { type: 'call', parameter: { text: b.text.trim(), phoneNumber: b.value.replace(/[^\d+]/g, ''), url: '', urlType: 'none' } }
            : b.kind === 'copy_offer_code'
              ? { type: 'copy_offer_code', parameter: { text: 'Copy offer code', phoneNumber: '', copyOfferCode: b.value.trim(), url: '', urlType: 'none' } }
              : { type: 'quick_reply', parameter: { text: b.text.trim(), urlType: 'none' } },
      ),
      footer: footer.trim(),
      elementName: element,
      language,
      header: {
        type: headerType,
        ...(headerType === 'text' ? { text: headerText.trim() } : {}),
        link: headerType === 'none' || headerType === 'text' ? '' : headerLink.trim(),
        mediaFromPC: '',
        mediaHeaderId: '',
      },
      body: body.trim(),
      customParams: vars.map((v) => ({ paramName: v, paramValue: samples[v].trim() })),
      creationMethod: 0,
    }
    const picked = (accounts ?? []).filter((a) => targets.includes(a.id))
    if (accounts && accounts.length > 1 && !picked.length) return setError('Tick at least one WhatsApp account to make it in.')
    const list: (WaAccount | null)[] = picked.length ? picked : [account]
    setBusy(true)
    setError(null)
    const made: string[] = []
    const failed: string[] = []
    for (const acc of list) {
      const id = acc?.id ?? null
      const who = acc ? waAccountName(acc) : 'WhatsApp'
      try {
        if (acc?.vendor === 'hellorix' && id) await createHellorixTemplate(tenant.id, template, id)
        else await createWatiTemplate(tenant.id, template, id)
        made.push(id ?? '')
      } catch (e) {
        // the connection dropped before WATI's answer came back (it can take a while with a video):
        // the template may well be saved, so look for it before calling it a failure
        const lost = /failed to (send a request|fetch)|load failed|networkerror|network request failed/i.test(`${(e as Error).name} ${(e as Error).message}`)
        const saved = lost
          ? await listWatiTemplates(tenant.id, id)
              .then((all) => all.some((t) => t.elementName === element && (t.language?.value ?? language) === language))
              .catch(() => false)
          : false
        if (saved) made.push(id ?? '')
        else failed.push(`${who}: ${lost ? 'the connection dropped before it answered; check its template list before submitting again' : (e as Error).message}`)
      }
    }
    if (!failed.length) return navigate(backTo, { replace: true })
    // keep only the accounts it failed in ticked, so submitting again doesn't make it twice
    setTargets((ts) => ts.filter((x) => !made.includes(x)))
    const doneNames = list.filter((a) => made.includes(a?.id ?? '')).map((a) => (a ? waAccountName(a) : 'WhatsApp'))
    setError(`${doneNames.length ? `Made in ${doneNames.join(', ')}. ` : ''}Not made in ${failed.join(' · ')}`)
    setBusy(false)
  }

  return (
    <>
      <Link to={backTo} className="back-link">
        <ArrowLeft size={15} /> WhatsApp templates
      </Link>
      <div className="row-between page-top">
        <div className="page-head">
          <h2>{from ? `New template · copy of ${from.elementName}` : 'New template'}</h2>
          <p>{from ? 'Everything is filled in from that template: give it a new name, change what you need and submit. ' : ''}Submitted to each ticked account and sent to Meta for approval. Approval usually takes a few minutes to a day.</p>
        </div>
        <div className="row page-actions">
          {error && <span className="err-text">{error}</span>}
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>
            {busy ? 'Submitting…' : 'Save and submit'}
          </button>
        </div>
      </div>

      <div className="tpl-editor">
        <div className="card card-pad stack" style={{ gap: 22 }}>
          {accounts && accounts.length > 1 && (
            <div>
              <Label>Make it in WhatsApp accounts</Label>
              <div className="tpl-accounts">
                {accounts.map((a) => (
                  <label key={a.id} className={cn('check-row tpl-account', targets.includes(a.id) && 'on')}>
                    <input type="checkbox" checked={targets.includes(a.id)} onChange={() => toggleTarget(a.id)} disabled={busy} />
                    <span>
                      <strong>{waAccountName(a)}</strong>
                      <small className="muted">
                        {WA_VENDOR_LABEL[a.vendor] ?? a.vendor}
                        {a.is_default ? ' · default' : ''}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
              <Hint>Tick more than one to make the same template in each account in one go.</Hint>
            </div>
          )}
          <div className="form-grid tpl-top-grid">
            <div>
              <Label htmlFor="t-name" required>
                Template name
              </Label>
              <TextInput id="t-name" placeholder="booking_confirmed" value={name} onChange={(e) => setName(slug(e.target.value))} />
            </div>
            <div>
              <Label htmlFor="t-cat" required>
                Category
              </Label>
              <Select id="t-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="t-lang" required>
                Language
              </Label>
              <Select id="t-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
                {!LANGUAGES.some((l) => l.value === language) && <option value={language}>{from?.language?.text || from?.language?.key || language}</option>}
                {LANGUAGES.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <Hint>{CATEGORIES.find((c) => c.value === category)?.hint}. Name: lowercase letters, numbers and _ only.</Hint>

          <section className="tpl-sec">
            <b>
              Header <span className="muted">(optional)</span>
            </b>
            <p className="muted small">Highlight your brand here; use an image, video or document to stand out.</p>
            <div className="row" style={{ gap: 16 }}>
              {HEADERS.map((h) => (
                <label key={h} className="radio">
                  <input type="radio" name="hdr" checked={headerType === h} onChange={() => setHeaderType(h)} /> {h.charAt(0).toUpperCase() + h.slice(1)}
                </label>
              ))}
            </div>
            {headerType === 'text' && (
              <div className="counted">
                <TextInput placeholder="Header text" maxLength={60} value={headerText} onChange={(e) => setHeaderText(e.target.value)} />
                <span>{headerText.length}/60</span>
              </div>
            )}
            {['image', 'video', 'document'].includes(headerType) && (
              <>
                <div className="tpl-media-row">
                  <TextInput
                    placeholder={`Sample ${headerType} link (https://…)`}
                    value={headerLink}
                    onChange={(e) => {
                      setHeaderLink(e.target.value)
                      setFileName(null)
                    }}
                  />
                  <span className="muted small">or</span>
                  <button type="button" className="btn btn-outline" onClick={() => fileRef.current?.click()} disabled={uploading}>
                    {uploading ? <Loader2 size={15} className="spin" /> : <Upload size={15} />} {uploading ? 'Uploading…' : 'Upload file'}
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    hidden
                    accept={MEDIA[headerType as keyof typeof MEDIA]?.accept}
                    onChange={(e) => void uploadHeader(e.target.files?.[0])}
                  />
                </div>
                {fileName && <div className="small">Uploaded: <b>{fileName}</b></div>}
                <Hint>
                  {MEDIA[headerType as keyof typeof MEDIA]?.label} up to {MEDIA[headerType as keyof typeof MEDIA]?.max} MB. A sample {headerType} for Meta’s review; the
                  upload is kept in your storage and its public link is sent to WhatsApp.
                </Hint>
              </>
            )}
          </section>

          <section className="tpl-sec">
            <div className="row-between">
              <b>Body</b>
              <div className="row" style={{ gap: 6 }}>
                <Select className="input input-sm" style={{ width: 150 }} value="" onChange={(e) => e.target.value && insertVar(e.target.value)} aria-label="Add variable">
                  <option value="">+ Add variable</option>
                  {SUGGESTED_VARS.map((v) => (
                    <option key={v} value={v}>
                      {`{{${v}}}`}
                    </option>
                  ))}
                </Select>
                <input className="input input-sm" style={{ width: 120 }} placeholder="custom_name" value={newVar} onChange={(e) => setNewVar(slug(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && insertVar(newVar)} />
                <button type="button" className="btn btn-outline btn-sm" onClick={() => insertVar(newVar)} disabled={!newVar}>
                  <Plus size={14} />
                </button>
              </div>
            </div>
            <p className="muted small">Make it personal with variables like {'{{name}}'} — they’re filled in when the message is sent.</p>
            <div className="tpl-body">
              <div className="tpl-tools">
                <button type="button" onClick={() => wrap('*')} aria-label="Bold">
                  <Bold size={15} />
                </button>
                <button type="button" onClick={() => wrap('_')} aria-label="Italic">
                  <Italic size={15} />
                </button>
                <button type="button" onClick={() => wrap('~')} aria-label="Strikethrough">
                  <Strikethrough size={15} />
                </button>
                <span className="muted small" style={{ marginLeft: 'auto' }}>
                  {body.length}/1024
                </span>
              </div>
              <textarea ref={bodyRef} className="input" rows={6} maxLength={1024} placeholder="Template message…" value={body} onChange={(e) => setBody(e.target.value)} />
            </div>
            {vars.length > 0 && (
              <div className="tpl-samples">
                <span className="field-label">Sample values (for Meta’s review)</span>
                {vars.map((v) => (
                  <div key={v} className="row" style={{ flexWrap: 'nowrap' }}>
                    <span className="wa-var" style={{ minWidth: 140 }}>{`{{${v}}}`}</span>
                    <TextInput placeholder={v === 'name' ? 'Rahul' : 'Sample value'} value={samples[v] ?? ''} onChange={(e) => setSamples({ ...samples, [v]: e.target.value })} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="tpl-sec">
            <b>
              Footer <span className="muted">(optional)</span>
            </b>
            <p className="muted small">Good for a disclaimer or a short sign-off.</p>
            <div className="counted">
              <TextInput placeholder="e.g. Viral Studios · Reply STOP to opt out" maxLength={60} value={footer} onChange={(e) => setFooter(e.target.value)} />
              <span>{footer.length}/60</span>
            </div>
          </section>

          <section className="tpl-sec">
            <b>
              Buttons <span className="muted">(recommended)</span>
            </b>
            <p className="muted small">Let customers act on the message. Up to 10 buttons.</p>
            {buttons.map((b, i) => (
              <div key={i} className="tpl-btn-row">
                <span className="tpl-btn-kind">{BTN[b.kind].label}</span>
                {b.kind !== 'copy_offer_code' && (
                  <TextInput placeholder="Button text" maxLength={25} value={b.text} onChange={(e) => setBtn(i, { text: e.target.value })} />
                )}
                {BTN[b.kind].valueLabel && (
                  <TextInput placeholder={BTN[b.kind].placeholder} value={b.value} onChange={(e) => setBtn(i, { value: e.target.value })} />
                )}
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Remove button" onClick={() => setButtons((bs) => bs.filter((_, j) => j !== i))}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <div className="row" style={{ gap: 8 }}>
              {(Object.keys(BTN) as BtnKind[]).map((k) => (
                <button key={k} type="button" className="btn btn-outline btn-sm" disabled={!canAdd(k)} onClick={() => setButtons((bs) => [...bs, { kind: k, text: '', value: '' }])}>
                  <Plus size={14} /> {BTN[k].label}
                </button>
              ))}
            </div>
          </section>
        </div>

        <aside className="tpl-side">
          <div className="field-label" style={{ textAlign: 'center' }}>
            Preview
          </div>
          <div className="wa-phone">
            <WaBubble
              headerType={headerType}
              headerText={headerText}
              mediaUrl={/^https?:\/\//.test(headerLink.trim()) ? headerLink.trim() : null}
              body={body.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (m, v: string) => samples[v]?.trim() || m)}
              footer={footer}
              buttons={buttons.map((b) => ({ type: b.kind, text: b.kind === 'copy_offer_code' ? 'Copy offer code' : b.text }))}
            />
          </div>
          <p className={cn('muted small')} style={{ textAlign: 'center' }}>
            Variables show your sample values.
          </p>
        </aside>
      </div>
    </>
  )
}
