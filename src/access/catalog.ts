/**
 * What a role (or one person) can see and do. Stored as jsonb on roles.permissions
 * and tenant_members.permissions (null = follows the role):
 *   { scope: { leads: 'all' | 'team' | 'own' | 'none', ... }, leads: { add: true }, ..., mode: { view_only: true } }
 * The list follows the side menu: each item says who can open it, then what they can do there.
 */

export type Scope = 'all' | 'team' | 'own' | 'none'
export type Permissions = {
  scope?: Partial<Record<string, Scope>>
  mode?: { view_only?: boolean }
} & Record<string, Record<string, unknown> | undefined>

export const SCOPES: { value: Scope; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'team', label: 'Team' },
  { value: 'own', label: 'Own' },
  { value: 'none', label: 'None' },
]

export type ActionRow = { module: string; action: string; label: string; hint?: string }

/**
 * Who can open a page (the side menu item shows only for them):
 * - scope: their visibility in this area (All / Team / Own); None hides it
 * - action: a permission checkbox
 * - always: everyone · with: opens together with another item
 */
export type OpenRule =
  | { kind: 'scope'; area: string; hint: string }
  | { kind: 'action'; module: string; action: string; hint?: string }
  | { kind: 'always'; note: string }
  | { kind: 'with'; note: string }

export type ModuleDef = { key: string; label: string; open: OpenRule; extraScopes?: { area: string; label: string; hint: string }[]; actions: ActionRow[] }

