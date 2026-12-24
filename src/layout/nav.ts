import { Mail, HardDrive, Banknote, Briefcase, CalendarOff, ClipboardList, IdCard, PartyPopper, Settings2, CalendarX2, LineChart, Sparkle, Sprout, BookOpen, Library, Package, ShoppingBag, Link2, Presentation, Crown, Award, ClipboardCheck, FileCheck2, Gauge, Target, BarChart3, BadgeIndianRupee, Zap, Blocks, GraduationCap, TrendingUp, Wallet, Building2, CalendarCheck, CalendarClock, Clock3, Contact, CreditCard, Database, FileText, Handshake, LayoutGrid, Megaphone, MessageCircle, MessageSquareText, MessagesSquare, Network, PackageCheck, Phone, PhoneCall, PhoneOutgoing, Plug, ScrollText, ShieldCheck, Sparkles, Sun, User, Users, Users2, Workflow, Repeat, Video, Camera, ThumbsUp, AtSign, Hash, Send, Clapperboard, Film, ListTodo, SlidersHorizontal, type LucideIcon } from 'lucide-react'
import { type SubBusinessType } from '@/auth/auth-context'
import { ADVANCE_COURSES, PRIME_COURSES } from '@/mgmt/courseMenuList'

/** `module` (+ `action`, default view): only shown to people with that permission */
export type NavItem = {
  to: string
  label: string
  icon: LucideIcon
  module?: string
  action?: string
  /** shown when the person's visibility in this area isn't "none" */
  area?: string
  /** shown with either permission */
  or?: { module: string; action: string }
  /** shown only when this type of (sub-)business is picked in the top bar */
  onlyType?: SubBusinessType | SubBusinessType[]
  /** hidden when this type of (sub-)business is picked in the top bar */
  hideType?: SubBusinessType | SubBusinessType[]
  /** shown only in workspaces that list this page in tenants.extra_pages */
  optIn?: boolean
  /** only the Owner, Admin / HR and our support team */
  staffOnly?: boolean
  /** only support, or a person / role with this module's View ticked (the Owner too needs the tick) */
  supportFirst?: boolean
  /** only the Owner and our support team (HR & Payroll, as in Pride) */
  ownerOnly?: boolean
  /** Video Editing: 'team' = its members and editors (or Access Control's tick), 'lead' = its leads, the Owner and Admin / HR */
  ve?: 'team' | 'lead'
  /** an accordion: these open under it (it shows when one of them does) */
  children?: NavItem[]
}

