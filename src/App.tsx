import { useContext, useEffect, useState, type ComponentType, type ReactElement } from 'react'
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react'
import {
  BookOpen,
  Boxes,
  Check,
  ChevronLeft,
  ChevronRight,
  FileBarChart,
  History,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  Package,
  Receipt,
  Settings,
  ShieldAlert,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  Sun,
  Truck,
  Users,
  X,
} from 'lucide-react'
import { homeRouteForRole, PageCtx, Provider, useApp } from './ctx'
import { api } from './lib/api'
import { ThemeProvider, useTheme } from './lib/theme'
import type { AuthUser, BusinessSetting } from './lib/types'
import { cx } from './lib/util'
import AdminPage from './pages/admin'
import AdminAuditLogPage from './pages/adminAuditLog'
import { CreditLimitsPage, CreditOverridesPage } from './pages/adminCredit'
import AdminDashboard from './pages/adminDashboard'
import AdminSalesPage from './pages/adminSales'
import { AdminLoginPage, OwnerLoginPage, type LoginPortalPath } from './pages/authPortals'
import CustomersPage from './pages/customers'
import Dashboard from './pages/dashboard'
import InventoryPage from './pages/inventory'
import OwnerDashboard from './pages/ownerDashboard'
import POSPage from './pages/pos'
import ProductsPage from './pages/products'
import ReportsPage from './pages/reports'
import SalesPage from './pages/sales'
import SuppliersPage from './pages/suppliers'
import { Badge, Button, Card, Field, PageHeader, Tabs, inputCls } from './ui/kit'
import { AccessDenied, MOTION_EASE, PageTransition } from './ui/motion'

interface NavItem {
  path: string
  label: string
  icon: ComponentType<{ size?: number }>
  group: 'store' | 'owner' | 'admin'
  roles?: AuthUser['role'][]
  requiredPerm?: string
  requiredAnyPerm?: string[]
  render: () => ReactElement
}

function POSAndSalesWorkspace() {
  const { params, go } = useApp()
  const [tab, setTab] = useState<'pos' | 'sales'>(() => (params.tab === 'sales' ? 'sales' : 'pos'))

  useEffect(() => {
    if (params.editSaleId || params.mode === 'baki' || params.customerId) {
      setTab('pos')
    } else if (params.tab === 'sales') {
      setTab('sales')
    }
  }, [params.editSaleId, params.mode, params.customerId, params.tab])

  return (
    <div className={tab === 'pos' ? 'h-full flex flex-col min-h-0 gap-2 overflow-hidden' : 'space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <Tabs
          value={tab}
          onChange={(next) => {
            setTab(next)
            if (next === 'sales') go('/owner/pos', { tab: 'sales' })
            else go('/owner/pos')
          }}
          items={[
            { id: 'pos', label: 'POS Terminal' },
            { id: 'sales', label: 'Sales & Returns' },
          ]}
        />
      </div>
      {tab === 'pos' ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <POSPage onOpenSalesHistory={() => setTab('sales')} />
        </div>
      ) : (
        <SalesPage
          onOpenNewSale={() => {
            setTab('pos')
            go('/owner/pos')
          }}
          onEditSale={(saleId) => {
            setTab('pos')
            go('/owner/pos', { editSaleId: saleId })
          }}
        />
      )}
    </div>
  )
}

function AccountSettingsPage() {
  const { user, toast, refreshUser } = useApp()
  const [curPw, setCurPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPw.length < 8) return toast('New password must be at least 8 characters', 'err')
    if (newPw !== confirmPw) return toast('Passwords do not match', 'err')
    setBusy(true)
    try {
      await api.changePassword({ currentPassword: curPw, newPassword: newPw })
      setCurPw('')
      setNewPw('')
      setConfirmPw('')
      await refreshUser()
      toast('Password updated successfully')
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader title="Account & Security" sub={`Signed in as ${user.fullName} (${user.username})`} />
      <Card className="p-5 max-w-md space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A] dark:text-[#F3F4F6]">
          <KeyRound size={16} className="text-[#4F46E5] dark:text-[#818CF8]" />
          Change Password
        </div>
        <form onSubmit={submit} className="space-y-3">
          <Field label="Current Password">
            <input type="password" className={inputCls} value={curPw} onChange={(e) => setCurPw(e.target.value)} />
          </Field>
          <Field label="New Password">
            <input type="password" className={inputCls} placeholder="Min 8 characters" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          </Field>
          <Field label="Confirm New Password">
            <input type="password" className={inputCls} value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} />
          </Field>
          <Button type="submit" disabled={busy}>
            {busy ? 'Updating…' : 'Update Password'}
          </Button>
        </form>
      </Card>
    </div>
  )
}