/** Same sections, names and order as the side menu. */
export const MODULE_SECTIONS: { title: string; modules: ModuleDef[] }[] = [
  {
    title: 'Workspace',
    modules: [
      { key: 'my_day', label: 'My Day', open: { kind: 'always', note: 'Everyone' }, actions: [] },
      { key: 'dashboards', label: 'Dashboards', open: { kind: 'scope', area: 'dashboards', hint: 'Whose numbers their dashboards show. Only the Owner, Tech Support and team leads see Dashboards; members open on My Day' }, actions: [] },
      {
        key: 'leads',
        label: 'Leads',
        open: { kind: 'scope', area: 'leads', hint: 'Which leads they can see and work on' },
        actions: [
          { module: 'leads', action: 'add', label: 'Add leads' },
          { module: 'leads', action: 'edit', label: 'Edit leads' },
          { module: 'leads', action: 'delete', label: 'Delete leads', hint: 'Removes them for good, with their follow-ups and activity' },
          { module: 'leads', action: 'assign', label: 'Assign / transfer leads', hint: 'Change the owner (within the leads they can see)' },
          { module: 'leads', action: 'export', label: 'Export CSV', hint: 'Download leads' },
        ],
      },
      { key: 'customers', label: 'Customers', open: { kind: 'with', note: 'With Leads' }, actions: [] },
      {
        key: 'courses',
        label: 'Courses',
        open: { kind: 'with', note: 'Courses (Services & Courses, synced with TagMango)' },
        actions: [
          { module: 'courses', action: 'add', label: 'Create services and courses', hint: 'On TagMango' },
          { module: 'courses', action: 'edit', label: 'Edit services and courses', hint: 'Edit, clone, show / hide, publish and course content (on TagMango)' },
        ],
      },
      {
        key: 'follow_ups',
        label: 'Follow-ups',
        open: { kind: 'with', note: 'With Leads' },
        actions: [{ module: 'follow_ups', action: 'add', label: 'Add follow-ups', hint: 'Schedule and log follow-ups' }],
      },
      {
        key: 'calendar',
        label: 'My Calendar',
        open: { kind: 'action', module: 'calendar', action: 'view', hint: 'Their own meetings and the webinars they host' },
        actions: [
          { module: 'meetings', action: 'view', label: 'See team members’ calendars', hint: 'The team member dropdown (All team members, or one), and every lead meeting on lead pages and dashboards' },
          { module: 'meetings', action: 'edit', label: 'Edit others’ lead meetings', hint: 'Reschedule, mark done / no-show' },
          { module: 'meetings', action: 'delete', label: 'Delete others’ meetings' },
          { module: 'bookings', action: 'add', label: 'Add and edit webinars', hint: 'Schedule → Webinar: its setup, dates and Zoom' },
        ],
      },
      {
        key: 'bookings',
        label: 'Studio Schedule',
        open: { kind: 'action', module: 'bookings', action: 'view', hint: 'Bookings of the businesses they work in' },
        actions: [
          { module: 'bookings', action: 'add', label: 'Book slots', hint: 'New bookings, services and payment plan' },
          { module: 'bookings', action: 'edit', label: 'Edit bookings', hint: 'Change, cancel, mark payment parts paid' },
          { module: 'bookings', action: 'delete', label: 'Delete bookings', hint: 'Delete a booking / order / brand deal (and its own invoice)' },
        ],
      },

      { key: 'booking_list', label: 'Bookings', open: { kind: 'action', module: 'booking_list', action: 'view', hint: 'The list of bookings (add / edit / delete as in Studio Schedule)' }, actions: [] },
      {
        key: 'drive',
        label: 'Drive',
        open: { kind: 'action', module: 'drive', action: 'view', hint: 'The workspace’s Google Drive: browse, open and download. Only Tech Support sees it unless ticked here (the Owner too)' },
        actions: [
          { module: 'drive', action: 'add', label: 'Upload files and make folders' },
          { module: 'drive', action: 'edit', label: 'Rename, star and restore' },
          { module: 'drive', action: 'delete', label: 'Move to trash', hint: 'Into Google Drive’s Trash (restorable for 30 days)' },
          { module: 'drive', action: 'personal', label: 'Connect their own Google Drive', hint: 'My Profile → My connections: private, only they see it (when BizDock has turned it on)' },
        ],
      },
      {
        key: 'email',
        label: 'Email',
        open: { kind: 'action', module: 'email', action: 'view', hint: 'Read, reply and send from the mailboxes in System Connections → Email. Only Tech Support sees it unless ticked here (the Owner too)' },
        actions: [],
      },
    ],
  },
  {
    title: 'Payments',
    modules: [
      { key: 'invoices', label: 'Invoices', open: { kind: 'with', note: 'With Studio Schedule' }, actions: [] },
      { key: 'invoice_payments', label: 'Payments', open: { kind: 'with', note: 'With Studio Schedule' }, actions: [] },
      {
        key: 'affiliates',
        label: 'Affiliate links',
        open: { kind: 'action', module: 'affiliates', action: 'view', hint: 'Links for a course and the purchases they brought' },
        actions: [
          { module: 'affiliates', action: 'add', label: 'Create links' },
          { module: 'affiliates', action: 'edit', label: 'Edit links' },
          { module: 'affiliates', action: 'delete', label: 'Delete links' },
        ],
      },
      {
        key: 'payments',
        label: 'Razorpay',
        open: { kind: 'action', module: 'payments', action: 'view', hint: 'Payments → Razorpay: the Razorpay payments' },
        actions: [{ module: 'payments', action: 'verify', label: 'Capture payments', hint: 'Capture an authorized Razorpay payment' }],
      },
      { key: 'course_invoices', label: 'Course invoices, payments & purchases', open: { kind: 'with', note: 'With Leads' }, actions: [] },
      { key: 'collections', label: 'Collections & EMI', open: { kind: 'action', module: 'collections', action: 'view', hint: 'Payments → Collections & EMI: unpaid EMIs and balances, overdue by age, WhatsApp reminders' }, actions: [] },
      { key: 'ledger', label: 'Ledger', open: { kind: 'action', module: 'ledger', action: 'view', hint: 'Payments → Ledger: invoices and payments with a running balance, by client or billing company' }, actions: [] },
      { key: 'bank_recon', label: 'Bank reconciliation', open: { kind: 'action', module: 'bank_recon', action: 'view', hint: 'Payments → Bank reconciliation: match a bank statement with the payments recorded' }, actions: [] },
    ],
  },
  {
    title: 'Reports',
    modules: [
      { key: 'course_reports', label: 'Course reports', open: { kind: 'with', note: 'With Leads' }, actions: [] },
      {
        key: 'mgmt_reports',
        label: 'Management reports',
        open: { kind: 'action', module: 'mgmt_reports', action: 'view', hint: 'Reports: Sampann Sadhana (with 21 Days, Batches 1 to 19), Method, Academy, Inner Circle, Advanced courses, Other courses (with Vision Board, Magic of Gratitude, Dark Meditation, Aadhyaa Shakti and a report for any course), Expired & Renewals, New vs Repeat, Leads → Customers (CEO view)' },
        actions: [],
      },
      {
        key: 'social_media',
        label: 'Social Media Tracker',
        open: { kind: 'action', module: 'social_media', action: 'view', hint: 'Followers, posts and views of every social account; connect new accounts' },
        actions: [
          { module: 'social_media', action: 'overview', label: 'Overview tab' },
          { module: 'social_media', action: 'youtube', label: 'YouTube tab' },
          { module: 'social_media', action: 'instagram', label: 'Instagram tab' },
          { module: 'social_media', action: 'facebook', label: 'Facebook tab' },
          { module: 'social_media', action: 'threads', label: 'Threads tab' },
          { module: 'social_media', action: 'linkedin', label: 'LinkedIn tab' },
          { module: 'social_media', action: 'telegram', label: 'Telegram tab' },
          { module: 'social_media', action: 'whatsapp', label: 'WhatsApp Channel tab' },
          { module: 'social_media', action: 'x', label: 'Twitter (X) tab' },
        ],
      },
      { key: 'team_report', label: 'Team Report', open: { kind: 'action', module: 'team_report', action: 'view', hint: 'Reports → Team Report: each team member’s follow-ups over the dates picked' }, actions: [] },
      {
        key: 'funnel_report',
        label: 'Funnel Report',
        open: { kind: 'action', module: 'funnel_report', action: 'view', hint: 'Reports → Funnel Report: a funnel’s Overview report (leads, ad spend, Funnel / Scorecard / Lead flow / List)' },
        actions: [],
      },
    ],
  },
  {
    title: 'HR & Payroll',
    modules: [
      {
        key: 'hr_holidays',
        label: 'Holidays',
        open: { kind: 'action', module: 'hr', action: 'holidays_view', hint: 'The company’s holidays' },
        actions: [{ module: 'hr', action: 'holidays', label: 'Manage holidays', hint: 'Add, edit and delete holidays' }],
      },
      {
        key: 'hr_leaves',
        label: 'Leave requests',
        open: { kind: 'action', module: 'hr', action: 'leaves_view', hint: 'Their own leave requests' },
        actions: [{ module: 'hr', action: 'leaves', label: 'Approve / reject leave', hint: 'Everyone’s leave requests' }],
      },
      { key: 'hr_summary', label: 'Monthly summary', open: { kind: 'action', module: 'hr', action: 'summary', hint: 'Each staff member’s working days, present, absent, late marks, leave' }, actions: [] },
      { key: 'hr_att_report', label: 'Attendance report', open: { kind: 'action', module: 'hr', action: 'attendance_report', hint: 'Everyone’s discipline (late, breaks, score) and who is in today' }, actions: [] },
      { key: 'hr_salary', label: 'Salary', open: { kind: 'action', module: 'hr', action: 'salary', hint: 'Work out, save, adjust, mark paid and print salary slips' }, actions: [] },
      { key: 'hr_staff', label: 'Staff details', open: { kind: 'action', module: 'hr', action: 'staff', hint: 'Employee ID, basic salary, UAN / PF and bank details (view and edit)' }, actions: [] },
      { key: 'hr_settings', label: 'HR settings', open: { kind: 'action', module: 'hr', action: 'settings', hint: 'Office timings, late marks, extra days, leaves, salary and the pay slip' }, actions: [] },
    ],
  },
  {
    title: 'Expenses',
    modules: [
      {
        key: 'expenses',
        label: 'Expenses',
        open: { kind: 'action', module: 'expenses', action: 'view', hint: 'Expenses: what the business spends, and net profit' },
        actions: [{ module: 'expenses', action: 'edit', label: 'Add / edit / delete expenses' }],
      },
    ],
  },
  {
    title: 'Automation',
    modules: [
      {
        key: 'funnels',
        label: 'Funnels',
        open: { kind: 'action', module: 'funnels', action: 'view' },
        actions: [
          { module: 'funnels', action: 'add', label: 'Add funnels' },
          { module: 'funnels', action: 'edit', label: 'Edit funnels', hint: 'Landing pages, webhooks, WhatsApp sheets' },
          { module: 'funnels', action: 'delete', label: 'Delete funnels' },
        ],
      },
      {
        key: 'workflows',
        label: 'Workflows',
        open: { kind: 'action', module: 'workflows', action: 'view' },
        actions: [
          { module: 'workflows', action: 'add', label: 'Create workflows' },
          { module: 'workflows', action: 'edit', label: 'Edit workflows', hint: 'Steps, trigger, turn on / off' },
          { module: 'workflows', action: 'delete', label: 'Delete workflows' },
        ],
      },
    ],
  },
  {
    title: 'WhatsApp',
    modules: [
      {
        key: 'whatsapp',
        label: 'WhatsApp',
        open: { kind: 'scope', area: 'whatsapp', hint: 'Whose chats and history logs they see (Own: messages they sent or to their own leads)' },
        actions: [
          { module: 'whatsapp', action: 'campaign', label: 'Send campaigns', hint: 'Campaign menu: send a template to many numbers and see the reports' },
          { module: 'whatsapp', action: 'templates', label: 'Manage templates', hint: 'Templates menu: add, duplicate and delete templates' },
        ],
      },
    ],
  },
  {
    title: 'AI Calling',
    modules: [
      {
        key: 'ai_calling',
        label: 'AI Calling',
        open: { kind: 'action', module: 'ai_calling', action: 'view', hint: 'Individual call, Call from AI on a lead' },
        extraScopes: [{ area: 'ai_calls', label: 'Call history', hint: 'Whose AI calls they see in Call history (Own: the calls they placed)' }],
        actions: [{ module: 'ai_calling', action: 'templates', label: 'Manage templates', hint: 'Make, edit and delete the call scripts (also Write with AI)' }],
      },
    ],
  },
  {
    title: 'Callyzer',
    modules: [
      { key: 'call_logs', label: 'Callyzer', open: { kind: 'action', module: 'call_logs', action: 'view', hint: 'History logs, Team numbers and Report: the call logs of every lead (System Connections people see them too)' }, actions: [] },
    ],
  },
  {
    title: 'Company',
    modules: [
      {
        key: 'attendance',
        label: 'Attendance',
        open: { kind: 'scope', area: 'attendance', hint: 'Whose attendance they can see' },
        actions: [{ module: 'attendance', action: 'edit', label: 'Correct attendance', hint: 'Fix check-in / out, weekly offs and attendance rules' }],
      },
    ],
  },
  {
    title: 'Admin',
    modules: [
      {
        key: 'businesses',
        label: 'Businesses',
        open: { kind: 'action', module: 'businesses', action: 'view' },
        actions: [
          { module: 'businesses', action: 'add', label: 'Add businesses' },
          { module: 'businesses', action: 'edit', label: 'Edit businesses' },
          { module: 'businesses', action: 'delete', label: 'Delete businesses' },
        ],
      },
      { key: 'masters', label: 'Masters', open: { kind: 'action', module: 'masters', action: 'edit', hint: 'Services, payment modes, sources, outcomes, WhatsApp messages' }, actions: [] },
      {
        key: 'widgets',
        label: 'Widgets',
        open: { kind: 'action', module: 'widgets', action: 'view' },
        actions: [
          { module: 'widgets', action: 'add', label: 'Add widgets' },
          { module: 'widgets', action: 'edit', label: 'Edit widgets' },
          { module: 'widgets', action: 'delete', label: 'Delete widgets' },
        ],
      },
      {
        key: 'access',
        label: 'Access Control',
        open: { kind: 'action', module: 'team', action: 'view', hint: 'See the team' },
        actions: [
          { module: 'team', action: 'add', label: 'Add team members' },
          { module: 'team', action: 'edit', label: 'Edit team members', hint: 'Role, businesses, reset password, deactivate' },
          { module: 'team', action: 'delete', label: 'Delete team members', hint: 'Login off and out of their teams; their tasks and history stay' },
          { module: 'access', action: 'edit', label: 'Change roles & access', hint: 'Also opens Access Control on its own' },
        ],
      },
      { key: 'integrations', label: 'System Connections', open: { kind: 'action', module: 'settings', action: 'edit', hint: 'WhatsApp, Facebook ads and other connections' }, actions: [] },
      { key: 'activity_log', label: 'Activity Log', open: { kind: 'action', module: 'activity_log', action: 'view', hint: 'Admin → Activity Log: who did what, on which lead, across the workspace' }, actions: [] },
    ],
  },
  {
    title: 'On every page',
    modules: [
      { key: 'ai_insights', label: 'AI Insights', open: { kind: 'action', module: 'ai_insights', action: 'view', hint: 'The AI button on every page: a summary of the screen and a chat about it (Gemini AI)' }, actions: [] },
    ],
  },
]

