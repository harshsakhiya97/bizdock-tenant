import { VarOptions, useVarGroups } from './varGroups'
import { useEffect, useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Hint, Label, TextInput, Select } from '@/components/Field'
import { SearchSelect, type SearchOption } from '@/components/SearchSelect'
import { WaBubble } from '@/integrations/WaBubble'
import { listWatiTemplates, type WatiTemplate } from '@/integrations/watiApi'
import { useTenant } from '@/tenant/useTenant'
import { pickWaAccount, useWaAccounts, waAccountName, WaAccountSelect } from '@/whatsapp/accounts'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import { VARIABLES } from './types'

// approved templates of each WhatsApp account, fetched once per page visit
const cache = new Map<string, WatiTemplate[]>()
const varsIn = (s: string) => [...new Set([...s.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map((m) => m[1]))]
const LEAD_VARS = new Set<string>(VARIABLES.map(([k]) => k))

/** approved templates of a WhatsApp account (none = the default account) */
export function useWatiTemplates(accountId?: string | null): { list: WatiTemplate[] | null; error: string | null; loading: boolean; reload: () => void } {
  const tenant = useTenant()
  const key = `${tenant.id}|${accountId ?? ''}`
  const [list, setListRaw] = useState<WatiTemplate[] | null>(cache.get(key) ?? null)
  // which account the list in hand belongs to: right after switching account the old list is never shown as the new one's
  const [listKey, setListKey] = useState<string | null>(cache.has(key) ? key : null)
  const setList = (l: WatiTemplate[] | null) => {
    setListRaw(l)
    setListKey(l ? key : null)
  }
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  function load(force = false) {
    if (!force && cache.has(key)) {
      setError(null)
      return setList(cache.get(key)!)
    }
    let live = true
    setList(null)
    setLoading(true)
    setError(null)
    listWatiTemplates(tenant.id, accountId)
      .then((all) => {
        const ok = all.filter((t) => (t.status ?? '').toUpperCase() === 'APPROVED')
        cache.set(key, ok)
        if (live) setList(ok)
      }, (e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }
  useEffect(() => load(), [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return { list: listKey === key ? list : null, error, loading, reload: () => load(true) }
}

/** every variable of a template: its message, header and button links (e.g. a "Watch video" button's {{link}}) */
export function watiVars(t: WatiTemplate) {
  const body = varsIn(t.bodyOriginal || t.body || '')
  const header = varsIn(t.header?.text ?? '')
  // WATI gives a button link in WhatsApp's numbered form (…/{{1}}); its name is in the template's variables (e.g. link)
  const named = (t.customParams ?? []).map((p) => p.paramName).filter(Boolean)
  const rawButtons = varsIn((t.buttons ?? []).map((b) => b.parameter?.url ?? '').join('\n'))
  const buttonNamed = named.filter((v) => !body.includes(v) && !header.includes(v))
  const buttons = [...rawButtons.filter((v) => !/^\d+$/.test(v) || !buttonNamed.length), ...(rawButtons.length ? buttonNamed : [])]
  const all = [...new Set([...body, ...header, ...buttons, ...named])]
  const where: Record<string, string> = {}
  for (const v of all) if (!body.includes(v)) where[v] = buttons.includes(v) ? 'in the button link' : header.includes(v) ? 'in the header' : ''
  return { vars: all, where }
}

/** the template picked in a list ("name|language"): name, language, body and its variables (filled from the lead where they match) */
export function pickTemplate(list: WatiTemplate[] | null, key: string, oldParams: Record<string, string>, extraFields: string[]) {
  const t = list?.find((x) => `${x.elementName}|${x.language?.value ?? ''}` === key)
  if (!t) return null
  const b = t.bodyOriginal || t.body || ''
  const params: Record<string, string> = {}
  const { vars } = watiVars(t)
  for (const v of vars) params[v] = oldParams[v] ?? (LEAD_VARS.has(v) || extraFields.includes(v) ? `{{${v}}}` : v === 'name' ? '{{first_name}}' : '')
  // the header file and URL-button values (HelloRix) stay when the template is picked again
  for (const [k, v] of Object.entries(oldParams)) if (k === 'header_url' || /^button_\d+$/.test(k)) params[k] = v
  return { template: t.elementName, template_language: t.language?.value ?? '', template_body: b, template_vars: vars, params, message: b }
}
/**
 * the same template in another account's list, by its name (the same language first): used when the WhatsApp
 * account is switched, so the steps stay as they are and only the template's details come from the new account
 */
export function sameTemplateIn(list: WatiTemplate[] | null, d: Record<string, unknown>, extraFields: string[]) {
  const name = String(d.template ?? '').trim()
  if (!list || !name) return null
  const t =
    list.find((x) => x.elementName === name && x.language?.value === d.template_language) ??
    list.find((x) => x.elementName === name) ??
    list.find((x) => x.elementName.toLowerCase() === name.toLowerCase())
  if (!t) return null
  const old = (d.params ?? {}) as Record<string, string>
  // WATI names its variables ({{name}}), HelloRix numbers them ({{1}}): the same template's variables go across
  // in the order they come in the old message ({{name}} first → {{1}})
  const mapped: Record<string, string> = { ...old }
  const named = varsIn(String(d.template_body ?? '')).filter((v) => !/^\d+$/.test(v))
  const newVars = watiVars(t).vars
  if (named.length && newVars.every((v) => /^\d+$/.test(v))) named.forEach((v, i) => old[v] != null && mapped[String(i + 1)] == null && (mapped[String(i + 1)] = old[v]))
  return pickTemplate(list, `${t.elementName}|${t.language?.value ?? ''}`, mapped, extraFields)
}
/** found / not found in the account's templates, for the green / red marks */
export function TemplateCheck({ found, total, account }: { found: number; total: number; account: string }) {
  if (!total) return null
  const missing = total - found
  return missing ? (
    <div className="wa-tcheck is-bad">
      {missing} of {total} template{total === 1 ? '' : 's'} not found in {account}: pick {missing === 1 ? 'it' : 'them'} (marked red), or approve a template with the same name there and press Refresh.
    </div>
  ) : (
    <div className="wa-tcheck is-ok">
      All {total} template{total === 1 ? '' : 's'} found in {account}.
    </div>
  )
}
/**
 * HelloRix needs a template's video / image / document sent with every message (WATI sends the template's own):
 * such a template can't go from a HelloRix account as it is
 */
export const needsMedia = (vendor: string | undefined, t: WatiTemplate | null, params?: unknown, ready?: Set<string>) =>
  vendor === 'hellorix' &&
  !!t &&
  !ready?.has(t.elementName) &&
  !String((params as Record<string, string> | undefined)?.header_url ?? '').trim() &&
  ['image', 'video', 'document'].includes((t.header?.typeString ?? t.header?.headerTypeString ?? '').toLowerCase())

// templates whose header file is sent anyway (a Replace image / video link on the account, else the template's sample)
type MediaOf = { link?: string; sample?: string }
const mediaCache = new Map<string, Map<string, MediaOf>>()
/** each template's video / image that goes with it: the link set with Replace (this account) first, else the template's own sample */
export function useMediaUrls(accountId?: string | null): Map<string, MediaOf> {
  const tenant = useTenant()
  const key = `${tenant.id}|${accountId ?? ''}`
  const [urls, setUrls] = useState<Map<string, MediaOf>>(mediaCache.get(key) ?? new Map())
  useEffect(() => {
    let live = true
    void Promise.all([
      accountId ? db().from('wa_template_media_links').select('template, media_url').eq('account_id', accountId) : Promise.resolve({ data: [] }),
      db().from('wa_template_samples').select('template, media_url').eq('tenant_id', tenant.id),
    ]).then(([l, s]) => {
      const m = new Map<string, MediaOf>()
      for (const x of (s.data ?? []) as { template: string; media_url: string | null }[]) if (x.media_url) m.set(x.template, { ...m.get(x.template), sample: x.media_url })
      for (const x of (l.data ?? []) as { template: string; media_url: string | null }[]) if (x.media_url) m.set(x.template, { ...m.get(x.template), link: x.media_url })
      mediaCache.set(key, m)
      if (live) setUrls(m)
    })
    return () => {
      live = false
    }
  }, [key, accountId, tenant.id])
  return urls
}
/** templates whose video / image is ready (set with Replace, or the template's sample) */
export function useMediaReady(accountId?: string | null): Set<string> {
  const urls = useMediaUrls(accountId)
  return useMemo(() => new Set(urls.keys()), [urls])
}
/** the media this message goes with, as sending picks it: the Replace link, else the step's own https link, else the sample */
export function previewMedia(urls: Map<string, MediaOf>, template: string, params?: Record<string, unknown> | null): string | null {
  const own = String(params?.header_url ?? '').trim()
  const m = urls.get(template)
  return m?.link ?? (/^https?:\/\//.test(own) ? own : null) ?? m?.sample ?? null
}
export function MediaCheck({ count, account }: { count: number; account: string }) {
  if (!count) return null
  return (
    <div className="wa-tcheck is-bad">
      {count} template{count === 1 ? ' has' : 's have'} a video / image header: {account} needs it sent with every message, so {count === 1 ? 'this message fails' : 'these messages fail'} (marked red). Add its video / image with Replace on the Templates page, or pick another template.
    </div>
  )
}
export const findTemplate = (list: WatiTemplate[] | null, d: Record<string, unknown>) =>
  list?.find((t) => t.elementName === d.template && (!d.template_language || t.language?.value === d.template_language)) ?? null
/** the step's template variables (from the template itself when it's in the list; else as saved) */
export const templateVars = (d: Record<string, unknown>, picked?: WatiTemplate | null) =>
  !d.template ? [] : picked ? watiVars(picked).vars : Array.isArray(d.template_vars) ? (d.template_vars as string[]) : varsIn(String(d.template_body ?? ''))

/** the templates as search-dropdown options ("name|language"), with an empty choice first */
export function templateOptions(list: WatiTemplate[] | null, missing: string | null, none: string): SearchOption[] {
  return [
    { value: '', label: none },
    ...(missing ? [{ value: '__missing', label: missing }] : []),
    ...(list ?? []).map((t) => ({
      value: `${t.elementName}|${t.language?.value ?? ''}`,
      label: `${t.elementName} · ${t.language?.text ?? t.language?.value ?? ''} · ${(t.category ?? '').toLowerCase()}`,
    })),
  ]
}

/** "{{var}}  [text or a lead field]" for each variable of a template */
export function TemplateParams({
  vars,
  params,
  onChange,
  disabled,
  extraFields = [],
  where = {},
}: {
  vars: string[]
  /** where a variable sits when not in the message ("in the button link") */
  where?: Record<string, string>
  params: Record<string, string>
  onChange: (p: Record<string, string>) => void
  disabled: boolean
  extraFields?: string[]
}) {
  const groups = useVarGroups(extraFields)
  return (
    <div className="cb-params">
      <span className="field-label">Fill the template’s variables</span>
      {vars.map((v) => (
        <div key={v} className="cb-param">
          <span className="wa-var" title={where[v] || undefined}>
            {`{{${v}}}`}
            {where[v] && <small className="muted"> · {where[v]}</small>}
          </span>
          <TextInput value={params[v] ?? ''} placeholder="Text or a lead field" onChange={(e) => onChange({ ...params, [v]: e.target.value })} disabled={disabled} />
          <Select className="input input-sm" aria-label="Lead field" value="" onChange={(e) => e.target.value && onChange({ ...params, [v]: `{{${e.target.value}}}` })} disabled={disabled}>
            <option value="">Variable…</option>
            <VarOptions groups={groups} />
          </Select>
        </div>
      ))}
    </div>
  )
}

/** WhatsApp step: pick an approved template (its variables filled from the lead) or write a free message. */
export function WhatsAppFields({
  d,
  set,
  onChange,
  disabled,
  messageField,
  extraFields = [],
  hideAccount = false,
}: {
  d: Record<string, unknown>
  set: (k: string, v: unknown) => void
  onChange: (data: Record<string, unknown>) => void
  disabled: boolean
  messageField: React.ReactNode
  /** extra lead fields (purpose, company, form / sheet columns) */
  extraFields?: string[]
  /** the account is picked above (Bulk WhatsApp: once for the step) */
  hideAccount?: boolean
}) {
  const accounts = useWaAccounts()
  const account = pickWaAccount(accounts, d.wa_account as string | undefined)
  const { list, error, loading, reload } = useWatiTemplates(account?.id ?? null)
  const media = useMediaUrls(account?.id ?? null)
  const ready = useMediaReady(account?.id ?? null)
  const name = String(d.template ?? '')
  const picked = findTemplate(list, d)
  const body = picked ? picked.bodyOriginal || picked.body || '' : String(d.template_body ?? '')
  const params = (d.params ?? {}) as Record<string, string>
  const vars = name ? templateVars(d, picked) : []
  const where = picked ? watiVars(picked).where : {}
  // after switching account: the template is matched by name in the new account's list once it has loaded
  const [remap, setRemap] = useState<string | null>(null)
  // green / the "all found" line show only right after switching account (not when the step is opened again)
  const [switched, setSwitched] = useState(false)
  useEffect(() => {
    if (!remap || remap !== account?.id || !list) return
    setRemap(null)
    const t = sameTemplateIn(list, d, extraFields)
    if (t) onChange({ ...d, ...t })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remap, account?.id, list])
  const accName = account ? waAccountName(account) : 'this account'

  function pick(key: string) {
    if (!key) return onChange({ ...d, template: '', template_language: '', template_body: '', template_vars: [], params: {} })
    const t = pickTemplate(list, key, params, extraFields)
    if (t) onChange({ ...d, ...t })
  }

  return (
    <>
      {!hideAccount && (
        <WaAccountSelect
          id="cb-wa-acc"
          value={account?.id ?? null}
          disabled={disabled}
          // the step stays as it is: its template is looked up by name in the new account (green = found, red = not found)
          onChange={(v) => {
            if (v === account?.id) return
            onChange({ ...d, wa_account: v })
            setRemap(v)
            setSwitched(true)
          }}
        />
      )}
      <div>
        <div className="row-between">
          <Label htmlFor="cb-wa-t">Template</Label>
          <button type="button" className="link-btn small" onClick={reload} disabled={loading}>
            <RefreshCw size={12} className={loading ? 'spin' : undefined} /> Refresh
          </button>
        </div>
        {!error && list && name && (switched || !picked) && <TemplateCheck found={picked ? 1 : 0} total={1} account={accName} />}
        {!error && <MediaCheck count={needsMedia(account?.vendor, picked, d.params, ready) ? 1 : 0} account={accName} />}
        {error ? (
          <>
            <TextInput id="cb-wa-t" placeholder="Template name (approved in WhatsApp)" value={name} onChange={(e) => set('template', e.target.value)} disabled={disabled} />
            <Hint>Couldn’t load templates: {error}</Hint>
          </>
        ) : (
          <SearchSelect
            className={cn(list && name && (picked && !needsMedia(account?.vendor, picked, d.params, ready) ? switched && 'tpl-ok' : 'tpl-missing'))}
            id="cb-wa-t"
            value={picked ? `${picked.elementName}|${picked.language?.value ?? ''}` : name ? '__missing' : ''}
            onChange={(v) => v !== '__missing' && pick(v ?? '')}
            disabled={disabled || !list}
            placeholder={list ? '— No template: free message —' : 'Loading templates…'}
            searchPlaceholder="Search templates…"
            emptyText="No template matches"
            options={templateOptions(list, name && !picked ? `${name} (not approved / not found)` : null, '— No template: free message —')}
          />
        )}
        {!error && <Hint>Approved templates from your WhatsApp provider. Workflows send templates only: a free message can’t reach a lead who hasn’t written to you in the last 24 hours.</Hint>}
      </div>

      {name ? (
        <>
          {vars.length > 0 && <TemplateParams vars={vars} where={where} params={params} onChange={(p) => set('params', p)} disabled={disabled} extraFields={extraFields} />}
          {picked && (
            <div className="wa-phone">
              <WaBubble
                headerType={picked.header?.typeString ?? picked.header?.headerTypeString ?? 'none'}
                headerText={picked.header?.text ?? null}
                mediaUrl={previewMedia(media, name, params)}
                body={body}
                footer={picked.footer}
                buttons={(picked.buttons ?? []).map((b) => ({ type: b.type, text: b.parameter?.text ?? '' }))}
              />
            </div>
          )}
        </>
      ) : (
        messageField
      )}
    </>
  )
}
