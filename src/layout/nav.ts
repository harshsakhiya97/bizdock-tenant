import { Radio, Tags, IndianRupee, Percent, DatabaseZap, Star, ListChecks, CalendarHeart, Trophy, BadgeCheck, Award, ClipboardCheck, FileCheck2, Gauge, Target, Banknote, Briefcase, CalendarOff, ClipboardList, IdCard, PartyPopper, Settings2, BarChart3, BadgeIndianRupee, Zap, Blocks, GraduationCap, TrendingUp, Wallet, Building2, CalendarCheck, CalendarClock, Clock3, Contact, CreditCard, Database, FileText, Film, Handshake, HardDrive, LayoutGrid, Megaphone, MessageCircle, MessageSquareText, MessagesSquare, Network, PackageCheck, Phone, PhoneCall, PhoneOutgoing, Plug, ScrollText, ShieldCheck, Sparkles, Sun, User, Users, Users2, Workflow, UserSearch, School, type LucideIcon } from 'lucide-react'
import { BT, type SubBusinessType } from '@/auth/auth-context'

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
  /** only Tech Support, the Owner and Admin / HR see it */
  staffOnly?: boolean
  /** an accordion: these open under it (it shows when one of them does) */
  children?: NavItem[]
}

// Same groups and names as Happy OS; pages appear here as they are built.
export const navSections: { title: string; /** no heading shown in the side menu */ hideTitle?: boolean; items: NavItem[] }[] = [
  {
    title: 'Overview',
    items: [
      { to: '/my-day', label: 'My Day', icon: Sun },
      { to: '/dashboard', label: 'Dashboards', icon: LayoutGrid, area: 'dashboards' },
      { to: '/meetings', label: 'My Calendar', icon: Handshake, module: 'calendar' },
      {
        to: '/reports',
        label: 'Reports',
        icon: BarChart3,
        children: [
          { to: '/reports/team', label: 'Team Report', icon: Users2, module: 'team_report' },
          { to: '/reports/ceo', label: 'CEO Report', icon: Briefcase, module: 'ceo_report' },
          { to: '/reports/funnel', label: 'Funnel Report', icon: Workflow, module: 'funnel_report' },
        ],
      },
    ],
  },
  {
    title: 'Sales',
    items: [
      { to: '/leads', label: 'Leads', icon: Users, area: 'leads' },
      { to: '/customers', label: 'Customers', icon: Contact, area: 'leads' },
      // Pride Computer Education's ERP (pridecomputer.com), live and read only
      { to: '/erp/enquiries', label: 'Enquiry', icon: UserSearch, area: 'leads', onlyType: 'DEFAULT' },
      { to: '/erp/students', label: 'Student', icon: School, area: 'leads', onlyType: 'DEFAULT' },
      { to: '/follow-ups', label: 'Follow-ups', icon: CalendarClock, area: 'leads' },
      // Influencer Marketing: won brand deals and their payments
      { to: '/closed-deals', label: 'Closed Deals', icon: Trophy, module: 'bookings', onlyType: BT.BRAND_DEALS },
      { to: '/payment-approvals', label: 'Payment Approvals', icon: BadgeCheck, module: 'deal_payments', action: 'approve', onlyType: BT.BRAND_DEALS },
      { to: '/enrolled-courses', label: 'Enrolled Courses', icon: GraduationCap, area: 'leads', onlyType: 'WEBINAR', optIn: true },
      { to: '/upsell', label: 'Upsell', icon: TrendingUp, area: 'leads', onlyType: 'WEBINAR', optIn: true },
    ],
  },
  {
    title: 'Operations',
    items: [
      { to: '/creators', label: 'Creators', icon: Star, module: 'creators', onlyType: BT.BRAND_DEALS },
      { to: '/creator-roster', label: 'Creator Roster', icon: ListChecks, module: 'creators', onlyType: BT.BRAND_DEALS },
      { to: '/creator-deals', label: 'Creator Deals', icon: CalendarHeart, module: 'creators', onlyType: BT.BRAND_DEALS },
      // the public creator site (/ono-in): its rates, creators and social listening
      { to: '/creator-rates', label: 'Creator Rates', icon: IndianRupee, module: 'creator_rates', onlyType: BT.BRAND_DEALS },
      { to: '/category-rates', label: 'Category Rates', icon: Percent, module: 'category_rates', onlyType: BT.BRAND_DEALS },
      { to: '/creators-data', label: 'Creators & Data', icon: DatabaseZap, module: 'creators_data', onlyType: BT.BRAND_DEALS },
      { to: '/public-brands', label: 'Public Brands', icon: Tags, module: 'public_brands', onlyType: BT.BRAND_DEALS },
      { to: '/listening', label: 'Listening', icon: Radio, module: 'listening', onlyType: BT.BRAND_DEALS },
    ],
  },
  {
    title: 'Studio',
    items: [
      { to: '/bookings', label: 'Studio Schedule', icon: CalendarCheck, module: 'bookings' },
      // Orders: hidden for now (the page stays at /orders)
      { to: '/booking-list', label: 'Bookings', icon: PackageCheck, module: 'booking_list' },
    ],
  },
  {
    title: 'Billing',
    items: [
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
      { to: '/expenses', label: 'Expenses', icon: Wallet, module: 'expenses', optIn: true },
    ],
  },
  {
    title: 'Growth',
    items: [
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
          { to: '/whatsapp/videos', label: 'Change video', icon: Film, module: 'whatsapp', action: 'templates' },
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
    title: 'Utility',
    items: [
      { to: '/drive', label: 'Drive', icon: HardDrive, module: 'drive', or: { module: 'settings', action: 'edit' } },
    ],
  },
  {
    title: 'Team',
    items: [
      // as in Manifest Anything / Happy OS: Performance holds My performance, Team Dashboard and Scorecards;
      // Team Members holds teams, roles, KRAs and what each team can open (Access)
      { to: '/performance', label: 'Performance', icon: TrendingUp },
      { to: '/team-members', label: 'Team Members', icon: Contact },
      { to: '/tasks', label: 'Tasks', icon: ClipboardCheck },
      { to: '/requests', label: 'Requests', icon: FileCheck2 },
      { to: '/attendance', label: 'Attendance', icon: Clock3, area: 'attendance' },
      {
        // each page by the team's access (the Owner and support see all)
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
    title: 'Settings',
    items: [
      { to: '/businesses', label: 'Businesses', icon: Building2, module: 'businesses' },
      { to: '/masters', label: 'Masters', icon: Database, module: 'masters', action: 'edit' },
      { to: '/widgets', label: 'Widgets', icon: Blocks, module: 'widgets' },
      // Access Control is inside Team Members (a team's settings → Access)
      { to: '/integrations', label: 'System Connections', icon: Plug, module: 'settings', action: 'edit' },
    ],
  },
]

/** the menu group a page sits in (its accordion), e.g. '/hr/salary' → '/hr' */
export const groupOf = (to: string) => navSections.flatMap((s) => s.items).find((i) => i.children?.some((c) => c.to === to))?.to ?? null

/** The side menu for a business type (the Access grid lists the same pages): items of other business types are left out. */
export const menuFor = (type?: string | null) =>
  navSections.map((s) => ({ ...s, items: s.items.filter((i) => !i.onlyType || !type || ([i.onlyType].flat() as string[]).includes(type)) }))

/** Top bar title + breadcrumb for each page. */
export const pageMeta: Record<string, { title: string; crumb: string; icon: LucideIcon }> = {
  '/my-day': { title: 'My Day', crumb: 'Today', icon: Sun },
  '/dashboard': { title: 'Dashboards', crumb: 'Overview', icon: LayoutGrid },
  '/follow-ups': { title: 'Follow-ups', crumb: 'Calls & reminders', icon: CalendarClock },
  '/bookings': { title: 'Studio Schedule', crumb: 'Slots & bookings', icon: CalendarCheck },
  '/meetings': { title: 'My Calendar', crumb: 'Meetings & webinars', icon: Handshake },
  '/attendance': { title: 'Attendance', crumb: 'Check in & discipline', icon: Clock3 },
  '/team-dashboard': { title: 'Team Dashboard', crumb: 'Tasks, KPI scores & escalations', icon: Gauge },
  '/tasks': { title: 'Tasks', crumb: 'KRA & add-on tasks', icon: ClipboardCheck },
  '/requests': { title: 'Requests', crumb: 'Purchases, refunds & approvals', icon: FileCheck2 },
  '/scorecards': { title: 'Scorecards', crumb: 'Monthly KPI scores', icon: Award },
  '/kra-setup': { title: 'Roles & KRAs', crumb: 'Roles, KRAs, weights & versions', icon: Target },
  '/performance': { title: 'Performance', crumb: 'My work, my team and scorecards', icon: TrendingUp },
  '/teams-roles': { title: 'Teams & Roles', crumb: 'Teams, roles & KRAs', icon: Users2 },
  '/team-members': { title: 'Team Members', crumb: 'People, teams & access', icon: Contact },
  '/teams': { title: 'Teams', crumb: 'Departments & leads', icon: Users2 },
  '/hr/attendance-report': { title: 'HR & Payroll', crumb: 'Attendance report', icon: ClipboardCheck },
  '/hr/staff': { title: 'HR & Payroll', crumb: 'Staff details', icon: IdCard },
  '/hr/holidays': { title: 'HR & Payroll', crumb: 'Holidays', icon: PartyPopper },
  '/hr/leaves': { title: 'HR & Payroll', crumb: 'Leave requests', icon: CalendarOff },
  '/hr/summary': { title: 'HR & Payroll', crumb: 'Monthly summary', icon: ClipboardList },
  '/hr/salary': { title: 'HR & Payroll', crumb: 'Salary', icon: Banknote },
  '/hr/settings': { title: 'HR & Payroll', crumb: 'HR settings', icon: Settings2 },
  '/masters': { title: 'Masters', crumb: 'Lists & settings', icon: Database },
  '/widgets': { title: 'Widgets', crumb: 'Overview', icon: Blocks },
  '/leads': { title: 'Leads', crumb: 'Pipeline', icon: Users },
  '/closed-deals': { title: 'Closed Deals', crumb: 'Won deals, payments & GST', icon: Trophy },
  '/payment-approvals': { title: 'Payment Approvals', crumb: 'Match with the bank statement', icon: BadgeCheck },
  '/creator-roster': { title: 'Creator Roster', crumb: 'A clean list for the brand', icon: ListChecks },
  '/creator-deals': { title: 'Creator Deals', crumb: 'Deals this month', icon: CalendarHeart },
  '/creator-rates': { title: 'Creator Rates', crumb: 'Rates on the creator site', icon: IndianRupee },
  '/category-rates': { title: 'Category Rates', crumb: 'Rupees for one view', icon: Percent },
  '/creators-data': { title: 'Creators & Data', crumb: 'Creator site', icon: DatabaseZap },
  '/public-brands': { title: 'Public Brands', crumb: 'Creator site', icon: Tags },
  '/listening': { title: 'Listening', crumb: 'What people say in public', icon: Radio },
  '/creators': { title: 'Creators', crumb: 'Performance & revenue', icon: Star },
  '/customers': { title: 'Customers', crumb: 'Closed leads & revenue', icon: Contact },
  '/erp/enquiries': { title: 'Enquiry', crumb: 'Pride Computer Education ERP', icon: UserSearch },
  '/erp/students': { title: 'Student', crumb: 'Pride Computer Education ERP', icon: School },
  '/invoices': { title: 'Payments', crumb: 'Invoices', icon: FileText },
  '/orders': { title: 'Orders', crumb: 'Orders, invoices & payments', icon: PackageCheck },
  '/enrolled-courses': { title: 'Enrolled Courses', crumb: 'Course purchases & payments', icon: GraduationCap },
  '/upsell': { title: 'Upsell', crumb: 'Who to sell the next course to', icon: TrendingUp },
  '/reports/team': { title: 'Reports', crumb: 'Team Report', icon: BarChart3 },
  '/reports/funnel': { title: 'Reports', crumb: 'Funnel Report', icon: BarChart3 },
  '/reports/ceo': { title: 'Reports', crumb: 'CEO Report', icon: BarChart3 },
  '/invoice-payments': { title: 'Payments', crumb: 'Payments', icon: BadgeIndianRupee },
  '/expenses': { title: 'Expenses', crumb: 'Spending & net profit', icon: Wallet },
  '/booking-list': { title: 'Bookings', crumb: 'Bookings, invoices & payments', icon: PackageCheck },
  '/funnels': { title: 'Funnels', crumb: 'Funnels & stages', icon: Workflow },
  '/workflows': { title: 'Workflows', crumb: 'Automatic messages & calls', icon: Network },
  '/whatsapp/chats': { title: 'WhatsApp', crumb: 'Individual chat', icon: MessagesSquare },
  '/whatsapp/campaigns': { title: 'WhatsApp', crumb: 'Campaigns', icon: Megaphone },
  '/whatsapp/logs': { title: 'WhatsApp', crumb: 'History logs', icon: ScrollText },
  '/whatsapp/templates': { title: 'WhatsApp', crumb: 'Templates', icon: MessageSquareText },
  '/whatsapp/videos': { title: 'WhatsApp', crumb: 'Change video', icon: Film },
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
  '/drive': { title: 'Drive', crumb: 'Google Drive', icon: HardDrive },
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
  '/tasks': 'Tasks',
  '/profile': 'Profile',
}