export const MODE_ROW: ActionRow = {
  module: 'mode',
  action: 'view_only',
  label: 'View-only',
  hint: 'Can open everything allowed above but cannot add or change anything',
}

export function getScope(p: Permissions | null | undefined, area: string): Scope {
  return (p?.scope?.[area] as Scope | undefined) ?? 'none'
}

export function getAction(p: Permissions | null | undefined, module: string, action: string): boolean {
  return Boolean(p?.[module]?.[action])
}

export function setScope(p: Permissions, area: string, value: Scope): Permissions {
  return { ...p, scope: { ...(p.scope ?? {}), [area]: value } }
}

export function setAction(p: Permissions, module: string, action: string, value: boolean): Permissions {
  return { ...p, [module]: { ...(p[module] ?? {}), [action]: value } }
}

/** Everything on: shown for the Owner and Tech Support columns. */
export const FULL_ACCESS: Permissions = (() => {
  let p: Permissions = {}
  for (const sec of MODULE_SECTIONS)
    for (const m of sec.modules) {
      if (m.open.kind === 'scope') p = setScope(p, m.open.area, 'all')
      if (m.open.kind === 'action') p = setAction(p, m.open.module, m.open.action, true)
      for (const x of m.extraScopes ?? []) p = setScope(p, x.area, 'all')
      for (const r of m.actions) p = setAction(p, r.module, r.action, true)
    }
  return p
})()

