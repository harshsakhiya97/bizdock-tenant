import { db } from '@/lib/supabase'

/** A template as WATI lists it (GET /api/v2/getMessageTemplates) */
export type WatiTemplate = {
  id: string
  wabaId: string | null
  elementName: string
  category: string
  subCategory?: string
  status: string
  language: { key: string; value: string; text: string } | null
  lastModified: string
  header: { typeString?: string; headerTypeString?: string; text?: string | null; link?: string } | null
  body: string
  bodyOriginal?: string
  footer: string | null
  buttons: { type: string; parameter: { text?: string; url?: string; phoneNumber?: string; copyOfferCode?: string | null } }[] | null
  customParams: { paramName: string; paramValue: string }[] | null
}

/** Body sent to WATI's create template (POST /api/v1/whatsApp/templates) */
export type WatiTemplateInput = {
  type: 'template'
  category: string
  subCategory: 'STANDARD'
  buttonsType: string
  buttons: { type: string; parameter: Record<string, string> }[]
  footer: string
  elementName: string
  language: string
  header: { type: string; text?: string; link: string; mediaFromPC: string; mediaHeaderId: string }
  body: string
  customParams: { paramName: string; paramValue: string }[]
  creationMethod: 0
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke('whatsapp-templates', { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      const payload = await ctx.json().catch(() => null)
      if (payload?.error) throw new Error(payload.error)
    }
    throw error
  }
  if (data?.error) throw new Error(data.error)
  return data as T
}

/** accountId: a WhatsApp account of System Connections (none = the default account) */
export const listWatiTemplates = (tenantId: string, accountId?: string | null) =>
  call<{ templates: WatiTemplate[] }>({ tenant_id: tenantId, account_id: accountId || null, action: 'list' }).then((d) => d.templates ?? [])

export const createWatiTemplate = (tenantId: string, template: WatiTemplateInput, accountId?: string | null) =>
  call({ tenant_id: tenantId, account_id: accountId || null, action: 'create', template })

/** a template made in a HelloRix account (its own create API; variables become {{1}}, {{2}}… in order) */
export async function createHellorixTemplate(tenantId: string, template: WatiTemplateInput, accountId: string) {
  const { data, error } = await db().functions.invoke('hellorix-template-create', { body: { tenant_id: tenantId, account_id: accountId, template } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      const payload = await ctx.json().catch(() => null)
      if (payload?.error) throw new Error(payload.error)
    }
    throw error
  }
  if (data?.error) throw new Error(data.error)
  return data
}

export const deleteWatiTemplate = (tenantId: string, t: WatiTemplate, accountId?: string | null) =>
  call({ tenant_id: tenantId, account_id: accountId || null, action: 'delete', waba_id: t.wabaId, name: t.elementName, language: t.language?.value })

/** a template header's sample file (image / video / document) put in our public storage; its link goes to WATI */
export async function uploadWaMedia(tenantId: string, file: File) {
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')
  const base = file.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'file'
  const path = `${tenantId}/${Date.now().toString(36)}-${base}.${ext}`
  const { error } = await db().storage.from('wa-media').upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw new Error(error.message)
  return db().storage.from('wa-media').getPublicUrl(path).data.publicUrl
}
