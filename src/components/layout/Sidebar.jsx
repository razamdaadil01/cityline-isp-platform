import { useState, useEffect } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useSession, logout, switchUser } from '../../data/sessionStore'
import { getActiveUsers } from '../../data/userStore'
import {
  LayoutDashboard,
  Users,
  TrendingUp,
  Receipt,
  HeadphonesIcon,
  Network,
  Package,
  BarChart3,
  Settings,
  Wifi,
  Boxes,
  Server,
  UserCog,
  UsersRound,
  Shield,
  Activity,
  PhoneCall,
  Layers,
  FileText,
  FileCheck,
  BarChart2,
  MapPin,
  Navigation,
  ClipboardCheck,
  Wrench,
  Tv2,
  Monitor,
  Phone,
  PackageSearch,
  Zap,
  ShieldCheck,
  Tag,
  Handshake,
  Store,
  ClipboardList,
  PackageOpen,
  UserCheck,
  UserPlus,
  ArrowLeftRight,
  HardDrive,
  FolderKanban,
  ListTree,
  LogOut,
  Building2,
  CreditCard,
  Cpu,
  Wallet,
  GitBranch,
  Bell,
  MessageSquare,
  Target,
  ListChecks,
} from 'lucide-react'
import { getTasks, subscribeTasks, isOverdue } from '../../data/tasksStore'
import { useMicroPermission } from '../../data/rolesStore'

