import { useEffect, useState } from 'react'
import { Package } from 'lucide-react'
import { normalizeProductImageSrc } from '@/lib/productImageFallback'
import { cx } from '@/lib/util'

export function ProductImage({
  name,
  imageUrl,
  className,
  iconSize = 22,
  fit = 'contain',
}: {
  name: string
  imageUrl?: string | null
  className?: string
  iconSize?: number
  fit?: 'cover' | 'contain'
}) {
  const primarySrc = normalizeProductImageSrc(imageUrl)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [imageUrl, name])

  const activeSrc = primarySrc && !failed ? primarySrc : null

  if (activeSrc) {
    return (
      <div className={cx('relative overflow-hidden bg-white dark:bg-[#1E222B] border border-[#E5E9F0] dark:border-[#262A34]', className)}>
        <img
          src={activeSrc}
          alt={name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={cx('w-full h-full', fit === 'contain' ? 'object-contain p-1' : 'object-cover')}
        />
      </div>
    )
  }

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')

  return (
    <div
      className={cx(
        'relative overflow-hidden bg-[#F8FAFC] dark:bg-[#1A1D24] border border-[#E2E8F0] dark:border-[#262A34] flex flex-col items-center justify-center select-none text-center px-1',
        className,
      )}
      aria-label={`${name} placeholder`}
    >
      <Package size={iconSize} className="text-[#94A3B8] dark:text-[#6B7280]" strokeWidth={1.75} />
      {iconSize >= 20 && initials && (
        <span className="text-[10px] font-semibold tracking-wider text-[#64748B] dark:text-[#94A3B8] mt-1">{initials}</span>
      )}
    </div>
  )
}
