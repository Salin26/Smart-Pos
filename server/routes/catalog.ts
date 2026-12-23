import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { Router } from 'express'
import { z } from 'zod'
import { getClientIp, requireAuth, requirePermission } from '../auth'
import { getPrisma, runWriteTx, UPLOADS_DIR, writeActivity } from '../db'
import { dayKeyUTCOrLocal, toMilli, toPaisa } from '../money'
import { downloadAndCacheImage, isBlockedHost, isSafeImageUrl, resolveProductImageByName } from '../services/productImages'

export const catalogRouter = Router()

function isValidDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false
  const parsed = new Date(`${key}T12:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === key
}

const categorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required'),
})

const productSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required'),
  sku: z.string().trim().min(1, 'SKU is required'),
  barcode: z.string().trim().nullable().optional(),
  categoryId: z.string().nullable().optional(),
  brand: z.string().trim().default(''),
  unit: z.string().trim().min(1).default('pcs'),
  packageSize: z.string().trim().default(''),
  defaultPurchasePrice: z.number().min(0).default(0),
  defaultSellingPrice: z.number().min(0).default(0),
  discountedPrice: z.number().min(0).nullable().optional(),
  reorderLevel: z.number().min(0).default(5),
  description: z.string().trim().default(''),
  supplierName: z.string().trim().default(''),
  imageUrl: z.string().nullable().optional(),
  isActive: z.boolean().default(true),
  initialStock: z.number().min(0).optional(),
  initialBatchNo: z.string().trim().optional(),
  initialExpiryDate: z.string().nullable().optional(),
})

const adjustSchema = z.object({
  productId: z.string().min(1),
  movementType: z.enum(['stock_in', 'stock_out', 'adjustment']),
  batchId: z.string().optional(),
  quantity: z.number(),
  batchNo: z.string().trim().optional(),
  unitCost: z.number().min(0).optional(),
  unitPrice: z.number().min(0).optional(),
  expiryDate: z.string().nullable().optional(),
  note: z.string().trim().optional(),
})

const uploadImageSchema = z.object({
  dataUrl: z.string().min(30, 'Invalid image payload'),
  filename: z.string().trim().max(120).optional(),
})

function detectImageExt(buf: Buffer): 'png' | 'jpg' | 'webp' | null {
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

catalogRouter.post('/uploads/image', requireAuth, async (req, res, next) => {
  try {
    const canUpload =
      req.authUser!.role === 'owner' ||
      req.authUser!.permissions.includes('products.manage') ||
      req.authUser!.permissions.includes('settings.manage')
    if (!canUpload) {
      return res.status(403).json({ error: 'Permission denied: cannot upload images' })
    }

    const parsed = uploadImageSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid image upload' })

    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(parsed.data.dataUrl.trim())
    if (!match) {
      return res.status(400).json({ error: 'Only PNG, JPEG, and WebP base64 image uploads are supported' })
    }

    const buf = Buffer.from(match[2], 'base64')
    if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'Image size must be between 1 byte and 5 MB' })
    }

    const ext = detectImageExt(buf)
    if (!ext) {
      return res.status(400).json({ error: 'Uploaded file does not match a valid PNG, JPEG, or WebP signature' })
    }

    fs.mkdirSync(UPLOADS_DIR, { recursive: true })
    const safeFileName = `${crypto.randomUUID()}.${ext}`
    const targetPath = path.join(UPLOADS_DIR, safeFileName)
    fs.writeFileSync(targetPath, buf)

    res.status(201).json({
      url: `/uploads/${safeFileName}`,
      sizeBytes: buf.length,
      mimeType: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`,
    })
  } catch (err) {
    next(err)
  }
})

const resolveImageSchema = z.object({
  name: z.string().trim().max(120).optional(),
  brand: z.string().trim().max(80).optional(),
  sku: z.string().trim().max(40).optional(),
  remoteUrl: z.string().trim().max(1000).optional(),
})

catalogRouter.post('/products/resolve-image', requireAuth, requirePermission('products.manage'), async (req, res, next) => {
  try {
    const parsed = resolveImageSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' })
    }
    const { name, brand, sku, remoteUrl } = parsed.data
    if (remoteUrl) {
      const cached = await downloadAndCacheImage(remoteUrl)
      if (!cached) {
        return res.status(400).json({ error: 'Could not download a valid PNG, JPEG, or WebP image from that URL' })
      }
      return res.json({ imageUrl: cached.localUrl, sourceUrl: remoteUrl })
    }
    if (!name) {
      return res.status(400).json({ error: 'Provide a product name or image URL' })
    }
    const resolved = await resolveProductImageByName(name, { brand, sku })
    if (!resolved) {
      return res.status(404).json({ error: `No verified product image found for "${name}"` })
    }
    return res.json(resolved)
  } catch (err) {
    next(err)
  }
})

