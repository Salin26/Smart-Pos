import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowRight, Crown, Eye, EyeOff, KeyRound, ShieldCheck, ShoppingBag } from 'lucide-react'
import { api } from '@/lib/api'
import type { AuthUser } from '@/lib/types'
import { Button, Field, inputCls } from '@/ui/kit'
import { MOTION_EASE } from '@/ui/motion'

export type LoginPortalPath = '/owner/login' | '/admin/login'

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Enter your username or email'),
  password: z.string().min(1, 'Enter your password'),
  rememberMe: z.boolean(),
})

const bootstrapSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter full name'),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Letters, numbers, dot, underscore, or dash only'),
  email: z.string().trim().email('Valid email required').optional().or(z.literal('')),
  password: z.string().min(8, 'Use at least 8 characters'),
  confirm: z.string().min(1, 'Confirm your password'),
})

function RecoveryPanel({
  onBack,
  accentClass,
  helperText,
}: {
  onBack: () => void
  accentClass: string
  helperText: string
}) {
  const [identifier, setIdentifier] = useState('')
  const [requested, setRequested] = useState(false)
  const [code, setCode] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')

  const requestReset = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!identifier.trim()) return setErr('Enter your username or email')
    setBusy(true)
    setErr('')
    setInfo('')
    try {
      const res = await api.forgotPassword(identifier.trim())
      setRequested(true)
      setInfo(res.message)
    } catch (error) {
      setErr((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const completeReset = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPw.length < 8) return setErr('New password must be at least 8 characters')
    if (newPw !== confirmPw) return setErr('Passwords do not match')
    setBusy(true)
    setErr('')
    try {
      const res = await api.resetPassword({
        identifier: identifier.trim(),
        resetCode: code.trim(),
        newPassword: newPw,
      })
      setInfo(res.message)
      setRequested(false)
      setCode('')
      setNewPw('')
      setConfirmPw('')
    } catch (error) {
      setErr((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3.5">
      <div className="rounded-[9px] bg-[#F8FAFC] dark:bg-[#1A1D24] border border-[#E5E9F0] dark:border-[#262A34] p-3 text-xs text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
        {helperText}
      </div>

      {info && (
        <div className="rounded-[9px] bg-[#EEF2FF] dark:bg-[#4F46E5]/16 border border-[#C7D2FE] dark:border-[#6366F1]/32 p-3 text-xs text-[#3730A3] dark:text-[#A5B4FC] leading-relaxed">
          {info}
        </div>
      )}

      <form onSubmit={requestReset} className="space-y-3">
        <Field label="Username or Email">
          <input
            autoFocus
            className={inputCls}
            placeholder="Enter account username or email"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
          />
        </Field>
        <Button type="submit" variant="secondary" className="w-full" disabled={busy}>
          {busy ? 'Submitting…' : 'Request Recovery Code'}
        </Button>
      </form>

      {(requested || code) && (
        <form onSubmit={completeReset} className="space-y-3 pt-2 border-t border-[#E5E9F0] dark:border-[#262A34]">
          <Field label="8-Character Reset Code">
            <input
              className={inputCls + ' uppercase font-mono'}
              placeholder="e.g. A1B2C3D4"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
          <Field label="New Password">
            <input
              type="password"
              className={inputCls}
              placeholder="Min 8 characters"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
            />
          </Field>
          <Field label="Confirm New Password">
            <input
              type="password"
              className={inputCls}
              placeholder="Repeat new password"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
            />
          </Field>
          <Button type="submit" className="w-full" disabled={busy}>
            Reset Password
          </Button>
        </form>
      )}

      {err && <div className="text-xs text-[#EF4444] dark:text-[#F87171] font-medium">{err}</div>}

      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={() => setRequested(true)}
          className="text-xs text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] cursor-pointer"
        >
          Already have a Reset Code?
        </button>
        <button type="button" onClick={onBack} className={`text-xs font-semibold hover:underline cursor-pointer ${accentClass}`}>
          Back to Login
        </button>
      </div>
    </div>
  )
}

export function OwnerLoginPage({
  needsSetup = false,
  needsOwnerSetup = false,
  onAuthenticated,
  onNavigatePortal,
}: {
  needsSetup?: boolean
  needsOwnerSetup?: boolean
  onAuthenticated: (user: AuthUser) => void
  onNavigatePortal: (path: LoginPortalPath) => void
}) {
  const reduced = useReducedMotion()
  const [mode, setMode] = useState<'login' | 'bootstrap' | 'forgot'>(needsSetup ? 'bootstrap' : 'login')
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '', rememberMe: true },
  })
  const bootstrapForm = useForm<z.infer<typeof bootstrapSchema>>({ resolver: zodResolver(bootstrapSchema) })

  useEffect(() => {
    if (needsSetup) setMode('bootstrap')
  }, [needsSetup])

  const handleSubmit = async (vals: z.infer<typeof loginSchema>) => {
    setBusy(true)
    setErr('')
    try {
      const { user } = await api.ownerLogin(vals)
      onAuthenticated(user)
    } catch (e) {
      setErr((e as Error).message || 'Invalid Owner credentials')
    } finally {
      setBusy(false)
    }
  }

  const handleBootstrap = async (vals: z.infer<typeof bootstrapSchema>) => {
    if (vals.password !== vals.confirm) {
      bootstrapForm.setError('confirm', { message: 'Passwords do not match' })
      return
    }
    setBusy(true)
    setErr('')
    try {
      const payload = {
        fullName: vals.fullName,
        username: vals.username,
        email: vals.email,
        password: vals.password,
      }
      const { user } = needsSetup ? await api.bootstrap(payload) : await api.bootstrapOwner(payload)
      onAuthenticated(user)
    } catch (e) {
      setErr((e as Error).message || 'Failed to initialize Store Owner account')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="h-full grid place-items-center p-4 bg-[#F6F8FB] dark:bg-[#0C0D10] overflow-auto">
      <motion.div
        initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.22, ease: MOTION_EASE }}
        className="w-full max-w-[420px] rounded-[16px] border border-[#E5E9F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] overflow-hidden shadow-[0_20px_54px_rgba(15,23,42,0.09)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.62)]"
      >
        <div className="bg-[#0F172A] dark:bg-[#0A0B0E] px-7 py-5.5 border-b border-[#1E293B] dark:border-[#262A34] flex items-center gap-3.5">
          <div className="size-11 rounded-[11px] bg-[#16A34A] text-white grid place-items-center shrink-0 shadow-[0_4px_12px_rgba(22,163,74,0.3)]">
            <ShoppingBag size={21} />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#86EFAC]">Grocery Shop POS</div>
            <h1 className="text-base font-bold text-white leading-tight truncate">SMART POS — OWNER LOGIN</h1>
          </div>
        </div>

        <div className="p-7 space-y-5">
          {(needsSetup || needsOwnerSetup) && (
            <div className="grid grid-cols-2 gap-1.5 rounded-[10px] bg-[#F1F5F9] dark:bg-[#1A1D24] border border-[#E5E9F0] dark:border-[#262A34] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login')
                  setErr('')
                }}
                className={`h-8 rounded-[7px] text-xs font-semibold transition cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-[#272B36] text-[#0F172A] dark:text-[#F3F4F6] border border-[#CBD5E1] dark:border-[#3A4052] shadow-2xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6]'
                }`}
              >
                Owner Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('bootstrap')
                  setErr('')
                }}
                className={`h-8 rounded-[7px] text-xs font-semibold transition cursor-pointer ${
                  mode === 'bootstrap'
                    ? 'bg-white dark:bg-[#272B36] text-[#0F172A] dark:text-[#F3F4F6] border border-[#CBD5E1] dark:border-[#3A4052] shadow-2xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6]'
                }`}
              >
                Setup Owner
              </button>
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
              <Field label="Username or Email" error={form.formState.errors.username?.message}>
                <input
                  autoFocus
                  autoComplete="username"
                  className={inputCls}
                  placeholder="owner"
                  {...form.register('username')}
                />
              </Field>

              <Field label="Password" error={form.formState.errors.password?.message}>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    className={inputCls + ' pr-9'}
                    placeholder="Enter your password"
                    {...form.register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((s) => !s)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-2.5 text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </Field>

              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-2 text-[#475569] dark:text-[#CBD5E1] cursor-pointer select-none">
                  <input type="checkbox" className="accent-[#16A34A]" {...form.register('rememberMe')} />
                  Remember me
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot')
                    setErr('')
                  }}
                  className="text-[#4F46E5] dark:text-[#818CF8] hover:underline font-medium cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>

              {err && (
                <div role="alert" className="rounded-[9px] bg-[#FEE2E2] dark:bg-[#DC2626]/16 border border-[#FECACA] dark:border-[#EF4444]/30 px-3 py-2 text-xs text-[#B91C1C] dark:text-[#F87171] font-medium">
                  {err}
                </div>
              )}

              <Button type="submit" className="w-full h-10 bg-[#0F172A] hover:bg-[#1E293B] dark:bg-[#4F46E5] dark:hover:bg-[#5B52F0] shadow-[0_2px_8px_rgba(15,23,42,0.18)]" disabled={busy}>
                <Crown size={15} />
                {busy ? 'Signing In…' : 'Sign In to Owner Dashboard'}
              </Button>
            </form>
          ) : mode === 'bootstrap' ? (
            <form onSubmit={bootstrapForm.handleSubmit(handleBootstrap)} className="space-y-3">
              <Field label="Full Name" error={bootstrapForm.formState.errors.fullName?.message}>
                <input autoFocus className={inputCls} placeholder="Store Owner Name" {...bootstrapForm.register('fullName')} />
              </Field>
              <Field label="Username" error={bootstrapForm.formState.errors.username?.message}>
                <input className={inputCls} placeholder="owner" {...bootstrapForm.register('username')} />
              </Field>
              <Field label="Email (Optional)" error={bootstrapForm.formState.errors.email?.message}>
                <input className={inputCls} placeholder="owner@smartpos.local" {...bootstrapForm.register('email')} />
              </Field>
              <Field label="Password" error={bootstrapForm.formState.errors.password?.message}>
                <input type="password" className={inputCls} placeholder="Min 8 characters" {...bootstrapForm.register('password')} />
              </Field>
              <Field label="Confirm Password" error={bootstrapForm.formState.errors.confirm?.message}>
                <input type="password" className={inputCls} placeholder="Repeat password" {...bootstrapForm.register('confirm')} />
              </Field>
              {err && <div className="text-xs text-[#EF4444] dark:text-[#F87171] font-medium">{err}</div>}
              <Button type="submit" className="w-full h-10" disabled={busy}>
                <Crown size={15} />
                {busy ? 'Creating…' : 'Create Store Owner'}
              </Button>
            </form>
          ) : (
            <RecoveryPanel
              onBack={() => setMode('login')}
              accentClass="text-[#4F46E5] dark:text-[#818CF8]"
              helperText="Enter your Owner username or email to log a recovery event, or apply a one-time recovery code."
            />
          )}

          <div className="pt-3 border-t border-[#E5E9F0] dark:border-[#262A34] flex items-center justify-end text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            <button
              type="button"
              onClick={() => onNavigatePortal('/admin/login')}
              className="font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Admin Portal Login <ArrowRight size={11} />
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}

