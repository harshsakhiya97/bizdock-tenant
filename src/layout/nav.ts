import { HardDrive, Mail, Award, FileCheck2, Gauge, Target, ClipboardCheck, Crown, Gem, Gift, ShoppingBag, BookOpenText, HandCoins, History, Landmark, Banknote, Briefcase, CalendarOff, ClipboardList, IdCard, PartyPopper, Settings2, BarChart3, BadgeIndianRupee, Zap, Blocks, GraduationCap, TrendingUp, Wallet, Building2, CalendarCheck, CalendarClock, Clock3, Contact, CreditCard, Database, FileText, Handshake, LayoutGrid, Megaphone, MessageCircle, MessageSquareText, MessagesSquare, Network, PackageCheck, Phone, PhoneCall, PhoneOutgoing, Plug, ScrollText, ShieldCheck, Sparkles, Sun, User, Users, Users2, Workflow, type LucideIcon } from 'lucide-react'
import { type SubBusinessType } from '@/auth/auth-context'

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
  /** only Tech Support and the Owner see it */
  ownerOnly?: boolean
  /** only the Owner, Admin / HR and our support team */
  staffOnly?: boolean
  /** only support, or a person / role with this module's View ticked (the Owner too needs the tick) */
  supportFirst?: boolean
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
      // Management reports (CEO view): the Reports dropdown in Overview; pages added one by one
      {
        to: '/mgmt',
        label: 'Reports',
        icon: BarChart3,
        children: [
          { to: '/mgmt/revenue', label: 'Revenue Report', icon: BadgeIndianRupee, module: 'mgmt_reports' },
          { to: '/mgmt/bootcamp', label: 'Coach Bootcamp', icon: GraduationCap, module: 'mgmt_reports' },
          { to: '/mgmt/ashtlaxmi', label: 'AshtLaxmi Challenge', icon: Sparkles, module: 'mgmt_reports' },
          { to: '/mgmt/upgrades', label: 'Upgrades', icon: TrendingUp, module: 'mgmt_reports' },
          { to: '/mgmt/free', label: 'Free → Paid', icon: Gift, module: 'mgmt_reports' },
          { to: '/mgmt/vip', label: 'Happy Parenting VIP', icon: Crown, module: 'mgmt_reports' },
          { to: '/mgmt/diamond', label: 'Diamond Membership', icon: Gem, module: 'mgmt_reports' },
          { to: '/mgmt/value', label: 'Customer value', icon: Wallet, module: 'mgmt_reports' },
          { to: '/mgmt/course', label: 'Course by course', icon: BookOpenText, module: 'mgmt_reports' },
          { to: '/mgmt/expired', label: 'Expired & Renewals', icon: CalendarOff, module: 'mgmt_reports' },
          { to: '/mgmt/growth', label: 'New vs Repeat', icon: Users2, module: 'mgmt_reports' },
          { to: '/mgmt/leads', label: 'Leads → Customers', icon: Contact, module: 'mgmt_reports' },
        ],
      },
      { to: '/leads', label: 'Leads', icon: Users, area: 'leads' },
      { to: '/customers', label: 'Customers', icon: Contact, area: 'leads' },
      { to: '/follow-ups', label: 'Follow-ups', icon: CalendarClock, area: 'leads' },
      { to: '/meetings', label: 'My Calendar', icon: Handshake, module: 'calendar' },
      // Utility: only our support team, unless ticked in Access Control (not even the Owner by default), as in Amiett
      { to: '/drive', label: 'Drive', icon: HardDrive, module: 'drive', supportFirst: true },
      { to: '/email', label: 'Email', icon: Mail, module: 'email', supportFirst: true },
      { to: '/bookings', label: 'Studio Schedule', icon: CalendarCheck, module: 'bookings', onlyType: ['STUDIO-RENTAL', 'PAID-PODCAST'] },
      // Orders: hidden for now (the page stays at /orders)
      { to: '/booking-list', label: 'Bookings', icon: PackageCheck, module: 'booking_list', onlyType: ['STUDIO-RENTAL', 'PAID-PODCAST'] },
      { to: '/enrolled-courses', label: 'Enrolled Courses', icon: GraduationCap, area: 'leads', onlyType: 'WEBINAR', optIn: true },
      { to: '/course-reports', label: 'Course reports', icon: BarChart3, area: 'leads', onlyType: 'WEBINAR', optIn: true },
      { to: '/upsell', label: 'Upsell', icon: TrendingUp, area: 'leads', onlyType: 'WEBINAR', optIn: true },
      {
        to: '/billing',
        label: 'Payments',
        icon: CreditCard,
        children: [
          { to: '/invoices', label: 'Invoices', icon: FileText, module: 'bookings', onlyType: ['STUDIO-RENTAL', 'PAID-PODCAST'] },
          { to: '/invoice-payments', label: 'Payments', icon: BadgeIndianRupee, module: 'bookings', onlyType: ['STUDIO-RENTAL', 'PAID-PODCAST'] },
          // course (Webinar) businesses: course purchases (TagMango and added here)
          { to: '/tm-payments', label: 'Invoices', icon: FileText, area: 'leads', onlyType: 'WEBINAR' },
          { to: '/tm-payment-rows', label: 'Payments', icon: BadgeIndianRupee, area: 'leads', onlyType: 'WEBINAR' },
          { to: '/all-purchases', label: 'Purchases', icon: ShoppingBag, area: 'leads', onlyType: 'WEBINAR' },
          { to: '/payments/logs', label: 'Razorpay', icon: ScrollText, module: 'payments' },
          { to: '/collections', label: 'Collections & EMI', icon: HandCoins, module: 'collections' },
          { to: '/ledger', label: 'Ledger', icon: BookOpenText, module: 'ledger' },
          { to: '/bank-reconciliation', label: 'Bank reconciliation', icon: Landmark, module: 'bank_recon' },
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
          { to: '/ai-calling/templates', label: 'Templates', icon: MessageSquareText, module: 'ai_calling', or: { module: 'ai_calling', action: 'templates' } },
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
    title: 'Company',
    hideTitle: true,
    items: [
      { to: '/attendance', label: 'Attendance', icon: Clock3, area: 'attendance' },
      {
        // HR & Payroll (as in Manifest Anything): each page by the team's access (Owner, Administration / HR and support to start)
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
      // Team (as in Manifest Anything): people, teams, roles & KRAs, tasks, requests, performance
      { to: '/team-dashboard', label: 'Team Dashboard', icon: Gauge, optIn: true },
      { to: '/performance', label: 'Performance', icon: TrendingUp, optIn: true },
      { to: '/teams-roles', label: 'Teams & Roles', icon: Users2, optIn: true },
      { to: '/tasks', label: 'Tasks', icon: ClipboardCheck, optIn: true },
      { to: '/requests', label: 'Requests', icon: FileCheck2, optIn: true },
      { to: '/scorecards', label: 'Scorecards', icon: Award, optIn: true },
      { to: '/kra-setup', label: 'Roles & KRAs', icon: Target, optIn: true },
      { to: '/teams', label: 'Teams', icon: Users2, optIn: true },
      { to: '/team-members', label: 'Team Members', icon: Contact, optIn: true },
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
      { to: '/activity-log', label: 'Activity Log', icon: History, module: 'activity_log' },
    ],
  },
]

/** the menu group a page sits in (its accordion), e.g. '/hr/salary' → '/hr' */
export const groupOf = (to: string) => navSections.flatMap((s) => s.items).find((i) => i.children?.some((c) => c.to === to))?.to ?? null

/** A workspace's own menu: the sections and the pages in them, by path (from navSections; a group keeps its sub-pages).
 *  Pages not listed don't show in that menu. Chosen by tenants.extra_pages 'happy-menu' (Parikshit Sir, like Manifest Anything). */
export type LayoutItem = string | { to: string; label?: string; icon?: LucideIcon }
const HAPPY_TAIL: { title: string; items: LayoutItem[] }[] = [
  { title: 'Reports', items: ['/course-reports', { to: '/reports/team', label: 'Team Report' }, { to: '/reports/funnel', label: 'Funnel Report' }] },
  { title: 'Utility', items: ['/drive', '/email'] },
  { title: 'Team', items: [{ to: '/performance', label: 'Performance' }, '/team-members', '/tasks', '/requests', '/attendance', '/hr'] },
  { title: 'Growth', items: ['/automation', '/whatsapp', '/ai-calling', '/callyzer'] },
  // Teams & Roles and Access Control are inside Team Members (Teams button, a role's settings → Access), as in Manifest Anything
  { title: 'Settings', items: ['/businesses', '/masters', '/integrations', '/widgets', '/activity-log'] },
]
const OVERVIEW = { title: 'Overview', items: ['/dashboard', '/my-day', { to: '/meetings', label: 'Calendar' }, '/mgmt'] as LayoutItem[] }
const COURSE_BILLING = { title: 'Billing', items: ['/tm-payments', '/tm-payment-rows', '/all-purchases', '/collections', '/ledger', '/bank-reconciliation', { to: '/payments/logs', label: 'Razorpay' }] as LayoutItem[] }
export const menuLayouts: Record<string, { title: string; items: LayoutItem[] }[]> = {
  // Parenting Coaching (course business)
  happy: [OVERVIEW, { title: 'Customers', items: ['/leads', '/customers', '/follow-ups'] }, COURSE_BILLING, ...HAPPY_TAIL],
  // All businesses: the course menu, and the Podcast Studio's pages
  'happy:all': [
    OVERVIEW,
    { title: 'Customers', items: ['/leads', '/customers', '/follow-ups'] },
    COURSE_BILLING,
    // the studio's and Personal Branding's pages are the same (bookings = podcasts, invoices, payments): one section for both
    { title: 'Studio & Personal Branding', items: ['/bookings', { to: '/booking-list', label: 'Bookings & podcasts' }, { to: '/invoices', label: 'Studio & podcast invoices' }, { to: '/invoice-payments', label: 'Studio & podcast payments' }] },
    ...HAPPY_TAIL,
  ],
  // Personal Branding (Paid Podcast business): lead → follow-ups → meetings → podcasts (bookings, with the Studio Schedule) → invoices
  'happy:PAID-PODCAST': [
    OVERVIEW,
    { title: 'Leads', items: ['/leads', '/customers', '/follow-ups'] },
    // they can shoot in their own studio: the Studio Schedule too (unlike Amiett's)
    { title: 'Studio', items: ['/bookings', { to: '/booking-list', label: 'Podcasts' }] },
    { title: 'Billing', items: ['/invoices', '/invoice-payments', '/collections', '/ledger', '/bank-reconciliation', { to: '/payments/logs', label: 'Razorpay' }] },
    ...HAPPY_TAIL,
  ],
  // Podcast Studio (Studio Rental): Pride's studio pages
  'happy:STUDIO-RENTAL': [
    OVERVIEW,
    { title: 'Leads', items: ['/leads', '/customers', '/follow-ups'] },
    { title: 'Studio', items: ['/bookings', '/booking-list'] },
    { title: 'Billing', items: ['/invoices', '/invoice-payments', '/collections', '/ledger', '/bank-reconciliation', { to: '/payments/logs', label: 'Razorpay' }] },
    ...HAPPY_TAIL,
  ],
}

/** The menu for a workspace: its own layout when it has one, else the standard sections. A layout can lift a sub-page to the top level and rename it. */
export function menuFor(look?: string | null, type?: string | null) {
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
  '/team-dashboard': { title: 'Team Dashboard', crumb: 'Tasks, KPI scores & escalations', icon: Gauge },
  '/tasks': { title: 'Tasks', crumb: 'KRA & add-on tasks', icon: ClipboardCheck },
  '/requests': { title: 'Requests', crumb: 'Purchases, refunds & approvals', icon: FileCheck2 },
  '/scorecards': { title: 'Scorecards', crumb: 'Monthly KPI scores', icon: Award },
  '/kra-setup': { title: 'Roles & KRAs', crumb: 'Roles, KRAs, weights & versions', icon: Target },
  '/performance': { title: 'Performance', crumb: 'My work, my team and scorecards', icon: TrendingUp },
  '/teams-roles': { title: 'Teams & Roles', crumb: 'Teams, roles & KRAs', icon: Users2 },
  '/team-members': { title: 'Team Members', crumb: 'People, roles & reporting', icon: Contact },
  '/teams': { title: 'Teams', crumb: 'Departments & leads', icon: Users2 },
  '/hr/attendance-report': { title: 'HR & Payroll', crumb: 'Attendance report', icon: ClipboardCheck },
  '/my-day': { title: 'My Day', crumb: 'Today', icon: Sun },
  '/dashboard': { title: 'Dashboards', crumb: 'Overview', icon: LayoutGrid },
  '/follow-ups': { title: 'Follow-ups', crumb: 'Calls & reminders', icon: CalendarClock },
  '/bookings': { title: 'Studio Schedule', crumb: 'Slots & bookings', icon: CalendarCheck },
  '/meetings': { title: 'My Calendar', crumb: 'Meetings & webinars', icon: Handshake },
  '/attendance': { title: 'Attendance', crumb: 'Check in & discipline', icon: Clock3 },
  '/hr/staff': { title: 'HR & Payroll', crumb: 'Staff details', icon: IdCard },
  '/hr/holidays': { title: 'HR & Payroll', crumb: 'Holidays', icon: PartyPopper },
  '/hr/leaves': { title: 'HR & Payroll', crumb: 'Leave requests', icon: CalendarOff },
  '/hr/summary': { title: 'HR & Payroll', crumb: 'Monthly summary', icon: ClipboardList },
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
  '/mgmt/revenue': { title: 'Reports', crumb: 'Revenue Report', icon: BarChart3 },
  '/mgmt/bootcamp': { title: 'Reports', crumb: 'Coach Bootcamp', icon: BarChart3 },
  '/mgmt/ashtlaxmi': { title: 'Reports', crumb: 'AshtLaxmi Challenge', icon: BarChart3 },
  '/mgmt/upgrades': { title: 'Reports', crumb: 'Upgrades', icon: BarChart3 },
  '/mgmt/free': { title: 'Reports', crumb: 'Free → Paid', icon: BarChart3 },
  '/mgmt/vip': { title: 'Reports', crumb: 'Happy Parenting VIP', icon: BarChart3 },
  '/mgmt/diamond': { title: 'Reports', crumb: 'Diamond Membership', icon: BarChart3 },
  '/mgmt/value': { title: 'Reports', crumb: 'Customer value', icon: BarChart3 },
  '/mgmt/course': { title: 'Reports', crumb: 'Course by course', icon: BarChart3 },
  '/mgmt/expired': { title: 'Reports', crumb: 'Expired & Renewals', icon: BarChart3 },
  '/mgmt/growth': { title: 'Reports', crumb: 'New vs Repeat', icon: BarChart3 },
  '/mgmt/leads': { title: 'Reports', crumb: 'Leads → Customers', icon: BarChart3 },
  '/reports/funnel': { title: 'Reports', crumb: 'Funnel Report', icon: BarChart3 },
  '/invoice-payments': { title: 'Payments', crumb: 'Payments', icon: BadgeIndianRupee },
  '/tm-payments': { title: 'Payments', crumb: 'Course invoices, TagMango & CRM', icon: FileText },
  '/tm-payment-rows': { title: 'Payments', crumb: 'Payments received', icon: BadgeIndianRupee },
  '/all-purchases': { title: 'Payments', crumb: 'Purchases: paid, given free and added here', icon: ShoppingBag },
  '/course-reports': { title: 'Reports', crumb: 'Course reports', icon: BarChart3 },
  '/collections': { title: 'Payments', crumb: 'Collections & EMI', icon: HandCoins },
  '/ledger': { title: 'Payments', crumb: 'Ledger', icon: BookOpenText },
  '/bank-reconciliation': { title: 'Payments', crumb: 'Bank reconciliation', icon: Landmark },
  '/activity-log': { title: 'Activity Log', crumb: 'Who did what', icon: History },
  '/expenses': { title: 'Expenses', crumb: 'Spending & net profit', icon: Wallet },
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
  '/drive': { title: 'Drive', crumb: 'Google Drive', icon: HardDrive },
  '/email': { title: 'Email', crumb: 'Inbox, replies and new emails', icon: Mail },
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