const NAV_ITEMS = [
  { label: 'Dashboard',        icon: LayoutDashboard, to: '/',              exact: true },
  {
    label: 'Customers',        icon: Users,           to: '/customers',
    children: [
      { label: 'Customer List',     icon: Users,         to: '/customers' },
      { label: 'Hardware Recovery', icon: PackageSearch, to: '/customers/hardware-recovery' },
    ],
  },
  { label: 'Installations',    icon: Wrench,          to: '/installations'             },
  { label: 'Technicians',      icon: UserCheck,       to: '/technicians'               },
  { label: 'Tasks',            icon: ListChecks,      to: '/tasks'                     },
  { label: 'Approvals',        icon: ShieldCheck,     to: '/approvals'                 },
  {
    label: 'Sales & Leads',    icon: TrendingUp,      to: '/sales',         exact: true,
    children: [
      { label: 'Follow-ups',            icon: PhoneCall,      to: '/sales/followups'              },
      { label: 'Feasibility Requests',  icon: ClipboardCheck, to: '/sales/feasibility-requests'   },
      { label: 'Proposals',             icon: FileCheck,      to: '/sales/proposals'              },
      { label: 'Analytics',             icon: BarChart2,      to: '/sales/analytics'              },
    ],
  },
  {
    label: 'Intercom',        icon: Phone,           to: '/intercom/dashboard',
    children: [
      { label: 'Leads',             icon: PhoneCall,     to: '/intercom/leads'             },
      { label: 'Hardware Recovery', icon: PackageSearch, to: '/intercom/hardware-recovery' },
      { label: 'Customers',         icon: Users,         to: '/intercom/customers'         },
      { label: 'Dashboard',         icon: LayoutDashboard, to: '/intercom/dashboard'       },
      { label: 'Reports',           icon: BarChart2,       to: '/intercom/reports'          },
    ],
  },
  { label: 'Billing & Invoice',icon: Receipt,         to: '/billing'                   },
  { label: 'Payments',         icon: CreditCard,      to: '/payments'                  },
  { label: 'Collection',       icon: Wallet,          to: '/collection'                },
  {
    label: 'Support & Tickets',icon: HeadphonesIcon,  to: '/support/dashboard',
    children: [
      { label: 'Ticket List', icon: ClipboardCheck,  to: '/support/tickets'   },
      { label: 'Outages',     icon: Zap,             to: '/support/outages'  },
      { label: 'Reports',     icon: BarChart2,       to: '/support/reports'  },
      { label: 'Dashboard',   icon: LayoutDashboard, to: '/support/dashboard' },
    ],
  },
  { label: 'Packages',         icon: Boxes,           to: '/packages'                  },
  { label: 'OTT',              icon: Tv2,             to: '/ott'                        },
  { label: 'IP TV',            icon: Monitor,         to: '/iptv'                       },
  { label: 'Network',          icon: Network,         to: '/network',      exact: true  },
  { label: 'Jaze Servers',     icon: Server,          to: '/network/servers'           },
  { label: 'TR-069 / ACS',     icon: Cpu,             to: '/network/tr069'             },
  { label: 'Fibre Network',    icon: GitBranch,       to: '/network/fibre'             },
  {
    label: 'FTTH Projects',    icon: Building2,       to: '/ftth/projects',
    children: [
      { label: 'Projects',     icon: Building2, to: '/ftth/projects' },
      { label: 'FTTH Map',     icon: MapPin,    to: '/ftth/map'      },
      { label: 'Field view',   icon: Navigation, to: '/ftth/field'   },
      { label: 'FTTH Reports', icon: BarChart2, to: '/ftth/reports'  },
    ],
  },
  { label: 'Site Manager',     icon: Layers,          to: '/network/hierarchy'         },
  {
    label: 'POP Management',   icon: MapPin,          to: '/network/pops',
    children: [
      { label: 'Dashboard',    icon: LayoutDashboard, to: '/network/pops/dashboard' },
      { label: 'POP List',     icon: MapPin,          to: '/network/pops' },
      { label: 'Reports',      icon: BarChart2,       to: '/network/pops/reports' },
    ],
  },
  {
    label: 'Inventory',        icon: Package,         to: '/inventory',
    children: [
      { label: 'Inventory Overview', icon: Layers,            to: '/inventory/overview' },
      { label: 'Purchase Orders',    icon: ClipboardList,     to: '/inventory/purchase-orders' },
      { label: 'Purchases',          icon: PackageOpen,       to: '/inventory/purchases' },
      { label: 'QA Inspection',      icon: ClipboardCheck,    to: '/inventory/qa' },
      { label: 'Assign to Engineer', icon: UserCheck,         to: '/inventory/assign' },
      { label: 'Assign to User',     icon: UserPlus,          to: '/inventory/assign-to-user' },
      { label: 'Store Transfer',     icon: ArrowLeftRight,    to: '/inventory/store-transfer' },
      { label: 'Asset Management',   icon: HardDrive,         to: '/assets' },
      { label: 'Stock Verification', icon: ShieldCheck,       to: '/inventory/stock-verification' },
      { heading: 'Configuration' },
      { label: 'Product Management', icon: Tag,               to: '/inventory/products' },
      { label: 'Product Taxonomy',   icon: ListTree,           to: '/inventory/product-taxonomy' },
      { label: 'Vendor Management',  icon: Handshake,          to: '/inventory/vendors'  },
      { label: 'Store Management',   icon: Store,              to: '/inventory/stores'   },
    ],
  },
  { label: 'Projects',         icon: FolderKanban,    to: '/projects'                  },
  { label: 'Resellers',        icon: UserCog,         to: '/resellers'                 },
  { label: 'Bandwidth',        icon: Activity,        to: '/bandwidth'                 },
  { label: 'Reports',          icon: BarChart3,       to: '/reports'                   },
  { label: 'Audit Log',        icon: Shield,          to: '/audit'                     },
  {
    label: 'User Management',  icon: UsersRound,      to: '/users',
    children: [
      { label: 'User List',   icon: UsersRound, to: '/users' },
      { label: 'Departments', icon: Building2,  to: '/users/departments' },
    ],
  },
  {
    label: 'Settings',         icon: Settings,        to: '/settings',          exact: true,
    children: [
      { label: 'General Settings',    icon: Settings,  to: '/settings',                   exact: true },
      { label: 'Notification Settings', icon: Bell,         to: '/notification-settings' },
      { label: 'Message Templates',    icon: FileText,     to: '/settings/message-templates' },
      { label: 'Automation Rules',          icon: Zap,           to: '/automation-rules' },
      { label: 'Document Templates',         icon: ClipboardList, to: '/settings/document-templates' },
      { label: 'Broadcast History',         icon: BarChart2,    to: '/broadcasts' },
      { label: 'Message Log',               icon: MessageSquare, to: '/messages' },
      { label: 'Targets & Incentives',       icon: Target,        to: '/settings/sales-targets' },
    ],
  },
]