export function AdminLoginPage({
  onAuthenticated,
  onNavigatePortal,
}: {
  onAuthenticated: (user: AuthUser) => void
  onNavigatePortal: (path: LoginPortalPath) => void
}) {
  const reduced = useReducedMotion()
  const [mode, setMode] = useState<'login' | 'forgot'>('login')
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '', rememberMe: true },
  })

  const handleSubmit = async (vals: z.infer<typeof loginSchema>) => {
    setBusy(true)
    setErr('')
    try {
      const { user } = await api.adminLogin(vals)
      onAuthenticated(user)
    } catch (e) {
      setErr((e as Error).message || 'Invalid Admin credentials')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="h-full grid place-items-center p-4 bg-[#F6F8FB] dark:bg-[#0C0D10] overflow-auto">
      <motion.div
        initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.22, ease: MOTION_EASE }}
        className="w-full max-w-[420px] rounded-[16px] border border-[#E5E9F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] overflow-hidden shadow-[0_20px_54px_rgba(15,23,42,0.09)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.62)]"
      >
        <div className="bg-[#3730A3] dark:bg-[#27226E] px-7 py-5.5 border-b border-[#312E81] dark:border-[#3730A3]/60 flex items-center gap-3.5">
          <div className="size-11 rounded-[11px] bg-white/15 text-white grid place-items-center shrink-0">
            {mode === 'forgot' ? <KeyRound size={21} /> : <ShieldCheck size={22} />}
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#C7D2FE]">Smart Baki Khata</div>
            <h1 className="text-base font-bold text-white leading-tight truncate">SMART POS — ADMIN PORTAL</h1>
          </div>
        </div>

        <div className="p-7 space-y-5">
          {mode === 'login' ? (
            <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
              <Field label="Admin Username or Email" error={form.formState.errors.username?.message}>
                <input
                  autoFocus
                  autoComplete="username"
                  className={inputCls}
                  placeholder="admin"
                  {...form.register('username')}
                />
              </Field>

              <Field label="Password" error={form.formState.errors.password?.message}>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    className={inputCls + ' pr-9'}
                    placeholder="Enter your password"
                    {...form.register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((s) => !s)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-2.5 text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </Field>

              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-2 text-[#475569] dark:text-[#CBD5E1] cursor-pointer select-none">
                  <input type="checkbox" className="accent-[#4F46E5]" {...form.register('rememberMe')} />
                  Remember me
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot')
                    setErr('')
                  }}
                  className="text-[#4F46E5] dark:text-[#818CF8] hover:underline font-medium cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>

              {err && (
                <div role="alert" className="rounded-[9px] bg-[#FEE2E2] dark:bg-[#DC2626]/16 border border-[#FECACA] dark:border-[#EF4444]/30 px-3 py-2 text-xs text-[#B91C1C] dark:text-[#F87171] font-medium">
                  {err}
                </div>
              )}

              <Button type="submit" className="w-full h-10 bg-[#4F46E5] hover:bg-[#4338CA] dark:hover:bg-[#5B52F0]" disabled={busy}>
                <ShieldCheck size={15} />
                {busy ? 'Signing In…' : 'Sign In to Admin Portal'}
              </Button>
            </form>
          ) : (
            <RecoveryPanel
              onBack={() => setMode('login')}
              accentClass="text-[#4F46E5] dark:text-[#818CF8]"
              helperText="Enter your Admin username or email to log a recovery event, or apply a one-time reset code issued by the Store Owner."
            />
          )}

          <div className="pt-3 border-t border-[#E5E9F0] dark:border-[#262A34] flex items-center justify-end text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            <button
              type="button"
              onClick={() => onNavigatePortal('/owner/login')}
              className="font-semibold text-[#0F172A] dark:text-[#F3F4F6] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Owner Login <ArrowRight size={11} />
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
