import crypto from 'node:crypto'
import dns from 'node:dns/promises'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import type { PrismaClient } from '@prisma/client'
import { UPLOADS_DIR } from '../db'

export const GROCERY_ASSETS_DIR = path.resolve(process.cwd(), 'public', 'assets', 'grocery')
export const BD_PRODUCTS_ASSETS_DIR = path.resolve(process.cwd(), 'public', 'assets', 'products')

export interface CatalogImageSpec {
  sku: string
  name: string
  keywords: string[]
  fileName: string
  publicPath: string
  sourceUrl: string
}

export const VERIFIED_GROCERY_IMAGES: CatalogImageSpec[] = [
  {
    sku: 'GRC-001',
    name: 'Aarong Dairy Pasteurized Full Cream Liquid Milk',
    keywords: ['aarong pasteurized', 'aarong full cream milk 1l', 'aarong liquid milk 1l', 'pasteurized milk'],
    fileName: 'BD023.webp',
    publicPath: '/assets/products/BD023.webp',
    sourceUrl: '/assets/products/BD023.webp',
  },
  {
    sku: 'GRC-002',
    name: 'Aarong Dairy UHT Full Cream Liquid Milk',
    keywords: ['aarong uht', 'aarong uht milk', 'uht full cream'],
    fileName: 'bd-02-aarong-uht-milk-500ml-carton.webp',
    publicPath: '/assets/products/bd-02-aarong-uht-milk-500ml-carton.webp',
    sourceUrl: 'https://www.shwapno.com/aarong-uht-full-cream-liquid-milk-500ml',
  },
  {
    sku: 'GRC-003',
    name: 'Milk Vita Pasteurized Standardized Milk',
    keywords: ['milk vita', 'milkvita'],
    fileName: 'bd-03-milk-vita-1l.webp',
    publicPath: '/assets/products/bd-03-milk-vita-1l.webp',
    sourceUrl: 'https://www.shwapno.com/milk-vita-pasteurized-liquid-milk-1000ml',
  },
  {
    sku: 'GRC-004',
    name: 'PRAN UHT Full Cream Liquid Milk',
    keywords: ['pran uht', 'pran milk'],
    fileName: 'bd-04-pran-uht-milk-200ml.webp',
    publicPath: '/assets/products/bd-04-pran-uht-milk-200ml.webp',
    sourceUrl: 'https://www.shwapno.com/pran-uht-full-cream-liquid-milk-200ml',
  },
  {
    sku: 'GRC-005',
    name: 'Farm Fresh Pasteurized Liquid Milk',
    keywords: ['farm fresh milk', 'farm fresh pasteurized', 'farm fresh'],
    fileName: 'bd-05-farm-fresh-milk-1l.webp',
    publicPath: '/assets/products/bd-05-farm-fresh-milk-1l.webp',
    sourceUrl: 'https://www.shwapno.com/farm-fresh-pasteurized-liquid-milk-1ltr',
  },
  {
    sku: 'GRC-006',
    name: 'Aarong Dairy Mango Milk Drink',
    keywords: ['mango milk', 'aarong mango'],
    fileName: 'bd-06-aarong-mango-milk-200ml.webp',
    publicPath: '/assets/products/bd-06-aarong-mango-milk-200ml.webp',
    sourceUrl: 'https://www.shwapno.com/aarong-dairy-mango-milk-200ml',
  },
  {
    sku: 'GRC-007',
    name: 'Fresh Refined Sugar',
    keywords: ['fresh sugar', 'refined sugar', 'sugar', 'chini'],
    fileName: 'BD001.webp',
    publicPath: '/assets/products/BD001.webp',
    sourceUrl: '/assets/products/BD001.webp',
  },
  {
    sku: 'GRC-008',
    name: 'ACI Pure Salt',
    keywords: ['aci pure salt', 'aci salt', 'pure salt'],
    fileName: 'BD003.webp',
    publicPath: '/assets/products/BD003.webp',
    sourceUrl: '/assets/products/BD003.webp',
  },
  {
    sku: 'GRC-009',
    name: 'Molla Super Salt',
    keywords: ['molla salt', 'molla super salt', 'super salt'],
    fileName: 'BD004.webp',
    publicPath: '/assets/products/BD004.webp',
    sourceUrl: '/assets/products/BD004.webp',
  },
  {
    sku: 'GRC-010',
    name: 'Teer Chinigura Rice',
    keywords: ['teer chinigura', 'chinigura rice', 'chinigura', 'teer rice'],
    fileName: 'bd-10-teer-chinigura-1kg.webp',
    publicPath: '/assets/products/bd-10-teer-chinigura-1kg.webp',
    sourceUrl: 'https://www.shwapno.com/teer-chinigura-rice-1kg',
  },
  {
    sku: 'GRC-011',
    name: 'Radhuni Turmeric Powder',
    keywords: ['turmeric powder', 'radhuni turmeric', 'holud', 'turmeric'],
    fileName: 'BD008.webp',
    publicPath: '/assets/products/BD008.webp',
    sourceUrl: '/assets/products/BD008.webp',
  },
  {
    sku: 'GRC-012',
    name: 'Radhuni Chili Powder',
    keywords: ['chili powder', 'chilli powder', 'radhuni chili', 'morich'],
    fileName: 'bd-12-radhuni-chili-200g.webp',
    publicPath: '/assets/products/bd-12-radhuni-chili-200g.webp',
    sourceUrl: 'https://www.shwapno.com/radhuni-chilli-powder-200gm',
  },
  {
    sku: 'GRC-013',
    name: 'Radhuni Borhani Masala',
    keywords: ['borhani', 'borhani masala', 'radhuni borhani'],
    fileName: 'bd-13-radhuni-borhani-50g-clean.webp',
    publicPath: '/assets/products/bd-13-radhuni-borhani-50g-clean.webp',
    sourceUrl: 'https://www.shwapno.com/radhuni-borhani-masala-50gm',
  },
  {
    sku: 'GRC-014',
    name: 'Rupchanda Fortified Soyabean Oil',
    keywords: ['rupchanda', 'soyabean oil', 'soybean oil', 'soya oil'],
    fileName: 'BD007.webp',
    publicPath: '/assets/products/BD007.webp',
    sourceUrl: '/assets/products/BD007.webp',
  },
  {
    sku: 'GRC-015',
    name: 'PRAN Frooto Mango Juice',
    keywords: ['frooto', 'pran frooto', 'mango juice'],
    fileName: 'bd-15-pran-frooto-250ml.webp',
    publicPath: '/assets/products/bd-15-pran-frooto-250ml.webp',
    sourceUrl: 'https://www.shwapno.com/pran-frooto-mango-juice-250ml',
  },
  {
    sku: 'GRC-016',
    name: 'Frutika Mango Fruit Drink',
    keywords: ['frutika', 'frutika mango'],
    fileName: 'bd-16-frutika-mango-1l.webp',
    publicPath: '/assets/products/bd-16-frutika-mango-1l.webp',
    sourceUrl: 'https://www.shwapno.com/frutika-mango-fruit-drink-1ltr',
  },
  {
    sku: 'GRC-017',
    name: 'Mojo Cola',
    keywords: ['mojo', 'mojo cola'],
    fileName: 'bd-17-mojo-500ml.webp',
    publicPath: '/assets/products/bd-17-mojo-500ml.webp',
    sourceUrl: 'https://www.shwapno.com/mojo-soft-drink-500ml',
  },
  {
    sku: 'GRC-018',
    name: 'Coca-Cola',
    keywords: ['coca-cola', 'coca cola', 'coke'],
    fileName: 'bd-18-coca-cola-500ml.webp',
    publicPath: '/assets/products/bd-18-coca-cola-500ml.webp',
    sourceUrl: 'https://www.shwapno.com/coca-cola-pet-500ml',
  },
  {
    sku: 'GRC-019',
    name: 'Pepsi',
    keywords: ['pepsi'],
    fileName: 'bd-19-pepsi-500ml.webp',
    publicPath: '/assets/products/bd-19-pepsi-500ml.webp',
    sourceUrl: 'https://www.shwapno.com/pepsi-500ml',
  },
  {
    sku: 'GRC-020',
    name: 'Olympic Energy Plus Biscuits',
    keywords: ['energy plus', 'olympic energy'],
    fileName: 'BD027.webp',
    publicPath: '/assets/products/BD027.webp',
    sourceUrl: '/assets/products/BD027.webp',
  },
  {
    sku: 'GRC-021',
    name: 'Olympic Coconut Plus Biscuits',
    keywords: ['coconut plus', 'olympic coconut'],
    fileName: 'bd-21-olympic-coconut-plus-42g.webp',
    publicPath: '/assets/products/bd-21-olympic-coconut-plus-42g.webp',
    sourceUrl: 'https://www.shwapno.com/olympic-coconut-plus-biscuits-42gm',
  },
  {
    sku: 'GRC-022',
    name: 'Olympic Orange Plus Biscuits',
    keywords: ['orange plus', 'olympic orange'],
    fileName: 'bd-22b-olympic-orange-plus-190g.webp',
    publicPath: '/assets/products/bd-22b-olympic-orange-plus-190g.webp',
    sourceUrl: 'https://www.shwapno.com/olympic-orange-plus-biscuits-190gm',
  },
  {
    sku: 'GRC-023',
    name: 'Danish Milk Marie Biscuits',
    keywords: ['milk marie', 'danish milk marie', 'marie biscuit'],
    fileName: 'bd-23-danish-milk-marie.webp',
    publicPath: '/assets/products/bd-23-danish-milk-marie.webp',
    sourceUrl: 'https://www.shwapno.com/danish-milk-marie-biscuit-225-25gm',
  },
  {
    sku: 'GRC-024',
    name: 'Danish Ovaltine Chocolate Malt',
    keywords: ['ovaltine', 'danish ovaltine', 'malt drink'],
    fileName: 'bd-24b-danish-ovaltine.jpg',
    publicPath: '/assets/products/bd-24b-danish-ovaltine.jpg',
    sourceUrl: 'https://danishbd.com/product/ovaltine-malted-chocolate-drink-350gm-box/',
  },
  {
    sku: 'GRC-025',
    name: 'Bombay Sweets Potato Crackers',
    keywords: ['potato crackers', 'bombay sweets', 'bombay potato'],
    fileName: 'bd-25-bombay-potato-22g.webp',
    publicPath: '/assets/products/bd-25-bombay-potato-22g.webp',
    sourceUrl: 'https://www.shwapno.com/bombay-sweets-potato-crackers-chips-22gm',
  },
  {
    sku: 'GRC-026',
    name: 'PRAN Mr. Noodles Magic Masala',
    keywords: ['mr. noodles', 'mr noodles', 'magic masala', 'instant noodles'],
    fileName: 'bd-26-mr-noodles-744g.webp',
    publicPath: '/assets/products/bd-26-mr-noodles-744g.webp',
    sourceUrl: 'https://www.shwapno.com/mr-noodles-magic-masala-12-pack-box-744gm',
  },
  {
    sku: 'GRC-027',
    name: 'Meril Petroleum Jelly',
    keywords: ['meril', 'petroleum jelly', 'meril jelly'],
    fileName: 'bd-27-meril-jelly-100ml.webp',
    publicPath: '/assets/products/bd-27-meril-jelly-100ml.webp',
    sourceUrl: 'https://www.shwapno.com/meril-petroleum-jelly-lemon-fresh-100ml',
  },
  {
    sku: 'GRC-028',
    name: 'Keya Beauty Soap',
    keywords: ['keya', 'keya soap', 'beauty soap'],
    fileName: 'bd-28-keya-soap-100g.webp',
    publicPath: '/assets/products/bd-28-keya-soap-100g.webp',
    sourceUrl: 'https://www.shwapno.com/keya-beauty-soap-100gm',
  },
  {
    sku: 'GRC-029',
    name: 'Wheel Clean & Fresh Detergent Powder',
    keywords: ['wheel', 'wheel detergent', 'clean & fresh'],
    fileName: 'bd-29-wheel-500g.webp',
    publicPath: '/assets/products/bd-29-wheel-500g.webp',
    sourceUrl: 'https://www.shwapno.com/wheel-washing-powder-clean-fresh-500gm',
  },
  {
    sku: 'GRC-030',
    name: 'Surf Excel Detergent Powder',
    keywords: ['surf excel', 'surf', 'detergent'],
    fileName: 'bd-30-surf-excel-500g.webp',
    publicPath: '/assets/products/bd-30-surf-excel-500g.webp',
    sourceUrl: 'https://www.shwapno.com/surf-excel-washing-powder-500gm',
  },
]

