import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  Copy,
  CreditCard,
  Crown,
  Database,
  DatabaseBackup,
  Download,
  Edit2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserCog,
  UserX,
  Users as UsersIcon,
} from 'lucide-react'
import { useApp } from '@/ctx'
import { api } from '@/lib/api'
import { optimizeProductImage } from '@/lib/image'
import { downloadLegacyBackupJSON, readLegacyIndexedDB } from '@/lib/legacyBackup'
import {
  ALL_PAY_METHODS,
  PAY_METHOD_LABELS,
  getEnabledPayMethods,
  getUnitsList,
  type ActivityLogRow,
  type AppRole,
  type BackupHistoryRow,
  type DemoStatusResponse,
  type PayMethod,
  type PermissionInfo,
  type RoleInfo,
  type UserAccount,
  type UserSessionInfo,
} from '@/lib/types'
import { fmtDate, fmtTime } from '@/lib/util'
import { Badge, Button, Card, Empty, Field, Modal, PageHeader, Tabs, inputCls } from '@/ui/kit'

export type AdminSection = 'users' | 'settings'

const PERM_GROUPS: { title: string; codes: string[] }[] = [
  { title: 'POS & Sales', codes: ['pos.sell', 'sale.view_all', 'sale.edit', 'sale.cancel', 'sale.return'] },
  {
    title: 'Customers, Baki Khata & Credit Control',
    codes: ['customers.manage', 'baki.collect', 'credit.limits.manage', 'credit.overrides.approve'],
  },
  { title: 'Products, Suppliers & Inventory', codes: ['products.manage', 'inventory.adjust', 'suppliers.manage', 'purchases.manage'] },
  {
    title: 'Reports, Audit & System',
    codes: ['reports.view', 'reports.profit', 'expenses.manage', 'users.manage', 'roles.manage', 'logs.view', 'settings.manage', 'payments.manage', 'invoices.manage', 'backup.manage'],
  },
]

function fmtBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function roleBadgeTone(role: AppRole) {
  if (role === 'owner') return 'amber' as const
  if (role === 'admin') return 'indigo' as const
  if (role === 'manager') return 'green' as const
  return 'neutral' as const
}

function roleDisplayLabel(role: AppRole): string {
  if (role === 'owner') return 'Owner'
  if (role === 'admin') return 'Admin'
  if (role === 'manager') return 'Manager'
  return 'Cashier'
}