const NAV_ITEMS: NavItem[] = [
  // Owner Portal — Exact 8 route items + Logout (9th item rendered in sidebar)
  { path: '/owner', label: 'Dashboard', icon: LayoutDashboard, group: 'owner', roles: ['owner'], render: () => <OwnerDashboard /> },
  { path: '/owner/products', label: 'Products', icon: Package, group: 'owner', roles: ['owner'], render: () => <ProductsPage /> },
  { path: '/owner/pos', label: 'POS / Sales', icon: ShoppingCart, group: 'owner', roles: ['owner'], render: () => <POSAndSalesWorkspace /> },
  { path: '/owner/baki-khata', label: 'Baki Khata', icon: BookOpen, group: 'owner', roles: ['owner'], render: () => <CustomersPage /> },
  { path: '/owner/inventory', label: 'Inventory', icon: Boxes, group: 'owner', roles: ['owner'], render: () => <InventoryPage /> },
  { path: '/owner/reports', label: 'Reports', icon: FileBarChart, group: 'owner', roles: ['owner'], render: () => <ReportsPage /> },
  { path: '/owner/users', label: 'Users', icon: Users, group: 'owner', roles: ['owner'], render: () => <AdminPage section="users" /> },
  { path: '/owner/settings', label: 'Settings', icon: Settings, group: 'owner', roles: ['owner'], render: () => <AdminPage section="settings" /> },

  // Admin Portal — Exact 11 route items + Logout (12th item rendered in sidebar)
  { path: '/admin', label: 'Dashboard', icon: LayoutDashboard, group: 'admin', roles: ['admin'], render: () => <AdminDashboard /> },
  { path: '/admin/products', label: 'Product Management', icon: Package, group: 'admin', roles: ['admin'], requiredPerm: 'products.manage', render: () => <ProductsPage /> },
  { path: '/admin/inventory', label: 'Stock / Inventory', icon: Boxes, group: 'admin', roles: ['admin'], requiredPerm: 'inventory.adjust', render: () => <InventoryPage /> },
  { path: '/admin/customers', label: 'Customer Management', icon: BookOpen, group: 'admin', roles: ['admin'], requiredAnyPerm: ['customers.manage', 'baki.collect'], render: () => <CustomersPage /> },
  { path: '/admin/credit-limits', label: 'Credit Limit & Due Days', icon: SlidersHorizontal, group: 'admin', roles: ['admin'], requiredPerm: 'credit.limits.manage', render: () => <CreditLimitsPage /> },
  { path: '/admin/credit-overrides', label: 'Credit Override Approval', icon: ShieldAlert, group: 'admin', roles: ['admin'], requiredPerm: 'credit.overrides.approve', render: () => <CreditOverridesPage /> },
  { path: '/admin/sales', label: 'Sales Management', icon: Receipt, group: 'admin', roles: ['admin'], requiredPerm: 'sale.view_all', render: () => <AdminSalesPage /> },
  { path: '/admin/users', label: 'Users & Roles', icon: Users, group: 'admin', roles: ['admin'], requiredPerm: 'users.manage', render: () => <AdminPage section="users" /> },
  { path: '/admin/suppliers', label: 'Suppliers & Purchase', icon: Truck, group: 'admin', roles: ['admin'], requiredAnyPerm: ['suppliers.manage', 'purchases.manage'], render: () => <SuppliersPage /> },
  { path: '/admin/reports', label: 'Reports & Analytics', icon: FileBarChart, group: 'admin', roles: ['admin'], requiredPerm: 'reports.view', render: () => <ReportsPage /> },
  { path: '/admin/audit-log', label: 'Audit Log', icon: History, group: 'admin', roles: ['admin'], requiredPerm: 'logs.view', render: () => <AdminAuditLogPage /> },

  // Store Staff Operations (when Owner/Admin creates Cashier / Manager accounts in Users)
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'store', requiredPerm: 'reports.view', render: () => <Dashboard /> },
  { path: '/pos', label: 'POS Terminal', icon: ShoppingCart, group: 'store', requiredPerm: 'pos.sell', render: () => <POSPage /> },
  { path: '/products', label: 'Products', icon: Package, group: 'store', render: () => <ProductsPage /> },
  { path: '/inventory', label: 'Inventory', icon: Boxes, group: 'store', requiredPerm: 'inventory.adjust', render: () => <InventoryPage /> },
  {
    path: '/customers',
    label: 'Baki Khata',
    icon: BookOpen,
    group: 'store',
    requiredAnyPerm: ['customers.manage', 'baki.collect'],
    render: () => <CustomersPage />,
  },
  { path: '/sales', label: 'Sales & Returns', icon: Receipt, group: 'store', render: () => <SalesPage /> },
  { path: '/reports', label: 'Reports', icon: FileBarChart, group: 'store', requiredPerm: 'reports.view', render: () => <ReportsPage /> },
]

