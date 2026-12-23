import { useEffect, useRef, useState, type ReactNode } from 'react'
import { animate, motion, useReducedMotion } from 'motion/react'
import { ShieldAlert, ArrowLeft } from 'lucide-react'
import { cx } from '@/lib/util'

export const MOTION_EASE = [0.22, 1, 0.36, 1] as const

export function PageTransition({ pageKey, children }: { pageKey: string; children: ReactNode }) {
  const reduced = useReducedMotion()
  return (
    <motion.div
      key={pageKey}
      initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
      transition={{ duration: reduced ? 0.01 : 0.18, ease: MOTION_EASE }}
      className="h-full min-h-0"
    >
      {children}
    </motion.div>
  )
}

export function AnimatedNumber({
  value,
  format = (n) => Math.round(n).toLocaleString('en-US'),
  duration = 0.35,
}: {
  value: number
  format?: (n: number) => string
  duration?: number
}) {
  const reduced = useReducedMotion()
  const [display, setDisplay] = useState(value)
  const prevRef = useRef(value)

  useEffect(() => {
    if (reduced) {
      setDisplay(value)
      prevRef.current = value
      return
    }
    const from = prevRef.current
    prevRef.current = value
    const controls = animate(from, value, {
      duration,
      ease: MOTION_EASE,
      onUpdate: (latest) => setDisplay(latest),
    })
    return () => controls.stop()
  }, [value, duration, reduced])

  return <span className="tabular-nums">{format(display)}</span>
}

export function StaggerGrid({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion()
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={
        reduced
          ? { hidden: {}, visible: {} }
          : {
              hidden: {},
              visible: {
                transition: {
                  staggerChildren: 0.035,
                },
              },
            }
      }
      className={className}
    >
      {children}
    </motion.div>
  )
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion()
  return (
    <motion.div
      variants={
        reduced
          ? { hidden: { opacity: 1 }, visible: { opacity: 1 } }
          : {
              hidden: { opacity: 0, y: 6 },
              visible: { opacity: 1, y: 0, transition: { duration: 0.2, ease: MOTION_EASE } },
            }
      }
      className={className}
    >
      {children}
    </motion.div>
  )
}

export function AnimatedProgressBar({
  percent,
  colorClass = 'bg-[#4F46E5]',
  className,
}: {
  percent: number
  colorClass?: string
  className?: string
}) {
  const reduced = useReducedMotion()
  const clamped = Math.max(0, Math.min(100, percent))
  return (
    <div className={cx('h-2 w-full rounded-full bg-[#E5E9F0] dark:bg-[#262A34] overflow-hidden', className)}>
      <motion.div
        initial={{ width: reduced ? `${clamped}%` : '0%' }}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: reduced ? 0.01 : 0.35, ease: MOTION_EASE }}
        className={cx('h-full rounded-full', colorClass)}
      />
    </div>
  )
}

export function AnimatedCheckmark({ size = 44 }: { size?: number }) {
  const reduced = useReducedMotion()
  return (
    <motion.div
      initial={reduced ? { scale: 1 } : { scale: 0.85, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.2, ease: MOTION_EASE }}
      className="mx-auto grid place-items-center rounded-full bg-[#DCFCE7] dark:bg-[#16A34A]/18 border border-[#BBF7D0] dark:border-[#22C55E]/30 text-[#16A34A] dark:text-[#4ADE80]"
      style={{ width: size, height: size }}
    >
      <svg
        width={Math.round(size * 0.52)}
        height={Math.round(size * 0.52)}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <motion.path
          d="M5 13l4 4L19 7"
          initial={{ pathLength: reduced ? 1 : 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.25, delay: 0.04, ease: MOTION_EASE }}
        />
      </svg>
    </motion.div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton rounded-[8px]', className)} />
}

export function AccessDenied({
  title = 'Access Restricted',
  message = 'You do not have permission to view this page with your current role.',
  backLabel = 'Go to permitted page',
  onBack,
}: {
  title?: string
  message?: string
  backLabel?: string
  onBack?: () => void
}) {
  const reduced = useReducedMotion()
  return (
    <motion.div
      initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: MOTION_EASE }}
      className="h-full min-h-[340px] grid place-items-center p-6"
    >
      <div className="max-w-md w-full rounded-[14px] border border-[#E5E9F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] p-6 text-center space-y-3 shadow-[var(--pos-card-shadow)]">
        <div className="mx-auto size-11 rounded-[10px] bg-[#FEE2E2] dark:bg-[#DC2626]/16 border border-[#FECACA] dark:border-[#EF4444]/30 text-[#EF4444] dark:text-[#F87171] grid place-items-center">
          <ShieldAlert size={20} />
        </div>
        <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F3F4F6]">{title}</h2>
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">{message}</p>
        {onBack && (
          <div className="pt-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#4F46E5] text-white font-semibold text-xs h-8.5 px-4 hover:bg-[#4338CA] dark:hover:bg-[#5B52F0] shadow-[0_1px_2px_rgba(79,70,229,0.28)] transition active:scale-[0.98] cursor-pointer"
            >
              <ArrowLeft size={13} />
              {backLabel}
            </button>
          </div>
        )}
      </div>
    </motion.div>
  )
}
