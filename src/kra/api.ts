import { db } from '@/lib/supabase'

/** KRA framework: teams (departments), KRA sets per designation (versioned), tasks with proof, scorecards, requests. */

export type WorkTeam = { id: string; name: string; has_affiliates: boolean; sort_order: number; role_id?: string | null }
export type TeamLink = { team_id: string; member_id: string; is_lead: boolean }
export type KraSet = { id: string; designation: string; version: number; effective_from: string; status: 'active' | 'pending' | 'retired'; note: string | null; created_at: string }
export type RatedBy = 'team_lead' | 'admin_hr' | 'owner' | 'auto'
export type Kra = {
  id: string
  kra_set_id: string
  code: string
  name: string
  weight: number
  section: 'A' | 'B' | null
  daily_task: string | null
  weekly_task: string | null
  monthly_target: string | null
  rated_by: RatedBy
  sort_order: number
  /** a lead's KRA (the role's lead gets these; its other people get the rest) */
  for_lead?: boolean
}
export type TaskStatus = 'open' | 'in_progress' | 'submitted' | 'verified' | 'sent_back'
export type WorkTask = {
  id: string
  title: string
  kind: 'kra' | 'addon'
  kra_id: string | null
  frequency: 'daily' | 'weekly' | 'monthly' | null
  team_id: string | null
  assigned_to: string
  assigned_by: string | null
  due_on: string
  priority: 'normal' | 'high' | 'urgent'
  status: TaskStatus
  proof_type: 'link' | 'file' | 'screenshot' | 'note' | 'auto' | null
  proof_value: string | null
  proof_note: string | null
  proof_file: string | null
  proof_file_name: string | null
  submitted_at: string | null
  reviewed_by: string | null
  review_note: string | null
  created_at: string
}
export type ScoreStatus = 'draft' | 'submitted' | 'sent_back' | 'approved' | 'published'
export type Scorecard = {
  id: string
  member_id: string
  month: string
  kra_set_id: string | null
  status: ScoreStatus
  total: number | null
  note: string | null
  scorecard_items: { kra_id: string; rating: number | null }[]
}
export type RequestKind = 'purchase' | 'refund' | 'kra_change' | 'other'
export type ApprovalRequest = {
  id: string
  kind: RequestKind
  details: string
  amount: number | null
  proof_url: string | null
  requested_by: string
  team_id: string | null
  status: 'pending' | 'approved' | 'rejected'
  decided_by: string | null
  decided_note: string | null
  decided_at: string | null
  created_at: string
}

export const RATED_BY: Record<RatedBy, string> = { team_lead: 'Team lead', admin_hr: 'Admin / HR', owner: 'Owner', auto: 'Auto count' }
export const TASK_STATUS: Record<TaskStatus, { label: string; badge: string }> = {
  open: { label: 'New', badge: 'badge-warning' },
  in_progress: { label: 'In process', badge: 'badge-info' },
  submitted: { label: 'Done', badge: 'badge-success' },
  verified: { label: 'Done', badge: 'badge-success' },
  sent_back: { label: 'New', badge: 'badge-warning' },
}
export const SCORE_STATUS: Record<ScoreStatus, { label: string; badge: string }> = {
  draft: { label: 'Draft', badge: 'badge-muted' },
  submitted: { label: 'Waiting for approval', badge: 'badge-warning' },
  sent_back: { label: 'Sent back', badge: 'badge-danger' },
  approved: { label: 'Approved', badge: 'badge-info' },
  published: { label: 'Published', badge: 'badge-success' },
}
export const REQUEST_KIND: Record<RequestKind, string> = { purchase: 'Purchase', refund: 'Refund', kra_change: 'KRA change', other: 'Other' }

export const today = () => new Date().toLocaleDateString('en-CA')
export const monthStart = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('en-CA')
export const nextMonthStart = (d = new Date()) => new Date(d.getFullYear(), d.getMonth() + 1, 1).toLocaleDateString('en-CA')
export const fmtDay = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
export const fmtMonth = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
export const points = (rating: number | null | undefined, weight: number) => (rating ? Math.round((rating / 10) * weight * 10) / 10 : 0)

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

