import { useEffect, useId, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { X } from 'lucide-react'
import { cx } from '@/lib/util'
import { MOTION_EASE } from './motion'

export const inputCls =
  'h-9 w-full rounded-[9px] bg-white dark:bg-[#101216] border border-[#E5E9F0] dark:border-[#262A34] px-3 text-[13px] text-[#0F172A] dark:text-[#F3F4F6] placeholder:text-[#64748B]/70 dark:placeholder:text-[#6B7280] shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition-[border-color,box-shadow,background-color,color] duration-150 hover:border-[#CBD5E1] dark:hover:border-[#353B49] focus:outline-none focus:border-[#4F46E5] dark:focus:border-[#6366F1] focus:ring-3 focus:ring-[#4F46E5]/12 dark:focus:ring-[#6366F1]/20 disabled:bg-[#F8FAFC] dark:disabled:bg-[#1A1D24] disabled:opacity-60'

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger' | 'success'
  size?: 'sm' | 'md'
}

export function Button({ variant = 'primary', size = 'md', className, ...p }: BtnProps) {
  const v = {
    primary:
      'bg-[#4F46E5] text-white hover:bg-[#4338CA] dark:bg-[#4F46E5] dark:hover:bg-[#5B52F0] font-semibold shadow-[0_1px_2px_rgba(79,70,229,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] hover:shadow-[0_4px_12px_rgba(79,70,229,0.28),inset_0_1px_0_rgba(255,255,255,0.18)]',
    secondary:
      'bg-[#EEF2FF] dark:bg-[#4F46E5]/15 text-[#3730A3] dark:text-[#A5B4FC] hover:bg-[#E0E7FF] dark:hover:bg-[#4F46E5]/25 font-semibold border border-[#C7D2FE] dark:border-[#6366F1]/35',
    ghost:
      'text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#21252E] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] font-medium',
    outline:
      'bg-white dark:bg-[#1A1D24] border border-[#E5E9F0] dark:border-[#2C313D] text-[#0F172A] dark:text-[#E5E7EB] hover:bg-[#F8FAFC] dark:hover:bg-[#21252E] hover:border-[#CBD5E1] dark:hover:border-[#3D4454] font-medium shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none',
    danger:
      'bg-[#FEF2F2] dark:bg-[#DC2626]/14 text-[#B91C1C] dark:text-[#F87171] border border-[#FECACA] dark:border-[#EF4444]/30 hover:bg-[#FEE2E2] dark:hover:bg-[#DC2626]/22 font-medium',
    success:
      'bg-[#16A34A] text-white hover:bg-[#15803D] dark:bg-[#16A34A] dark:hover:bg-[#1FA855] font-semibold shadow-[0_1px_2px_rgba(22,163,74,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] hover:shadow-[0_4px_12px_rgba(22,163,74,0.25),inset_0_1px_0_rgba(255,255,255,0.18)]',
  }[variant]

  return (
    <button
      {...p}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-[9px] transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-1 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#14161B] disabled:opacity-45 disabled:pointer-events-none whitespace-nowrap cursor-pointer',
        size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-9 px-3.5 text-[13px]',
        v,
        className,
      )}
    />
  )
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  const reduced = useReducedMotion()
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduced ? 0.01 : 0.16, ease: 'easeOut' }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 dark:bg-black/68 backdrop-blur-[3px] p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: reduced ? 0.01 : 0.2, ease: MOTION_EASE }}
        className={cx(
          'w-full max-h-[90vh] flex flex-col rounded-[14px] border border-[#E5E9F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] shadow-[0_24px_64px_rgba(15,23,42,0.18)] dark:shadow-[0_28px_72px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.04)]',
          wide ? 'max-w-4xl' : 'max-w-lg',
        )}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5E9F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] rounded-t-[14px]">
          <h3 className="font-semibold text-[15px] tracking-[-0.01em] text-[#0F172A] dark:text-[#F3F4F6]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-[#E2E8F0]/70 dark:hover:bg-[#2A2F3B] rounded-[7px] p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
        <div className="p-5 overflow-auto text-[#0F172A] dark:text-[#E5E7EB]">{children}</div>
        {footer && (
          <div className="px-5 py-3 border-t border-[#E5E9F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] rounded-b-[14px] flex justify-end gap-2">
            {footer}
          </div>
        )}
      </motion.div>
    </motion.div>
  )
}

export function Field({
  label,
  error,
  children,
  className,
}: {
  label: string
  error?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cx('block', className)}>
      <span className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-[#94A3B8] mb-1.5">
        {label}
      </span>
      {children}
      {error && (
        <motion.span
          initial={{ opacity: 0, y: -2 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.14 }}
          className="block text-[11px] text-[#EF4444] dark:text-[#F87171] mt-1 font-medium"
        >
          {error}
        </motion.span>
      )}
    </label>
  )
}

export const Card = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div
    className={cx(
      'rounded-[12px] border border-[#E5E9F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] shadow-[var(--pos-card-shadow)] transition-[border-color,box-shadow,background-color] duration-150',
      className,
    )}
  >
    {children}
  </div>
)