// Same groups and names as Happy OS; pages appear here as they are built.
export const navSections: { title: string; /** no heading shown in the side menu */ hideTitle?: boolean; items: NavItem[] }[] = [
  {
    title: 'Workspace',
    hideTitle: true,
    items: [
      { to: '/my-day', label: 'My Day', icon: Sun },
      { to: '/dashboard', label: 'Dashboards', icon: LayoutGrid, area: 'dashboards' },
      { to: '/leads', label: 'Leads', icon: Users, area: 'leads' },
      { to: '/customers', label: 'Customers', icon: Contact, area: 'leads' },
      { to: '/follow-ups', label: 'Follow-ups', icon: CalendarClock, area: 'leads' },
      { to: '/meetings', label: 'My Calendar', icon: Handshake, module: 'calendar' },
      // Utility: only our support team, unless ticked in Access Control (not even the Owner by default)
      { to: '/drive', label: 'Drive', icon: HardDrive, module: 'drive', supportFirst: true },
      { to: '/email', label: 'Email', icon: Mail, module: 'email', supportFirst: true },
      { to: '/bookings', label: 'Studio Schedule', icon: CalendarCheck, module: 'bookings' },
      // Orders: hidden for now (the page stays at /orders)
      { to: '/booking-list', label: 'Bookings', icon: PackageCheck, module: 'booking_list' },
      { to: '/enrolled-courses', label: 'Enrolled Courses', icon: GraduationCap, area: 'leads', onlyType: 'WEBINAR', optIn: true },
      { to: '/upsell', label: 'Upsell', icon: TrendingUp, area: 'leads', onlyType: 'WEBINAR', optIn: true },
      {
        to: '/billing',
        label: 'Payments',
        icon: CreditCard,
        children: [
          { to: '/invoices', label: 'Invoices', icon: FileText, module: 'bookings' },
          { to: '/invoice-payments', label: 'Payments', icon: BadgeIndianRupee, module: 'bookings' },
          { to: '/payments/logs', label: 'Razorpay', icon: ScrollText, module: 'payments' },
        ],
      },
      {
        to: '/reports',
        label: 'Reports',
        icon: BarChart3,
        children: [
          { to: '/reports/team', label: 'Team Report', icon: Users2, module: 'team_report' },
          { to: '/reports/funnel', label: 'Funnel Report', icon: Workflow, module: 'funnel_report' },
        ],
      },
      { to: '/expenses', label: 'Expenses', icon: Wallet, module: 'expenses', optIn: true },
      { to: '/gst-reconciliation', label: 'GST Reconciliation', icon: FileCheck2, module: 'gst_reconciliation', optIn: true },
      {
        to: '/automation',
        label: 'Automation',
        icon: Zap,
        children: [
          { to: '/funnels', label: 'Funnels', icon: Workflow, module: 'funnels' },
          { to: '/workflows', label: 'Workflows', icon: Network, module: 'workflows' },
        ],
      },
      {
        to: '/whatsapp',
        label: 'WhatsApp',
        icon: MessageCircle,
        children: [
          { to: '/whatsapp/chats', label: 'Individual chat', icon: MessagesSquare, area: 'whatsapp' },
          { to: '/whatsapp/campaigns', label: 'Campaign', icon: Megaphone, module: 'whatsapp', action: 'campaign' },
          { to: '/whatsapp/logs', label: 'History logs', icon: ScrollText, area: 'whatsapp' },
          { to: '/whatsapp/templates', label: 'Templates', icon: MessageSquareText, module: 'whatsapp', action: 'templates', or: { module: 'whatsapp', action: 'campaign' } },
        ],
      },
      {
        to: '/ai-calling',
        label: 'AI Calling',
        icon: PhoneOutgoing,
        children: [
          { to: '/ai-calling/call', label: 'Individual call', icon: PhoneOutgoing, module: 'ai_calling' },
          { to: '/ai-calling/logs', label: 'Call history', icon: ScrollText, area: 'ai_calls' },
          { to: '/ai-calling/templates', label: 'Templates', icon: MessageSquareText, module: 'ai_calling' },
        ],
      },
      {
        to: '/callyzer',
        label: 'Callyzer',
        icon: Phone,
        children: [
          { to: '/callyzer/logs', label: 'History logs', icon: PhoneCall, module: 'call_logs', or: { module: 'settings', action: 'edit' } },
          { to: '/callyzer/team', label: 'Team numbers', icon: Users2, module: 'call_logs', or: { module: 'settings', action: 'edit' } },
          { to: '/callyzer/report', label: 'Report', icon: BarChart3, module: 'call_logs', or: { module: 'settings', action: 'edit' } },
        ],
      },
    ],
  },
  {
    title: 'Team',
    items: [
      { to: '/team-dashboard', label: 'Team Dashboard', icon: Gauge, optIn: true },
      { to: '/performance', label: 'Performance', icon: TrendingUp, optIn: true },
      { to: '/tm-payments', label: 'Invoices & Payments', icon: BadgeIndianRupee, optIn: true },
      {
        // TagMango: Services (what's bought) and Courses (the recordings they open)
        to: '/course-catalog',
        label: 'Courses',
        icon: Library,
        children: [
          { to: '/services', label: 'Services', icon: Package, optIn: true },
          { to: '/courses', label: 'Courses', icon: BookOpen, optIn: true },
        ],
      },
      { to: '/inner-circle', label: 'Inner Circle', icon: Crown, area: 'leads', optIn: true },
      { to: '/course-reports', label: 'Course reports', icon: BarChart3, area: 'leads', optIn: true },
      // Management reports (Amiett, CEO view): the Reports group
      {
        // a dropdown in the menu, like Courses
        to: '/mgmt',
        label: 'Reports',
        icon: BarChart3,
        children: [
          { to: '/mgmt/sampann-sadhana', label: 'Sampann Sadhana', icon: Sprout, module: 'mgmt_reports', optIn: true },
          { to: '/mgmt/method', label: 'Method', icon: Target, module: 'mgmt_reports', optIn: true },
          { to: '/mgmt/academy', label: 'Academy', icon: GraduationCap, module: 'mgmt_reports', optIn: true },
          { to: '/mgmt/inner-circle', label: 'Inner Circle', icon: Crown, module: 'mgmt_reports', optIn: true },
          { to: '/mgmt/advanced-courses', label: 'Advanced courses', icon: Award, module: 'mgmt_reports', optIn: true },
          { to: '/mgmt/other-courses', label: 'Other courses', icon: Library, module: 'mgmt_reports', optIn: true },
          // a dropdown inside Reports: one report per course
          {
            to: '/mgmt/advance',
            label: 'Advance Courses',
            icon: Award,
            module: 'mgmt_reports',
            optIn: true,
            children: ADVANCE_COURSES.map((c) => ({ to: `/mgmt/advance/${c.slug}`, label: c.label, icon: BookOpen, module: 'mgmt_reports' })),
          },
          {
            to: '/mgmt/prime',
            label: 'Prime Courses',
            icon: Crown,
            module: 'mgmt_reports',
            optIn: true,
            children: PRIME_COURSES.map((c) => ({ to: `/mgmt/prime/${c.slug}`, label: c.label, icon: BookOpen, module: 'mgmt_reports' })),
          },
          { to: '/mgmt/expired', label: 'Expired & Renewals', icon: CalendarX2, module: 'mgmt_reports', optIn: true },
          { to: '/mgmt/growth', label: 'New vs Repeat', icon: LineChart, module: 'mgmt_reports', optIn: true },
          { to: '/mgmt/leads', label: 'Leads → Customers', icon: Contact, module: 'mgmt_reports', optIn: true },
        ],
      },
      // Social Media Tracker (Amiett): one page; its platforms are tabs at the top (each its own tick in Access Control)
      { to: '/social', label: 'Social Media Tracker', icon: ThumbsUp, module: 'social_media', action: 'view', optIn: true },
      // Post Calendar (Amiett): the social media team's plan of posts per account, with Missed shown
      { to: '/social-posts', label: 'Post Calendar', icon: CalendarCheck, module: 'social_posts', action: 'view', optIn: true },
      { to: '/subscriptions', label: 'Subscriptions', icon: Repeat, area: 'leads', optIn: true },
      { to: '/access-review', label: 'Rectify Data', icon: ShieldCheck, optIn: true, staffOnly: true },
      { to: '/webinars', label: 'Webinars', icon: Presentation, module: 'calendar', optIn: true },
      { to: '/consultations', label: '1-1 Consultations', icon: Handshake, module: 'calendar', optIn: true },
      { to: '/tm-payment-rows', label: 'Payments', icon: Wallet, optIn: true },
      { to: '/all-purchases', label: 'Purchases', icon: ShoppingBag, optIn: true },
      { to: '/affiliate-links', label: 'Affiliate links', icon: Link2, module: 'affiliates', optIn: true },
      { to: '/teams-roles', label: 'Teams & Roles', icon: Users2, optIn: true },
      { to: '/tasks', label: 'Tasks', icon: ClipboardCheck, optIn: true },
      { to: '/requests', label: 'Requests', icon: FileCheck2, optIn: true },
      { to: '/scorecards', label: 'Scorecards', icon: Award, optIn: true },
      { to: '/kra-setup', label: 'Roles & KRAs', icon: Target, optIn: true },
      { to: '/teams', label: 'Teams', icon: Users2, optIn: true },
      { to: '/team-members', label: 'Team Members', icon: Contact, optIn: true },
      // Video Editing (Amiett): editors see their own work, leads the whole team
      { to: '/video-editing', label: 'Dashboard', icon: Clapperboard, optIn: true, ve: 'team' },
      { to: '/video-editing/videos', label: 'Videos', icon: Film, optIn: true, ve: 'team' },
      { to: '/video-editing/pending', label: 'Pending work', icon: ListTodo, optIn: true, ve: 'team' },
      { to: '/video-editing/management', label: 'Performance', icon: Gauge, optIn: true, ve: 'lead' },
      { to: '/video-editing/settings', label: 'Settings', icon: SlidersHorizontal, optIn: true, ve: 'lead' },
    ],
  },
  {
    title: 'Company',
    hideTitle: true,
    items: [
      { to: '/attendance', label: 'Attendance', icon: Clock3, area: 'attendance' },
      {
        // HR & Payroll (as in Pride): each page by the team's access (Owner, Administration / HR and support to start)
        to: '/hr',
        label: 'HR & Payroll',
        icon: Briefcase,
        children: [
          { to: '/hr/holidays', label: 'Holidays', icon: PartyPopper, module: 'hr', action: 'holidays_view' },
          { to: '/hr/leaves', label: 'Leave requests', icon: CalendarOff, module: 'hr', action: 'leaves_view' },
          { to: '/hr/summary', label: 'Monthly summary', icon: ClipboardList, module: 'hr', action: 'summary' },
          { to: '/hr/attendance-report', label: 'Attendance report', icon: ClipboardCheck, module: 'hr', action: 'attendance_report' },
          { to: '/hr/salary', label: 'Salary', icon: Banknote, module: 'hr', action: 'salary' },
          { to: '/hr/staff', label: 'Staff details', icon: IdCard, module: 'hr', action: 'staff' },
          { to: '/hr/settings', label: 'HR settings', icon: Settings2, module: 'hr', action: 'settings' },
        ],
      },
    ],
  },
  {
    title: 'Admin',
    items: [
      { to: '/businesses', label: 'Businesses', icon: Building2, module: 'businesses' },
      { to: '/masters', label: 'Masters', icon: Database, module: 'masters', action: 'edit' },
      { to: '/widgets', label: 'Widgets', icon: Blocks, module: 'widgets' },
      {
        to: '/access-control',
        label: 'Access Control',
        icon: ShieldCheck,
        module: 'team',
        or: { module: 'access', action: 'edit' },
      },
      { to: '/integrations', label: 'System Connections', icon: Plug, module: 'settings', action: 'edit' },
    ],
  },
]