catalogRouter.get('/categories', requireAuth, async (_req, res, next) => {
  try {
    const prisma = await getPrisma()
    const categories = await prisma.category.findMany({ orderBy: { name: 'asc' } })
    res.json({ categories })
  } catch (err) {
    next(err)
  }
})

catalogRouter.post('/categories', requireAuth, requirePermission('products.manage'), async (req, res, next) => {
  try {
    const parsed = categorySchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid category' })

    const ip = getClientIp(req)
    const category = await runWriteTx(async (tx) => {
      const created = await tx.category.create({ data: { name: parsed.data.name } })
      await writeActivity(tx, req.authUser!, 'Category created', 'category', created.id, created.name, ip)
      return created
    })
    res.status(201).json({ category })
  } catch (err) {
    if ((err as { code?: string }).code === 'P2002') {
      return res.status(409).json({ error: 'Category name already exists' })
    }
    next(err)
  }
})

catalogRouter.delete('/categories/:id', requireAuth, requirePermission('products.manage'), async (req, res, next) => {
  try {
    const ip = getClientIp(req)
    await runWriteTx(async (tx) => {
      const cat = await tx.category.findUnique({ where: { id: String(req.params.id) } })
      if (!cat) throw new Error('Category not found')
      await tx.category.delete({ where: { id: cat.id } })
      await writeActivity(tx, req.authUser!, 'Category deleted', 'category', cat.id, cat.name, ip)
    })
    res.json({ ok: true })
  } catch (err) {
    if ((err as Error).message === 'Category not found') {
      return res.status(404).json({ error: 'Category not found' })
    }
    next(err)
  }
})

catalogRouter.get('/products', requireAuth, async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const includeInactive = req.query.includeInactive === 'true' && req.authUser!.role !== 'cashier'
    const hideCost = !req.authUser!.permissions.includes('reports.profit') && req.authUser!.role !== 'owner'
    const today = dayKeyUTCOrLocal()

    const products = await prisma.product.findMany({
      where: includeInactive ? undefined : { isActive: true },
      include: {
        category: true,
        batches: {
          orderBy: [{ receivedAt: 'asc' }, { expiryDate: 'asc' }],
        },
      },
      orderBy: { name: 'asc' },
    })

    const mapped = products.map((p) => {
      const totalStockMilli = p.batches.reduce((s, b) => s + b.remainingQtyMilli, 0)
      const sellableStockMilli = p.batches
        .filter((b) => !b.expiryDate || b.expiryDate >= today)
        .reduce((s, b) => s + b.remainingQtyMilli, 0)
      const fifoPricePaisa =
        p.batches.find((b) => (!b.expiryDate || b.expiryDate >= today) && b.remainingQtyMilli > 0)?.unitPricePaisa ??
        p.defaultSellingPricePaisa
      const hasDiscount =
        p.discountedPricePaisa !== null &&
        p.discountedPricePaisa > 0 &&
        p.discountedPricePaisa < p.defaultSellingPricePaisa
      const regularPricePaisa = hasDiscount ? p.defaultSellingPricePaisa : fifoPricePaisa
      const effectiveSellingPricePaisa = hasDiscount ? p.discountedPricePaisa! : fifoPricePaisa

      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        barcode: p.barcode,
        categoryId: p.categoryId,
        categoryName: p.category?.name ?? null,
        brand: p.brand,
        unit: p.unit,
        packageSize: p.packageSize,
        defaultPurchasePricePaisa: hideCost ? null : p.defaultPurchasePricePaisa,
        defaultSellingPricePaisa: regularPricePaisa,
        discountedPricePaisa: p.discountedPricePaisa,
        effectiveSellingPricePaisa,
        reorderLevelMilli: p.reorderLevelMilli,
        description: p.description,
        supplierName: p.supplierName,
        imageUrl: p.imageUrl,
        isDemo: p.isDemo,
        isActive: p.isActive,
        totalStockMilli,
        sellableStockMilli,
        batchCount: p.batches.filter((b) => b.remainingQtyMilli > 0).length,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      }
    })

    res.json({ products: mapped })
  } catch (err) {
    next(err)
  }
})