export const scopeTone: Record<Scope, string> = {
  all: 'badge-success',
  team: 'badge-info',
  own: 'badge-brand',
  none: 'badge-muted',
}

/** the side-menu page of a module, so a page hidden for the workspace (tenants.hidden_pages) is hidden here too */
export const MODULE_PAGE: Record<string, string> = {
  widgets: '/widgets',
  activity_log: '/activity-log',
  collections: '/collections',
  ledger: '/ledger',
  bank_recon: '/bank-reconciliation',
  course_reports: '/course-reports',
}

/**
 * The modules grouped like a workspace look's own side menu (so Access Control matches the menu).
 * Manifest (Dr. Amiett Kumar): one business, no funnels / studio / Razorpay / Callyzer / expenses.
 */
const LOOK_SECTIONS: Record<string, { title: string; modules: [key: string, label?: string][] }[]> = {
  // happy (Parikshit Sir, extra_pages 'happy-menu'): the sections of layout/nav.ts menuLayouts 'happy:all'
  happy: [
    { title: 'Overview', modules: [['dashboards', 'Dashboard'], ['my_day'], ['calendar', 'Calendar'], ['mgmt_reports', 'Reports']] },
    { title: 'Students', modules: [['leads'], ['customers', 'Students'], ['follow_ups']] },
    { title: 'Billing', modules: [['course_invoices', 'Invoices, payments & purchases'], ['collections'], ['ledger'], ['bank_recon'], ['payments', 'Razorpay']] },
    { title: 'Podcast Studio · Personal Branding', modules: [['bookings', 'Studio Schedule'], ['booking_list', 'Bookings / Podcasts'], ['invoices', 'Studio & podcast invoices'], ['invoice_payments', 'Studio & podcast payments']] },
    { title: 'Reports', modules: [['course_reports'], ['team_report'], ['funnel_report']] },
    { title: 'Utility', modules: [['drive'], ['email']] },
    { title: 'Team', modules: [['access', 'Team Members (people, teams & access)'], ['attendance'], ['hr_holidays'], ['hr_leaves'], ['hr_summary'], ['hr_att_report'], ['hr_salary'], ['hr_staff'], ['hr_settings']] },
    { title: 'Growth', modules: [['funnels'], ['workflows'], ['whatsapp'], ['ai_calling'], ['call_logs']] },
    { title: 'Settings', modules: [['businesses'], ['masters'], ['integrations'], ['widgets'], ['activity_log']] },
    { title: 'On every page', modules: [['ai_insights']] },
  ],
  manifest: [
    { title: 'Overview', modules: [['dashboards', 'Dashboard'], ['my_day'], ['calendar', 'Calendar'], ['mgmt_reports', 'Reports (Sampann Sadhana (with 21 Days, Batches 1 to 19), Method, Academy, Inner Circle, Advanced courses, Other courses (with Vision Board, Magic of Gratitude, Dark Meditation, Aadhyaa Shakti and a report for any course), Expired & Renewals, New vs Repeat, Leads → Customers)']] },
    { title: 'Social Media Tracker', modules: [['social_media']] },
    { title: 'Students', modules: [['leads', 'Leads'], ['customers', 'Students & Subscriptions, and Growth → Courses (Services & Courses)'], ['follow_ups']] },
    { title: 'Billing', modules: [['invoices', 'Invoices & Purchases'], ['invoice_payments', 'Payments'], ['affiliates', 'Affiliate links'], ['payments', 'Razorpay']] },
    { title: 'Utility', modules: [['drive'], ['email']] },
    { title: 'Team', modules: [['access', 'Team Members (people, teams & access)'], ['team_report', 'Performance → Follow-ups'], ['attendance']] },
    // Personal Branding (only Owner, Admin / HR and PR / Collaboration open it): podcasts, their invoices and payments
    { title: 'Personal Branding', modules: [['bookings', 'Podcasts, invoices & payments'], ['booking_list', 'Podcasts list']] },
    { title: 'Growth', modules: [['funnels'], ['workflows'], ['whatsapp'], ['ai_calling']] },
    { title: 'Settings', modules: [['masters'], ['integrations']] },
    { title: 'On every page', modules: [['ai_insights']] },
  ],
}

export function sectionsFor(look?: string | null) {
  const layout = look ? LOOK_SECTIONS[look] : undefined
  if (!layout) return MODULE_SECTIONS
  const all = MODULE_SECTIONS.flatMap((s) => s.modules)
  return layout.map((s) => ({
    title: s.title,
    modules: s.modules.map(([key, label]) => {
      const m = all.find((x) => x.key === key)
      return m ? { ...m, label: label ?? m.label } : null
    }).filter((m): m is ModuleDef => !!m),
  }))
}