function canAccessItem(item: NavItem, role: AuthUser['role'], hasPerm: (code: string) => boolean): boolean {
  if (item.roles && !item.roles.includes(role)) return false
  if (item.requiredPerm && !hasPerm(item.requiredPerm)) return false
  if (item.requiredAnyPerm && !item.requiredAnyPerm.some((p) => hasPerm(p))) return false
  return true
}

function Shell() {
  const { user, settings, alerts, go, logout, hasPerm } = useApp()
  const { isDark, setTheme } = useTheme()
  const path = useContext(PageCtx)
  const reduced = useReducedMotion()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const permittedItems = NAV_ITEMS.filter((n) => canAccessItem(n, user.role, hasPerm))
  const storeItems = permittedItems.filter((n) => n.group === 'store')
  const ownerPrimaryItems = permittedItems.filter((n) => n.group === 'owner' && n.path !== '/owner/settings')
  const ownerSettingsItem = permittedItems.find((n) => n.group === 'owner' && n.path === '/owner/settings')
  const adminItems = permittedItems.filter((n) => n.group === 'admin')

  const isSettingsPath = path === '/settings'
  const matchedNav = NAV_ITEMS.find((n) => n.path === path)
  const allowedMatch = permittedItems.find((n) => n.path === path)
  const unauthorized =
    !isSettingsPath &&
    ((matchedNav && !allowedMatch) ||
      (path.startsWith('/owner') && user.role !== 'owner') ||
      (path.startsWith('/admin') && user.role !== 'admin'))

  const fallbackRoute = homeRouteForRole(user.role)
  const roleLabel =
    user.role === 'owner'
      ? 'Owner'
      : user.role === 'admin'
        ? 'Admin'
        : user.role === 'manager'
          ? 'Manager'
          : 'Cashier'

  const renderGroup = (items: NavItem[], isCollapsed: boolean, onSelect?: () => void) => {
    if (items.length === 0) return null
    return (
      <div className="space-y-0.5">
        {items.map((n) => {
          const active = !unauthorized && path === n.path
          return (
            <button
              key={n.path}
              type="button"
              onClick={() => {
                go(n.path)
                onSelect?.()
              }}
              title={isCollapsed ? n.label : undefined}
              className={cx(
                'relative group w-full flex items-center gap-2.5 px-3 h-9.5 rounded-[9px] text-[13px] transition-colors duration-150 cursor-pointer',
                isCollapsed && 'justify-center px-0',
                active
                  ? 'text-[#3730A3] dark:text-[#A5B4FC] font-semibold'
                  : 'text-[#475569] dark:text-[#9CA3AF] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] hover:bg-[#F1F5F9] dark:hover:bg-[#1C2028]',
              )}
            >
              {active && (
                <motion.span
                  layoutId={onSelect ? 'nav-pill-mobile' : 'nav-pill-desktop'}
                  transition={{ duration: reduced ? 0.01 : 0.2, ease: MOTION_EASE }}
                  className="absolute inset-0 rounded-[9px] bg-[#EEF2FF] dark:bg-[#4F46E5]/16 border border-[#C7D2FE] dark:border-[#6366F1]/32 shadow-[0_1px_2px_rgba(79,70,229,0.08)] dark:shadow-none"
                />
              )}
              <span className="relative z-10 shrink-0">
                <n.icon size={16} />
              </span>
              {!isCollapsed && <span className="relative z-10 truncate flex-1 text-left">{n.label}</span>}
              {!isCollapsed && (n.path === '/dashboard' || n.path === '/owner' || n.path === '/admin') && alerts.length > 0 && (
                <span className="relative z-10 rounded-[6px] bg-[#FEF3C7] dark:bg-[#D97706]/18 text-[#B45309] dark:text-[#FBBF24] border border-[#FDE68A] dark:border-[#F59E0B]/30 px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                  {alerts.length}
                </span>
              )}
            </button>
          )
        })}
      </div>
    )
  }

  const renderNavContent = (isCollapsed: boolean, onSelect?: () => void) => (
    <>
      <div className="px-3.5 h-15 flex items-center justify-between gap-2 border-b border-[#E5E9F0] dark:border-[#262A34] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="size-9 rounded-[9px] bg-[#16A34A] text-white grid place-items-center shrink-0 overflow-hidden shadow-[0_2px_6px_rgba(22,163,74,0.28)]">
            {settings.logoUrl ? (
              <img src={settings.logoUrl} alt={settings.shopName} className="w-full h-full object-cover" />
            ) : (
              <ShoppingBag size={18} />
            )}
          </div>
          {!isCollapsed && (
            <div className="leading-tight min-w-0">
              <div className="text-[#0F172A] dark:text-[#F3F4F6] font-bold text-[13.5px] tracking-[-0.01em] truncate">
                {settings.shopName || 'SMART POS'}
              </div>
              <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">Grocery POS &amp; Khata</div>
            </div>
          )}
        </div>
        {!onSelect && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden md:grid size-7 place-items-center rounded-[7px] text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] hover:bg-[#F1F5F9] dark:hover:bg-[#1C2028] transition cursor-pointer"
          >
            {isCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {user.role === 'owner'
          ? renderGroup(ownerPrimaryItems, isCollapsed, onSelect)
          : user.role === 'admin'
            ? renderGroup(adminItems, isCollapsed, onSelect)
            : renderGroup(storeItems, isCollapsed, onSelect)}
      </nav>

      {/* Bottom Sidebar Section: Appearance -> Settings -> Logout (above User Profile) */}
      <div className="px-2.5 py-2.5 border-t border-[#E5E9F0] dark:border-[#232833] space-y-1 shrink-0">
        {!isCollapsed && (
          <div className="px-2.5 pb-0.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-[#9BA3B4]">
            Appearance
          </div>
        )}
        <div role="group" aria-label="Appearance" className="space-y-0.5">
          <button
            type="button"
            onClick={() => setTheme('light')}
            aria-pressed={!isDark}
            title={isCollapsed ? 'Light Mode' : undefined}
            className={cx(
              'w-full flex items-center gap-2.5 px-3 h-8.5 rounded-[9px] text-[12.5px] transition-colors duration-150 cursor-pointer border',
              isCollapsed && 'justify-center px-0',
              !isDark
                ? 'bg-[#EEF2FF] dark:bg-[#4F46E5]/16 text-[#3730A3] dark:text-[#A5B4FC] border-[#C7D2FE] dark:border-[#6366F1]/32 font-semibold shadow-[0_1px_2px_rgba(79,70,229,0.08)] dark:shadow-none'
                : 'border-transparent text-[#475569] dark:text-[#9CA3AF] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] hover:bg-[#F1F5F9] dark:hover:bg-[#1C2028]',
            )}
          >
            <Sun size={15} className="shrink-0" />
            {!isCollapsed && <span className="truncate flex-1 text-left">Light Mode</span>}
            {!isCollapsed && !isDark && <Check size={13} className="shrink-0 text-[#4F46E5] dark:text-[#A5B4FC]" />}
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            aria-pressed={isDark}
            title={isCollapsed ? 'Dark Mode' : undefined}
            className={cx(
              'w-full flex items-center gap-2.5 px-3 h-8.5 rounded-[9px] text-[12.5px] transition-colors duration-150 cursor-pointer border',
              isCollapsed && 'justify-center px-0',
              isDark
                ? 'bg-[#EEF2FF] dark:bg-[#4F46E5]/16 text-[#3730A3] dark:text-[#A5B4FC] border-[#C7D2FE] dark:border-[#6366F1]/32 font-semibold shadow-[0_1px_2px_rgba(79,70,229,0.08)] dark:shadow-none'
                : 'border-transparent text-[#475569] dark:text-[#9CA3AF] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] hover:bg-[#F1F5F9] dark:hover:bg-[#1C2028]',
            )}
          >
            <Moon size={15} className="shrink-0" />
            {!isCollapsed && <span className="truncate flex-1 text-left">Dark Mode</span>}
            {!isCollapsed && isDark && <Check size={13} className="shrink-0 text-[#4F46E5] dark:text-[#A5B4FC]" />}
          </button>
        </div>

        <div className="border-t border-[#E5E9F0] dark:border-[#232833] my-1.5" />

        {user.role === 'owner' && ownerSettingsItem && renderGroup([ownerSettingsItem], isCollapsed, onSelect)}

        {user.role !== 'owner' && user.role !== 'admin' && (
          <button
            type="button"
            onClick={() => {
              go('/settings')
              onSelect?.()
            }}
            title={isCollapsed ? 'Account Security' : undefined}
            className={cx(
              'relative group w-full flex items-center gap-2.5 px-3 h-9 rounded-[9px] text-[13px] transition-colors duration-150 cursor-pointer',
              isCollapsed && 'justify-center px-0',
              isSettingsPath
                ? 'text-[#3730A3] dark:text-[#A5B4FC] font-semibold bg-[#EEF2FF] dark:bg-[#4F46E5]/16 border border-[#C7D2FE] dark:border-[#6366F1]/32'
                : 'text-[#475569] dark:text-[#9CA3AF] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] hover:bg-[#F1F5F9] dark:hover:bg-[#1C2028]',
            )}
          >
            <KeyRound size={16} className="shrink-0" />
            {!isCollapsed && <span className="truncate flex-1 text-left">Account Security</span>}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onSelect?.()
            logout()
          }}
          title={isCollapsed ? 'Logout' : undefined}
          className={cx(
            'relative group w-full flex items-center gap-2.5 px-3 h-9 rounded-[9px] text-[13px] text-[#DC2626] dark:text-[#F87171] hover:bg-[#FEE2E2] dark:hover:bg-[#DC2626]/16 transition-colors duration-150 cursor-pointer',
            isCollapsed && 'justify-center px-0',
          )}
        >
          <LogOut size={16} className="shrink-0" />
          {!isCollapsed && <span className="truncate flex-1 text-left font-medium">Logout</span>}
        </button>
      </div>

      <div className="p-3 border-t border-[#E5E9F0] dark:border-[#232833] bg-[#F8FAFC] dark:bg-[#0F1116] shrink-0">
        <div className={cx('flex items-center gap-2.5', isCollapsed && 'justify-center')}>
          <div className="size-8 rounded-[9px] bg-[#EEF2FF] dark:bg-[#4F46E5]/18 text-[#4338CA] dark:text-[#A5B4FC] border border-[#C7D2FE] dark:border-[#6366F1]/32 grid place-items-center text-xs font-bold shrink-0">
            {(user.fullName[0] ?? 'O').toUpperCase()}
          </div>
          {!isCollapsed && (
            <div className="flex-1 min-w-0">
              <div className="text-xs text-[#0F172A] dark:text-[#F3F4F6] truncate font-semibold">{user.fullName}</div>
              <div className="text-[11px] text-[#64748B] dark:text-[#9BA3B4] truncate">@{user.username} • {roleLabel}</div>
            </div>
          )}
        </div>
      </div>
    </>
  )

  return (
    <div className="flex h-full overflow-hidden bg-[#F5F7FA] dark:bg-[#0B0D11]">
      <motion.aside
        animate={{ width: collapsed ? 72 : 244 }}
        transition={{ duration: reduced ? 0.01 : 0.2, ease: MOTION_EASE }}
        className="hidden md:flex shrink-0 bg-white dark:bg-[#111419] border-r border-[#E5E9F0] dark:border-[#232833] flex-col overflow-hidden"
      >
        {renderNavContent(collapsed)}
      </motion.aside>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 md:hidden bg-[#0F172A]/40 dark:bg-black/68 backdrop-blur-[2px] flex"
            onClick={() => setMobileOpen(false)}
          >
            <motion.aside
              initial={{ x: -236 }}
              animate={{ x: 0 }}
              exit={{ x: -236 }}
              transition={{ duration: 0.2, ease: MOTION_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-60 bg-white dark:bg-[#14161B] border-r border-[#E5E9F0] dark:border-[#262A34] flex flex-col h-full shadow-xl"
            >
              <div className="flex justify-end p-2 border-b border-[#E5E9F0] dark:border-[#262A34]">
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] p-1 rounded-md cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              {renderNavContent(false, () => setMobileOpen(false))}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="md:hidden h-13 px-3.5 border-b border-[#E5E9F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="p-1.5 rounded-[8px] text-[#0F172A] dark:text-[#F3F4F6] hover:bg-[#F1F5F9] dark:hover:bg-[#1C2028] cursor-pointer"
          >
            <Menu size={18} />
          </button>
          <span className="text-xs font-bold text-[#0F172A] dark:text-[#F3F4F6] flex items-center gap-1.5 truncate">
            <Store size={14} className="text-[#16A34A] shrink-0" />
            <span className="truncate">{settings.shopName || 'SMART POS'}</span>
          </span>
          <Badge tone="indigo">{roleLabel}</Badge>
        </header>

        <main className="flex-1 overflow-auto p-3 sm:p-4 min-w-0">
          <AnimatePresence mode="wait">
            <PageTransition pageKey={unauthorized ? `denied-${path}` : path}>
              {unauthorized ? (
                <AccessDenied
                  title="Access Restricted"
                  message={`The "${path}" page is not accessible with your ${roleLabel} account.`}
                  backLabel={user.role === 'cashier' ? 'Back to POS Terminal' : 'Back to Dashboard'}
                  onBack={() => go(fallbackRoute)}
                />
              ) : isSettingsPath ? (
                user.role === 'owner' ? (
                  <AdminPage section="settings" />
                ) : (
                  <AccountSettingsPage />
                )
              ) : allowedMatch ? (
                allowedMatch.render()
              ) : (
                (permittedItems.find((i) => i.path === fallbackRoute) ?? permittedItems[0])?.render() ?? null
              )}
            </PageTransition>
          </AnimatePresence>
        </main>
      </div>
    </div>
  )
}

function portalFromLocation(): LoginPortalPath {
  const p = window.location.pathname.toLowerCase()
  if (p === '/admin/login' || p === '/admin' || p.startsWith('/admin/')) return '/admin/login'
  return '/owner/login'
}

function ForceChangePasswordScreen({
  user,
  onCompleted,
  onLogout,
}: {
  user: AuthUser
  onCompleted: () => Promise<void>
  onLogout: () => Promise<void>
}) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (window.location.pathname !== '/change-password') {
      window.history.replaceState({}, '', '/change-password')
    }
  }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentPassword) return setErr('Enter your current temporary password')
    if (newPassword.length < 8) return setErr('New password must be at least 8 characters')
    if (newPassword !== confirmPassword) return setErr('New passwords do not match')
    setBusy(true)
    setErr('')
    try {
      await api.changePassword({ currentPassword, newPassword })
      await onCompleted()
    } catch (error) {
      setErr((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="h-full grid place-items-center p-4 bg-[#F6F8FB] dark:bg-[#0C0D10]">
      <div className="w-full max-w-[420px] rounded-[14px] border border-[#E5E9F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] p-7 space-y-5 shadow-[0_14px_40px_rgba(15,23,42,0.08)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.6)]">
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-[10px] bg-[#FEF3C7] dark:bg-[#D97706]/18 text-[#D97706] dark:text-[#FBBF24] border border-[#FDE68A] dark:border-[#F59E0B]/30 grid place-items-center shrink-0">
            <Lock size={20} />
          </div>
          <div>
            <h1 className="text-base font-bold text-[#0F172A] dark:text-[#F3F4F6]">Password Change Required</h1>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Signed in as <span className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{user.username}</span>. Set a personal password before continuing.
            </p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <Field label="Current Password">
            <input
              type="password"
              autoFocus
              className={inputCls}
              placeholder="Enter current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </Field>
          <Field label="New Password">
            <input
              type="password"
              className={inputCls}
              placeholder="At least 8 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </Field>
          <Field label="Confirm New Password">
            <input
              type="password"
              className={inputCls}
              placeholder="Repeat new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </Field>
          {err && <div className="text-xs text-[#EF4444] dark:text-[#F87171] font-medium">{err}</div>}
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onLogout} className="flex-1">
              Sign Out
            </Button>
            <Button type="submit" disabled={busy} className="flex-1">
              {busy ? 'Saving…' : 'Update & Continue'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

function AppRoot() {
  const [ready, setReady] = useState(false)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [needsOwnerSetup, setNeedsOwnerSetup] = useState(false)
  const [settings, setSettings] = useState<BusinessSetting | null>(null)
  const [bootError, setBootError] = useState('')
  const [loginPortal, setLoginPortal] = useState<LoginPortalPath>(portalFromLocation)

  const checkSession = async () => {
    try {
      const res = await api.me()
      setUser(res.user)
      setNeedsSetup(res.needsSetup)
      setNeedsOwnerSetup(res.needsOwnerSetup)
      setSettings(res.settings)
      setBootError('')
    } catch (err) {
      setBootError((err as Error).message)
    } finally {
      setReady(true)
    }
  }

  useEffect(() => {
    checkSession()
  }, [])

  useEffect(() => {
    const onPop = () => {
      if (!user) {
        setLoginPortal(portalFromLocation())
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [user])

  useEffect(() => {
    if (ready && !user && window.location.pathname !== loginPortal) {
      window.history.replaceState({}, '', loginPortal)
    }
  }, [ready, user, loginPortal])

  const navigatePortal = (nextPortal: LoginPortalPath) => {
    window.history.replaceState({}, '', nextPortal)
    setLoginPortal(nextPortal)
  }

  const handleLogout = async () => {
    const currentRole = user?.role
    try {
      await api.logout()
    } catch {
      // ignore
    }
    const nextLogin: LoginPortalPath = currentRole === 'admin' ? '/admin/login' : '/owner/login'
    window.history.replaceState({}, '', nextLogin)
    setLoginPortal(nextLogin)
    setUser(null)
    checkSession()
  }

  if (!ready) {
    return (
      <div className="h-full grid place-items-center bg-[#F6F8FB] dark:bg-[#0C0D10] text-xs text-[#64748B] dark:text-[#94A3B8]">
        Starting SMART POS…
      </div>
    )
  }

  if (bootError) {
    return (
      <div className="h-full grid place-items-center p-4 bg-[#F6F8FB] dark:bg-[#0C0D10]">
        <div className="max-w-md w-full rounded-[14px] border border-[#E5E9F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] p-6 text-center space-y-3 shadow-[var(--pos-card-shadow)]">
          <div className="text-sm font-bold text-[#EF4444] dark:text-[#F87171]">Local Server Unreachable</div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{bootError}</p>
          <Button onClick={checkSession}>Retry Connection</Button>
        </div>
      </div>
    )
  }

  if (!user || !settings) {
    const onAuthenticated = (u: AuthUser) => {
      setUser(u)
      if (!u.mustChangePassword) {
        window.history.replaceState({}, '', homeRouteForRole(u.role))
      }
      checkSession()
    }

    if (loginPortal === '/admin/login') {
      return <AdminLoginPage onAuthenticated={onAuthenticated} onNavigatePortal={navigatePortal} />
    }
    return (
      <OwnerLoginPage
        needsSetup={needsSetup}
        needsOwnerSetup={needsOwnerSetup}
        onAuthenticated={onAuthenticated}
        onNavigatePortal={navigatePortal}
      />
    )
  }

  if (user.mustChangePassword) {
    return (
      <ForceChangePasswordScreen
        user={user}
        onCompleted={async () => {
          window.history.replaceState({}, '', homeRouteForRole(user.role))
          await checkSession()
        }}
        onLogout={handleLogout}
      />
    )
  }

  return (
    <Provider key={user.id} user={user} initialSettings={settings} refreshUser={checkSession} logout={handleLogout}>
      <Shell />
    </Provider>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <AppRoot />
      </MotionConfig>
    </ThemeProvider>
  )
}
