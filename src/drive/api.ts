import { db } from '@/lib/supabase'

/** the workspace's Google Drive (Connect Google Drive), through the google-drive function: the Google login stays on the server */
export type DView = 'my' | 'shared' | 'recent' | 'starred' | 'trash'
export type DFile = {
  id: string
  name: string
  mimeType: string
  size?: string
  modifiedTime?: string
  viewedByMeTime?: string
  trashedTime?: string
  iconLink?: string
  thumbnailLink?: string
  webViewLink?: string
  starred?: boolean
  trashed?: boolean
  ownedByMe?: boolean
  owners?: { displayName?: string; emailAddress?: string }[]
  shared?: boolean
}
/** Zoom recordings BizDock is saving into this Drive now: folders being filled, and the open folder's files on their way */
export type Incoming = { folders: string[]; files: { name: string; size: number; done: number; status: string }[] }
export const FOLDER = 'application/vnd.google-apps.folder'

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke('google-drive', { body })
  if (error || data?.error) {
    const ctx = (error as { context?: Response } | null)?.context
    const payload = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => null) : null
    const e = new Error(String(payload?.error ?? data?.error ?? error?.message ?? 'Something went wrong')) as Error & { notConnected?: boolean }
    e.notConnected = Boolean(payload?.not_connected ?? data?.not_connected)
    throw e
  }
  return data as T
}

/** a connected Google Drive (System Connections → Google Drive; a workspace can connect several) */
export type DAccount = { id: string; label: string; email: string; status: string; /** the member's own (My connections) */ personal?: boolean }
export const listDriveAccounts = (tenantId: string) => call<{ accounts: DAccount[] }>({ action: 'accounts', tenant_id: tenantId }).then((d) => d.accounts)

export const listDrive = (tenantId: string, driveId: string | null, view: DView, folderId: string | null, q: string, foldersOnly = false) =>
  call<{ files: DFile[]; path: { id: string; name: string }[]; email: string; incoming?: Incoming }>({ action: 'list', tenant_id: tenantId, drive_id: driveId, view, folder_id: folderId, q, folders_only: foldersOnly })
/** each folder's size: every file inside it, any depth (partial: a very big folder, counted for ~15 s only) */
/** a folder's size, kept by BizDock (Drive has none): partial = still being counted the first time (so far); counting =
 *  being counted (again) in the background; counted_at = when the shown size was counted */
export type FSize = { bytes: number; files: number; folders: number; partial: boolean; counted_at?: string | null; counting?: boolean }
/** changed: folders the page just uploaded into (counted again) */
export const folderSizes = (tenantId: string, driveId: string | null, ids: string[], changed?: string[]) =>
  call<{ sizes: Record<string, FSize> }>({ action: 'sizes', tenant_id: tenantId, drive_id: driveId, ids, ...(changed?.length ? { changed } : {}) }).then((d) => d.sizes)
export const driveAbout = (tenantId: string, driveId: string | null) => call<{ email: string; used: number; limit: number | null }>({ action: 'about', tenant_id: tenantId, drive_id: driveId })
export const newFolder = (tenantId: string, driveId: string | null, parentId: string | null, name: string) =>
  call<{ id: string }>({ action: 'folder', tenant_id: tenantId, drive_id: driveId, parent_id: parentId, name })
export const renameFile = (tenantId: string, driveId: string | null, id: string, name: string) => call({ action: 'rename', tenant_id: tenantId, drive_id: driveId, id, name })
/** drag and drop: files / folders into another folder of the same Drive (to = null: My Drive) */
export const moveFiles = (tenantId: string, driveId: string | null, ids: string[], to: string | null) =>
  call<{ moved: number; failed: number }>({ action: 'move', tenant_id: tenantId, drive_id: driveId, ids, to })
export const starFile = (tenantId: string, driveId: string | null, id: string, starred: boolean) => call({ action: 'star', tenant_id: tenantId, drive_id: driveId, id, starred })
export const trashFile = (tenantId: string, driveId: string | null, id: string) => call({ action: 'trash', tenant_id: tenantId, drive_id: driveId, id })
export const restoreFile = (tenantId: string, driveId: string | null, id: string) => call({ action: 'restore', tenant_id: tenantId, drive_id: driveId, id })

/** the file itself (Google Docs / Sheets / Slides come as PDF) */
export async function fetchFile(tenantId: string, driveId: string | null, id: string): Promise<{ blob: Blob; name: string }> {
  const { data: s } = await db().auth.getSession()
  const base = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
  const res = await fetch(`${base}/functions/v1/google-drive`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.session?.access_token ?? ''}`, apikey: String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '') },
    body: JSON.stringify({ action: 'download', tenant_id: tenantId, drive_id: driveId, id }),
  })
  if (!res.ok) {
    const d = await res.json().catch(() => ({}))
    throw new Error(d?.error ?? `Download failed (${res.status})`)
  }
  const cd = res.headers.get('content-disposition') ?? ''
  const m = /filename\*=UTF-8''([^;]+)/i.exec(cd)
  return { blob: await res.blob(), name: m ? decodeURIComponent(m[1]) : 'file' }
}

/** a file straight from the browser to Google Drive (BizDock only asks Google for the upload address) */
export async function uploadFile(tenantId: string, driveId: string | null, parentId: string | null, file: File, onProgress: (pct: number) => void): Promise<void> {
  const { url } = await call<{ url: string }>({
    action: 'upload',
    tenant_id: tenantId,
    drive_id: driveId,
    parent_id: parentId,
    name: file.name,
    mime: file.type || undefined,
    size: file.size,
    origin: window.location.origin,
  })
  await new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open('PUT', url)
    if (file.type) x.setRequestHeader('Content-Type', file.type)
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100))
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`Google Drive answered ${x.status}`)))
    x.onerror = () => reject(new Error('Upload failed: check the connection and try again.'))
    x.send(file)
  })
}

/** Drive → Bookmarks bar: each person's own saved places (a connected Drive + view + folder) */
export type DBookmark = { id: string; drive_id: string | null; view: DView; folder_id: string | null; name: string; path: string | null; position: number }
export async function listBookmarks(tenantId: string): Promise<DBookmark[]> {
  const { data, error } = await db().from('drive_bookmarks').select('id, drive_id, view, folder_id, name, path, position').eq('tenant_id', tenantId).order('position').order('created_at')
  if (error) throw error
  return (data ?? []) as DBookmark[]
}
export async function saveBookmark(tenantId: string, b: Partial<DBookmark> & { name: string }) {
  if (b.id) {
    const { error } = await db().from('drive_bookmarks').update({ name: b.name }).eq('id', b.id)
    if (error) throw error
    return
  }
  const { error } = await db()
    .from('drive_bookmarks')
    .insert({ tenant_id: tenantId, drive_id: b.drive_id ?? null, view: b.view ?? 'my', folder_id: b.folder_id ?? null, name: b.name, path: b.path ?? null, position: b.position ?? Date.now() % 2_000_000_000 })
  if (error) throw error
}
export async function removeBookmark(id: string) {
  const { error } = await db().from('drive_bookmarks').delete().eq('id', id)
  if (error) throw error
}
