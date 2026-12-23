const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])
const ALLOWED_EXT = /\.(jpe?g|png|webp)$/i
const MAX_SOURCE_BYTES = 10 * 1024 * 1024
const MAX_DIM = 360

export interface OptimizedImage {
  dataUrl: string
  width: number
  height: number
  bytes: number
}

export function validateProductImageFile(file: File): string | null {
  const mimeOk = file.type ? ALLOWED_MIME.has(file.type.toLowerCase()) : false
  const extOk = ALLOWED_EXT.test(file.name)
  if (!mimeOk && !extOk) {
    return 'Unsupported format. Please upload a JPG, JPEG, PNG, or WebP image.'
  }
  if (file.type && !mimeOk) {
    return 'Unsupported file type. Only JPG, JPEG, PNG, and WebP images are allowed.'
  }
  if (file.size > MAX_SOURCE_BYTES) {
    return 'Image file is too large (max 10 MB).'
  }
  return null
}

export async function optimizeProductImage(file: File): Promise<OptimizedImage> {
  const err = validateProductImageFile(file)
  if (err) throw new Error(err)

  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not read the selected image file.'))
      el.src = url
    })

    const scale = Math.min(1, MAX_DIM / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
    const width = Math.max(1, Math.round((img.naturalWidth || MAX_DIM) * scale))
    const height = Math.max(1, Math.round((img.naturalHeight || MAX_DIM) * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Image processing is unavailable in this browser.')

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, width, height)

    let dataUrl = canvas.toDataURL('image/webp', 0.82)
    if (!dataUrl.startsWith('data:image/webp')) {
      // Fallback to JPEG with neutral light fill if browser cannot encode WebP
      const fallbackCanvas = document.createElement('canvas')
      fallbackCanvas.width = width
      fallbackCanvas.height = height
      const fctx = fallbackCanvas.getContext('2d')
      if (fctx) {
        fctx.fillStyle = '#FFFFFF'
        fctx.fillRect(0, 0, width, height)
        fctx.drawImage(img, 0, 0, width, height)
        dataUrl = fallbackCanvas.toDataURL('image/jpeg', 0.82)
      } else {
        dataUrl = canvas.toDataURL('image/jpeg', 0.82)
      }
    }

    const bytes = Math.round((dataUrl.length * 3) / 4)
    return { dataUrl, width, height, bytes }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function estimateDataUrlKB(dataUrl: string): number {
  const comma = dataUrl.indexOf(',')
  const payload = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl
  return Math.max(1, Math.round((payload.length * 3) / 4 / 1024))
}