/** a menu page's group (its accordion in the menu), e.g. '/services' → '/course-catalog' */
export const groupOf = (to: string) => navSections.flatMap((s) => s.items).find((i) => i.children?.some((c) => c.to === to))?.to ?? null

/** A workspace look with its own menu: the sections and the pages in them, by path (from navSections; a group keeps its sub-pages).
 *  Pages not listed don't show in that look's menu. */
export type LayoutItem = string | { to: string; label?: string; icon?: LucideIcon }
export const menuLayouts: Record<string, { title: string; items: LayoutItem[] }[]> = {
  manifest: [
    { title: 'Overview', items: ['/dashboard', '/my-day', { to: '/meetings', label: 'Calendar' }, '/mgmt', '/social', '/social-posts'] },
    { title: 'Students', items: ['/leads', '/customers', '/inner-circle', '/subscriptions', '/access-review', '/course-reports', '/webinars', '/consultations', '/follow-ups'] },
    { title: 'Billing', items: [{ to: '/tm-payments', label: 'Invoices', icon: FileText }, '/tm-payment-rows', '/all-purchases', '/affiliate-links', { to: '/payments/logs', label: 'Razorpay' }, { to: '/expenses', label: 'Expense Tracker' }, '/gst-reconciliation'] },
    { title: 'Utility', items: ['/drive', '/email'] },
    { title: 'Team', items: [{ to: '/performance', label: 'Performance' }, '/team-members', '/tasks', '/requests', '/attendance', '/hr'] },
    { title: 'Video Editing', items: ['/video-editing', '/video-editing/videos', '/video-editing/pending', '/video-editing/management', '/video-editing/settings'] },
    // Automation as in Pride: Funnels and Workflows under it
    { title: 'Growth', items: ['/automation', '/whatsapp', '/ai-calling', '/course-catalog'] },
    // Teams & Roles and Access Control are inside Team Members (Teams button, role settings → Access)
    { title: 'Settings', items: ['/masters', '/integrations'] },
  ],
  // All businesses (Manifest Anything + Personal Branding): Manifest Anything's menu, and Personal Branding's podcasts
  'manifest:all': [
    { title: 'Overview', items: ['/dashboard', '/my-day', { to: '/meetings', label: 'Calendar' }, '/mgmt', '/social', '/social-posts'] },
    { title: 'Students', items: ['/leads', '/customers', '/inner-circle', '/subscriptions', '/access-review', '/course-reports', '/webinars', '/consultations', '/follow-ups'] },
    { title: 'Billing', items: [{ to: '/tm-payments', label: 'Invoices', icon: FileText }, '/tm-payment-rows', '/all-purchases', '/affiliate-links', { to: '/payments/logs', label: 'Razorpay' }, { to: '/expenses', label: 'Expense Tracker' }, '/gst-reconciliation'] },
    { title: 'Utility', items: ['/drive', '/email'] },
    { title: 'Personal Branding', items: [{ to: '/booking-list', label: 'Podcasts' }, { to: '/invoices', label: 'Podcast invoices' }, { to: '/invoice-payments', label: 'Podcast payments' }] },
    { title: 'Team', items: [{ to: '/performance', label: 'Performance' }, '/team-members', '/tasks', '/requests', '/attendance', '/hr'] },
    { title: 'Video Editing', items: ['/video-editing', '/video-editing/videos', '/video-editing/pending', '/video-editing/management', '/video-editing/settings'] },
    { title: 'Growth', items: ['/automation', '/whatsapp', '/ai-calling', '/course-catalog'] },
    { title: 'Settings', items: ['/masters', '/integrations'] },
  ],
  // Personal Branding (Paid Podcast business): Pride's Paid Podcast pages, without the Studio Schedule
  'manifest:PAID-PODCAST': [
    { title: 'Overview', items: ['/dashboard', '/my-day', { to: '/meetings', label: 'Calendar' }] },
    { title: 'Leads', items: ['/leads', '/customers', '/follow-ups'] },
    { title: 'Billing', items: [{ to: '/booking-list', label: 'Podcasts' }, '/invoices', '/invoice-payments', { to: '/expenses', label: 'Expense Tracker' }, '/gst-reconciliation'] },
    { title: 'Utility', items: ['/drive', '/email'] },
    { title: 'Team', items: [{ to: '/performance', label: 'Performance' }, '/team-members', '/tasks', '/requests', '/attendance', '/hr'] },
    { title: 'Growth', items: ['/automation', '/whatsapp', '/ai-calling'] },
    { title: 'Settings', items: ['/masters', '/integrations'] },
  ],
}

