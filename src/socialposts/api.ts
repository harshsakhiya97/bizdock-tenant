import { db } from '@/lib/supabase'

/** Social media Post Calendar: the social media team's plan of posts per account and platform, and what became of each. */

export type PostStatus = 'scheduled' | 'published' | 'missed' | 'content_na'
export type SmPost = {
  id: string
  tenant_id: string
  channel: string
  platform: string
  content_type: string
  title: string | null
  post_on: string
  post_time: string | null
  status: PostStatus
  remark: string | null
  source: string | null
  created_by: string | null
  updated_by: string | null
  updated_at: string
}

/** the accounts (pages) the team posts for; any other name can be typed in */
export const CHANNELS = ['Dr AK', 'RBC', 'Dr Aadhyaa', 'AKP', 'Sampann Sadhana', 'Amiett Kumar Live', 'Seva']
export const PLATFORMS = ['YouTube', 'Instagram', 'Facebook', 'LinkedIn', 'X', 'Threads', 'WhatsApp', 'Telegram', 'Instagram Community', 'YouTube Community']
export const TYPES = ['Reel / Short', 'Story', 'Static Post', 'Carousel', 'Long Video', 'Full Podcast']

export const STATUS: Record<PostStatus, { label: string; badge: string; color: string }> = {
  scheduled: { label: 'Scheduled', badge: 'badge-info', color: '#2563eb' },
  published: { label: 'Published', badge: 'badge-success', color: '#16a34a' },
  missed: { label: 'Missed', badge: 'badge-danger', color: '#dc2626' },
  content_na: { label: 'Content NA', badge: 'badge-muted', color: '#64748b' },
}

const pad = (n: number) => String(n).padStart(2, '0')
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const todayIso = () => isoDay(new Date())
const d0 = (s: string) => new Date(`${s}T00:00:00`)
export const addDays = (s: string, n: number) => {
  const d = d0(s)
  d.setDate(d.getDate() + n)
  return isoDay(d)
}
export const monthOf = (s: string) => {
  const d = d0(s)
  return { from: isoDay(new Date(d.getFullYear(), d.getMonth(), 1)), to: isoDay(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }
}
export const fmtDay = (s: string) => d0(s).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
/** 18:00 → 6:00 pm */
export const fmtTime = (t: string | null) => {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`
}

/** what to show: a post still Scheduled after its time (or after its day, with no time) is Missed */
export function shownStatus(p: SmPost, now = new Date()): PostStatus {
  if (p.status !== 'scheduled') return p.status
  const today = isoDay(now)
  if (p.post_on < today) return 'missed'
  if (p.post_on === today && p.post_time && p.post_time.slice(0, 5) < `${pad(now.getHours())}:${pad(now.getMinutes())}`) return 'missed'
  return 'scheduled'
}

export async function loadPosts(tenantId: string, from: string, to: string) {
  const out: SmPost[] = []
  // a month can hold over a thousand posts: read in pages
  for (let page = 0; ; page++) {
    const { data, error } = await db()
      .from('sm_posts')
      .select('id, tenant_id, channel, platform, content_type, title, post_on, post_time, status, remark, source, created_by, updated_by, updated_at')
      .eq('tenant_id', tenantId)
      .gte('post_on', from)
      .lte('post_on', to)
      .order('post_on')
      .order('post_time', { nullsFirst: false })
      .range(page * 1000, page * 1000 + 999)
    if (error) throw new Error(error.message)
    out.push(...((data ?? []) as SmPost[]))
    if (!data || data.length < 1000) break
  }
  return out
}