// ---------- teams ----------
export async function loadTeams(tenantId: string) {
  const [t, l] = await Promise.all([
    db().from('work_teams').select('id, name, has_affiliates, sort_order, role_id').eq('tenant_id', tenantId).order('sort_order').order('name'),
    db().from('work_team_members').select('team_id, member_id, is_lead').eq('tenant_id', tenantId).is('retired_at', null),
  ])
  fail(t.error)
  fail(l.error)
  return { teams: (t.data ?? []) as WorkTeam[], links: (l.data ?? []) as TeamLink[] }
}

// ---------- KRA sets ----------
export async function loadKraSets(tenantId: string) {
  const [s, k] = await Promise.all([
    db().from('kra_sets').select('id, designation, version, effective_from, status, note, created_at').eq('tenant_id', tenantId).order('designation').order('version', { ascending: false }),
    db().from('kras').select('id, kra_set_id, code, name, weight, section, daily_task, weekly_task, monthly_target, rated_by, sort_order, for_lead').eq('tenant_id', tenantId).order('sort_order'),
  ])
  fail(s.error)
  fail(k.error)
  return { sets: (s.data ?? []) as KraSet[], kras: (k.data ?? []) as Kra[] }
}

/** the version in force on a day: newest active set that started on or before it */
export function setFor(sets: KraSet[], designation: string | null | undefined, onDay = today()) {
  if (!designation) return null
  return sets.filter((s) => s.designation === designation && s.status === 'active' && s.effective_from <= onDay).sort((a, b) => b.version - a.version)[0] ?? null
}

/** a person's KRAs in a list: a lead gets the "For lead" ones, everyone else the rest (a list without lead KRAs: all of them) */
export function krasFor(kras: Kra[], setId: string | null | undefined, isLead: boolean) {
  const all = setId ? kras.filter((k) => k.kra_set_id === setId).sort((a, b) => a.sort_order - b.sort_order) : []
  return all.some((k) => k.for_lead) ? all.filter((k) => !!k.for_lead === isLead) : all
}

/**
 * Saves a KRA change as a new version from the start of next month: copies the current KRAs with the change applied.
 * Months already scored keep the old version.
 */
export async function saveKraVersion(tenantId: string, set: KraSet, kras: Kra[], memberId: string | undefined, note: string) {
  const { data, error } = await db()
    .from('kra_sets')
    .insert({ tenant_id: tenantId, designation: set.designation, version: set.version + 1, effective_from: nextMonthStart(), status: 'active', note, created_by: memberId ?? null })
    .select('id')
    .single()
  fail(error)
  const id = (data as { id: string }).id
  const rows = kras.map((k, i) => ({
    kra_set_id: id,
    tenant_id: tenantId,
    code: k.code,
    name: k.name,
    weight: k.weight,
    section: k.section,
    daily_task: k.daily_task,
    weekly_task: k.weekly_task,
    monthly_target: k.monthly_target,
    rated_by: k.rated_by,
    sort_order: i,
    for_lead: !!k.for_lead,
  }))
  const { error: e2 } = await db().from('kras').insert(rows)
  fail(e2)
}

// ---------- tasks ----------
export async function loadTasks(tenantId: string, from: string) {
  const { data, error } = await db()
    .from('work_tasks')
    .select('id, title, kind, kra_id, frequency, team_id, assigned_to, assigned_by, due_on, priority, status, proof_type, proof_value, proof_note, proof_file, proof_file_name, submitted_at, reviewed_by, review_note, created_at')
    .eq('tenant_id', tenantId)
    .gte('due_on', from)
    .order('due_on', { ascending: false })
    .order('created_at', { ascending: false })
  fail(error)
  return (data ?? []) as WorkTask[]
}

/** past its due date and not done (New or In process) */
export const isOverdue = (t: Pick<WorkTask, 'status' | 'due_on'>) => (t.status === 'open' || t.status === 'in_progress' || t.status === 'sent_back') && t.due_on < today()

/** proof files: private bucket, path <tenant>/<task>/<time>-<name> */
export async function uploadProof(tenantId: string, taskId: string, file: File) {
  if (file.size > 25 * 1024 * 1024) throw new Error('The file is over 25 MB. Share a Drive link instead.')
  const path = `${tenantId}/${taskId}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_')}`
  const { error } = await db().storage.from('task-proof').upload(path, file, { contentType: file.type || undefined, upsert: false })
  fail(error)
  return path
}
export async function proofUrl(path: string) {
  const { data, error } = await db().storage.from('task-proof').createSignedUrl(path, 3600)
  fail(error)
  return data?.signedUrl ?? ''
}

