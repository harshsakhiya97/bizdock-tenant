import { db } from '@/lib/supabase'

/** a result Pride AI shows as a table (rows as the query returned them) */
export type AiTable = { title: string; sql: string; columns: string[]; rows: Record<string, unknown>[]; truncated: boolean }
/** what Pride AI looked at for an answer */
export type AiStep = { title: string; rows: number; error?: string }
export type AiMessage = { role: 'user' | 'assistant'; text: string; tables?: AiTable[]; steps?: AiStep[]; ms?: number; at: string; error?: boolean }
export type AiChat = { id: string; title: string; updated_at: string }

/** this person's chats, newest first (deleted ones left out) */
export async function listChats(tenantId: string): Promise<AiChat[]> {
  const { data, error } = await db().from('ai_chats').select('id, title, updated_at').eq('tenant_id', tenantId).is('hidden_at', null).is('deleted_at', null).order('updated_at', { ascending: false }).limit(100)
  if (error) throw error
  return (data ?? []) as AiChat[]
}

export async function getChat(id: string): Promise<AiMessage[]> {
  const { data, error } = await db().from('ai_chats').select('messages').eq('id', id).maybeSingle()
  if (error) throw error
  return ((data?.messages as AiMessage[] | undefined) ?? []) as AiMessage[]
}

/** Delete: a soft delete — the chat is marked deleted and leaves the list (the row stays) */
export async function deleteChat(id: string) {
  const { error } = await db().from('ai_chats').update({ deleted_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

/** ask Pride AI (Claude reads the data with the asker's own access) */
export async function askPrideAi(tenantId: string, chatId: string | null, message: string): Promise<{ chat_id: string | null; title: string; reply: AiMessage }> {
  const { data, error } = await db().functions.invoke('pride-ai', { body: { tenant_id: tenantId, chat_id: chatId, message } })
  if (data?.error) throw new Error(data.error)
  if (error) {
    // the function's own message, when it sent one
    const ctx = (error as { context?: Response }).context
    const body = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => null) : null
    throw new Error(body?.error ?? error.message)
  }
  return data
}

/** a table's rows as a CSV file */
export function downloadCsv(t: AiTable) {
  const cols = t.columns
  const cell = (v: unknown) => {
    const s = v == null ? '' : Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = [cols.join(','), ...t.rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n')
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${t.title.replace(/[^\w\- ]+/g, '').trim() || 'pride-ai'}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

/** the lead ids in a table (column lead_id), once each */
export function leadIdsOf(t: AiTable): string[] {
  if (!t.columns.includes('lead_id')) return []
  return [...new Set(t.rows.map((r) => r.lead_id).filter((v): v is string => typeof v === 'string' && v.length > 0))]
}

/** what the mic heard → English letters (English words in English spelling, Hindi as Hinglish) */
export async function cleanSpeech(tenantId: string, text: string): Promise<string> {
  const { data, error } = await db().functions.invoke('pride-ai', { body: { tenant_id: tenantId, action: 'clean_speech', message: text } })
  if (error || !data?.text) throw new Error(data?.error ?? error?.message ?? 'Could not clean the text')
  return String(data.text)
}