catalogRouter.post('/products', requireAuth, requirePermission('products.manage'), async (req, res, next) => {
  try {
    const parsed = productSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid product' })

    const v = parsed.data
    const trimmedExpiry = v.initialExpiryDate?.trim() || null
    if (trimmedExpiry && !isValidDateKey(trimmedExpiry)) {
      return res.status(400).json({ error: 'Invalid initial expiry date format. Use YYYY-MM-DD.' })
    }
    const ip = getClientIp(req)
    const purchasePaisa = toPaisa(v.defaultPurchasePrice)
    const sellingPaisa = toPaisa(v.defaultSellingPrice)
    const discountedPaisa =
      v.discountedPrice !== undefined && v.discountedPrice !== null && v.discountedPrice > 0
        ? toPaisa(v.discountedPrice)
        : null
    const effectiveBatchSellPaisa =
      discountedPaisa !== null && discountedPaisa < sellingPaisa ? discountedPaisa : sellingPaisa
    const reorderMilli = toMilli(v.reorderLevel)
    const initialMilli = v.initialStock ? toMilli(v.initialStock) : 0

    let finalImageUrl = v.imageUrl?.trim() || null
    if (finalImageUrl && !isSafeImageUrl(finalImageUrl)) {
      return res.status(400).json({ error: 'Invalid image URL scheme or path' })
    }
    if (!finalImageUrl) {
      const autoImg = await resolveProductImageByName(v.name, { sku: v.sku, brand: v.brand })
      if (autoImg) finalImageUrl = autoImg.imageUrl
    } else if (/^https?:\/\//i.test(finalImageUrl)) {
      const parsedImg = new URL(finalImageUrl)
      if (isBlockedHost(parsedImg.hostname)) {
        return res.status(400).json({ error: 'External image host is not allowed' })
      }
      const cached = await downloadAndCacheImage(finalImageUrl)
      if (cached) finalImageUrl = cached.localUrl
    }

    const created = await runWriteTx(async (tx) => {
      const p = await tx.product.create({
        data: {
          name: v.name,
          sku: v.sku,
          barcode: v.barcode?.trim() ? v.barcode.trim() : null,
          categoryId: v.categoryId || null,
          brand: v.brand,
          unit: v.unit,
          packageSize: v.packageSize,
          defaultPurchasePricePaisa: purchasePaisa,
          defaultSellingPricePaisa: sellingPaisa,
          discountedPricePaisa: discountedPaisa,
          reorderLevelMilli: reorderMilli,
          description: v.description,
          supplierName: v.supplierName,
          imageUrl: finalImageUrl,
          isActive: v.isActive,
        },
      })

      if (initialMilli > 0) {
        const batch = await tx.inventoryBatch.create({
          data: {
            productId: p.id,
            batchNo: v.initialBatchNo || `OB-${Date.now().toString().slice(-6)}`,
            initialQtyMilli: initialMilli,
            remainingQtyMilli: initialMilli,
            unitCostPaisa: purchasePaisa,
            unitPricePaisa: effectiveBatchSellPaisa,
            expiryDate: trimmedExpiry,
          },
        })
        await tx.stockMovement.create({
          data: {
            productId: p.id,
            batchId: batch.id,
            movementType: 'stock_in',
            deltaQtyMilli: initialMilli,
            previousBatchQtyMilli: 0,
            newBatchQtyMilli: initialMilli,
            referenceType: 'opening_stock',
            referenceId: batch.batchNo,
            note: 'Opening stock on product creation',
            createdById: req.authUser!.id,
          },
        })
      }

      await writeActivity(tx, req.authUser!, 'Product created', 'product', p.id, `${p.name} (${p.sku})`, ip)
      return p
    })

    res.status(201).json({ product: created })
  } catch (err) {
    const msg = String((err as Error).message ?? '')
    if ((err as { code?: string }).code === 'P2002' || /UNIQUE constraint failed/i.test(msg)) {
      return res.status(409).json({ error: /barcode/i.test(msg) ? 'Barcode already exists' : 'SKU already exists' })
    }
    if ((err as { code?: string }).code === 'P2003') {
      return res.status(400).json({ error: 'Selected category not found' })
    }
    next(err)
  }
})