const tones = {
  neutral:
    'bg-[#F1F5F9] dark:bg-[#232732] text-[#475569] dark:text-[#CBD5E1] border border-[#E2E8F0] dark:border-[#303543]',
  green:
    'bg-[#DCFCE7] dark:bg-[#16A34A]/16 text-[#15803D] dark:text-[#4ADE80] border border-[#BBF7D0] dark:border-[#22C55E]/30',
  red:
    'bg-[#FEE2E2] dark:bg-[#DC2626]/16 text-[#B91C1C] dark:text-[#F87171] border border-[#FECACA] dark:border-[#EF4444]/30',
  indigo:
    'bg-[#EEF2FF] dark:bg-[#4F46E5]/16 text-[#4338CA] dark:text-[#A5B4FC] border border-[#C7D2FE] dark:border-[#6366F1]/32',
  lavender:
    'bg-[#EEF2FF] dark:bg-[#4F46E5]/16 text-[#4338CA] dark:text-[#A5B4FC] border border-[#C7D2FE] dark:border-[#6366F1]/32',
  amber:
    'bg-[#FEF3C7] dark:bg-[#D97706]/16 text-[#B45309] dark:text-[#FBBF24] border border-[#FDE68A] dark:border-[#F59E0B]/30',
}

export const Badge = ({ tone = 'neutral', children }: { tone?: keyof typeof tones; children: ReactNode }) => (
  <span
    className={cx(
      'inline-flex items-center rounded-[6px] px-2 py-0.5 text-[11px] font-semibold tracking-[0.01em] whitespace-nowrap',
      tones[tone],
    )}
  >
    {children}
  </span>
)

export function PageHeader({
  title,
  sub,
  className,
  children,
}: {
  title: string
  sub?: string
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={cx('flex flex-wrap items-center justify-between gap-3 mb-3.5 shrink-0', className)}>
      <div>
        <h1 className="text-[20px] font-bold text-[#0F172A] dark:text-[#F3F4F6] tracking-[-0.02em] leading-snug">
          {title}
        </h1>
        {sub && <p className="text-[#64748B] dark:text-[#94A3B8] text-xs mt-0.5">{sub}</p>}
      </div>
      <div className="flex items-center gap-2 flex-wrap">{children}</div>
    </div>
  )
}

export function Stat({
  label,
  value,
  sub,
  tone = 'indigo',
  icon,
}: {
  label: string
  value: ReactNode
  sub?: string
  tone?: 'indigo' | 'lavender' | 'green' | 'red' | 'amber'
  icon?: ReactNode
}) {
  const iconBox = {
    indigo: 'bg-[#EEF2FF] dark:bg-[#4F46E5]/16 text-[#4F46E5] dark:text-[#818CF8] border border-[#C7D2FE]/60 dark:border-[#6366F1]/25',
    lavender: 'bg-[#EEF2FF] dark:bg-[#4F46E5]/16 text-[#4F46E5] dark:text-[#818CF8] border border-[#C7D2FE]/60 dark:border-[#6366F1]/25',
    green: 'bg-[#DCFCE7] dark:bg-[#16A34A]/16 text-[#16A34A] dark:text-[#4ADE80] border border-[#BBF7D0]/60 dark:border-[#22C55E]/25',
    red: 'bg-[#FEE2E2] dark:bg-[#DC2626]/16 text-[#EF4444] dark:text-[#F87171] border border-[#FECACA]/60 dark:border-[#EF4444]/25',
    amber: 'bg-[#FEF3C7] dark:bg-[#D97706]/16 text-[#D97706] dark:text-[#FBBF24] border border-[#FDE68A]/60 dark:border-[#F59E0B]/25',
  }[tone]

  const valTone = {
    indigo: 'text-[#0F172A] dark:text-[#F3F4F6]',
    lavender: 'text-[#0F172A] dark:text-[#F3F4F6]',
    green: 'text-[#16A34A] dark:text-[#4ADE80]',
    red: 'text-[#EF4444] dark:text-[#F87171]',
    amber: 'text-[#D97706] dark:text-[#FBBF24]',
  }[tone]

  return (
    <Card className="p-4 transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-[1px] hover:border-[#CBD5E1] dark:hover:border-[#383F4F] hover:shadow-[var(--pos-card-shadow-hover)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-[#9BA3B4]">
          {label}
        </span>
        {icon && <span className={cx('size-8 rounded-[9px] grid place-items-center shrink-0', iconBox)}>{icon}</span>}
      </div>
      <div className={cx('text-[22px] font-bold mt-2 tabular-nums tracking-[-0.025em] leading-tight', valTone)}>
        {value}
      </div>
      {sub && <div className="text-[11px] text-[#64748B] dark:text-[#9BA3B4] mt-1">{sub}</div>}
    </Card>
  )
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T
  onChange: (v: T) => void
  items: { id: T; label: string }[]
}) {
  const id = useId()
  const reduced = useReducedMotion()
  return (
    <div className="inline-flex rounded-[10px] bg-[#F1F5F9] dark:bg-[#1A1D24] border border-[#E5E9F0] dark:border-[#262A34] p-1 relative flex-wrap gap-0.5">
      {items.map((i) => {
        const active = value === i.id
        return (
          <button
            key={i.id}
            type="button"
            onClick={() => onChange(i.id)}
            className={cx(
              'relative px-3 h-7.5 rounded-[7px] text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer whitespace-nowrap',
              active
                ? 'text-[#3730A3] dark:text-[#F3F4F6] font-semibold'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E5E7EB]',
            )}
          >
            {active && (
              <motion.span
                layoutId={`tab-pill-${id}`}
                transition={{ duration: reduced ? 0.01 : 0.2, ease: MOTION_EASE }}
                className="absolute inset-0 rounded-[7px] bg-white dark:bg-[#272B36] border border-[#C7D2FE]/90 dark:border-[#3A4052] shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.4)]"
              />
            )}
            <span className="relative z-10">{i.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="py-8 px-4 text-center text-[#64748B] dark:text-[#94A3B8] text-xs">{children}</div>
)
