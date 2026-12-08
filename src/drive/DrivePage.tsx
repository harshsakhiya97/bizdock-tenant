import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Eye,
  File,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileUp,
  FileVideo,
  FileAudio,
  Folder,
  FolderPlus,
  FolderUp,
  HardDrive,
  LayoutGrid,
  Search,
  List,
  Pencil,
  RotateCcw,
  Star,
  Trash2,
  Upload,
  Users,
} from 'lucide-react'
import { Act, Acts } from '@/components/Acts'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Flash } from '@/components/Flash'
import { Label, TextInput } from '@/components/Field'
import { ConfirmModal, Empty, Paged } from '@/components/ui'
import { SearchSelect } from '@/components/SearchSelect'
import { cn } from '@/lib/cn'
import { useAuth } from '@/auth/useAuth'
import { useTenant } from '@/tenant/useTenant'
import { FOLDER, driveAbout, fetchFile, listDrive, listDriveAccounts, newFolder, renameFile, restoreFile, starFile, trashFile, uploadFile, type DAccount, type DFile, type DView } from './api'

const VIEWS: { key: DView; label: string; icon: typeof HardDrive }[] = [
  { key: 'my', label: 'My Drive', icon: HardDrive },
  { key: 'shared', label: 'Shared with me', icon: Users },
  { key: 'recent', label: 'Recent', icon: Clock },
  { key: 'starred', label: 'Starred', icon: Star },
  { key: 'trash', label: 'Trash', icon: Trash2 },
]

const isFolder = (f: DFile) => f.mimeType === FOLDER
const iconOf = (f: DFile) =>
  isFolder(f)
    ? Folder
    : f.mimeType.startsWith('image/')
      ? FileImage
      : f.mimeType.startsWith('video/')
        ? FileVideo
        : f.mimeType.startsWith('audio/')
          ? FileAudio
          : /spreadsheet|excel|csv/.test(f.mimeType)
            ? FileSpreadsheet
            : /document|pdf|text|word|presentation/.test(f.mimeType)
              ? FileText
              : File
