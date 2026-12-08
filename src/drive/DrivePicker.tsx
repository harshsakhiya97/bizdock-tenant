import { useEffect, useState } from 'react'
import { ChevronRight, Folder, FolderCheck, FolderPlus } from 'lucide-react'
import { SearchSelect } from '@/components/SearchSelect'
import { TextInput } from '@/components/Field'
import { listDrive, listDriveAccounts, newFolder, type DAccount, type DFile } from './api'

export type DriveChoice = { driveId: string; folderId: string; folderName: string }

/**
 * Zoom account → Save recordings in Google Drive: the Drive (one of the connected ones, or don't save), then its folder:
 * browse the folders, pick one or make a new one. Recordings go to <folder> / BizDock / Zoom (no folder = My Drive). In it, a folder per meeting (its title · date, time).
 */
export function DrivePicker({ tenantId, value, onChange }: { tenantId: string; value: DriveChoice; onChange: (v: DriveChoice) => void }) {
  const [accounts, setAccounts] = useState<DAccount[] | null>(null)
  const [err, setErr] = useState('')
  const [browsing, setBrowsing] = useState(false)
  const [at, setAt] = useState<string | null>(null)
  const [path, setPath] = useState<{ id: string; name: string }[]>([])
  const [folders, setFolders] = useState<DFile[] | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    // recordings go to a business Drive only (not someone's own)
    listDriveAccounts(tenantId).then((l) => setAccounts(l.filter((a) => !a.personal)), (e: Error) => {
      setAccounts([])
      setErr(e.message)
    })
  }, [tenantId])

  useEffect(() => {
    if (!browsing || !value.driveId) return
    setFolders(null)
    listDrive(tenantId, value.driveId, 'my', at, '', true).then(
      (d) => {
        setFolders(d.files)
        setPath(d.path)
      },
      (e: Error) => {
        setFolders([])
        setErr(e.message)
      },
    )
  }, [browsing, at, tenantId, value.driveId])

  async function make() {
    if (!name.trim()) return
    setBusy(true)
    setErr('')
    try {
      const f = await newFolder(tenantId, value.driveId, at, name.trim())
      onChange({ ...value, folderId: f.id, folderName: [...path.map((p) => p.name), name.trim()].join(' / ') })
      setName('')
      setBrowsing(false)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const here = path.length ? path[path.length - 1] : null
  return (
    <div className="stack" style={{ gap: 8 }}>
      <SearchSelect
        value={value.driveId || ''}
        placeholder={accounts === null ? 'Loading…' : 'Pick a Drive'}
        searchPlaceholder="Search Drives…"
        disabled={accounts === null}
        options={[{ value: '', label: 'Don’t save to Google Drive' }, ...(accounts ?? []).map((a) => ({ value: a.id, label: a.email && a.email !== a.label ? `${a.label} (${a.email})` : a.label }))]}
        onChange={(v) => {
          setBrowsing(false)
          setAt(null)
          onChange({ driveId: v ?? '', folderId: '', folderName: '' })
        }}
      />
      {accounts !== null && !accounts.length && <span className="muted small">No Google Drive connected yet: Connect Google Drive on its card first.</span>}

      {value.driveId && (
        <div className="drive-pick">
          <div className="row-between" style={{ gap: 8 }}>
            <span className="small">
              <FolderCheck size={14} style={{ verticalAlign: '-2px' }} /> Folder: <b>{value.folderName ? `${value.folderName} / BizDock / Zoom` : 'My Drive / BizDock / Zoom'}</b>
            </span>
            <span className="row" style={{ gap: 6 }}>
              {value.folderId && (
                <button type="button" className="link-btn" onClick={() => onChange({ ...value, folderId: '', folderName: '' })}>
                  Use the default
                </button>
              )}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setBrowsing((b) => !b)}>
                {browsing ? 'Close' : 'Choose folder'}
              </button>
            </span>
          </div>

          {browsing && (
            <div className="drive-pick-box">
              <div className="drive-crumbs small">
                <button type="button" className="link-btn" onClick={() => setAt(null)}>
                  My Drive
                </button>
                {path.map((p) => (
                  <span key={p.id} className="drive-crumb">
                    <ChevronRight size={13} />
                    <button type="button" className="link-btn" onClick={() => setAt(p.id)}>
                      {p.name}
                    </button>
                  </span>
                ))}
              </div>
              <div className="drive-pick-list">
                {folders === null ? (
                  <div className="muted small" style={{ padding: 10 }}>
                    Loading…
                  </div>
                ) : !folders.length ? (
                  <div className="muted small" style={{ padding: 10 }}>
                    No folders here.
                  </div>
                ) : (
                  folders.map((f) => (
                    <button key={f.id} type="button" className="drive-pick-row" onClick={() => setAt(f.id)}>
                      <Folder size={15} className="drive-folder-icon" /> <span>{f.name}</span> <ChevronRight size={14} className="muted" />
                    </button>
                  ))
                )}
              </div>
              <div className="row" style={{ gap: 8 }}>
                <TextInput placeholder={`New folder in ${here?.name ?? 'My Drive'}`} value={name} onChange={(e) => setName(e.target.value)} />
                <button type="button" className="btn btn-outline btn-sm" disabled={busy || !name.trim()} onClick={() => void make()}>
                  <FolderPlus size={14} /> Create
                </button>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!here}
                title={here ? undefined : 'Open a folder first (or create one)'}
                onClick={() => {
                  if (!here) return
                  onChange({ ...value, folderId: here.id, folderName: path.map((p) => p.name).join(' / ') })
                  setBrowsing(false)
                }}
              >
                Use “{here?.name ?? '…'}”
              </button>
            </div>
          )}
        </div>
      )}
      {err && <span className="err-text small">{err}</span>}
    </div>
  )
}
