import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react'
import { api } from './lib/api'
import type { AppRole, AuthUser, BusinessSetting, CreditOverrideContext, OverrideCredentials, StoreAlert } from './lib/types'
import { Button, Field, Modal, inputCls } from './ui/kit'
import { MOTION_EASE } from './ui/motion'

export function homeRouteForRole(role: AppRole): string {
  if (role === 'owner') return '/owner'
  if (role === 'admin') return '/admin'
  if (role === 'manager') return '/dashboard'
  return '/pos'
}

export function normalizeRoute(raw: string, role: AppRole): string {
  const clean = raw.trim().replace(/^#/, '')
  if (
    !clean ||
    clean === '/' ||
    clean === '/login' ||
    clean === '/owner/login' ||
    clean === '/admin/login' ||
    clean === '/forgot-password' ||
    clean === '/change-password'
  ) {
    return homeRouteForRole(role)
  }
  const withSlash = clean.startsWith('/') ? clean : `/${clean}`
  if (role === 'owner') {
    if (withSlash === '/owner/customers' || withSlash === '/customers' || withSlash === '/baki-khata') {
      return '/owner/baki-khata'
    }
    if (withSlash === '/pos' || withSlash === '/sales' || withSlash === '/owner/sales') {
      return '/owner/pos'
    }
    if (withSlash === '/products') return '/owner/products'
    if (withSlash === '/inventory') return '/owner/inventory'
    if (withSlash === '/reports') return '/owner/reports'
    if (withSlash === '/users') return '/owner/users'
    if (withSlash === '/settings') return '/owner/settings'
    if (withSlash === '/dashboard' || withSlash.startsWith('/admin') || withSlash === '/owner/admins') {
      return '/owner'
    }
    return withSlash
  }
  if (role === 'admin') {
    if (withSlash === '/dashboard') return '/admin'
    if (withSlash === '/products') return '/admin/products'
    if (withSlash === '/inventory') return '/admin/inventory'
    if (withSlash === '/customers' || withSlash === '/baki-khata') return '/admin/customers'
    if (withSlash === '/sales') return '/admin/sales'
    if (withSlash === '/suppliers' || withSlash === '/purchases') return '/admin/suppliers'
    if (withSlash === '/reports') return '/admin/reports'
    if (withSlash === '/users') return '/admin/users'
    if (withSlash.startsWith('/owner')) return '/admin'
    if (!withSlash.startsWith('/admin') && withSlash !== '/settings') return '/admin'
    return withSlash
  }
  if (withSlash === '/suppliers') return '/purchases'
  if (withSlash === '/money') return '/expenses'
  if (withSlash.startsWith('/admin') || withSlash.startsWith('/owner')) return homeRouteForRole(role)
  return withSlash
}

interface Ctx {
  user: AuthUser
  settings: BusinessSetting
  alerts: StoreAlert[]
  refreshSettings: () => Promise<void>
  refreshAlerts: () => Promise<void>
  refreshUser: () => Promise<void>
  go: (path: string, params?: Record<string, string>) => void
  params: Record<string, string>
  toast: (m: string, kind?: 'ok' | 'err') => void
  logout: () => Promise<void>
  requestOverride: (reason: string, creditContext?: CreditOverrideContext) => Promise<OverrideCredentials | null>
  hasPerm: (code: string) => boolean
}

export const AppCtx = createContext<Ctx>(null as unknown as Ctx)
export const useApp = () => useContext(AppCtx)
export const PageCtx = createContext('/dashboard')

export function Provider({
  user,
  initialSettings,
  refreshUser,
  logout,
  children,
}: {
  user: AuthUser
  initialSettings: BusinessSetting
  refreshUser: () => Promise<void>
  logout: () => Promise<void>
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  const [settings, setSettings] = useState<BusinessSetting>(initialSettings)
  const [alerts, setAlerts] = useState<StoreAlert[]>([])
  const [page, setPage] = useState<{ page: string; params: Record<string, string> }>(() => {
    const initialRaw = window.location.hash ? window.location.hash.slice(1) : window.location.pathname
    const resolved = normalizeRoute(initialRaw, user.role)
    if (window.location.pathname !== resolved || window.location.hash) {
      window.history.replaceState({}, '', resolved)
    }
    return { page: resolved, params: {} }
  })
  const [toasts, setToasts] = useState<{ id: number; m: string; kind: 'ok' | 'err' }[]>([])

  const [overridePrompt, setOverridePrompt] = useState<{
    reason: string
    creditContext?: CreditOverrideContext
  } | null>(null)
  const [ovUser, setOvUser] = useState('')
  const [ovPass, setOvPass] = useState('')
  const [ovReqReason, setOvReqReason] = useState('')
  const [ovSending, setOvSending] = useState(false)
  const overrideResolverRef = useRef<((creds: OverrideCredentials | null) => void) | null>(null)

  const refreshSettings = useCallback(async () => {
    try {
      const s = await api.getSettings()
      if (s) setSettings(s)
    } catch {
      // ignore transient fetch failure
    }
  }, [])

  const refreshAlerts = useCallback(async () => {
    try {
      const rows = await api.getAlerts()
      setAlerts(rows)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    refreshAlerts()
  }, [refreshAlerts])

  useEffect(() => {
    const onPop = () => {
      const resolved = normalizeRoute(window.location.pathname, user.role)
      setPage((prev) => (prev.page === resolved ? prev : { page: resolved, params: {} }))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [user.role])

  const toast = useCallback((m: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Math.random()
    setToasts((t) => [...t, { id, m, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800)
  }, [])

  const go = useCallback(
    (p: string, params: Record<string, string> = {}) => {
      const target = normalizeRoute(p, user.role)
      if (window.location.pathname !== target) {
        window.history.pushState({}, '', target)
      }
      setPage({ page: target, params })
    },
    [user.role],
  )

  const hasPerm = useCallback(
    (code: string) => user.role === 'owner' || user.permissions.includes(code),
    [user],
  )

  const requestOverride = useCallback(
    (reason: string, creditContext?: CreditOverrideContext): Promise<OverrideCredentials | null> => {
      setOvUser('')
      setOvPass('')
      setOvReqReason('')
      setOvSending(false)
      setOverridePrompt({ reason, creditContext })
      return new Promise((resolve) => {
        overrideResolverRef.current = resolve
      })
    },
    [],
  )

  const closeOverride = (creds: OverrideCredentials | null) => {
    setOverridePrompt(null)
    overrideResolverRef.current?.(creds)
    overrideResolverRef.current = null
  }

  const submitCreditOverrideRequest = async () => {
    if (!overridePrompt?.creditContext) return
    const ctx = overridePrompt.creditContext
    setOvSending(true)
    try {
      const res = await api.createCreditOverride({
        customerId: ctx.customerId,
        saleAmount: ctx.saleAmountPaisa / 100,
        paidAmount: ctx.paidAmountPaisa / 100,
        requestedDue: ctx.requestedDuePaisa / 100,
        reason: ovReqReason.trim() || `Customer ${ctx.customerName} exceeded credit limit during POS checkout`,
      })
      toast(`Credit override request ${res.request.requestNo} sent to Admin for approval`)
      closeOverride(null)
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setOvSending(false)
    }
  }

  return (
    <AppCtx.Provider
      value={{
        user,
        settings,
        alerts,
        refreshSettings,
        refreshAlerts,
        refreshUser,
        go,
        params: page.params,
        toast,
        logout,
        requestOverride,
        hasPerm,
      }}
    >
      <PageCtx.Provider value={page.page}>{children}</PageCtx.Provider>

      {overridePrompt && (
        <Modal
          title="Supervisor Authorization Required"
          onClose={() => closeOverride(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => closeOverride(null)}>
                Cancel
              </Button>
              {overridePrompt.creditContext && (
                <Button variant="outline" disabled={ovSending} onClick={submitCreditOverrideRequest}>
                  {ovSending ? 'Sending…' : 'Request Admin Approval'}
                </Button>
              )}
              <Button
                onClick={() => {
                  if (!ovUser.trim() || !ovPass) return
                  closeOverride({ username: ovUser.trim(), password: ovPass })
                }}
              >
                Authorize Action
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="rounded-[9px] bg-[#FEF3C7] dark:bg-[#D97706]/15 border border-[#FDE68A] dark:border-[#F59E0B]/30 p-3 flex items-start gap-2.5 text-xs text-[#92400E] dark:text-[#FCD34D]">
              <ShieldAlert size={16} className="shrink-0 mt-0.5 text-[#D97706] dark:text-[#FBBF24]" />
              <span>{overridePrompt.reason}</span>
            </div>
            <Field label="Supervisor / Admin Username or Email">
              <input
                autoFocus
                className={inputCls}
                placeholder="Enter admin, owner, or manager username"
                value={ovUser}
                onChange={(e) => setOvUser(e.target.value)}
              />
            </Field>
            <Field label="Password">
              <input
                type="password"
                className={inputCls}
                placeholder="Enter supervisor password"
                value={ovPass}
                onChange={(e) => setOvPass(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && ovUser.trim() && ovPass) {
                    closeOverride({ username: ovUser.trim(), password: ovPass })
                  }
                }}
              />
            </Field>
            {overridePrompt.creditContext && (
              <div className="pt-2.5 border-t border-[#E5E9F0] dark:border-[#262A34] space-y-2">
                <div className="text-[11px] font-medium text-[#475569] dark:text-[#CBD5E1]">
                  Or send an override approval request to the Admin Portal (Projected Due: ৳
                  {(overridePrompt.creditContext.projectedDuePaisa / 100).toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                  ):
                </div>
                <input
                  className={inputCls}
                  placeholder="Optional reason note for Admin approval..."
                  value={ovReqReason}
                  onChange={(e) => setOvReqReason(e.target.value)}
                />
              </div>
            )}
          </div>
        </Modal>
      )}

      <div className="fixed bottom-4 right-4 z-[60] space-y-2 pointer-events-none">
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.18, ease: MOTION_EASE }}
              className={`pointer-events-auto flex items-center gap-2 rounded-[10px] border px-3.5 py-2.5 text-xs font-medium shadow-[0_10px_28px_rgba(15,23,42,0.14)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-sm max-w-sm ${
                t.kind === 'ok'
                  ? 'bg-[#DCFCE7] dark:bg-[#13261B] border-[#BBF7D0] dark:border-[#22C55E]/35 text-[#15803D] dark:text-[#4ADE80]'
                  : 'bg-[#FEE2E2] dark:bg-[#2A1416] border-[#FECACA] dark:border-[#EF4444]/35 text-[#B91C1C] dark:text-[#F87171]'
              }`}
            >
              {t.kind === 'ok' ? (
                <CheckCircle2 size={15} className="shrink-0" />
              ) : (
                <AlertCircle size={15} className="shrink-0" />
              )}
              <span>{t.m}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </AppCtx.Provider>
  )
}