/** The menu for a workspace: its look's own layout when it has one, else the standard sections.
 *  A layout can lift a sub-page to the top level and rename it. */
export function menuFor(look?: string | null, type?: string | null) {
  // a look can have its own menu for one type of business ('<look>:<type>')
  const layout = look ? (menuLayouts[`${look}:${type}`] ?? menuLayouts[look]) : undefined
  if (!layout) return navSections
  const top = navSections.flatMap((s) => s.items)
  const all = [...top, ...top.flatMap((i) => i.children ?? [])]
  return layout.map((s) => ({
    title: s.title,
    hideTitle: false,
    items: s.items
      .map((x) => {
        const o = typeof x === 'string' ? { to: x } : x
        const it = all.find((i) => i.to === o.to)
        return it ? { ...it, label: o.label ?? it.label, icon: o.icon ?? it.icon } : undefined
      })
      .filter((i): i is NavItem => Boolean(i)),
  }))
}

/** Top bar title + breadcrumb for each page. */
export const pageMeta: Record<string, { title: string; crumb: string; icon: LucideIcon }> = {
  '/my-day': { title: 'My Day', crumb: 'Today', icon: Sun },
  '/team-dashboard': { title: 'Team Dashboard', crumb: 'Tasks, KPI scores & escalations', icon: Gauge },
  '/tasks': { title: 'Tasks', crumb: 'KRA & add-on tasks', icon: ClipboardCheck },
  '/video-editing': { title: 'Video Editing', crumb: 'Points & targets', icon: Clapperboard },
  '/video-editing/videos': { title: 'Video Editing', crumb: 'Videos', icon: Film },
  '/video-editing/pending': { title: 'Video Editing', crumb: 'Pending work & workload', icon: ListTodo },
  '/video-editing/management': { title: 'Video Editing', crumb: 'Performance overview', icon: Gauge },
  '/video-editing/settings': { title: 'Video Editing', crumb: 'Point tables & targets', icon: SlidersHorizontal },
  '/requests': { title: 'Requests', crumb: 'Purchases, refunds & approvals', icon: FileCheck2 },
  '/scorecards': { title: 'Scorecards', crumb: 'Monthly KPI scores', icon: Award },
  '/kra-setup': { title: 'Roles & KRAs', crumb: 'Roles, KRAs, weights & versions', icon: Target },
  '/performance': { title: 'Performance', crumb: 'My work, my team and scorecards', icon: TrendingUp },
  '/webinars': { title: 'Webinars', crumb: 'Webinars & their dates', icon: Presentation },
  '/consultations': { title: '1-1 Consultations', crumb: 'Meetings with leads', icon: Handshake },
  '/tm-payment-rows': { title: 'Payments', crumb: 'Payments received', icon: Wallet },
  '/all-purchases': { title: 'Purchases', crumb: 'Paid, given free and added in the CRM', icon: ShoppingBag },
  '/affiliate-links': { title: 'Affiliate links', crumb: 'Links for a course, and the purchases they brought', icon: Link2 },
  '/teams-roles': { title: 'Teams & Roles', crumb: 'Teams, roles & KRAs', icon: Users2 },
  '/services': { title: 'Courses', crumb: 'Services: what students buy on TagMango', icon: Package },
  '/courses': { title: 'Courses', crumb: 'Courses and the services that open them', icon: BookOpen },
  '/inner-circle': { title: 'Inner Circle', crumb: 'Inner Circle members', icon: Crown },
  '/access-review': { title: 'Rectify Data', crumb: 'TagMango manual accesses: subscription, free or course', icon: ShieldCheck },
  '/subscriptions': { title: 'Subscriptions', crumb: '6-month and 1-year plans', icon: Repeat },
  '/course-reports': { title: 'Course reports', crumb: 'Every course and batch', icon: BarChart3 },
  '/mgmt/sampann-sadhana': { title: 'Reports', crumb: 'Sampann Sadhana', icon: Sprout },
  '/mgmt/method': { title: 'Reports', crumb: 'Manifest Anything Method', icon: Target },
  '/mgmt/academy': { title: 'Reports', crumb: 'Academy (Manifest Anything Academy)', icon: GraduationCap },
  '/mgmt/inner-circle': { title: 'Reports', crumb: 'Inner Circle', icon: Crown },
  '/mgmt/expired': { title: 'Reports', crumb: 'Expired & Renewals', icon: CalendarX2 },
  '/mgmt/magic-of-gratitude': { title: 'Reports', crumb: 'Magic of Gratitude', icon: Sun },
  '/mgmt/dark-meditation': { title: 'Reports', crumb: 'Dark Meditation', icon: Sparkles },
  '/mgmt/aadhyaa-shakti': { title: 'Reports', crumb: 'Aadhyaa Shakti', icon: Sprout },
  '/mgmt/advanced-courses': { title: 'Reports', crumb: 'Advanced courses', icon: Award },
  '/mgmt/leads': { title: 'Reports', crumb: 'Leads → Customers', icon: Contact },
  '/mgmt/other-courses': { title: 'Reports', crumb: 'Other courses', icon: Library },
  '/mgmt/course': { title: 'Reports', crumb: 'Course report', icon: Library },
  '/social': { title: 'Social Media Tracker', crumb: 'Every account together', icon: ThumbsUp },
  '/social-posts': { title: 'Post Calendar', crumb: 'Posts planned per account', icon: CalendarCheck },
  '/social/youtube': { title: 'Social Media Tracker', crumb: 'YouTube', icon: Video },
  '/social/instagram': { title: 'Social Media Tracker', crumb: 'Instagram', icon: Camera },
  '/social/facebook': { title: 'Social Media Tracker', crumb: 'Facebook', icon: ThumbsUp },
  '/social/threads': { title: 'Social Media Tracker', crumb: 'Threads', icon: AtSign },
  '/social/linkedin': { title: 'Social Media Tracker', crumb: 'LinkedIn', icon: Briefcase },
  '/social/x': { title: 'Social Media Tracker', crumb: 'Twitter (X)', icon: Hash },
  '/social/telegram': { title: 'Social Media Tracker', crumb: 'Telegram', icon: Send },
  '/social/whatsapp': { title: 'Social Media Tracker', crumb: 'WhatsApp Channel', icon: MessageCircle },
  '/mgmt/vision-board-2027': { title: 'Reports', crumb: 'Vision Board (2026 vs 2027)', icon: Sparkle },
  '/mgmt/growth': { title: 'Reports', crumb: 'New vs Repeat', icon: LineChart },
  ...Object.fromEntries(ADVANCE_COURSES.map((c) => [`/mgmt/advance/${c.slug}`, { title: 'Reports', crumb: `Advance Courses · ${c.label}`, icon: Award }])),
  ...Object.fromEntries(PRIME_COURSES.map((c) => [`/mgmt/prime/${c.slug}`, { title: 'Reports', crumb: `Prime Courses · ${c.label}`, icon: Crown }])),
  '/tm-payments': { title: 'Invoices', crumb: 'Course purchases, TagMango & CRM', icon: FileText },
  '/team-members': { title: 'Team Members', crumb: 'People, roles & reporting', icon: Contact },
  '/teams': { title: 'Teams', crumb: 'Departments & leads', icon: Users2 },
  '/dashboard': { title: 'Dashboards', crumb: 'Overview', icon: LayoutGrid },
  '/follow-ups': { title: 'Follow-ups', crumb: 'Calls & reminders', icon: CalendarClock },
  '/bookings': { title: 'Studio Schedule', crumb: 'Slots & bookings', icon: CalendarCheck },
  '/meetings': { title: 'My Calendar', crumb: 'Meetings & webinars', icon: Handshake },
  '/drive': { title: 'Drive', crumb: 'Google Drive', icon: HardDrive },
  '/email': { title: 'Email', crumb: 'Inbox, replies and new emails', icon: Mail },
  '/attendance': { title: 'Attendance', crumb: 'Login & discipline', icon: Clock3 },
  '/hr/staff': { title: 'HR & Payroll', crumb: 'Staff details', icon: IdCard },
  '/hr/holidays': { title: 'HR & Payroll', crumb: 'Holidays', icon: PartyPopper },
  '/hr/leaves': { title: 'HR & Payroll', crumb: 'Leave requests', icon: CalendarOff },
  '/hr/summary': { title: 'HR & Payroll', crumb: 'Monthly summary', icon: ClipboardList },
  '/hr/attendance-report': { title: 'HR & Payroll', crumb: 'Attendance report', icon: ClipboardCheck },
  '/hr/salary': { title: 'HR & Payroll', crumb: 'Salary', icon: Banknote },
  '/hr/settings': { title: 'HR & Payroll', crumb: 'HR settings', icon: Settings2 },
  '/masters': { title: 'Masters', crumb: 'Lists & settings', icon: Database },
  '/widgets': { title: 'Widgets', crumb: 'Overview', icon: Blocks },
  '/leads': { title: 'Leads', crumb: 'Pipeline', icon: Users },
  '/customers': { title: 'Customers', crumb: 'Closed leads & revenue', icon: Contact },
  '/invoices': { title: 'Payments', crumb: 'Invoices', icon: FileText },
  '/orders': { title: 'Orders', crumb: 'Orders, invoices & payments', icon: PackageCheck },
  '/enrolled-courses': { title: 'Enrolled Courses', crumb: 'Course purchases & payments', icon: GraduationCap },
  '/upsell': { title: 'Upsell', crumb: 'Who to sell the next course to', icon: TrendingUp },
  '/reports/team': { title: 'Reports', crumb: 'Team Report', icon: BarChart3 },
  '/reports/funnel': { title: 'Reports', crumb: 'Funnel Report', icon: BarChart3 },
  '/invoice-payments': { title: 'Payments', crumb: 'Payments', icon: BadgeIndianRupee },
  '/expenses': { title: 'Expense Tracker', crumb: 'Spending, P&L & invoices', icon: Wallet },
  '/gst-reconciliation': { title: 'GST Reconciliation', crumb: 'GSTR-2B vs expenses & invoices', icon: FileCheck2 },
  '/booking-list': { title: 'Bookings', crumb: 'Bookings, invoices & payments', icon: PackageCheck },
  '/funnels': { title: 'Funnels', crumb: 'Funnels & stages', icon: Workflow },
  '/workflows': { title: 'Workflows', crumb: 'Automatic messages & calls', icon: Network },
  '/whatsapp/chats': { title: 'WhatsApp', crumb: 'Individual chat', icon: MessagesSquare },
  '/whatsapp/campaigns': { title: 'WhatsApp', crumb: 'Campaigns', icon: Megaphone },
  '/whatsapp/logs': { title: 'WhatsApp', crumb: 'History logs', icon: ScrollText },
  '/whatsapp/templates': { title: 'WhatsApp', crumb: 'Templates', icon: MessageSquareText },
  '/ai-calling/call': { title: 'AI Calling', crumb: 'Individual call', icon: PhoneOutgoing },
  '/ai-calling/logs': { title: 'AI Calling', crumb: 'Call history', icon: ScrollText },
  '/ai-calling/templates': { title: 'AI Calling', crumb: 'Templates', icon: MessageSquareText },
  '/payments/logs': { title: 'Payments', crumb: 'Razorpay', icon: CreditCard },
  '/callyzer/logs': { title: 'Callyzer', crumb: 'History logs', icon: PhoneCall },
  '/callyzer/team': { title: 'Callyzer', crumb: 'Team numbers', icon: Users2 },
  '/callyzer/report': { title: 'Callyzer', crumb: 'Report', icon: BarChart3 },
  '/whatsapp': { title: 'WhatsApp', crumb: 'Chats & campaigns', icon: MessageCircle },
  '/businesses': { title: 'Businesses', crumb: 'Overview', icon: Building2 },
  '/integrations': { title: 'System Connections', crumb: 'Third-party integrations', icon: Plug },
  '/access-control': { title: 'Access Control', crumb: 'Team & roles', icon: ShieldCheck },
  '/profile': { title: 'My Profile', crumb: 'Overview', icon: User },
  '/whats-new': { title: "What's New", crumb: 'Version history', icon: Sparkles },
  '/whats-new/git': { title: "What's New", crumb: 'Git graph', icon: Sparkles },
}

/** Phone tab bar: short names for the main pages. */
export const tabNames: Record<string, string> = {
  '/my-day': 'My Day',
  '/dashboard': 'Dashboards',
  '/follow-ups': 'Follow-ups',
  '/leads': 'Leads',
  '/access-control': 'Team',
  '/profile': 'Profile',
}
