import { useEffect, useRef, useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { LiveChatBadge } from '@/whatsapp/LiveChatBadge'
import { OverdueBadge } from '@/kra/OverdueBadge'
import { ChevronDown, LayoutGrid, LogOut, Menu, PanelLeft, User } from 'lucide-react'
import { displayName, useAuth } from '@/auth/useAuth'
import { isStaff, supportOrTicked } from '@/auth/staff'
import { BusinessProvider } from '@/business/BusinessProvider'
import { BusinessSwitcher } from '@/business/BusinessSwitcher'
import { useBusiness } from '@/business/useBusiness'
import { activeType } from '@/business/activeType'
import { Avatar } from '@/components/Avatar'
import { DevelopedBy } from '@/components/DevelopedBy'
import { TenantLockup } from '@/components/Logo'
import { LogoutDialog } from '@/components/LogoutDialog'
import { APP_VERSION } from '@/config'
import { cn } from '@/lib/cn'
import { AiInsights } from '@/ai/AiInsights'
import { SupportSwitch } from '@/auth/SupportSwitch'
import { NotificationBell } from './NotificationBell'
import { useVeAccess } from '@/videoedit/useVeAccess'
import { menuFor, navSections, pageMeta, tabNames, type NavItem } from './nav'
import { useTenant } from '@/tenant/useTenant'
import { useTerm } from '@/tenant/useTerm'

const STORAGE_KEY = 'bizdock.sidebarCollapsed'

// the side menu's width, dragged by its right edge (kept per browser; double-click the edge for the normal width)
const WIDTH_KEY = 'bizdock.sidebarWidth'
const MIN_W = 200
const MAX_W = 420
function readWidth() {
  try {
    const n = Number(localStorage.getItem(WIDTH_KEY))
    return n >= MIN_W && n <= MAX_W ? n : null
  } catch {
    return null
  }
}

function readCollapsed() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/** Theme-kit app shell: sidebar, top bar with crumbs, page area and the phone tab bar. */
export function AppLayout() {
  return (
    <BusinessProvider>
      <Shell />
    </BusinessProvider>
  )
}

function Shell() {
  const { pathname } = useLocation()
  const { profile, user, can, scope, pageOn, businesses, membership, level } = useAuth()
  const tenant = useTenant()
  const term = useTerm()
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [sideW, setSideW] = useState<number | null>(readWidth)
  const [dragging, setDragging] = useState(false)
  function startResize(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault()
    const aside = e.currentTarget.parentElement as HTMLElement
    const left = aside.getBoundingClientRect().left
    let w = aside.getBoundingClientRect().width
    setDragging(true)
    const move = (ev: PointerEvent) => {
      w = Math.round(Math.min(MAX_W, Math.max(MIN_W, ev.clientX - left)))
      setSideW(w)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setDragging(false)
      try {
        localStorage.setItem(WIDTH_KEY, String(w))
      } catch {
        /* storage unavailable */
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  function resetWidth() {
    setSideW(null)
    try {
      localStorage.removeItem(WIDTH_KEY)
    } catch {
      /* storage unavailable */
    }
  }
  const [mobileOpen, setMobileOpen] = useState(false)
  const [logoutOpen, setLogoutOpen] = useState(false)
  const { switches, selected, sub } = useBusiness()
  const veAcc = useVeAccess()
  const base = pageMeta[pathname] ?? pageMeta[`/${pathname.split('/')[1]}`] ?? { title: 'Dashboard', crumb: 'Overview', icon: LayoutGrid }
  const meta = base
  const Icon = meta.icon
  const name = displayName(profile?.full_name, user?.email)
  const email = profile?.email ?? user?.email ?? ''

  // pages turned off for this workspace: listed in hidden_pages, or opt-in pages it doesn't list in extra_pages
  const hiddenPages = [
    ...(tenant.hidden_pages ?? []),
    ...navSections.flatMap((s) => s.items.flatMap((i) => [i, ...(i.children ?? []).flatMap((c) => [c, ...(c.children ?? [])])])).filter((i) => i.optIn && !(tenant.extra_pages ?? []).includes(i.to)).map((i) => i.to),
  ]
  // onlyType: shown when that type of business is picked in the top bar, or when all businesses are shown
  const type = activeType(selected, sub)
  // a hidden page hides what's under it too ('/whatsapp' → '/whatsapp/chats')
  const isHidden = (to: string) => hiddenPages.some((p) => to === p || to.startsWith(`${p}/`)) || !pageOn(to)
  const shows = (i: NavItem) =>
    !isHidden(i.to) &&
    (!i.onlyType || !type || [i.onlyType].flat().includes(type)) &&
    (i.area ? scope(i.area) !== 'none' : true) &&
    (!i.staffOnly || isStaff(membership)) &&
    (!i.supportFirst || (!!i.module && supportOrTicked(membership, i.module))) &&
    (!i.module || can(i.module, i.action ?? 'view') || Boolean(i.or && can(i.or.module, i.or.action))) &&
    (!i.ve || (i.ve === 'lead' ? veAcc.lead : veAcc.team || veAcc.lead || can('video_editing', 'view')))
  // "All businesses" can have its own menu in a look ('<look>:all')
  const sections = menuFor(tenant.sidebar_style, selected ? type : 'all')
    .map((s) => ({
      ...s,
      items: s.items
        // a group inside a group (Reports → Advance Courses): its own items filtered too, shown when one of them is
        .map((i) =>
          i.children
            ? { ...i, children: i.children.map((c) => (c.children ? { ...c, children: c.children.filter(shows) } : c)).filter((c) => (c.children ? c.children.length > 0 && shows({ ...c, children: undefined }) : shows(c))) }
            : i,
        )
        .filter((i) => !i.ownerOnly || level <= 1)
        .filter((i) => (i.children ? i.children.length > 0 : shows(i))),
    }))
    .filter((s) => s.items.length > 0)
  // accordions: the one holding the open page starts open
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})
  // a group holds the open page when the path is under it or under one of its items (Funnels & Workflows)
  const inGroup = (to: string) =>
    pathname.startsWith(`${to}/`) ||
    !!navSections.flatMap((s) => s.items).find((i) => i.to === to)?.children?.some((c) => pathname === c.to || pathname.startsWith(`${c.to}/`))
  const groupOpen = (to: string) => openGroups[to] ?? inGroup(to)
  // the menu's pages (a group inside a group gives its own pages)
  const leaves = (list: NavItem[]): NavItem[] => list.flatMap((i) => (i.children ? leaves(i.children) : [i]))
  const tabs = [...sections.flatMap((s) => leaves(s.items)), { to: '/profile', label: 'My Profile', icon: User }].filter(
    (i) => tabNames[i.to],
  )

  // switching the business in the top bar: a page that isn't in the new one's menu goes to Dashboards,
  // and a detail page (a funnel, a lead, a workflow…) goes back to its list (it belongs to the old business)
  const navigate = useNavigate()
  const lastSwitch = useRef(switches)
  useEffect(() => {
    if (lastSwitch.current === switches) return
    lastSwitch.current = switches
    const items = sections.flatMap((s) => leaves(s.items))
    const match = items
      .filter((i) => pathname === i.to || pathname.startsWith(`${i.to}/`))
      .sort((a, b) => b.to.length - a.to.length)[0]
    if (match) {
      if (pathname !== match.to) navigate(match.to, { replace: true })
      return
    }
    // a menu page hidden in this business → Dashboards (or the first page it has)
    const all = navSections.flatMap((s) => s.items.flatMap((i) => [i, ...(i.children ?? [])]))
    const isMenuPage = all.some((i) => pathname === i.to || pathname.startsWith(`${i.to}/`))
    if (isMenuPage) navigate(items.find((i) => i.to === '/dashboard')?.to ?? items[0]?.to ?? '/my-day', { replace: true })
  }, [switches]) // eslint-disable-line react-hooks/exhaustive-deps

  function toggle() {
    setCollapsed((c) => {
      try {
        localStorage.setItem(STORAGE_KEY, c ? '0' : '1')
      } catch {
        /* storage unavailable */
      }
      return !c
    })
  }

  // a page turned off for this workspace (e.g. My Day, the default landing page) → the first page in its menu
  const firstPage = sections.flatMap((s) => leaves(s.items))[0]?.to
  if (firstPage && isHidden(pathname)) return <Navigate to={firstPage} replace />

  return (
      <div className="shell">
        <aside
          className={cn('sidebar', collapsed && 'is-collapsed', mobileOpen && 'is-open', dragging && 'is-resizing')}
          style={sideW ? ({ '--sidebar-w': `${sideW}px` } as React.CSSProperties) : undefined}
        >
          {!collapsed && (
            <div
              className="sidebar-resize"
              role="separator"
              aria-orientation="vertical"
              aria-label="Drag to make the menu wider or narrower"
              title="Drag to make the menu wider or narrower · double-click for the normal width"
              onPointerDown={startResize}
              onDoubleClick={resetWidth}
            />
          )}
          <div className="sidebar-brand">
            <TenantLockup />
            <button type="button" className="btn btn-ghost btn-icon" onClick={toggle} aria-label="Toggle sidebar">
              <PanelLeft size={18} />
            </button>
          </div>

          <nav className="sidebar-nav">
            {sections.map((section) => (
              <div key={section.title}>
                {!section.hideTitle && <div className="nav-section-label">{section.title}</div>}
                {section.items.map(({ to, label, icon: I, children }) =>
                  children ? (
                    <div key={to} className={cn('nav-group', groupOpen(to) && 'is-open')}>
                      <button
                        type="button"
                        className={cn('nav-item nav-group-head', inGroup(to) && 'is-current')}
                        title={label}
                        aria-expanded={groupOpen(to)}
                        onClick={() => setOpenGroups((g) => ({ ...g, [to]: !groupOpen(to) }))}
                      >
                        <I size={17} strokeWidth={1.9} />
                        <span className="nav-text">{term(label)}</span>
                        {/* closed WhatsApp group: the waiting live chats on its head */}
                        {!groupOpen(to) && children.some((c) => c.to === '/whatsapp/chats') && <LiveChatBadge />}
                        <ChevronDown size={15} className="nav-chevron" />
                      </button>
                      {groupOpen(to) && (
                        <div className="nav-subs">
                          {children.map((c) =>
                            c.children ? (
                              // a group inside the group (Reports → Advance Courses / Prime Courses)
                              <div key={c.to} className={cn('nav-group nav-group-inner', groupOpen(c.to) && 'is-open')}>
                                <button
                                  type="button"
                                  className={cn('nav-item nav-sub nav-group-head', inGroup(c.to) && 'is-current')}
                                  title={c.label}
                                  aria-expanded={groupOpen(c.to)}
                                  onClick={() => setOpenGroups((g) => ({ ...g, [c.to]: !groupOpen(c.to) }))}
                                >
                                  <c.icon size={16} strokeWidth={1.9} />
                                  <span className="nav-text">{term(c.label)}</span>
                                  <ChevronDown size={14} className="nav-chevron" />
                                </button>
                                {groupOpen(c.to) && (
                                  <div className="nav-subs nav-subs-inner">
                                    {c.children.map((cc) => (
                                      <NavLink key={cc.to} to={cc.to} className="nav-item nav-sub nav-sub-inner" title={cc.label} onClick={() => setMobileOpen(false)}>
                                        <cc.icon size={15} strokeWidth={1.9} />
                                        <span className="nav-text">{term(cc.label)}</span>
                                      </NavLink>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ) : (
                            // a sub-page whose address starts another one's (Overview /social, YouTube /social/youtube): lit only on its own page
                            <NavLink key={c.to} to={c.to} end={children.some((o) => o.to.startsWith(`${c.to}/`))} className="nav-item nav-sub" title={c.label} onClick={() => setMobileOpen(false)}>
                              <c.icon size={16} strokeWidth={1.9} />
                              <span className="nav-text">{term(c.label)}</span>
                              {c.to === '/whatsapp/chats' && <LiveChatBadge />}
                            </NavLink>
                            ),
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    // a page whose address starts another menu page's (Video Editing /video-editing, Settings /video-editing/settings): lit only on its own page
                    <NavLink key={to} to={to} end={section.items.some((o) => o.to.startsWith(`${to}/`))} className="nav-item" title={label} onClick={() => setMobileOpen(false)}>
                      <I size={17} strokeWidth={1.9} />
                      <span className="nav-text">{term(label)}</span>
                      {to === '/tasks' && <OverdueBadge />}
                    </NavLink>
                  ),
                )}
              </div>
            ))}
          </nav>

          <div className="sidebar-user">
            <NavLink to="/profile" className="user-link" title="My Profile" onClick={() => setMobileOpen(false)}>
              <Avatar name={name} size={32} />
              <div className="user-meta">
                <b>{name}</b>
                <small>{email}</small>
              </div>
            </NavLink>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setLogoutOpen(true)}
              aria-label="Log out"
            >
              <LogOut size={16} />
            </button>
          </div>
          {!tenant.hide_bizdock_branding && (
            <NavLink to="/whats-new" className="sidebar-version" onClick={() => setMobileOpen(false)}>
              Version {APP_VERSION} · What’s new
            </NavLink>
          )}
          <DevelopedBy className="sidebar-dev" />
        </aside>

        {mobileOpen && <div className="sidebar-overlay" onClick={() => setMobileOpen(false)} />}

        <div className="main">
          <header className="topbar">
            <div className="crumbs">
              <button
                type="button"
                className="btn btn-ghost btn-icon menu-btn"
                onClick={() => setMobileOpen((o) => !o)}
                aria-label="Menu"
              >
                <Menu size={18} />
              </button>
              <Icon size={19} />
              <h1>{term(meta.title)}</h1>
              <span className="sep">/</span>
              <small>{term(meta.crumb)}</small>
            </div>
            <div className="topbar-right">
              <SupportSwitch />
              {(!tenant.extra_pages?.includes('single-business') || businesses.length > 1) && <BusinessSwitcher />}
              <NotificationBell />
            </div>
          </header>

          <main className="page">
            <Outlet />
          </main>
        </div>

        {/* phone: app-style tab bar */}
        <nav className="tabbar" aria-label="Main" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
          {tabs.map(({ to, icon: I }) => (
            <NavLink key={to} to={to} className="tabbar-item">
              <I size={21} />
              <span>{tabNames[to]}</span>
            </NavLink>
          ))}
        </nav>

        <AiInsights page={`${meta.title} / ${meta.crumb}`} />
        <LogoutDialog open={logoutOpen} onClose={() => setLogoutOpen(false)} />
      </div>
  )
}