catalogRouter.patch('/products/:id', requireAuth, requirePermission('products.manage'), async (req, res, next) => {
  try {
    const partial = productSchema.partial().safeParse(req.body)
    if (!partial.success) return res.status(400).json({ error: partial.error.issues[0]?.message ?? 'Invalid update' })

    const v = partial.data
    const ip = getClientIp(req)
    let nextImageOverride: string | null | undefined =
      v.imageUrl !== undefined ? v.imageUrl?.trim() || null : undefined
    if (nextImageOverride && !isSafeImageUrl(nextImageOverride)) {
      return res.status(400).json({ error: 'Invalid image URL scheme or path' })
    }
    if (nextImageOverride && /^https?:\/\//i.test(nextImageOverride)) {
      const parsedImg = new URL(nextImageOverride)
      if (isBlockedHost(parsedImg.hostname)) {
        return res.status(400).json({ error: 'External image host is not allowed' })
      }
      const cached = await downloadAndCacheImage(nextImageOverride)
      if (cached) nextImageOverride = cached.localUrl
    }

    const updated = await runWriteTx(async (tx) => {
      const existing = await tx.product.findUnique({ where: { id: String(req.params.id) } })
      if (!existing) throw new Error('Product not found')

      const nextDiscountedPaisa =
        v.discountedPrice === undefined
          ? existing.discountedPricePaisa
          : v.discountedPrice !== null && v.discountedPrice > 0
            ? toPaisa(v.discountedPrice)
            : null

      const p = await tx.product.update({
        where: { id: existing.id },
        data: {
          name: v.name ?? existing.name,
          sku: v.sku ?? existing.sku,
          barcode: v.barcode !== undefined ? (v.barcode?.trim() ? v.barcode.trim() : null) : existing.barcode,
          categoryId: v.categoryId !== undefined ? v.categoryId || null : existing.categoryId,
          brand: v.brand !== undefined ? v.brand : existing.brand,
          unit: v.unit ?? existing.unit,
          packageSize: v.packageSize !== undefined ? v.packageSize : existing.packageSize,
          defaultPurchasePricePaisa:
            v.defaultPurchasePrice !== undefined ? toPaisa(v.defaultPurchasePrice) : existing.defaultPurchasePricePaisa,
          defaultSellingPricePaisa:
            v.defaultSellingPrice !== undefined ? toPaisa(v.defaultSellingPrice) : existing.defaultSellingPricePaisa,
          discountedPricePaisa: nextDiscountedPaisa,
          reorderLevelMilli: v.reorderLevel !== undefined ? toMilli(v.reorderLevel) : existing.reorderLevelMilli,
          description: v.description !== undefined ? v.description : existing.description,
          supplierName: v.supplierName !== undefined ? v.supplierName : existing.supplierName,
          imageUrl: nextImageOverride !== undefined ? nextImageOverride : existing.imageUrl,
          isActive: v.isActive !== undefined ? v.isActive : existing.isActive,
        },
      })

      await writeActivity(tx, req.authUser!, 'Product updated', 'product', p.id, p.name, ip)
      return p
    })

    res.json({ product: updated })
  } catch (err) {
    const msg = String((err as Error).message ?? '')
    if ((err as Error).message === 'Product not found') {
      return res.status(404).json({ error: 'Product not found' })
    }
    if ((err as { code?: string }).code === 'P2002' || /UNIQUE constraint failed/i.test(msg)) {
      return res.status(409).json({ error: /barcode/i.test(msg) ? 'Barcode already exists' : 'SKU already exists' })
    }
    if ((err as { code?: string }).code === 'P2003') {
      return res.status(400).json({ error: 'Selected category not found' })
    }
    next(err)
  }
})

catalogRouter.delete('/products/:id', requireAuth, requirePermission('products.manage'), async (req, res, next) => {
  try {
    const ip = getClientIp(req)
    await runWriteTx(async (tx) => {
      const id = String(req.params.id)
      const [saleRef, purchaseRef, batchRef] = await Promise.all([
        tx.saleItem.count({ where: { productId: id } }),
        tx.purchaseItem.count({ where: { productId: id } }),
        tx.inventoryBatch.count({ where: { productId: id } }),
      ])
      if (saleRef > 0 || purchaseRef > 0 || batchRef > 0) {
        throw new Error('Cannot delete product with existing stock batches, purchases, or sales. Mark it inactive instead.')
      }
      const deleted = await tx.product.delete({ where: { id } })
      await writeActivity(tx, req.authUser!, 'Product deleted', 'product', deleted.id, deleted.name, ip)
    })
    res.json({ ok: true })
  } catch (err) {
    const msg = (err as Error).message
    if ((err as { code?: string }).code === 'P2025') return res.status(404).json({ error: 'Product not found' })
    if (/Cannot delete product/i.test(msg)) return res.status(409).json({ error: msg })
    next(err)
  }
})