const isMonday = (d: string) => new Date(`${d}T00:00:00`).getDay() === 1
const isFirst = (d: string) => d.endsWith('-01')

/**
 * KRA tasks repeat on their own: for each member with a designation, today's daily tasks (and weekly on Monday,
 * monthly on the 1st) are created once. Safe to call again — existing ones are skipped.
 */
export async function ensureKraTasks(
  tenantId: string,
  members: { id: string; designation: string | null; is_team_lead?: boolean }[],
  krasOf: (memberId: string) => Kra[],
  teamOf: (memberId: string) => string | null,
  existing: WorkTask[],
) {
  const d = today()
  const have = new Set(existing.filter((t) => t.kind === 'kra' && t.due_on === d).map((t) => `${t.assigned_to}|${t.kra_id}|${t.frequency}`))
  const rows: Record<string, unknown>[] = []
  for (const m of members) {
    for (const k of krasOf(m.id)) {
      const want: [WorkTask['frequency'], string | null][] = [['daily', k.daily_task]]
      if (isMonday(d)) want.push(['weekly', k.weekly_task])
      if (isFirst(d)) want.push(['monthly', k.monthly_target])
      for (const [freq, title] of want) {
        if (!title || title === '—' || have.has(`${m.id}|${k.id}|${freq}`)) continue
        rows.push({ tenant_id: tenantId, title, kind: 'kra', kra_id: k.id, frequency: freq, team_id: teamOf(m.id), assigned_to: m.id, due_on: d, priority: 'normal' })
      }
    }
  }
  if (!rows.length) return 0
  const { error } = await db().from('work_tasks').insert(rows)
  fail(error)
  return rows.length
}

// ---------- scorecards ----------
export async function loadScorecards(tenantId: string, month: string) {
  const { data, error } = await db()
    .from('scorecards')
    .select('id, member_id, month, kra_set_id, status, total, note, scorecard_items(kra_id, rating)')
    .eq('tenant_id', tenantId)
    .eq('month', month)
  fail(error)
  return (data ?? []) as Scorecard[]
}

export async function saveScorecard(
  tenantId: string,
  card: { id?: string; member_id: string; month: string; kra_set_id: string },
  ratings: Record<string, number | null>,
  weights: Record<string, number>,
  status: ScoreStatus,
  by: string | undefined,
  note?: string,
) {
  const total = Math.round(Object.entries(ratings).reduce((t, [k, r]) => t + points(r, weights[k] ?? 0), 0) * 10) / 10
  const stamp = new Date().toISOString()
  const values: Record<string, unknown> = { tenant_id: tenantId, member_id: card.member_id, month: card.month, kra_set_id: card.kra_set_id, status, total, note: note ?? null }
  if (status === 'submitted') Object.assign(values, { submitted_by: by ?? null, submitted_at: stamp })
  if (status === 'approved' || status === 'published') Object.assign(values, { approved_by: by ?? null })
  if (status === 'published') Object.assign(values, { published_at: stamp })
  const { data, error } = card.id
    ? await db().from('scorecards').update(values).eq('id', card.id).select('id').single()
    : await db().from('scorecards').insert(values).select('id').single()
  fail(error)
  const id = (data as { id: string }).id
  const rows = Object.entries(ratings)
    .filter(([, r]) => r != null)
    .map(([kra_id, rating]) => ({ scorecard_id: id, kra_id, tenant_id: tenantId, rating, rated_by: by ?? null }))
  if (rows.length) {
    const { error: e2 } = await db().from('scorecard_items').upsert(rows, { onConflict: 'scorecard_id,kra_id' })
    fail(e2)
  }
  return total
}

// ---------- requests ----------
export async function loadRequests(tenantId: string) {
  const { data, error } = await db()
    .from('approval_requests')
    .select('id, kind, details, amount, proof_url, requested_by, team_id, status, decided_by, decided_note, decided_at, created_at')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
  fail(error)
  return (data ?? []) as ApprovalRequest[]
}
