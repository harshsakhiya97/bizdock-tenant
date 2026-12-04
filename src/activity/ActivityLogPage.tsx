import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { History } from 'lucide-react'
import { DateRangePicker, presetRange, type Range } from '@/components/DateRange'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged, SearchInput } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useKept } from '@/lib/useKept'
import { listMemberOptions } from '@/leads/api'
import { fullName } from '@/leads/labels'
import type { MemberOption } from '@/leads/types'
import { downloadCsv } from '@/finance/parts'
import { useTenant } from '@/tenant/useTenant'

type Row = {
  id: string
  kind: string
  from_stage_id: string | null
  to_stage_id: string | null
  note: string | null
  member_id: string | null
  created_at: string
  lead_id: string
  leads: { first_name: string; last_name: string | null; phone: string | null } | null
}

const ACTIONS: Record<string, string> = {
  created: 'Lead added',
  stage: 'Stage changed',
  assigned: 'Owner changed',
  temperature: 'Category changed',
  follow_up: 'Follow-up scheduled',
  archived: 'Archived',
  restored: 'Restored',
  submission: 'Form submitted again',
  imported: 'Imported',
  note: 'Note',
}
const MAX = 5000

/** Admin → Activity Log: who did what to which lead, across the whole workspace (newest first) */
export function ActivityLogPage() {
  const tenant = useTenant()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [members, setMembers] = useState<MemberOption[]>([])
  const [stages, setStages] = useState<Map<string, string>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const [range, setRange] = useState<Range>(() => presetRange('last30'))
  const [f, setF] = useKept(`activity.${tenant.id}`, { q: '', who: '', action: '' })

  const load = useCallback(() => {
    setRows(null)
    setError(null)
    let q = db()
      .from('lead_activities')
      .select('id, kind, from_stage_id, to_stage_id, note, member_id, created_at, lead_id, leads(first_name, last_name, phone)')
      .eq('tenant_id', tenant.id)
    if (range.from) q = q.gte('created_at', `${range.from}T00:00:00`)
    if (range.to) q = q.lte('created_at', `${range.to}T23:59:59`)
    q.order('created_at', { ascending: false })
      .limit(MAX)
      .then(({ data, error: e }) => {
        if (e) {
          setError(e.message)
          setRows([])
        } else setRows((data ?? []) as unknown as Row[])
      })
  }, [tenant.id, range])
  useEffect(load, [load])
  useEffect(() => {
    listMemberOptions(tenant.id).then(setMembers, () => setMembers([]))
    db()
      .from('funnel_stages')
      .select('id, name')
      .eq('tenant_id', tenant.id)
      .then(({ data }) => setStages(new Map(((data ?? []) as { id: string; name: string }[]).map((s) => [s.id, s.name]))))
  }, [tenant.id])

  const who = (id: string | null) => (id ? (members.find((m) => m.id === id)?.name ?? 'Someone') : 'System')
  const detail = (r: Row) => {
    if (r.kind === 'stage') return `${stages.get(r.from_stage_id ?? '') ?? '—'} → ${stages.get(r.to_stage_id ?? '') ?? '—'}${r.note ? ` · ${r.note}` : ''}`
    if (r.kind === 'created' && r.to_stage_id) return `in ${stages.get(r.to_stage_id) ?? 'a stage'}${r.note ? ` · ${r.note}` : ''}`
    return r.note ?? ''
  }
  const leadName = (r: Row) => (r.leads ? fullName(r.leads) : 'Lead')
  const q = f.q.trim().toLowerCase()
  const shown = useMemo(
    () =>
      (rows ?? []).filter(
        (r) =>
          (!f.who || (f.who === 'system' ? !r.member_id : r.member_id === f.who)) &&
          (!f.action || r.kind === f.action) &&
          (!q || leadName(r).toLowerCase().includes(q) || (r.leads?.phone ?? '').includes(q) || (r.note ?? '').toLowerCase().includes(q)),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, f.who, f.action, q],
  )

  function exportCsv() {
    downloadCsv(
      'activity-log',
      ['When', 'User', 'Record', 'Phone', 'Action', 'Detail'],
      shown.map((r) => [new Date(r.created_at).toLocaleString('en-IN'), who(r.member_id), leadName(r), r.leads?.phone ?? '', ACTIONS[r.kind] ?? r.kind, detail(r)]),
    )
  }

  return (
    <>
      <PageHead
        title="Activity Log"
        subtitle="Who did what, on which lead, across the workspace."
        actions={
          <button type="button" className="btn btn-outline" onClick={exportCsv} disabled={!shown.length}>
            Export CSV
          </button>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      <div className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Lead, phone or note" value={f.q} onChange={(v) => setF((x) => ({ ...x, q: v }))} width={240} />
          <div className="filter-ss">
            <SearchSelect
              value={f.who || null}
              onChange={(v) => setF((x) => ({ ...x, who: v ?? '' }))}
              options={[{ value: '', label: 'Everyone' }, { value: 'system', label: 'System (webhooks, forms)' }, ...members.map((m) => ({ value: m.id, label: m.name }))]}
              placeholder="Everyone"
              searchPlaceholder="Search team…"
            />
          </div>
          <div className="filter-ss">
            <SearchSelect
              value={f.action || null}
              onChange={(v) => setF((x) => ({ ...x, action: v ?? '' }))}
              options={[{ value: '', label: 'All actions' }, ...Object.entries(ACTIONS).map(([value, label]) => ({ value, label }))]}
              placeholder="All actions"
              searchPlaceholder="Search actions…"
            />
          </div>
          {(f.q || f.who || f.action) && (
            <button type="button" className="clear-btn" onClick={() => setF({ q: '', who: '', action: '' })}>
              Reset
            </button>
          )}
          <DateRangePicker value={range} onChange={setRange} allDates />
        </div>
        {rows && rows.length >= MAX && <div className="alert alert-info">Showing the latest {MAX.toLocaleString('en-IN')} entries; pick a shorter date range to see older ones.</div>}

        {!rows ? (
          <div className="empty">Loading the activity log…</div>
        ) : shown.length === 0 ? (
          <Empty icon={History}>No activity in this range.</Empty>
        ) : (
          <Paged rows={shown} reset={`${f.q}|${f.who}|${f.action}|${range.from}|${range.to}`}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>User</th>
                      <th>Record</th>
                      <th>Action</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((r) => (
                      <tr key={r.id}>
                        <td className="nowrap small">{new Date(r.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</td>
                        <td>{who(r.member_id)}</td>
                        <td>
                          <Link to={`/leads/${r.lead_id}`} className="strong">
                            {leadName(r)}
                          </Link>
                          <div className="muted small">{r.leads?.phone ?? ''}</div>
                        </td>
                        <td>
                          <span className="badge">{ACTIONS[r.kind] ?? r.kind}</span>
                        </td>
                        <td className="small">{detail(r) || <span className="muted">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        )}
      </div>
    </>
  )
}