export default function Sidebar({ collapsed }) {
  const location = useLocation()
  const user = useSession()
  const [overdueCount, setOverdueCount] = useState(() => getTasks().filter(isOverdue).length)
  const canViewTasks = useMicroPermission('Tasks', 'viewTasks')
  const canViewFtth = useMicroPermission('FTTH', 'viewProjects')
  const canFtthReports = useMicroPermission('FTTH', 'reports')
  const canFtthReportsSales = useMicroPermission('FTTH', 'reportsSales')

  useEffect(() => {
    return subscribeTasks(tasks => setOverdueCount(tasks.filter(isOverdue).length))
  }, [])

  // Per-item badge counts keyed by route
  const itemBadges = { '/tasks': overdueCount > 0 ? overdueCount : null }

  const visibleNavItems = NAV_ITEMS.filter(item => {
    if (item.label === 'Tasks') return canViewTasks
    if (item.label === 'FTTH Projects') return canViewFtth || canFtthReports || canFtthReportsSales
    return true
  })

  return (
    <aside
      className={`
        fixed left-0 top-0 h-screen bg-navy flex flex-col z-30 transition-all duration-300
        ${collapsed ? 'w-16' : 'w-60'}
      `}
    >
      {/* Logo */}
      <div className="flex items-center gap-3 px-4 py-5 border-b border-white/10 shrink-0">
        <div className="w-9 h-9 bg-brand-blue rounded-xl flex items-center justify-center shrink-0">
          <Wifi size={18} className="text-white" />
        </div>
        {!collapsed && (
          <div className="overflow-hidden">
            <p className="text-white font-bold text-sm leading-tight">Cityline</p>
            <p className="text-blue-300/70 text-xs">Networks Pvt Ltd</p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-0.5">
        {visibleNavItems.map(({ label, icon: Icon, to, exact, children }) => {
          const isActive = exact
            ? location.pathname === to
            : location.pathname.startsWith(to)
          const hasActiveChild = children?.some(c => c.to && location.pathname.startsWith(c.to))
          // Several submenus have a "list root" child whose own `to` is a
          // literal prefix of one or more sibling children's `to` (e.g. POP
          // Management's "POP List" -> /network/pops is a prefix of
          // "Reports" -> /network/pops/reports; same shape for Customers'
          // "Customer List" -> /customers vs "Hardware Recovery", Inventory's
          // "Assign to Engineer" -> /inventory/assign vs "Assign to User",
          // and User Management's "User List" -> /users vs "Departments").
          // A plain per-child startsWith() check (below) would match *both*
          // that root child and the real active child on any of those
          // sibling routes. Resolving the whole group to a single "longest
          // matching `to` wins" child here — rather than checking each
          // child in isolation — keeps exactly one sub-item highlighted:
          // the more specific route always wins over the shorter prefix
          // that happens to also match, while a genuine detail/sub-route of
          // the root child (e.g. /customers/:id) still only matches that
          // one child and highlights it as before.
          const activeChild = children
            ?.filter(c => c.to && (c.exact ? location.pathname === c.to : location.pathname.startsWith(c.to)))
            .sort((a, b) => b.to.length - a.to.length)[0] ?? null

          return (
            <div key={to}>
              <NavLink
                to={to}
                className={`
                  flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium
                  transition-all duration-150 group relative
                  ${isActive || hasActiveChild
                    ? 'bg-brand-blue text-white'
                    : 'text-blue-100/60 hover:bg-white/8 hover:text-white'
                  }
                `}
              >
                <Icon size={18} className="shrink-0" />
                {!collapsed && <span className="flex-1">{label}</span>}
                {!collapsed && itemBadges[to] != null && (
                  <span className="ml-auto min-w-[1.25rem] h-5 px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold leading-none">
                    {itemBadges[to] > 99 ? '99+' : itemBadges[to]}
                  </span>
                )}
                {collapsed && itemBadges[to] != null && (
                  <span className="absolute top-1 right-1 min-w-[0.875rem] h-3.5 px-0.5 flex items-center justify-center rounded-full bg-red-500 text-white text-[9px] font-bold leading-none">
                    {itemBadges[to] > 9 ? '9+' : itemBadges[to]}
                  </span>
                )}
                {collapsed && (
                  <div className="absolute left-full ml-2 px-2 py-1 bg-gray-900 text-white text-xs rounded-md
                    opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50 shadow-lg">
                    {label}
                  </div>
                )}
              </NavLink>

              {/* Sub-items — show when parent is active and sidebar is expanded */}
              {!collapsed && children && (isActive || hasActiveChild) && (
                <div className="ml-4 mt-0.5 space-y-0.5 pl-3 border-l border-white/10">
                  {children.map(child => {
                    // Heading pseudo-items (e.g. Inventory's "Configuration"
                    // group label) have no `to`/icon — render a plain label
                    // instead of a NavLink.
                    if (child.heading) {
                      return (
                        <p key={child.heading} className="px-3 pt-2 pb-1 text-[10px] font-semibold text-blue-100/40 uppercase tracking-wide">
                          {child.heading}
                        </p>
                      )
                    }
                    const childActive = child === activeChild
                    const ChildIcon = child.icon
                    return (
                      <NavLink
                        key={child.to}
                        to={child.to}
                        className={`
                          flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium
                          transition-all duration-150 group relative
                          ${childActive
                            ? 'bg-white/15 text-white'
                            : 'text-blue-100/50 hover:bg-white/8 hover:text-white'
                          }
                        `}
                      >
                        <ChildIcon size={14} className="shrink-0" />
                        <span>{child.label}</span>
                      </NavLink>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </nav>

      {/* Footer — identity reads from sessionStore.js's demo-grade session
          (see that file's top-of-file comment); RequireAuth.jsx already
          keeps this component from rendering while logged out, but the
          fallbacks below keep it from breaking if that ever changes. */}
      {!collapsed && (
        <div className="shrink-0 px-4 py-4 border-t border-white/10">
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 ${user?.color ?? 'bg-brand-orange'} rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0`}>
              {user?.initials ?? '—'}
            </div>
            <div className="overflow-hidden flex-1">
              <p className="text-white text-xs font-semibold truncate">{user?.name ?? 'Not signed in'}</p>
              <p className="text-blue-300/60 text-xs truncate">{user?.email ?? ''}</p>
            </div>
            <button
              onClick={logout}
              title="Log out"
              className="w-7 h-7 flex items-center justify-center rounded-lg text-blue-100/50 hover:bg-white/8 hover:text-white transition-colors shrink-0"
            >
              <LogOut size={15} />
            </button>
          </div>
          {/* Demo "view as" switch — lets the FTTH role matrix be walked through
              without logging out; same demo-grade session as the footer above. */}
          <select
            value={user?.id ?? ''}
            onChange={e => switchUser(e.target.value)}
            title="View as (demo role switch)"
            className="mt-3 w-full text-[11px] bg-white/10 text-blue-100 border border-white/10 rounded-md px-2 py-1 focus:outline-none"
          >
            {getActiveUsers().map(u => <option key={u.id} value={u.id} className="text-gray-800">{u.name} ({u.role.replace('ftth_', '')})</option>)}
          </select>
        </div>
      )}
    </aside>
  )
}