export function detectImageExtFromBuffer(buf: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png'
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg'
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp'
  }
  return null
}

function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0]
  const v = net.isIP(ip)
  if (v === 4) {
    const parts = ip.split('.').map(Number)
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true // CGNAT
    if (parts[0] === 169 && parts[1] === 254) return true // link-local / cloud metadata
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true
    if (parts[0] === 192 && parts[1] === 0 && parts[2] === 0) return true
    if (parts[0] === 192 && parts[1] === 168) return true
    if (parts[0] === 198 && (parts[1] === 18 || parts[1] === 19)) return true
    if (parts[0] >= 224) return true // multicast / reserved
    return false
  }
  if (v === 6) {
    if (ip === '::' || ip === '::1') return true
    if (ip.startsWith('::ffff:')) {
      const tail = ip.slice(7)
      if (net.isIP(tail) === 4) return isBlockedIp(tail)
      const hexParts = tail.split(':')
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16)
        const lo = parseInt(hexParts[1], 16)
        if (Number.isFinite(hi) && Number.isFinite(lo)) {
          const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`
          return isBlockedIp(ipv4)
        }
      }
      return true
    }
    const firstHextet = parseInt(ip.split(':')[0] || '0', 16)
    if ((firstHextet & 0xfe00) === 0xfc00) return true // ULA fc00::/7
    if ((firstHextet & 0xffc0) === 0xfe80) return true // link-local fe80::/10
    if ((firstHextet & 0xff00) === 0xff00) return true // multicast ff00::/8
    return false
  }
  return false
}

export function isBlockedHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (
    !h ||
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.home.arpa') ||
    h === 'metadata.google.internal'
  ) {
    return true
  }
  if (net.isIP(h)) return isBlockedIp(h)
  // Block integer, hex, octal, or shorthand IPv4 obfuscation (e.g. 2130706433, 0x7f000001, 0177.0.0.1, 127.1)
  if (
    /^\d+$/.test(h) ||
    /^0x[0-9a-f]+$/i.test(h) ||
    /^[0-9a-fx.]+$/i.test(h) && (/(?:^|\.)0[0-9]+/.test(h) || /(?:^|\.)0x[0-9a-f]+/i.test(h) || h.split('.').length < 4)
  ) {
    return true
  }
  return false
}

async function isSafeRemoteUrl(rawUrl: string): Promise<URL | null> {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
  if (parsed.username || parsed.password) return null
  if (isBlockedHost(parsed.hostname)) return null

  const cleanHost = parsed.hostname.replace(/^\[|\]$/g, '')
  if (net.isIP(cleanHost)) {
    return isBlockedIp(cleanHost) ? null : parsed
  }

  try {
    const records = await dns.lookup(cleanHost, { all: true, verbatim: true })
    if (records.length === 0) return null
    for (const r of records) {
      if (isBlockedIp(r.address)) return null
    }
  } catch {
    return null
  }
  return parsed
}

export function isSafeImageUrl(raw: string | null | undefined): boolean {
  const clean = (raw ?? '').trim()
  if (!clean) return true
  if (clean.startsWith('//') || clean.includes('..') || clean.includes('\\')) return false
  if (clean.startsWith('/uploads/') || clean.startsWith('/assets/')) return true
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(clean)) return true
  try {
    const u = new URL(clean)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

export async function downloadAndCacheImage(
  remoteUrl: string,
  preferredFileName?: string,
): Promise<{ localUrl: string; fileName: string; ext: 'png' | 'jpg' | 'webp' } | null> {
  let currentUrl = remoteUrl
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 7000)

  try {
    let res: Response | null = null
    for (let hop = 0; hop < 4; hop++) {
      const parsed = await isSafeRemoteUrl(currentUrl)
      if (!parsed) return null

      res = await fetch(parsed.toString(), {
        signal: controller.signal,
        redirect: 'manual',
        headers: {
          'User-Agent': 'SmartPOS-ProductImageFetcher/1.0',
          Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8',
        },
      })

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location')
        if (!location || hop === 3) return null
        currentUrl = new URL(location, parsed).toString()
        res = null
        continue
      }
      break
    }
    if (!res || !res.ok) return null

    const declaredLen = Number(res.headers.get('content-length') || '0')
    if (declaredLen > 5 * 1024 * 1024) return null

    const arr = await res.arrayBuffer()
    const buf = Buffer.from(arr)
    if (buf.length === 0 || buf.length > 5 * 1024 * 1024) return null

    const ext = detectImageExtFromBuffer(buf)
    if (!ext) return null

    fs.mkdirSync(UPLOADS_DIR, { recursive: true })
    const baseName = preferredFileName
      ? preferredFileName.replace(/\.(png|jpe?g|webp)$/i, '')
      : `prod-${crypto.randomUUID()}`
    const safeFileName = `${baseName.replace(/[^a-zA-Z0-9._-]/g, '-')}.${ext}`
    fs.writeFileSync(path.join(UPLOADS_DIR, safeFileName), buf)
    return {
      localUrl: `/uploads/${safeFileName}`,
      fileName: safeFileName,
      ext,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export function findCuratedSpecByName(name: string, sku?: string): CatalogImageSpec | null {
  const cleanSku = (sku ?? '').trim().toUpperCase()
  if (cleanSku) {
    const bySku = VERIFIED_GROCERY_IMAGES.find((x) => x.sku === cleanSku)
    if (bySku) return bySku
  }
  const clean = name.trim().toLowerCase()
  if (!clean) return null

  const exact = VERIFIED_GROCERY_IMAGES.find((x) => x.name.toLowerCase() === clean)
  if (exact) return exact

  let best: { spec: CatalogImageSpec; score: number } | null = null
  for (const spec of VERIFIED_GROCERY_IMAGES) {
    for (const kw of spec.keywords) {
      if (clean.includes(kw)) {
        const score = kw.length + (clean === kw ? 50 : 0)
        if (!best || score > best.score) {
          best = { spec, score }
        }
      }
    }
  }
  return best?.spec ?? null
}

async function searchWikimediaImageUrl(query: string): Promise<string | null> {
  const clean = query.trim()
  if (!clean) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const url =
      'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=4&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=500&format=json&gsrsearch=' +
      encodeURIComponent(clean)
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SmartPOS-ProductImageFetcher/1.0 (https://smartpos.local)' },
    })
    if (!res.ok) return null
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          { imageinfo?: { thumburl?: string; url?: string; mime?: string; width?: number }[] }
        >
      }
    }
    const pages = Object.values(data.query?.pages ?? {})
    for (const p of pages) {
      const info = p.imageinfo?.[0]
      const candidate = info?.thumburl || info?.url
      if (candidate && /image\/(jpeg|png|webp)/.test(info?.mime || '') && (info?.width ?? 0) >= 240) {
        return candidate
      }
    }
    return null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function resolveProductImageByName(
  name: string,
  opts?: { sku?: string; brand?: string },
): Promise<{ imageUrl: string; sourceUrl: string } | null> {
  const curated = findCuratedSpecByName(name, opts?.sku)
  if (curated) {
    const bdAssetPath = path.join(BD_PRODUCTS_ASSETS_DIR, curated.fileName)
    if (fs.existsSync(bdAssetPath) && fs.statSync(bdAssetPath).size > 500) {
      return { imageUrl: curated.publicPath, sourceUrl: curated.sourceUrl }
    }
  }

  const query = opts?.brand ? `${name.trim()} ${opts.brand.trim()}` : name.trim()
  const remoteUrl = (await searchWikimediaImageUrl(query)) ?? (await searchWikimediaImageUrl(name.trim()))
  if (!remoteUrl) return null

  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  const cached = await downloadAndCacheImage(remoteUrl, `${slug || 'product'}-${Date.now().toString().slice(-6)}`)
  if (cached) {
    return { imageUrl: cached.localUrl, sourceUrl: remoteUrl }
  }
  return null
}

/**
 * Ensures local `/assets/products/...` and `/uploads/...` product images remain healthy.
 * Never overwrites verified `/assets/products/...` files with generic stock imagery.
 */
export async function ensureProductImagesHealthy(prisma: PrismaClient): Promise<void> {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true })
  fs.mkdirSync(BD_PRODUCTS_ASSETS_DIR, { recursive: true })

  const products = await prisma.product.findMany({
    select: { id: true, name: true, sku: true, imageUrl: true },
  })

  for (const p of products) {
    const cur = (p.imageUrl ?? '').trim()
    if (cur.startsWith('/assets/products/')) {
      const target = path.join(BD_PRODUCTS_ASSETS_DIR, path.basename(cur))
      if (fs.existsSync(target) && fs.statSync(target).size > 500) {
        continue
      }
    }
    if (cur.startsWith('/uploads/')) {
      const target = path.join(UPLOADS_DIR, path.basename(cur))
      if (fs.existsSync(target) && fs.statSync(target).size > 500) {
        continue
      }
    }
    if (cur && /^https?:\/\//i.test(cur)) {
      continue
    }

    const spec = findCuratedSpecByName(p.name, p.sku)
    if (!spec) continue
    const bdFile = path.join(BD_PRODUCTS_ASSETS_DIR, spec.fileName)
    if (fs.existsSync(bdFile) && fs.statSync(bdFile).size > 500) {
      await prisma.product.update({
        where: { id: p.id },
        data: { imageUrl: spec.publicPath },
      })
    }
  }
}