catalogRouter.get('/inventory/batches', requireAuth, requirePermission('inventory.adjust'), async (_req, res, next) => {
  try {
    const prisma = await getPrisma()
    const batches = await prisma.inventoryBatch.findMany({
      include: { product: { include: { category: true } } },
      orderBy: [{ receivedAt: 'desc' }],
    })
    res.json({ batches })
  } catch (err) {
    next(err)
  }
})

catalogRouter.get('/inventory/movements', requireAuth, requirePermission('inventory.adjust'), async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const limit = Math.min(500, Math.max(20, Number(req.query.limit) || 200))
    const movements = await prisma.stockMovement.findMany({
      include: {
        product: { select: { id: true, name: true, sku: true, unit: true } },
        batch: { select: { id: true, batchNo: true } },
        createdBy: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    })
    res.json({ movements })
  } catch (err) {
    next(err)
  }
})

catalogRouter.post('/inventory/adjust', requireAuth, requirePermission('inventory.adjust'), async (req, res, next) => {
  try {
    const parsed = adjustSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid stock update' })

    const v = parsed.data
    const trimmedExpiry = v.expiryDate?.trim() || null
    if (trimmedExpiry && !isValidDateKey(trimmedExpiry)) {
      return res.status(400).json({ error: 'Invalid expiry date format. Use YYYY-MM-DD.' })
    }
    const ip = getClientIp(req)
    const qtyMilli = toMilli(v.quantity)

    const result = await runWriteTx(async (tx) => {
      const [product, setting] = await Promise.all([
        tx.product.findUnique({ where: { id: v.productId } }),
        tx.businessSetting.findUnique({ where: { id: 'default' } }),
      ])
      if (!product) throw new Error('Product not found')
      const canNegativeStock =
        Boolean(setting?.allowNegativeStock) &&
        (req.authUser!.role === 'owner' || req.authUser!.role === 'admin')

      if (v.movementType === 'stock_in') {
        if (qtyMilli <= 0) throw new Error('Stock in quantity must be greater than zero')
        const costPaisa = v.unitCost !== undefined ? toPaisa(v.unitCost) : product.defaultPurchasePricePaisa
        const pricePaisa = v.unitPrice !== undefined ? toPaisa(v.unitPrice) : product.defaultSellingPricePaisa
        const batchNo = v.batchNo || `IN-${Date.now().toString().slice(-6)}`

        const batch = await tx.inventoryBatch.create({
          data: {
            productId: product.id,
            batchNo,
            initialQtyMilli: qtyMilli,
            remainingQtyMilli: qtyMilli,
            unitCostPaisa: costPaisa,
            unitPricePaisa: pricePaisa,
            expiryDate: trimmedExpiry,
          },
        })

        if (costPaisa > 0 || pricePaisa > 0) {
          await tx.product.update({
            where: { id: product.id },
            data: {
              ...(costPaisa > 0 ? { defaultPurchasePricePaisa: costPaisa } : {}),
              ...(pricePaisa > 0 ? { defaultSellingPricePaisa: pricePaisa } : {}),
            },
          })
        }

        await tx.stockMovement.create({
          data: {
            productId: product.id,
            batchId: batch.id,
            movementType: 'stock_in',
            deltaQtyMilli: qtyMilli,
            previousBatchQtyMilli: 0,
            newBatchQtyMilli: qtyMilli,
            referenceType: 'batch',
            referenceId: batch.batchNo,
            note: v.note || 'Manual stock in',
            createdById: req.authUser!.id,
          },
        })

        await writeActivity(tx, req.authUser!, 'Stock received', 'inventory', batch.id, `${product.name} +${v.quantity} (${batchNo})`, ip)
        return { batch }
      }

      if (v.movementType === 'adjustment') {
        if (!v.batchId) throw new Error('Select a batch to adjust')
        if (qtyMilli < 0 && !canNegativeStock) {
          throw new Error('Adjusted batch quantity cannot be negative')
        }
        if (!v.note?.trim()) throw new Error('A reason/note is required for stock adjustment')

        const batch = await tx.inventoryBatch.findUnique({ where: { id: v.batchId } })
        if (!batch || batch.productId !== product.id) throw new Error('Batch not found for product')

        const delta = qtyMilli - batch.remainingQtyMilli
        const updatedBatch = await tx.inventoryBatch.update({
          where: { id: batch.id },
          data: { remainingQtyMilli: qtyMilli },
        })

        await tx.stockMovement.create({
          data: {
            productId: product.id,
            batchId: batch.id,
            movementType: 'adjustment',
            deltaQtyMilli: delta,
            previousBatchQtyMilli: batch.remainingQtyMilli,
            newBatchQtyMilli: qtyMilli,
            referenceType: 'batch',
            referenceId: batch.batchNo,
            note: qtyMilli < 0 ? `[Negative Stock Override] ${v.note}` : v.note,
            createdById: req.authUser!.id,
          },
        })

        await writeActivity(
          tx,
          req.authUser!,
          qtyMilli < 0 ? 'Negative stock override' : 'Stock adjusted',
          'inventory',
          batch.id,
          `${product.name} (${batch.batchNo}): ${delta >= 0 ? '+' : ''}${delta / 1000} (${v.note})`,
          ip,
        )
        return { batch: updatedBatch }
      }

      // stock_out
      if (qtyMilli <= 0) throw new Error('Stock out quantity must be greater than zero')
      const candidateBatches = v.batchId
        ? await tx.inventoryBatch.findMany({ where: { id: v.batchId, productId: product.id } })
        : await tx.inventoryBatch.findMany({
            where: { productId: product.id, remainingQtyMilli: { gt: 0 } },
            orderBy: [{ receivedAt: 'asc' }, { expiryDate: 'asc' }, { id: 'asc' }],
          })

      const avail = candidateBatches.reduce((s, b) => s + b.remainingQtyMilli, 0)
      if (avail < qtyMilli && !canNegativeStock) {
        throw new Error(`Insufficient stock for ${product.name} (available: ${avail / 1000})`)
      }

      let rem = qtyMilli
      for (const b of candidateBatches) {
        if (rem <= 0) break
        const take = Math.min(rem, Math.max(0, b.remainingQtyMilli))
        if (take <= 0) continue
        const nextQty = b.remainingQtyMilli - take
        await tx.inventoryBatch.update({
          where: { id: b.id },
          data: { remainingQtyMilli: nextQty },
        })
        await tx.stockMovement.create({
          data: {
            productId: product.id,
            batchId: b.id,
            movementType: 'stock_out',
            deltaQtyMilli: -take,
            previousBatchQtyMilli: b.remainingQtyMilli,
            newBatchQtyMilli: nextQty,
            referenceType: 'batch',
            referenceId: b.batchNo,
            note: v.note || 'Manual stock out',
            createdById: req.authUser!.id,
          },
        })
        rem -= take
      }

      if (rem > 0 && canNegativeStock) {
        let fallbackBatch = await tx.inventoryBatch.findFirst({
          where: { productId: product.id },
          orderBy: { receivedAt: 'desc' },
        })
        if (!fallbackBatch) {
          fallbackBatch = await tx.inventoryBatch.create({
            data: {
              productId: product.id,
              batchNo: `NEG-${Date.now().toString().slice(-5)}`,
              initialQtyMilli: 0,
              remainingQtyMilli: 0,
              unitCostPaisa: product.defaultPurchasePricePaisa,
              unitPricePaisa: product.discountedPricePaisa ?? product.defaultSellingPricePaisa,
            },
          })
        }
        const nextQty = fallbackBatch.remainingQtyMilli - rem
        await tx.inventoryBatch.update({
          where: { id: fallbackBatch.id },
          data: { remainingQtyMilli: nextQty },
        })
        await tx.stockMovement.create({
          data: {
            productId: product.id,
            batchId: fallbackBatch.id,
            movementType: 'stock_out',
            deltaQtyMilli: -rem,
            previousBatchQtyMilli: fallbackBatch.remainingQtyMilli,
            newBatchQtyMilli: nextQty,
            referenceType: 'negative_override',
            referenceId: fallbackBatch.batchNo,
            note: `[Negative Stock Override] ${v.note || 'Owner stock out override'}`,
            createdById: req.authUser!.id,
          },
        })
        await writeActivity(
          tx,
          req.authUser!,
          'Negative stock override',
          'inventory',
          product.id,
          `${product.name} stock out pushed batch ${fallbackBatch.batchNo} to ${nextQty / 1000}`,
          ip,
        )
      }

      await writeActivity(tx, req.authUser!, 'Stock removed', 'inventory', product.id, `${product.name} -${v.quantity} (${v.note || 'stock out'})`, ip)
      return { ok: true }
    })

    res.json(result)
  } catch (err) {
    const msg = (err as Error).message
    if (/Insufficient|cannot|Select|required|not found/i.test(msg)) return res.status(400).json({ error: msg })
    next(err)
  }
})