const size = (b?: string | number | null) => {
  const n = Number(b ?? 0)
  if (!n) return '—'
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`
  // a big Drive (shared / Workspace storage) in TB
  if (n < 1024 ** 4) return `${(n / 1024 ** 3).toFixed(2)} GB`
  return `${(n / 1024 ** 4).toFixed(2)} TB`
}
const when = (iso?: string) => {
  if (!iso) return '—'
  const d = new Date(iso)
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}
/** files the browser can show itself */
const viewable = (f: DFile) => /^(image|video|audio)\//.test(f.mimeType) || f.mimeType === 'application/pdf' || f.mimeType.startsWith('text/') || f.mimeType.startsWith('application/vnd.google-apps.')

/** a small ring: how full the Drive is (used part in the brand colour; amber from 75%, red from 90%), the % in the middle */
function StorageRing({ used, limit }: { used: number; limit: number }) {
  const pct = Math.min(100, Math.max(0, (used / limit) * 100))
  const r = 14
  const c = 2 * Math.PI * r
  const tone = pct >= 90 ? 'var(--danger)' : pct >= 75 ? '#f59e0b' : 'var(--brand)'
  return (
    <svg className="drive-ring" width="36" height="36" viewBox="0 0 36 36" role="img" aria-label={`${Math.round(pct)}% used, ${Math.round(100 - pct)}% free`}>
      <title>{`${Math.round(pct)}% used · ${Math.round(100 - pct)}% free`}</title>
      <circle cx="18" cy="18" r={r} fill="none" stroke="var(--surface-muted)" strokeWidth="4" />
      <circle cx="18" cy="18" r={r} fill="none" stroke={tone} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 18 18)" />
      <text x="18" y="18" textAnchor="middle" dominantBaseline="central" fontSize="9" fontWeight="700" fill="currentColor">
        {Math.round(pct)}%
      </text>
    </svg>
  )
}

/** a dropped folder's files, each with its path (Folder/Sub/file.pdf) */
async function walk(entries: FileSystemEntry[], prefix = ''): Promise<{ file: File; path: string }[]> {
  const out: { file: File; path: string }[] = []
  for (const en of entries) {
    if (en.isFile) {
      const file = await new Promise<File>((ok, no) => (en as FileSystemFileEntry).file(ok, no))
      out.push({ file, path: `${prefix}${en.name}` })
    } else if (en.isDirectory) {
      const reader = (en as FileSystemDirectoryEntry).createReader()
      // a folder is read in batches until an empty one
      const kids: FileSystemEntry[] = []
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no))
        if (!batch.length) break
        kids.push(...batch)
      }
      out.push(...(await walk(kids, `${prefix}${en.name}/`)))
    }
  }
  return out
}

/** Drive: the workspace's Google Drive inside BizDock (Connect Google Drive in System Connections) */
export function DrivePage() {
  const tenant = useTenant()
  const { can } = useAuth()
  const may = (a: 'add' | 'edit' | 'delete') => can('drive', a) || can('settings', 'edit')
  const [params, setParams] = useSearchParams()
  const view = (params.get('view') as DView) || 'my'
  const folder = params.get('folder')
  // the connected Drives (System Connections → Google Drive); ?drive= picks one, else the first
  const [accounts, setAccounts] = useState<DAccount[] | null>(null)
  const driveId = params.get('drive') || accounts?.[0]?.id || null
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [files, setFiles] = useState<DFile[] | null>(null)
  const [path, setPath] = useState<{ id: string; name: string }[]>([])
  const [about, setAbout] = useState<{ email: string; used: number; limit: number | null } | null>(null)
  const [notice, setNotice] = useState<{ ok?: string; error?: string; notConnected?: boolean }>({})
  const [grid, setGrid] = useState(() => {
    try {
      return localStorage.getItem('drive-view') === 'grid'
    } catch {
      return false
    }
  })
  const [busy, setBusy] = useState<string | null>(null)
  const [naming, setNaming] = useState<{ kind: 'folder' } | { kind: 'rename'; file: DFile } | null>(null)
  const [name, setName] = useState('')
  const [trashing, setTrashing] = useState<DFile | null>(null)
  const [uploads, setUploads] = useState<{ name: string; pct: number; error?: string }[]>([])
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const [menu, setMenu] = useState(false)

  // search after a short pause
  useEffect(() => {
    const t = window.setTimeout(() => setSearch(q.trim()), 400)
    return () => window.clearTimeout(t)
  }, [q])

  useEffect(() => {
    listDriveAccounts(tenant.id).then(setAccounts, (e: Error & { notConnected?: boolean }) => {
      setAccounts([])
      setNotice({ error: e.message, notConnected: e.notConnected })
    })
  }, [tenant.id])

  const load = useCallback(() => {
    if (!accounts) return
    if (!accounts.length) {
      setFiles([])
      setNotice({ error: 'Google Drive isn’t connected: System Connections → Google Drive → Connect Google Drive.', notConnected: true })
      return
    }
    setFiles(null)
    listDrive(tenant.id, driveId, view, folder, search).then(
      (d) => {
        setFiles(d.files)
        setPath(d.path)
        setNotice((n) => (n.notConnected ? {} : n))
      },
      (e: Error & { notConnected?: boolean }) => {
        setFiles([])
        setNotice({ error: e.message, notConnected: e.notConnected })
      },
    )
  }, [tenant.id, accounts, driveId, view, folder, search])
  useEffect(load, [load])
  useEffect(() => {
    setAbout(null)
    if (driveId) driveAbout(tenant.id, driveId).then(setAbout, () => setAbout(null))
  }, [tenant.id, driveId])

  const go = (v: DView, f: string | null = null, d: string | null = driveId) => {
    setQ('')
    setSearch('')
    const p: Record<string, string> = {}
    if (d && accounts && accounts.length > 1) p.drive = d
    if (v !== 'my') p.view = v
    if (f) p.folder = f
    setParams(p)
  }
  const setLayout = (g: boolean) => {
    setGrid(g)
    try {
      localStorage.setItem('drive-view', g ? 'grid' : 'list')
    } catch {
      // only remembered in this browser
    }
  }

  async function open(f: DFile, save = false) {
    if (isFolder(f)) return go(view === 'trash' ? 'trash' : view === 'shared' || view === 'starred' || view === 'recent' ? view : 'my', f.id)
    // View: the file itself in Google Drive (its preview / Docs / Sheets), in a new tab
    if (!save && f.webViewLink) {
      window.open(f.webViewLink, '_blank', 'noopener')
      return
    }
    // a new tab straight from the click (so the browser doesn't block it), filled when the file is here
    const tab = !save && viewable(f) ? window.open('about:blank', '_blank') : null
    setBusy(f.id)
    try {
      const { blob, name: n } = await fetchFile(tenant.id, driveId, f.id)
      const url = URL.createObjectURL(blob)
      if (tab) tab.location.href = url
      else {
        const a = document.createElement('a')
        a.href = url
        a.download = n
        a.click()
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      tab?.close()
      setNotice({ error: (e as Error).message })
    } finally {
      setBusy(null)
    }
  }

  async function act(f: DFile, what: 'star' | 'restore') {
    setBusy(f.id)
    try {
      if (what === 'star') await starFile(tenant.id, driveId, f.id, !f.starred)
      else await restoreFile(tenant.id, driveId, f.id)
      setNotice(what === 'restore' ? { ok: `${f.name} is back in its folder.` } : {})
      load()
    } catch (e) {
      setNotice({ error: (e as Error).message })
    } finally {
      setBusy(null)
    }
  }

  async function saveName(e: FormEvent) {
    e.preventDefault()
    if (!naming || !name.trim()) return
    setBusy('naming')
    try {
      if (naming.kind === 'folder') await newFolder(tenant.id, driveId, view === 'my' || folder ? folder : null, name.trim())
      else await renameFile(tenant.id, driveId, naming.file.id, name.trim())
      setNotice({ ok: naming.kind === 'folder' ? `Folder “${name.trim()}” made.` : 'Renamed.' })
      setNaming(null)
      load()
    } catch (err) {
      setNotice({ error: (err as Error).message })
    } finally {
      setBusy(null)
    }
  }

  /**
   * files (and whole folders: each file with its path inside the picked / dropped folder) into the open folder;
   * the folders are made in Drive first, in the same shape
   */
  async function upload(list: FileList | File[] | { file: File; path: string }[]) {
    const all: { file: File; path: string }[] = Array.from(list as ArrayLike<File | { file: File; path: string }>).map((x) => {
      if ('file' in x && 'path' in x) return x as { file: File; path: string }
      const f = x as File & { webkitRelativePath?: string }
      return { file: f, path: f.webkitRelativePath || f.name }
    })
    if (!all.length) return
    const parent = view === 'my' || folder ? folder : null
    setUploads(all.map((x) => ({ name: x.path, pct: 0 })))
    // the folders of a folder upload, made once each
    const made = new Map<string, string | null>([['', parent]])
    const folderFor = async (path: string): Promise<string | null> => {
      const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
      if (made.has(dir)) return made.get(dir) ?? null
      const up = await folderFor(dir)
      const f = await newFolder(tenant.id, driveId, up, dir.slice(dir.lastIndexOf('/') + 1))
      made.set(dir, f.id)
      return f.id
    }
    let ok = 0
    for (const [i, { file: f, path }] of all.entries()) {
      try {
        const into = await folderFor(path)
        await uploadFile(tenant.id, driveId, into, f, (pct) => setUploads((u) => u.map((x, j) => (j === i ? { ...x, pct } : x))))
        setUploads((u) => u.map((x, j) => (j === i ? { ...x, pct: 100 } : x)))
        ok++
      } catch (e) {
        setUploads((u) => u.map((x, j) => (j === i ? { ...x, error: (e as Error).message } : x)))
      }
    }
    const dirs = made.size - 1
    if (ok) setNotice({ ok: `${ok} file${ok === 1 ? '' : 's'}${dirs ? ` in ${dirs} folder${dirs === 1 ? '' : 's'}` : ''} uploaded${parent ? '' : ' to My Drive'}.` })
    window.setTimeout(() => setUploads((u) => u.filter((x) => x.error)), 2500)
    load()
  }

  const canUpload = may('add') && view !== 'trash' && !(view !== 'my' && !folder) && !search
  const title = search ? `Search: “${search}”` : VIEWS.find((v) => v.key === view)?.label ?? 'My Drive'

  const rowActs = (f: DFile) => (
    <Acts>
      {view === 'trash' ? (
        may('edit') && <Act icon={RotateCcw} label="Restore" disabled={busy === f.id} onClick={() => void act(f, 'restore')} />
      ) : (
        <>
          {!isFolder(f) && (f.webViewLink || viewable(f)) && <Act icon={Eye} label="Open in Google Drive" spin={busy === f.id} disabled={!!busy} onClick={() => void open(f)} />}
          {!isFolder(f) && <Act icon={Download} label="Download" disabled={!!busy} onClick={() => void open(f, true)} />}
          {may('edit') && <Act icon={Star} label={f.starred ? 'Remove star' : 'Star'} disabled={busy === f.id} onClick={() => void act(f, 'star')} />}
          {may('edit') && (
            <Act
              icon={Pencil}
              label="Rename"
              onClick={() => {
                setName(f.name)
                setNaming({ kind: 'rename', file: f })
              }}
            />
          )}
          {may('delete') && <Act icon={Trash2} label="Move to trash" tone="danger" onClick={() => setTrashing(f)} />}
        </>
      )}
    </Acts>
  )

  const canPage = !!accounts?.length
  return (
    <div
      className={cn('drive', drag && 'is-drop')}
      onDragOver={(e) => {
        if (!canUpload || !canPage) return
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        if (!canUpload || !canPage) return
        e.preventDefault()
        setDrag(false)
        // a dropped folder: walk it, keeping each file's path
        const entries = Array.from(e.dataTransfer.items ?? [])
          .map((it) => (it.kind === 'file' ? it.webkitGetAsEntry?.() : null))
          .filter(Boolean) as FileSystemEntry[]
        if (!entries.some((en) => en.isDirectory)) return void upload(e.dataTransfer.files)
        void walk(entries).then(upload)
      }}
    >
      <Flash msg={notice.ok} dep={notice} />
      {/* like Email: the search on top, the main buttons beside it */}
      <div className="drive-top">
        <div className="drive-search card">
          <Search size={18} />
          <input type="search" placeholder="Search in Drive" value={q} onChange={(e) => setQ(e.target.value)} disabled={!canPage} />
        </div>
        {canUpload && canPage && (
          <Button
            variant="outline"
            onClick={() => {
              setName('')
              setNaming({ kind: 'folder' })
            }}
          >
            <FolderPlus size={15} /> New folder
          </Button>
        )}
        {canUpload && canPage && (
          <div className="drive-upload-btn">
            <Button onClick={() => setMenu((m) => !m)}>
              <Upload size={15} /> Upload <ChevronDown size={14} />
            </Button>
            {menu && (
              <>
                <div className="drive-menu-back" onClick={() => setMenu(false)} />
                <div className="drive-menu card">
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(false)
                      input.current?.click()
                    }}
                  >
                    <FileUp size={15} /> Upload files
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(false)
                      folderInput.current?.click()
                    }}
                  >
                    <FolderUp size={15} /> Upload folder
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        <input
          ref={folderInput}
          type="file"
          multiple
          hidden
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
          onChange={(e) => {
            if (e.target.files) void upload(e.target.files)
            e.target.value = ''
          }}
        />
        <input
          ref={input}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void upload(e.target.files)
            e.target.value = ''
          }}
        />
      </div>

      <section className="drive-main card">
        <div className="drive-bar">
          <div className="drive-bar-left">
            {accounts && accounts.length > 0 && (
              <SearchSelect
                className="drive-account"
                value={driveId}
                searchPlaceholder="Search Drives…"
                options={accounts.map((a) => ({
                  value: a.id,
                  label: a.email && a.email !== a.label ? `${a.label} (${a.email})` : a.label,
                  group: a.personal ? 'My own (private)' : 'Business',
                }))}
                onChange={(v) => v && go('my', null, v)}
              />
            )}
            <div className="drive-chips">
              {VIEWS.map((v) => (
                <button key={v.key} type="button" className={cn('drive-chip', view === v.key && !search && 'is-active')} onClick={() => go(v.key)}>
                  <v.icon size={15} /> {v.label}
                </button>
              ))}
            </div>
          </div>
          <div className="row" style={{ gap: 10 }}>
            {about && (
              <span
                className={cn('drive-storage small', !!about.limit && about.used / about.limit >= 0.9 && 'is-full')}
                title={about.limit && about.used / about.limit >= 0.9 ? `${about.email} · almost full: free up space or buy more storage in Google` : about.email}
              >
                {about.limit ? (
                  <>
                    <StorageRing used={about.used} limit={about.limit} />
                    <span>
                      <b>{size(about.used)}</b> <span className="drive-storage-of">of {size(about.limit)} used</span>
                    </span>
                    {about.used / about.limit >= 0.9 && <span className="badge badge-danger">Almost full</span>}
                  </>
                ) : (
                  <span className="muted">{size(about.used)} used · no storage limit</span>
                )}
              </span>
            )}
            <div className="seg">
              <button type="button" className={cn(!grid && 'is-active')} title="List" aria-label="List" onClick={() => setLayout(false)}>
                <List size={15} />
              </button>
              <button type="button" className={cn(grid && 'is-active')} title="Grid" aria-label="Grid" onClick={() => setLayout(true)}>
                <LayoutGrid size={15} />
              </button>
            </div>
          </div>
        </div>

        {(folder || search) && (
          <div className="drive-crumbs drive-crumbs-row">
            <button type="button" className="link-btn" onClick={() => go(view)}>
              {search ? 'Search' : title}
            </button>
            {search && (
              <span className="drive-crumb">
                <ChevronRight size={14} /> “{search}”
              </span>
            )}
            {!search &&
              path.map((p) => (
                <span key={p.id} className="drive-crumb">
                  <ChevronRight size={14} />
                  <button type="button" className="link-btn" onClick={() => go(view, p.id)}>
                    {p.name}
                  </button>
                </span>
              ))}
          </div>
        )}

        {uploads.length > 0 && (
          <div className="drive-uploads">
            {uploads.map((u, i) => (
              <div key={i} className="drive-upload">
                <span className="drive-upload-name">{u.name}</span>
                {u.error ? <span className="err-text small">{u.error}</span> : <span className="muted small">{u.pct}%</span>}
                <div className="drive-quota-bar">
                  <span style={{ width: `${u.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {notice.error && (
          <div className="alert alert-error" style={{ margin: 12 }}>
            {notice.error}{' '}
            {notice.notConnected && can('settings', 'edit') && (
              <Link to="/integrations" className="link-btn">
                Open System Connections
              </Link>
            )}
          </div>
        )}

        {!files ? (
          <div className="empty">Loading…</div>
        ) : !files.length ? (
          !notice.error && (
            <Empty icon={view === 'trash' ? Trash2 : Folder}>
              {search ? 'Nothing matches.' : view === 'trash' ? 'Trash is empty.' : canUpload ? 'Nothing here yet. Upload files or drop them here.' : 'Nothing here yet.'}
            </Empty>
          )
        ) : (
          <Paged rows={files} reset={`${view}|${folder}|${search}`}>
            {(rows) =>
              grid ? (
                <div className="drive-grid">
                  {rows.map((f) => {
                    const Icon = iconOf(f)
                    return (
                      <div key={f.id} className="drive-tile" onDoubleClick={() => void open(f)}>
                        <button type="button" className="drive-thumb" onClick={() => void open(f)} title={isFolder(f) ? 'Open folder' : 'Open'}>
                          {f.thumbnailLink && !isFolder(f) ? <img src={f.thumbnailLink} alt="" referrerPolicy="no-referrer" loading="lazy" /> : <Icon size={34} />}
                        </button>
                        <div className="drive-tile-name" title={f.name}>
                          {f.starred && <Star size={12} className="drive-star" />} {f.name}
                        </div>
                        <div className="drive-tile-foot">
                          <span className="muted small">{isFolder(f) ? 'Folder' : size(f.size)}</span>
                          {rowActs(f)}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Owner</th>
                        <th>{view === 'recent' ? 'Opened' : view === 'trash' && !folder ? 'Trashed' : 'Modified'}</th>
                        <th className="num">Size</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((f) => {
                        const Icon = iconOf(f)
                        return (
                          <tr key={f.id} className={isFolder(f) ? 'is-clickable' : undefined} onClick={isFolder(f) ? () => void open(f) : undefined}>
                            <td>
                              <span className="drive-name">
                                <Icon size={17} className={isFolder(f) ? 'drive-folder-icon' : 'drive-file-icon'} />
                                <span title={f.name}>{f.name}</span>
                                {f.starred && <Star size={12} className="drive-star" />}
                              </span>
                            </td>
                            <td className="muted">{f.ownedByMe ? 'me' : (f.owners?.[0]?.displayName ?? '—')}</td>
                            <td className="nowrap muted">{when(view === 'recent' ? f.viewedByMeTime : view === 'trash' && !folder ? (f.trashedTime ?? f.modifiedTime) : f.modifiedTime)}</td>
                            <td className="num muted">{isFolder(f) ? '—' : size(f.size)}</td>
                            <td>{rowActs(f)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )
            }
          </Paged>
        )}
      </section>

      <Drawer
        open={!!naming}
        onClose={() => setNaming(null)}
        title={naming?.kind === 'rename' ? 'Rename' : 'New folder'}
        width={480}
        footer={
          <>
            <Button variant="outline" onClick={() => setNaming(null)}>
              Cancel
            </Button>
            <div className="foot-end">
              <Button type="submit" form="drive-name" disabled={busy === 'naming' || !name.trim()}>
                {busy === 'naming' ? 'Saving…' : naming?.kind === 'rename' ? 'Rename' : 'Make folder'}
              </Button>
            </div>
          </>
        }
      >
        <form id="drive-name" onSubmit={saveName} className="form-grid">
          <div className="span-2">
            <Label htmlFor="drive-name-in" required>
              {naming?.kind === 'rename' ? 'New name' : 'Folder name'}
            </Label>
            <TextInput id="drive-name-in" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          {naming?.kind === 'folder' && (
            <p className="muted small span-2">
              In: {path.length ? path[path.length - 1].name : 'My Drive'}
            </p>
          )}
        </form>
      </Drawer>

      {trashing && (
        <ConfirmModal
          open
          title={`Move “${trashing.name}” to trash?`}
          message="It goes to Google Drive’s Trash (with everything in it, for a folder). You can restore it from Trash; Google empties Trash after 30 days."
          confirmLabel="Move to trash"
          danger
          onCancel={() => setTrashing(null)}
          onConfirm={async () => {
            const f = trashing
            setTrashing(null)
            try {
              await trashFile(tenant.id, driveId, f.id)
              setNotice({ ok: `${f.name} moved to trash.` })
              load()
            } catch (e) {
              setNotice({ error: (e as Error).message })
            }
          }}
        />
      )}
    </div>
  )
}