export default function AdminPage({ section = 'users' }: { section?: AdminSection }) {
  const { user, settings, refreshSettings, refreshAlerts, refreshUser, toast, logout } = useApp()
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'

  // Users vs Permissions sub-tab & Settings sub-tab
  const [usersTab, setUsersTab] = useState<'accounts' | 'roles'>('accounts')
  const [settingsTab, setSettingsTab] = useState<'profile' | 'security' | 'shop' | 'pos' | 'backup'>('profile')

  // Owner Profile state
  const [pName, setPName] = useState(user.fullName)
  const [pUsername, setPUsername] = useState(user.username)
  const [pEmail, setPEmail] = useState(user.email ?? '')
  const [pPhone, setPPhone] = useState(user.phone ?? '')

  // Account security state
  const [curPw, setCurPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [showSecPw, setShowSecPw] = useState(false)
  const [sessions, setSessions] = useState<UserSessionInfo[]>([])

  // Users state
  const [users, setUsers] = useState<UserAccount[]>([])
  const [userModal, setUserModal] = useState(false)
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null)
  const [uName, setUName] = useState('')
  const [uUsername, setUUsername] = useState('')
  const [uEmail, setUEmail] = useState('')
  const [uPhone, setUPhone] = useState('')
  const [uPassword, setUPassword] = useState('')
  const [uRole, setURole] = useState<AppRole>('cashier')
  const [uActive, setUActive] = useState(true)
  const [uMustChange, setUMustChange] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<UserAccount | null>(null)
  const [resetModal, setResetModal] = useState<{ username: string; resetCode: string; expiresAt: string } | null>(null)
  const [activityModal, setActivityModal] = useState<{ user: UserAccount; logs: ActivityLogRow[] } | null>(null)

  // Roles & Permissions state
  const [roles, setRoles] = useState<RoleInfo[]>([])
  const [permissions, setPermissions] = useState<PermissionInfo[]>([])
  const [roleDrafts, setRoleDrafts] = useState<Record<string, Set<string>>>({})

  // Business Settings state
  const [sShop, setSShop] = useState(settings.shopName)
  const [sAddr, setSAddr] = useState(settings.address)
  const [sPhone, setSPhone] = useState(settings.phone)
  const [sEmail, setSEmail] = useState(settings.email ?? '')
  const [sLogo, setSLogo] = useState<string | null>(settings.logoUrl)
  const [sSym, setSSym] = useState(settings.currencySymbol)
  const [sDateFmt, setSDateFmt] = useState(settings.dateFormat || 'dd MMM yyyy')
  const [sTaxPct, setSTaxPct] = useState(String((settings.taxRateBps ?? 0) / 100))
  const [sCreditDays, setSCreditDays] = useState(String(settings.defaultCreditDays ?? 15))
  const [sExpiryWarn, setSExpiryWarn] = useState(String(settings.expiryWarnDays))
  const [sMaxDisc, setSMaxDisc] = useState(String(settings.cashierMaxDiscountBps / 100))
  const [sSessionTtl, setSSessionTtl] = useState(String(settings.sessionTtlMinutes))
  const [sAllowNegStock, setSAllowNegStock] = useState(Boolean(settings.allowNegativeStock))
  const [sUnits, setSUnits] = useState<string[]>(() => getUnitsList(settings))
  const [newUnit, setNewUnit] = useState('')
  const [logoUploading, setLogoUploading] = useState(false)
  const logoFileRef = useRef<HTMLInputElement>(null)

  // Payment & Invoice Settings state
  const [enabledMethods, setEnabledMethods] = useState<PayMethod[]>(() => getEnabledPayMethods(settings))
  const [sInvPrefix, setSInvPrefix] = useState(settings.invoicePrefix || 'INV')
  const [sInvFormat, setSInvFormat] = useState<'a4' | 'thermal'>(settings.defaultInvoiceFormat || 'a4')
  const [sFooter, setSFooter] = useState(settings.invoiceFooter)
  const [sReturnPolicy, setSReturnPolicy] = useState(settings.returnPolicy ?? '')
  const [sTerms, setSTerms] = useState(settings.termsAndConditions ?? '')

  // Backup / Migration / Starter Catalog state
  const restoreInputRef = useRef<HTMLInputElement>(null)
  const migrateJsonInputRef = useRef<HTMLInputElement>(null)
  const [backupHistory, setBackupHistory] = useState<BackupHistoryRow[]>([])
  const [hasLegacyIdb, setHasLegacyIdb] = useState(false)
  const [legacyPayload, setLegacyPayload] = useState<unknown | null>(null)
  const [legacySourceLabel, setLegacySourceLabel] = useState('')
  const [previewResult, setPreviewResult] = useState<{
    counts: Record<string, { total: number; new?: number }>
    warnings: string[]
  } | null>(null)
  const [restoreConfirmFile, setRestoreConfirmFile] = useState<File | null>(null)
  const [demoStatus, setDemoStatus] = useState<DemoStatusResponse | null>(null)
  const [clearDemoConfirm, setClearDemoConfirm] = useState(false)

  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setPName(user.fullName)
    setPUsername(user.username)
    setPEmail(user.email ?? '')
    setPPhone(user.phone ?? '')
  }, [user])

  useEffect(() => {
    setSShop(settings.shopName)
    setSAddr(settings.address)
    setSPhone(settings.phone)
    setSEmail(settings.email ?? '')
    setSLogo(settings.logoUrl)
    setSSym(settings.currencySymbol)
    setSDateFmt(settings.dateFormat || 'dd MMM yyyy')
    setSTaxPct(String((settings.taxRateBps ?? 0) / 100))
    setSCreditDays(String(settings.defaultCreditDays ?? 15))
    setSExpiryWarn(String(settings.expiryWarnDays))
    setSMaxDisc(String(settings.cashierMaxDiscountBps / 100))
    setSSessionTtl(String(settings.sessionTtlMinutes))
    setSAllowNegStock(Boolean(settings.allowNegativeStock))
    setSUnits(getUnitsList(settings))
    setEnabledMethods(getEnabledPayMethods(settings))
    setSInvPrefix(settings.invoicePrefix || 'INV')
    setSInvFormat(settings.defaultInvoiceFormat || 'a4')
    setSFooter(settings.invoiceFooter)
    setSReturnPolicy(settings.returnPolicy ?? '')
    setSTerms(settings.termsAndConditions ?? '')
  }, [settings])

  const loadUsers = useCallback(async () => {
    try {
      setUsers(await api.getUsers())
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }, [toast])

  const loadSessions = useCallback(async () => {
    try {
      setSessions(await api.getSessions())
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }, [toast])

  const loadRoles = useCallback(async () => {
    try {
      const [r, p] = await Promise.all([api.getRoles(), api.getPermissions()])
      setRoles(r)
      setPermissions(p)
      const drafts: Record<string, Set<string>> = {}
      r.forEach((role) => {
        drafts[role.id] = new Set(role.permissions)
      })
      setRoleDrafts(drafts)
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }, [toast])

  const loadBackupData = useCallback(async () => {
    try {
      const [hist, demo, legacy] = await Promise.all([
        api.getBackupHistory(),
        api.getDemoStatus(),
        readLegacyIndexedDB(),
      ])
      setBackupHistory(hist)
      setDemoStatus(demo)
      setHasLegacyIdb(Boolean(legacy))
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }, [toast])

  useEffect(() => {
    if (section === 'users') {
      loadUsers()
      loadRoles()
    } else if (section === 'settings') {
      loadSessions()
      loadBackupData()
    }
  }, [section, loadUsers, loadRoles, loadSessions, loadBackupData])

  // ---------------- USERS HANDLERS ----------------
  const openUserCreate = () => {
    setEditingUser(null)
    setUName('')
    setUUsername('')
    setUEmail('')
    setUPhone('')
    setUPassword('')
    setURole('cashier')
    setUActive(true)
    setUMustChange(false)
    setUserModal(true)
  }

  const openUserEdit = (u: UserAccount) => {
    setEditingUser(u)
    setUName(u.fullName)
    setUUsername(u.username)
    setUEmail(u.email ?? '')
    setUPhone(u.phone ?? '')
    setUPassword('')
    setURole(u.role)
    setUActive(u.isActive)
    setUMustChange(Boolean(u.mustChangePassword))
    setUserModal(true)
  }

  const saveUser = async () => {
    if (!uName.trim()) return toast('Full name is required', 'err')
    if (!editingUser && (!uUsername.trim() || uPassword.length < 6)) {
      return toast('Username and password (min 6 chars) are required', 'err')
    }
    if (editingUser && uPassword && uPassword.length < 6) {
      return toast('New password must be at least 6 characters', 'err')
    }
    setBusy(true)
    try {
      if (editingUser) {
        await api.updateUser(editingUser.id, {
          fullName: uName.trim(),
          email: uEmail.trim() || null,
          phone: uPhone.trim(),
          role: editingUser.role === 'owner' ? 'owner' : uRole,
          isActive: editingUser.role === 'owner' ? true : uActive,
          mustChangePassword: uMustChange,
          ...(uPassword ? { password: uPassword } : {}),
        })
        toast('User updated')
      } else {
        await api.createUser({
          fullName: uName.trim(),
          username: uUsername.trim(),
          email: uEmail.trim() || undefined,
          phone: uPhone.trim(),
          password: uPassword,
          role: uRole,
          isActive: uActive,
          mustChangePassword: uMustChange,
        })
        toast('Staff account created')
      }
      setUserModal(false)
      await loadUsers()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const toggleUserActive = async (u: UserAccount) => {
    setBusy(true)
    try {
      await api.updateUser(u.id, { isActive: !u.isActive })
      toast(`${u.username} ${!u.isActive ? 'activated' : 'deactivated'}`)
      await loadUsers()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const handleIssueResetCode = async (u: UserAccount) => {
    setBusy(true)
    try {
      const res = await api.issueUserResetToken(u.id)
      setResetModal(res)
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const handleViewUserActivity = async (u: UserAccount) => {
    setBusy(true)
    try {
      const userLogs = await api.getUserActivity(u.id)
      setActivityModal({ user: u, logs: userLogs })
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const confirmDeleteUser = async () => {
    if (!deleteTarget) return
    setBusy(true)
    try {
      await api.deleteUser(deleteTarget.id)
      toast(`Deleted user ${deleteTarget.username}`)
      setDeleteTarget(null)
      await loadUsers()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  // ---------------- ROLES HANDLERS ----------------
  const toggleRolePerm = (roleId: string, code: string) => {
    setRoleDrafts((prev) => {
      const next = new Set(prev[roleId] ?? [])
      if (next.has(code)) next.delete(code)
      else next.add(code)
      return { ...prev, [roleId]: next }
    })
  }

  const saveRolePerms = async (role: RoleInfo) => {
    setBusy(true)
    try {
      const perms = Array.from(roleDrafts[role.id] ?? [])
      await api.updateRolePermissions(role.id, perms)
      toast(`Updated permissions for ${roleDisplayLabel(role.name)}`)
      await Promise.all([loadRoles(), refreshUser()])
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  // ---------------- OWNER PROFILE & SECURITY HANDLERS ----------------
  const saveOwnerProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pName.trim() || !pUsername.trim()) return toast('Full name and username are required', 'err')
    setBusy(true)
    try {
      await api.updateOwnerProfile({
        fullName: pName.trim(),
        username: pUsername.trim(),
        email: pEmail.trim() || null,
        phone: pPhone.trim(),
      })
      await refreshUser()
      toast('Owner profile updated')
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const submitPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!curPw) return toast('Current password is required', 'err')
    if (newPw.length < 8) return toast('New password must be at least 8 characters', 'err')
    if (newPw !== confirmPw) return toast('New passwords do not match', 'err')
    setBusy(true)
    try {
      await api.changePassword({ currentPassword: curPw, newPassword: newPw })
      setCurPw('')
      setNewPw('')
      setConfirmPw('')
      await Promise.all([refreshUser(), loadSessions()])
      toast('Password updated successfully')
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const handleRevokeOthers = async () => {
    setBusy(true)
    try {
      await api.revokeOtherSessions()
      toast('Signed out all other active devices')
      await loadSessions()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  // ---------------- SETTINGS HANDLERS ----------------
  const saveShopSettings = async () => {
    if (!sShop.trim()) return toast('Shop name is required', 'err')
    setBusy(true)
    try {
      await api.updateSettings({
        shopName: sShop.trim(),
        address: sAddr.trim(),
        phone: sPhone.trim(),
        email: sEmail.trim(),
        logoUrl: sLogo,
        currencySymbol: sSym.trim() || '৳',
        dateFormat: sDateFmt,
      })
      await refreshSettings()
      toast('Shop info saved')
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const togglePaymentMethod = (method: PayMethod) => {
    setEnabledMethods((prev) => {
      if (prev.includes(method)) {
        if (prev.length <= 1) {
          toast('At least one payment method must remain enabled', 'err')
          return prev
        }
        return prev.filter((m) => m !== method)
      }
      return [...prev, method]
    })
  }

  const savePosAndInvoiceSettings = async () => {
    if (!sInvPrefix.trim()) return toast('Invoice prefix is required', 'err')
    if (enabledMethods.length === 0) return toast('Enable at least one payment method', 'err')
    setBusy(true)
    try {
      await api.updateSettings({
        taxRatePercent: Math.max(0, Math.min(50, Number(sTaxPct) || 0)),
        defaultCreditDays: Math.max(0, Math.min(365, Number(sCreditDays) || 15)),
        expiryWarnDays: Math.max(0, Number(sExpiryWarn) || 30),
        cashierMaxDiscountPercent: Math.max(0, Math.min(100, Number(sMaxDisc) || 10)),
        sessionTtlMinutes: Math.max(15, Number(sSessionTtl) || 720),
        allowNegativeStock: sAllowNegStock,
        units: sUnits,
        enabledPaymentMethods: enabledMethods,
        invoicePrefix: sInvPrefix.trim().toUpperCase(),
        defaultInvoiceFormat: sInvFormat,
        invoiceFooter: sFooter.trim(),
        returnPolicy: sReturnPolicy.trim(),
        termsAndConditions: sTerms.trim(),
      })
      await refreshSettings()
      toast('POS, payment, and invoice settings saved')
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  // ---------------- BACKUP / MIGRATION / STARTER CATALOG HANDLERS ----------------
  const handleDownloadDb = async () => {
    setBusy(true)
    try {
      const name = await api.downloadBackupDb()
      toast(`Downloaded verified backup ${name}`)
      await loadBackupData()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const handleDownloadJson = async () => {
    setBusy(true)
    try {
      const name = await api.downloadBackupJson()
      toast(`Downloaded JSON export ${name}`)
      await loadBackupData()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const runPreviewIndexedDB = async () => {
    setBusy(true)
    try {
      const data = await readLegacyIndexedDB()
      if (!data) throw new Error('No legacy browser IndexedDB data found.')
      const res = await api.previewMigration({ data })
      setLegacyPayload({ data })
      setLegacySourceLabel('Browser IndexedDB')
      setPreviewResult(res)
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const runPreviewJsonFile = async (file?: File) => {
    if (!file) return
    setBusy(true)
    try {
      const parsed = JSON.parse(await file.text())
      const res = await api.previewMigration(parsed)
      setLegacyPayload(parsed)
      setLegacySourceLabel(`File: ${file.name}`)
      setPreviewResult(res)
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const executeMigration = async () => {
    if (!legacyPayload) return
    setBusy(true)
    try {
      const res = await api.executeMigration(legacyPayload)
      toast(`Migration complete! Safety backup: ${res.safetyBackupFile}`)
      setPreviewResult(null)
      setLegacyPayload(null)
      await Promise.all([refreshSettings(), loadBackupData()])
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const executeRestoreDb = async () => {
    if (!restoreConfirmFile) return
    setBusy(true)
    try {
      const res = await api.restoreDatabaseBinary(restoreConfirmFile)
      toast(res.message)
      setRestoreConfirmFile(null)
      await logout()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const handleSeedDemo = async () => {
    setBusy(true)
    try {
      const res = await api.seedDemoData()
      setDemoStatus(res.status)
      toast(res.message)
      await Promise.all([refreshAlerts(), loadBackupData()])
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const handleClearDemo = async () => {
    setBusy(true)
    try {
      const res = await api.clearDemoData()
      setDemoStatus(res.status)
      setClearDemoConfirm(false)
      toast(res.message)
      await Promise.all([refreshAlerts(), loadBackupData()])
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  // ---------------- SECTION: USERS ----------------
  if (section === 'users') {
    const ownerRole = roles.find((r) => r.name === 'owner')
    const adminRole = roles.find((r) => r.name === 'admin')
    const managerRole = roles.find((r) => r.name === 'manager')
    const cashierRole = roles.find((r) => r.name === 'cashier')
    const permMap = new Map(permissions.map((p) => [p.code, p]))
    const isOwnerViewer = user.role === 'owner'
    const OWNER_ONLY_CODES = new Set(['owner.manage', 'settings.manage', 'payments.manage', 'invoices.manage', 'backup.manage'])

    return (
      <div className="space-y-4">
        <PageHeader
          title="Users & Roles"
          sub={
            isOwnerViewer
              ? 'Manage Admin, Manager, and Cashier accounts and configure role permissions'
              : 'Manage Manager and Cashier staff accounts and configure staff role permissions'
          }
        >
          <Button onClick={openUserCreate}>
            <Plus size={14} />
            Create Staff User
          </Button>
        </PageHeader>

        <Tabs
          value={usersTab}
          onChange={setUsersTab}
          items={[
            { id: 'accounts', label: `Store Users (${users.length})` },
            { id: 'roles', label: 'Staff Role Permissions' },
          ]}
        />

        {usersTab === 'accounts' ? (
          <Card className="overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
                <UsersIcon size={15} className="text-[#4F46E5] dark:text-[#818CF8]" />
                Accounts ({users.length})
              </div>
              <Button size="sm" variant="outline" onClick={loadUsers}>
                <RefreshCw size={13} />
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Full Name</th>
                    <th>Username</th>
                    <th>Contact</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Sessions</th>
                    <th>Last Login</th>
                    <th>Created</th>
                    <th className="r">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-8 text-xs text-[#64748B] dark:text-[#94A3B8]">
                        No accounts found.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{u.fullName}</div>
                          {u.mustChangePassword && (
                            <span className="text-[10px] font-medium text-[#D97706] dark:text-[#FBBF24]">Must change password</span>
                          )}
                        </td>
                        <td className="font-mono text-xs">{u.username}</td>
                        <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">
                          <div>{u.email || '—'}</div>
                          {u.phone && <div className="text-[#64748B] dark:text-[#94A3B8]">{u.phone}</div>}
                        </td>
                        <td>
                          <Badge tone={roleBadgeTone(u.role)}>{roleDisplayLabel(u.role)}</Badge>
                        </td>
                        <td>
                          <Badge tone={u.isActive ? 'green' : 'red'}>{u.isActive ? 'Active' : 'Inactive'}</Badge>
                        </td>
                        <td className="text-xs tabular-nums">{u.activeSessions}</td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{u.lastLoginAt ? fmtTime(u.lastLoginAt, dateFmt) : 'Never'}</td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtDate(u.createdAt, dateFmt)}</td>
                        <td className="r">
                          <div className="inline-flex items-center gap-1">
                            <Button size="sm" variant="ghost" title="Edit user" onClick={() => openUserEdit(u)}>
                              <Edit2 size={13} />
                            </Button>
                            <Button size="sm" variant="ghost" title="Issue 15-min password reset code" onClick={() => handleIssueResetCode(u)}>
                              <KeyRound size={13} className="text-[#4F46E5] dark:text-[#818CF8]" />
                            </Button>
                            <Button size="sm" variant="ghost" title="View user activity" onClick={() => handleViewUserActivity(u)}>
                              <History size={13} className="text-[#475569] dark:text-[#CBD5E1]" />
                            </Button>
                            {u.id !== user.id && u.role !== 'owner' && (
                              <Button
                                size="sm"
                                variant="ghost"
                                title={u.isActive ? 'Deactivate user' : 'Activate user'}
                                onClick={() => toggleUserActive(u)}
                              >
                                {u.isActive ? (
                                  <UserX size={13} className="text-[#D97706] dark:text-[#FBBF24]" />
                                ) : (
                                  <UserCheck size={13} className="text-[#16A34A] dark:text-[#4ADE80]" />
                                )}
                              </Button>
                            )}
                            {u.activeSessions > 0 && u.id !== user.id && u.role !== 'owner' && (
                              <Button
                                size="sm"
                                variant="ghost"
                                title="Revoke active sessions"
                                onClick={async () => {
                                  try {
                                    await api.revokeUserSessions(u.id)
                                    toast('Sessions revoked')
                                    loadUsers()
                                  } catch (err) {
                                    toast((err as Error).message, 'err')
                                  }
                                }}
                              >
                                <LogOut size={13} className="text-[#EF4444] dark:text-[#F87171]" />
                              </Button>
                            )}
                            {u.id !== user.id && u.role !== 'owner' && (
                              <Button size="sm" variant="ghost" title="Delete user" onClick={() => setDeleteTarget(u)}>
                                <Trash2 size={13} className="text-[#EF4444] dark:text-[#F87171]" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        ) : (
          <div className="space-y-4">
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-3">
              {roles.map((r) => {
                const locked = r.name === 'owner' || (!isOwnerViewer && r.name === 'admin')
                return (
                  <Card key={r.id} className="p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {r.name === 'owner' ? (
                          <Crown size={15} className="text-[#D97706] dark:text-[#FBBF24]" />
                        ) : (
                          <Shield size={15} className="text-[#4F46E5] dark:text-[#818CF8]" />
                        )}
                        <span className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">{roleDisplayLabel(r.name)}</span>
                      </div>
                      <Badge tone={roleBadgeTone(r.name)}>{r.userCount} users</Badge>
                    </div>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">{r.description}</p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] font-medium text-[#475569] dark:text-[#CBD5E1]">
                        {r.name === 'owner'
                          ? 'Unrestricted ownership'
                          : `${roleDrafts[r.id]?.size ?? r.permissions.length} permissions enabled`}
                      </span>
                      {locked ? (
                        <Badge tone={r.name === 'owner' ? 'amber' : 'indigo'}>
                          <Lock size={10} className="mr-1" />
                          {r.name === 'owner' ? 'Full Access' : 'Owner Managed'}
                        </Badge>
                      ) : (
                        <Button size="sm" disabled={busy} onClick={() => saveRolePerms(r)}>
                          Save {roleDisplayLabel(r.name)}
                        </Button>
                      )}
                    </div>
                  </Card>
                )
              })}
            </div>

            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Permission</th>
                      <th>Code</th>
                      {ownerRole && <th className="r">Owner</th>}
                      {adminRole && <th className="r">Admin</th>}
                      {managerRole && <th className="r">Manager</th>}
                      {cashierRole && <th className="r">Cashier</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {PERM_GROUPS.map((group) => (
                      <Fragment key={group.title}>
                        <tr className="bg-[#F8FAFC] dark:bg-[#1A1D24]">
                          <td colSpan={6} className="text-[11px] font-bold uppercase tracking-wider text-[#4F46E5] dark:text-[#818CF8]">
                            {group.title}
                          </td>
                        </tr>
                        {group.codes.map((code) => {
                          const perm = permMap.get(code)
                          const isOwnerOnly = OWNER_ONLY_CODES.has(code)
                          return (
                            <tr key={code}>
                              <td className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{perm?.description ?? code}</td>
                              <td className="font-mono text-xs text-[#64748B] dark:text-[#94A3B8]">{code}</td>
                              {ownerRole && (
                                <td className="r">
                                  <span className="inline-flex items-center justify-center size-5 rounded bg-[#FEF3C7] dark:bg-[#D97706]/16 text-[#B45309] dark:text-[#FBBF24]">
                                    <Check size={12} />
                                  </span>
                                </td>
                              )}
                              {adminRole && (
                                <td className="r">
                                  <input
                                    type="checkbox"
                                    disabled={!isOwnerViewer || isOwnerOnly}
                                    className="size-4 accent-[#4F46E5] cursor-pointer disabled:opacity-40"
                                    checked={roleDrafts[adminRole.id]?.has(code) ?? false}
                                    onChange={() => toggleRolePerm(adminRole.id, code)}
                                  />
                                </td>
                              )}
                              {managerRole && (
                                <td className="r">
                                  <input
                                    type="checkbox"
                                    disabled={isOwnerOnly}
                                    className="size-4 accent-[#4F46E5] cursor-pointer disabled:opacity-40"
                                    checked={roleDrafts[managerRole.id]?.has(code) ?? false}
                                    onChange={() => toggleRolePerm(managerRole.id, code)}
                                  />
                                </td>
                              )}
                              {cashierRole && (
                                <td className="r">
                                  <input
                                    type="checkbox"
                                    disabled={isOwnerOnly}
                                    className="size-4 accent-[#4F46E5] cursor-pointer disabled:opacity-40"
                                    checked={roleDrafts[cashierRole.id]?.has(code) ?? false}
                                    onChange={() => toggleRolePerm(cashierRole.id, code)}
                                  />
                                </td>
                              )}
                            </tr>
                          )
                        })}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {userModal && (
          <Modal
            title={editingUser ? `Edit User — ${editingUser.username}` : 'Create Staff Account'}
            onClose={() => setUserModal(false)}
            footer={
              <>
                <Button variant="ghost" onClick={() => setUserModal(false)}>
                  Cancel
                </Button>
                <Button disabled={busy} onClick={saveUser}>
                  {busy ? 'Saving…' : 'Save User'}
                </Button>
              </>
            }
          >
            <div className="space-y-3">
              <Field label="Full Name">
                <input autoFocus className={inputCls} value={uName} onChange={(e) => setUName(e.target.value)} />
              </Field>
              {!editingUser && (
                <Field label="Username">
                  <input
                    className={inputCls}
                    placeholder="e.g. cashier1"
                    value={uUsername}
                    onChange={(e) => setUUsername(e.target.value)}
                  />
                </Field>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Field label="Email (Optional)">
                  <input type="email" className={inputCls} placeholder="staff@store.com" value={uEmail} onChange={(e) => setUEmail(e.target.value)} />
                </Field>
                <Field label="Phone (Optional)">
                  <input className={inputCls} placeholder="017..." value={uPhone} onChange={(e) => setUPhone(e.target.value)} />
                </Field>
              </div>
              <Field label={editingUser ? 'Reset Password (leave blank to keep current)' : 'Password (min 6 chars)'}>
                <input type="password" className={inputCls} value={uPassword} onChange={(e) => setUPassword(e.target.value)} />
              </Field>
              <Field label="Role">
                <select
                  className={inputCls}
                  value={uRole}
                  disabled={editingUser?.role === 'owner' || (!isOwnerViewer && editingUser?.role === 'admin')}
                  onChange={(e) => setURole(e.target.value as AppRole)}
                >
                  {editingUser?.role === 'owner' && <option value="owner">Owner (Full Store Ownership)</option>}
                  {(isOwnerViewer || editingUser?.role === 'admin') && (
                    <option value="admin">Admin (Store Admin Portal)</option>
                  )}
                  <option value="manager">Manager (Operations, Inventory, Reports)</option>
                  <option value="cashier">Cashier (POS &amp; Permitted Sales)</option>
                </select>
              </Field>
              {editingUser?.role !== 'owner' && (
                <div className="flex flex-wrap gap-5 pt-1">
                  <label className="flex items-center gap-2 text-xs font-medium text-[#0F172A] dark:text-[#F3F4F6] cursor-pointer">
                    <input type="checkbox" className="accent-[#4F46E5]" checked={uActive} onChange={(e) => setUActive(e.target.checked)} />
                    Account Active
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium text-[#0F172A] dark:text-[#F3F4F6] cursor-pointer">
                    <input type="checkbox" className="accent-[#4F46E5]" checked={uMustChange} onChange={(e) => setUMustChange(e.target.checked)} />
                    Require password change on next login
                  </label>
                </div>
              )}
            </div>
          </Modal>
        )}

        {resetModal && (
          <Modal
            title={`Password Reset Code — ${resetModal.username}`}
            onClose={() => setResetModal(null)}
            footer={<Button onClick={() => setResetModal(null)}>Done</Button>}
          >
            <div className="space-y-3 text-xs text-[#475569] dark:text-[#CBD5E1]">
              <p>
                Provide this one-time recovery code to <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{resetModal.username}</strong> to reset their password on login.
              </p>
              <div className="rounded-[10px] border border-[#C7D2FE] dark:border-[#6366F1]/32 bg-[#EEF2FF] dark:bg-[#4F46E5]/16 p-4 flex items-center justify-between">
                <span className="font-mono text-2xl font-bold tracking-widest text-[#3730A3] dark:text-[#A5B4FC]">{resetModal.resetCode}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    navigator.clipboard?.writeText(resetModal.resetCode)
                    toast('Reset code copied to clipboard')
                  }}
                >
                  <Copy size={13} />
                  Copy
                </Button>
              </div>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">Expires at {fmtTime(resetModal.expiresAt, dateFmt)} (15 minutes).</p>
            </div>
          </Modal>
        )}

        {activityModal && (
          <Modal
            title={`User Activity — ${activityModal.user.fullName} (@${activityModal.user.username})`}
            onClose={() => setActivityModal(null)}
            wide
            footer={<Button onClick={() => setActivityModal(null)}>Close</Button>}
          >
            {activityModal.logs.length === 0 ? (
              <Empty>No activity recorded for this user yet.</Empty>
            ) : (
              <div className="overflow-x-auto max-h-[420px]">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Action</th>
                      <th>Entity</th>
                      <th>IP</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activityModal.logs.map((l) => (
                      <tr key={l.id}>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtTime(l.createdAt, dateFmt)}</td>
                        <td><Badge tone="indigo">{l.action}</Badge></td>
                        <td className="font-mono text-xs text-[#64748B] dark:text-[#94A3B8]">{l.entityType}</td>
                        <td className="font-mono text-xs text-[#64748B] dark:text-[#94A3B8]">{l.ipAddress || '—'}</td>
                        <td className="text-xs text-[#0F172A] dark:text-[#F3F4F6]">{l.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Modal>
        )}

        {deleteTarget && (
          <Modal
            title={`Delete User — ${deleteTarget.username}?`}
            onClose={() => setDeleteTarget(null)}
            footer={
              <>
                <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
                  Cancel
                </Button>
                <Button variant="danger" disabled={busy} onClick={confirmDeleteUser}>
                  {busy ? 'Deleting…' : 'Confirm Delete User'}
                </Button>
              </>
            }
          >
            <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">
              Are you sure you want to permanently delete <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{deleteTarget.fullName}</strong> ({deleteTarget.username})? Accounts tied to historical sales or payments cannot be deleted to preserve audit records—deactivate them instead.
            </p>
          </Modal>
        )}
      </div>
    )
  }

  // ---------------- SECTION: UNIFIED OWNER SETTINGS ----------------
  const otherSessionsCount = sessions.filter((s) => !s.isCurrent).length

  return (
    <div className="space-y-4">
      <PageHeader
        title="Settings"
        sub="Manage owner profile, password, shop info, POS & invoice rules, and database backups"
      />

      <Tabs
        value={settingsTab}
        onChange={setSettingsTab}
        items={[
          { id: 'profile', label: 'Owner Profile' },
          { id: 'security', label: 'Password & Sessions' },
          { id: 'shop', label: 'Shop Info' },
          { id: 'pos', label: 'POS & Invoices' },
          { id: 'backup', label: 'Data & Backup' },
        ]}
      />

      {settingsTab === 'profile' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
              <UserCog size={16} className="text-[#4F46E5] dark:text-[#818CF8]" />
              Owner Account Details
            </div>
            <form onSubmit={saveOwnerProfile} className="space-y-3">
              <Field label="Full Name">
                <input className={inputCls} value={pName} onChange={(e) => setPName(e.target.value)} />
              </Field>
              <Field label="Username">
                <input className={inputCls} value={pUsername} onChange={(e) => setPUsername(e.target.value)} />
              </Field>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Email">
                  <input type="email" className={inputCls} value={pEmail} onChange={(e) => setPEmail(e.target.value)} />
                </Field>
                <Field label="Phone">
                  <input className={inputCls} value={pPhone} onChange={(e) => setPPhone(e.target.value)} />
                </Field>
              </div>
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save Owner Profile'}
              </Button>
            </form>
          </Card>

          <Card className="p-5 space-y-3.5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
              <Crown size={16} className="text-[#D97706] dark:text-[#FBBF24]" />
              Store Ownership Summary
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-[#F1F5F9] dark:border-[#1E222B]">
                <span className="text-[#64748B] dark:text-[#94A3B8]">Signed-in Account</span>
                <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{user.fullName} (@{user.username})</strong>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[#F1F5F9] dark:border-[#1E222B]">
                <span className="text-[#64748B] dark:text-[#94A3B8]">Database Role</span>
                <Badge tone="amber">Owner</Badge>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[#F1F5F9] dark:border-[#1E222B]">
                <span className="text-[#64748B] dark:text-[#94A3B8]">Login Route</span>
                <code className="font-mono text-[#0F172A] dark:text-[#F3F4F6]">/owner/login</code>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-[#64748B] dark:text-[#94A3B8]">Dashboard Route</span>
                <code className="font-mono text-[#0F172A] dark:text-[#F3F4F6]">/owner</code>
              </div>
            </div>
            <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-3 text-[11px] text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
              Your grocery store operates on a single Owner account with unrestricted access across catalog, POS billing, Baki Khata credit ledger, inventory, reports, staff users, and backups.
            </div>
          </Card>
        </div>
      )}

      {settingsTab === 'security' && (
        <div className="space-y-4">
          <Card className="p-5 space-y-4 max-w-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
                <KeyRound size={16} className="text-[#4F46E5] dark:text-[#818CF8]" />
                Change Owner Password
              </div>
              <button
                type="button"
                onClick={() => setShowSecPw((v) => !v)}
                className="text-xs font-medium text-[#4F46E5] dark:text-[#818CF8] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                {showSecPw ? <EyeOff size={13} /> : <Eye size={13} />}
                {showSecPw ? 'Hide' : 'Show'}
              </button>
            </div>
            <form onSubmit={submitPasswordChange} className="space-y-3">
              <Field label="Current Password">
                <input
                  type={showSecPw ? 'text' : 'password'}
                  className={inputCls}
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                />
              </Field>
              <Field label="New Password">
                <input
                  type={showSecPw ? 'text' : 'password'}
                  className={inputCls}
                  placeholder="Min 8 characters"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                />
              </Field>
              <Field label="Confirm New Password">
                <input
                  type={showSecPw ? 'text' : 'password'}
                  className={inputCls}
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                />
              </Field>
              <Button type="submit" disabled={busy}>
                {busy ? 'Updating…' : 'Update Password'}
              </Button>
            </form>
          </Card>

          <Card className="overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
                <Shield size={15} className="text-[#4F46E5] dark:text-[#818CF8]" />
                Active Sessions ({sessions.length})
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={loadSessions}>
                  <RefreshCw size={13} />
                </Button>
                {otherSessionsCount > 0 && (
                  <Button size="sm" variant="danger" disabled={busy} onClick={handleRevokeOthers}>
                    <LogOut size={13} />
                    Sign Out {otherSessionsCount} Other Device(s)
                  </Button>
                )}
              </div>
            </div>
            {sessions.length === 0 ? (
              <Empty>No active sessions found.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>IP Address</th>
                      <th>Device / Browser</th>
                      <th>Signed In</th>
                      <th>Expires</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <Badge tone={s.isCurrent ? 'green' : 'indigo'}>
                            {s.isCurrent ? 'Current Session' : 'Active'}
                          </Badge>
                        </td>
                        <td className="font-mono text-xs text-[#0F172A] dark:text-[#F3F4F6]">{s.ipAddress || '—'}</td>
                        <td className="text-xs text-[#475569] dark:text-[#CBD5E1] max-w-[360px] truncate">{s.userAgent || 'Local client'}</td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtTime(s.createdAt, dateFmt)}</td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtTime(s.expiresAt, dateFmt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {settingsTab === 'shop' && (
        <div className="grid lg:grid-cols-3 gap-4">
          <Card className="lg:col-span-2 p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
              <Settings size={15} className="text-[#4F46E5] dark:text-[#818CF8]" />
              Grocery Shop Identity
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Shop Name">
                <input className={inputCls} value={sShop} onChange={(e) => setSShop(e.target.value)} />
              </Field>
              <Field label="Phone Number">
                <input className={inputCls} value={sPhone} onChange={(e) => setSPhone(e.target.value)} />
              </Field>
              <Field label="Store Email">
                <input type="email" className={inputCls} placeholder="store@smartpos.local" value={sEmail} onChange={(e) => setSEmail(e.target.value)} />
              </Field>
              <Field label="Currency Symbol">
                <input className={inputCls} value={sSym} onChange={(e) => setSSym(e.target.value)} />
              </Field>
              <Field label="Address" className="sm:col-span-2">
                <input className={inputCls} value={sAddr} onChange={(e) => setSAddr(e.target.value)} />
              </Field>
              <Field label="Date Format">
                <select className={inputCls} value={sDateFmt} onChange={(e) => setSDateFmt(e.target.value)}>
                  <option value="dd MMM yyyy">dd MMM yyyy (08 Dec 2026)</option>
                  <option value="yyyy-MM-dd">yyyy-MM-dd (2026-12-08)</option>
                  <option value="dd/MM/yyyy">dd/MM/yyyy (08/12/2026)</option>
                  <option value="MM/dd/yyyy">MM/dd/yyyy (12/08/2026)</option>
                </select>
              </Field>
            </div>
            <div className="flex justify-end">
              <Button disabled={busy} onClick={saveShopSettings}>
                {busy ? 'Saving…' : 'Save Shop Info'}
              </Button>
            </div>
          </Card>

          <Card className="p-4 space-y-3 h-fit">
            <div className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Shop Logo</div>
            {sLogo ? (
              <img src={sLogo} alt="Business logo" className="h-24 w-24 rounded-[10px] border border-[#E2E8F0] dark:border-[#262A34] object-cover" />
            ) : (
              <div className="h-24 w-24 rounded-[10px] border border-dashed border-[#CBD5E1] dark:border-[#353B49] bg-[#F8FAFC] dark:bg-[#1A1D24] grid place-items-center text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                No logo
              </div>
            )}
            <input
              ref={logoFileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (!f) return
                setLogoUploading(true)
                try {
                  const opt = await optimizeProductImage(f)
                  const uploaded = await api.uploadImage(opt.dataUrl, f.name)
                  setSLogo(uploaded.url)
                  toast('Logo uploaded; click Save Shop Info to apply')
                } catch (err) {
                  toast((err as Error).message, 'err')
                } finally {
                  setLogoUploading(false)
                }
                e.target.value = ''
              }}
            />
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={logoUploading} onClick={() => logoFileRef.current?.click()}>
                {logoUploading ? 'Uploading…' : 'Upload Logo'}
              </Button>
              {sLogo && (
                <Button size="sm" variant="danger" onClick={() => setSLogo(null)}>
                  Remove
                </Button>
              )}
            </div>
          </Card>
        </div>
      )}

      {settingsTab === 'pos' && (
        <div className="space-y-4">
          <div className="grid lg:grid-cols-2 gap-4">
            <Card className="p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
                <Settings size={15} className="text-[#4F46E5] dark:text-[#818CF8]" />
                POS, Stock &amp; Credit Rules
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Tax / VAT Rate (%)">
                  <input type="number" min="0" max="50" step="0.5" className={inputCls} value={sTaxPct} onChange={(e) => setSTaxPct(e.target.value)} />
                </Field>
                <Field label="Default Baki Credit Terms (Days)">
                  <input type="number" min="0" max="365" className={inputCls} value={sCreditDays} onChange={(e) => setSCreditDays(e.target.value)} />
                </Field>
                <Field label="Expiry Warning (Days)">
                  <input type="number" min="0" className={inputCls} value={sExpiryWarn} onChange={(e) => setSExpiryWarn(e.target.value)} />
                </Field>
                <Field label="Cashier Max Discount (%)">
                  <input type="number" min="0" max="100" step="0.5" className={inputCls} value={sMaxDisc} onChange={(e) => setSMaxDisc(e.target.value)} />
                </Field>
                <Field label="Session Timeout (Minutes)">
                  <input type="number" min="15" className={inputCls} value={sSessionTtl} onChange={(e) => setSSessionTtl(e.target.value)} />
                </Field>
              </div>

              <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-3.5 space-y-1.5">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-[#0F172A] dark:text-[#F3F4F6]">Allow Negative Stock Checkout</div>
                    <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      When disabled (recommended), POS prevents selling items when cart quantity exceeds available stock.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className="size-4 accent-[#4F46E5]"
                    checked={sAllowNegStock}
                    onChange={(e) => setSAllowNegStock(e.target.checked)}
                  />
                </label>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-[#0F172A] dark:text-[#F3F4F6]">Grocery Units</div>
                <div className="flex flex-wrap gap-1.5">
                  {sUnits.map((u) => (
                    <span
                      key={u}
                      className="inline-flex items-center gap-1 rounded-[6px] bg-[#EEF2FF] dark:bg-[#4F46E5]/16 text-[#3730A3] dark:text-[#A5B4FC] border border-[#C7D2FE] dark:border-[#6366F1]/32 px-2 py-0.5 text-[11px] font-semibold"
                    >
                      {u}
                      {sUnits.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSUnits((prev) => prev.filter((x) => x !== u))}
                          className="text-[#4F46E5] dark:text-[#818CF8] hover:text-[#B91C1C] dark:hover:text-[#FCA5A5] cursor-pointer ml-0.5"
                          aria-label={`Remove ${u}`}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    className={inputCls}
                    placeholder="Add unit (e.g. sack)"
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const u = newUnit.trim()
                      if (u && !sUnits.includes(u)) {
                        setSUnits((prev) => [...prev, u])
                        setNewUnit('')
                      }
                    }}
                  >
                    Add
                  </Button>
                </div>
              </div>
            </Card>

            <div className="space-y-4">
              <Card className="p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
                  <CreditCard size={15} className="text-[#4F46E5] dark:text-[#818CF8]" />
                  Accepted Payment Methods
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {ALL_PAY_METHODS.map((method) => {
                    const active = enabledMethods.includes(method)
                    return (
                      <label
                        key={method}
                        className={`flex items-center justify-between gap-2 rounded-[8px] border px-3 py-2 cursor-pointer text-xs font-semibold transition ${
                          active ? 'border-[#C7D2FE] dark:border-[#6366F1]/32 bg-[#EEF2FF]/50 dark:bg-[#4F46E5]/10 text-[#3730A3] dark:text-[#A5B4FC]' : 'border-[#E2E8F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] text-[#475569] dark:text-[#CBD5E1]'
                        }`}
                      >
                        <span>{PAY_METHOD_LABELS[method]}</span>
                        <input
                          type="checkbox"
                          className="size-4 accent-[#4F46E5]"
                          checked={active}
                          onChange={() => togglePaymentMethod(method)}
                        />
                      </label>
                    )
                  })}
                </div>
              </Card>

              <Card className="p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
                  <FileSpreadsheet size={15} className="text-[#4F46E5] dark:text-[#818CF8]" />
                  Invoice &amp; Receipt Formatting
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field label="Invoice Prefix">
                    <input
                      className={inputCls + ' uppercase font-mono'}
                      maxLength={10}
                      value={sInvPrefix}
                      onChange={(e) => setSInvPrefix(e.target.value)}
                    />
                  </Field>
                  <Field label="Default Invoice Format">
                    <select
                      className={inputCls}
                      value={sInvFormat}
                      onChange={(e) => setSInvFormat(e.target.value as 'a4' | 'thermal')}
                    >
                      <option value="a4">Standard PDF Invoice (A4 • 210mm)</option>
                      <option value="thermal">88mm Thermal POS Invoice</option>
                    </select>
                  </Field>
                  <Field label="Invoice Footer / Thank-You Note" className="sm:col-span-2">
                    <input className={inputCls} value={sFooter} onChange={(e) => setSFooter(e.target.value)} />
                  </Field>
                  <Field label="Return & Exchange Policy" className="sm:col-span-2">
                    <input className={inputCls} value={sReturnPolicy} onChange={(e) => setSReturnPolicy(e.target.value)} />
                  </Field>
                  <Field label="Terms & Conditions" className="sm:col-span-2">
                    <input className={inputCls} value={sTerms} onChange={(e) => setSTerms(e.target.value)} />
                  </Field>
                </div>
              </Card>
            </div>
          </div>

          <div className="flex justify-end">
            <Button disabled={busy} onClick={savePosAndInvoiceSettings}>
              {busy ? 'Saving…' : 'Save POS & Invoice Settings'}
            </Button>
          </div>
        </div>
      )}

      {settingsTab === 'backup' && (
        <div className="space-y-4">
          <div className="grid md:grid-cols-3 gap-4">
            <Card className="p-4 space-y-2.5">
              <Download size={18} className="text-[#4F46E5] dark:text-[#818CF8]" />
              <div className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Download SQLite Backup (.db)</div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Creates a verified snapshot of your store database via <code className="font-mono">VACUUM INTO</code> and integrity check.
              </p>
              <div className="flex gap-2 pt-1">
                <Button size="sm" disabled={busy} onClick={handleDownloadDb}>
                  Download .db
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={handleDownloadJson}>
                  Export .json
                </Button>
              </div>
            </Card>

            <Card className="p-4 space-y-2.5">
              <Upload size={18} className="text-[#D97706] dark:text-[#FBBF24]" />
              <div className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Restore SQLite Database (.db)</div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Validates SQLite headers &amp; schema first and automatically writes a safety backup before restoring.
              </p>
              <input
                ref={restoreInputRef}
                type="file"
                accept=".db,.sqlite,.sqlite3"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) setRestoreConfirmFile(f)
                  e.target.value = ''
                }}
              />
              <Button size="sm" variant="outline" onClick={() => restoreInputRef.current?.click()}>
                Choose .db Backup…
              </Button>
            </Card>

            <Card className="p-4 space-y-2.5">
              <DatabaseBackup size={18} className="text-[#16A34A] dark:text-[#4ADE80]" />
              <div className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Legacy JSON / IndexedDB Import</div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Preview and import historical browser or exported JSON backups into SQLite safely.
              </p>
              <input
                ref={migrateJsonInputRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(e) => {
                  runPreviewJsonFile(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              <div className="flex flex-wrap gap-2 pt-1">
                {hasLegacyIdb && (
                  <>
                    <Button size="sm" variant="secondary" disabled={busy} onClick={runPreviewIndexedDB}>
                      Preview IndexedDB
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => downloadLegacyBackupJSON()}>
                      Export IDB JSON
                    </Button>
                  </>
                )}
                <Button size="sm" variant="outline" disabled={busy} onClick={() => migrateJsonInputRef.current?.click()}>
                  Preview JSON File…
                </Button>
              </div>
            </Card>
          </div>

          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Database size={18} className="text-[#4F46E5] dark:text-[#818CF8] mt-0.5 shrink-0" />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Starter Grocery Catalog &amp; Customers (30 Products)</span>
                    <Badge tone={demoStatus?.hasDemoData ? 'indigo' : 'neutral'}>
                      {demoStatus?.hasDemoData ? 'Loaded' : 'Not Loaded'}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                    30 Bangladeshi grocery products with local photographs and starter customer profiles. Removing starter entries preserves all sales, inventory, and active store records.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={busy} onClick={handleSeedDemo}>
                  <RefreshCw size={13} />
                  {demoStatus?.hasDemoData ? 'Verify Grocery Starter Data' : 'Load Grocery Starter Data'}
                </Button>
                {demoStatus?.hasDemoData && (
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => setClearDemoConfirm(true)}>
                    <Trash2 size={13} />
                    Remove Starter Catalog
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
                <History size={15} className="text-[#4F46E5] dark:text-[#818CF8]" />
                Backup History ({backupHistory.length})
              </div>
              <Button size="sm" variant="outline" onClick={loadBackupData}>
                <RefreshCw size={13} />
              </Button>
            </div>
            {backupHistory.length === 0 ? (
              <Empty>No backups have been created yet.</Empty>
            ) : (
              <div className="overflow-x-auto max-h-[300px]">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>File Name</th>
                      <th>Type</th>
                      <th className="r">Size</th>
                      <th>Status</th>
                      <th>Created By</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {backupHistory.map((h) => (
                      <tr key={h.id}>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtTime(h.createdAt, dateFmt)}</td>
                        <td className="font-mono text-xs font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{h.fileName}</td>
                        <td><Badge tone="indigo">{h.backupType}</Badge></td>
                        <td className="r text-xs tabular-nums">{fmtBytes(h.sizeBytes)}</td>
                        <td><Badge tone="green">{h.status}</Badge></td>
                        <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">{h.createdByName || 'System'}</td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{h.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {previewResult && (
            <Card className="p-5 space-y-4 border-[#4F46E5]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Migration Dry-Run Preview</h3>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Source: {legacySourceLabel}</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setPreviewResult(null)}>
                    Cancel
                  </Button>
                  <Button size="sm" disabled={busy} onClick={executeMigration}>
                    <ShieldCheck size={14} />
                    {busy ? 'Migrating…' : 'Confirm & Import to SQLite'}
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                {Object.entries(previewResult.counts).map(([k, v]) => (
                  <div key={k} className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-2.5">
                    <div className="text-[10px] uppercase font-semibold text-[#64748B] dark:text-[#94A3B8]">{k}</div>
                    <div className="text-base font-bold text-[#0F172A] dark:text-[#F3F4F6] tabular-nums">{v.total}</div>
                    {v.new !== undefined && <div className="text-[11px] text-[#16A34A] dark:text-[#4ADE80]">{v.new} new</div>}
                  </div>
                ))}
              </div>

              <ul className="space-y-1 text-xs text-[#475569] dark:text-[#CBD5E1] list-disc pl-4">
                {previewResult.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </Card>
          )}

          {restoreConfirmFile && (
            <Modal
              title="Confirm Database Restore"
              onClose={() => setRestoreConfirmFile(null)}
              footer={
                <>
                  <Button variant="ghost" onClick={() => setRestoreConfirmFile(null)}>
                    Cancel
                  </Button>
                  <Button variant="danger" disabled={busy} onClick={executeRestoreDb}>
                    {busy ? 'Restoring…' : 'Verify & Replace Database'}
                  </Button>
                </>
              }
            >
              <div className="space-y-2 text-xs text-[#475569] dark:text-[#CBD5E1]">
                <p>
                  Selected file: <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{restoreConfirmFile.name}</strong>
                </p>
                <p>
                  A verified safety snapshot of your current <code className="font-mono">smart-pos.db</code> will be saved before replacing. You will be signed out after restore.
                </p>
              </div>
            </Modal>
          )}

          {clearDemoConfirm && (
            <Modal
              title="Remove Starter Catalog & Customers?"
              onClose={() => setClearDemoConfirm(false)}
              footer={
                <>
                  <Button variant="ghost" onClick={() => setClearDemoConfirm(false)}>
                    Cancel
                  </Button>
                  <Button variant="danger" disabled={busy} onClick={handleClearDemo}>
                    {busy ? 'Removing…' : 'Confirm Remove Starter Data'}
                  </Button>
                </>
              }
            >
              <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">
                Only unreferenced starter catalog items will be removed. All active products, inventory, sales, customers, settings, and user accounts remain completely intact.
              </p>
            </Modal>
          )}
        </div>
      )}
    </div>
  )
}
