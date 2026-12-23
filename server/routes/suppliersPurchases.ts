import { Router } from 'express'
import { z } from 'zod'
import { getClientIp, requireAuth, requirePermission } from '../auth'
import { getPrisma, nextSequence, runWriteTx, writeActivity } from '../db'
import { calcLineCogsPaisa, toMilli, toPaisa } from '../money'

export const suppliersPurchasesRouter = Router()

const paymentMethodEnum = z.enum(['cash', 'bkash', 'card', 'nagad', 'bank'])

const supplierSchema = z.object({
  name: z.string().trim().min(1, 'Supplier name is required'),
  phone: z.string().trim().default(''),
  email: z.string().trim().default(''),
  address: z.string().trim().default(''),
  notes: z.string().trim().default(''),
  isActive: z.boolean().default(true),
})

const purchaseSchema = z.object({
  clientRequestId: z.string().trim().optional(),
  supplierId: z.string().min(1, 'Select a supplier'),
  orderStatus: z.enum(['ordered', 'received']).default('received'),
  paymentMethod: paymentMethodEnum.default('cash'),
  note: z.string().trim().default(''),
  purchasedAt: z.string().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        batchNo: z.string().trim().optional(),
        quantity: z.number().positive('Quantity must be > 0'),
        unitCost: z.number().min(0),
        sellingPrice: z.number().min(0),
        expiryDate: z.string().nullable().optional(),
      }),
    )
    .min(1, 'Add at least one purchase item'),
})

const receivePurchaseSchema = z.object({
  paymentMethod: paymentMethodEnum.default('cash'),
  note: z.string().trim().optional(),
})

const purchaseReturnSchema = z.object({
  clientRequestId: z.string().trim().optional(),
  purchaseId: z.string().min(1),
  refundMethod: paymentMethodEnum.default('cash'),
  reason: z.string().trim().min(1, 'A return reason is required'),
  lines: z
    .array(
      z.object({
        purchaseItemId: z.string().min(1),
        qty: z.number().positive(),
      }),
    )
    .min(1, 'Select at least one item to return'),
})

suppliersPurchasesRouter.get('/suppliers', requireAuth, requirePermission('suppliers.manage'), async (_req, res, next) => {
  try {
    const prisma = await getPrisma()
    const suppliers = await prisma.supplier.findMany({
      include: {
        purchases: {
          where: { status: 'completed' },
          select: { subtotalPaisa: true, returnedPaisa: true, orderStatus: true },
        },
      },
      orderBy: { name: 'asc' },
    })

    const mapped = suppliers.map((s) => {
      const receivedPurchases = s.purchases.filter((p) => p.orderStatus !== 'cancelled')
      const purchaseTotalPaisa = receivedPurchases.reduce((sum, p) => sum + Math.max(0, p.subtotalPaisa - p.returnedPaisa), 0)
      const returnedTotalPaisa = receivedPurchases.reduce((sum, p) => sum + p.returnedPaisa, 0)
      return {
        id: s.id,
        name: s.name,
        phone: s.phone,
        email: s.email,
        address: s.address,
        notes: s.notes,
        isDemo: s.isDemo,
        isActive: s.isActive,
        purchaseCount: receivedPurchases.length,
        purchaseTotalPaisa,
        returnedTotalPaisa,
        createdAt: s.createdAt,
      }
    })
    res.json({ suppliers: mapped })
  } catch (err) {
    next(err)
  }
})

suppliersPurchasesRouter.post('/suppliers', requireAuth, requirePermission('suppliers.manage'), async (req, res, next) => {
  try {
    const parsed = supplierSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid supplier' })

    const v = parsed.data
    const ip = getClientIp(req)
    const supplier = await runWriteTx(async (tx) => {
      const s = await tx.supplier.create({
        data: {
          name: v.name,
          phone: v.phone,
          email: v.email,
          address: v.address,
          notes: v.notes,
          isActive: v.isActive,
        },
      })
      await writeActivity(tx, req.authUser!, 'Supplier created', 'supplier', s.id, s.name, ip)
      return s
    })
    res.status(201).json({ supplier })
  } catch (err) {
    next(err)
  }
})

suppliersPurchasesRouter.patch('/suppliers/:id', requireAuth, requirePermission('suppliers.manage'), async (req, res, next) => {
  try {
    const parsed = supplierSchema.partial().safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update' })

    const v = parsed.data
    const ip = getClientIp(req)
    const supplier = await runWriteTx(async (tx) => {
      const existing = await tx.supplier.findUnique({ where: { id: String(req.params.id) } })
      if (!existing) throw new Error('Supplier not found')
      const s = await tx.supplier.update({
        where: { id: existing.id },
        data: {
          name: v.name ?? existing.name,
          phone: v.phone ?? existing.phone,
          email: v.email ?? existing.email,
          address: v.address ?? existing.address,
          notes: v.notes ?? existing.notes,
          isActive: v.isActive ?? existing.isActive,
        },
      })
      await writeActivity(tx, req.authUser!, 'Supplier updated', 'supplier', s.id, s.name, ip)
      return s
    })
    res.json({ supplier })
  } catch (err) {
    const msg = (err as Error).message
    if (/not found/i.test(msg)) return res.status(404).json({ error: msg })
    next(err)
  }
})

suppliersPurchasesRouter.get('/purchases', requireAuth, requirePermission('purchases.manage'), async (_req, res, next) => {
  try {
    const prisma = await getPrisma()
    const purchases = await prisma.purchase.findMany({
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        createdBy: { select: { id: true, fullName: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, unit: true } },
            batch: { select: { id: true, batchNo: true, remainingQtyMilli: true } },
          },
        },
        purchaseReturns: {
          select: { id: true, returnNo: true, totalAmountPaisa: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { purchasedAt: 'desc' },
      take: 200,
    })
    res.json({ purchases })
  } catch (err) {
    next(err)
  }
})

suppliersPurchasesRouter.post('/purchases', requireAuth, requirePermission('purchases.manage'), async (req, res, next) => {
  try {
    const parsed = purchaseSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid purchase' })

    const v = parsed.data
    const ip = getClientIp(req)

    const result = await runWriteTx(async (tx) => {
      if (v.clientRequestId) {
        const dup = await tx.purchase.findUnique({ where: { clientRequestId: v.clientRequestId } })
        if (dup) return { purchase: dup, idempotent: true }
      }

      const supplier = await tx.supplier.findUnique({ where: { id: v.supplierId } })
      if (!supplier) throw new Error('Supplier not found')

      let subtotalPaisa = 0
      const preparedItems: {
        productId: string
        productName: string
        batchNo: string
        qtyMilli: number
        unitCostPaisa: number
        sellingPricePaisa: number
        expiryDate: string | null
        lineTotalPaisa: number
      }[] = []

      for (const item of v.items) {
        const prod = await tx.product.findUnique({ where: { id: item.productId } })
        if (!prod) throw new Error('Unknown product in purchase')
        const qtyMilli = toMilli(item.quantity)
        const unitCostPaisa = toPaisa(item.unitCost)
        const sellingPricePaisa = toPaisa(item.sellingPrice)
        const lineTotalPaisa = calcLineCogsPaisa(unitCostPaisa, qtyMilli)
        subtotalPaisa += lineTotalPaisa
        preparedItems.push({
          productId: prod.id,
          productName: prod.name,
          batchNo: item.batchNo || `B-${Date.now().toString().slice(-6)}`,
          qtyMilli,
          unitCostPaisa,
          sellingPricePaisa,
          expiryDate: item.expiryDate || null,
          lineTotalPaisa,
        })
      }

      const purchaseNo = await nextSequence(tx, 'purchase', 'PUR')
      const purchasedAt = v.purchasedAt ? new Date(v.purchasedAt) : new Date()
      const isReceived = v.orderStatus === 'received'

      const purchase = await tx.purchase.create({
        data: {
          purchaseNo,
          clientRequestId: v.clientRequestId || null,
          supplierId: supplier.id,
          createdById: req.authUser!.id,
          subtotalPaisa,
          paidPaisa: isReceived ? subtotalPaisa : 0,
          duePaisa: 0,
          status: 'completed',
          orderStatus: v.orderStatus,
          note: v.note,
          purchasedAt,
        },
      })

      for (const line of preparedItems) {
        const pItem = await tx.purchaseItem.create({
          data: {
            purchaseId: purchase.id,
            productId: line.productId,
            batchNo: line.batchNo,
            qtyMilli: line.qtyMilli,
            unitCostPaisa: line.unitCostPaisa,
            sellingPricePaisa: line.sellingPricePaisa,
            expiryDate: line.expiryDate,
            lineTotalPaisa: line.lineTotalPaisa,
          },
        })

        if (isReceived) {
          const batch = await tx.inventoryBatch.create({
            data: {
              productId: line.productId,
              purchaseItemId: pItem.id,
              batchNo: line.batchNo,
              initialQtyMilli: line.qtyMilli,
              remainingQtyMilli: line.qtyMilli,
              unitCostPaisa: line.unitCostPaisa,
              unitPricePaisa: line.sellingPricePaisa,
              expiryDate: line.expiryDate,
              receivedAt: purchasedAt,
            },
          })

          await tx.product.update({
            where: { id: line.productId },
            data: {
              defaultPurchasePricePaisa: line.unitCostPaisa,
              defaultSellingPricePaisa: line.sellingPricePaisa,
            },
          })

          await tx.stockMovement.create({
            data: {
              productId: line.productId,
              batchId: batch.id,
              movementType: 'purchase',
              deltaQtyMilli: line.qtyMilli,
              previousBatchQtyMilli: 0,
              newBatchQtyMilli: line.qtyMilli,
              referenceType: 'purchase',
              referenceId: purchaseNo,
              note: `Purchase received from ${supplier.name}`,
              createdById: req.authUser!.id,
            },
          })
        }
      }

      if (isReceived && subtotalPaisa > 0) {
        const receiptNo = await nextSequence(tx, 'receipt', 'RCP')
        const payment = await tx.payment.create({
          data: {
            receiptNo,
            direction: 'outflow',
            category: 'supplier_payment',
            method: v.paymentMethod,
            amountPaisa: subtotalPaisa,
            supplierId: supplier.id,
            purchaseId: purchase.id,
            note: v.note || `Purchase settlement ${purchaseNo}`,
            createdById: req.authUser!.id,
          },
        })
        await tx.paymentAllocation.create({
          data: {
            paymentId: payment.id,
            targetType: 'purchase',
            purchaseId: purchase.id,
            amountPaisa: subtotalPaisa,
          },
        })
      }

      await writeActivity(
        tx,
        req.authUser!,
        isReceived ? 'Purchase received' : 'Purchase ordered',
        'purchase',
        purchase.id,
        `${purchaseNo} from ${supplier.name} (${preparedItems.length} items, ${v.orderStatus})`,
        ip,
      )
      return { purchase, idempotent: false }
    })

    res.status(result.idempotent ? 200 : 201).json(result)
  } catch (err) {
    const msg = (err as Error).message
    if (/not found|Unknown/i.test(msg)) return res.status(400).json({ error: msg })
    next(err)
  }
})

suppliersPurchasesRouter.post('/purchases/:id/receive', requireAuth, requirePermission('purchases.manage'), async (req, res, next) => {
  try {
    const parsed = receivePurchaseSchema.safeParse(req.body ?? {})
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid receive payload' })

    const v = parsed.data
    const ip = getClientIp(req)
    const updated = await runWriteTx(async (tx) => {
      const purchase = await tx.purchase.findUnique({
        where: { id: String(req.params.id) },
        include: {
          supplier: true,
          items: { include: { batch: true } },
        },
      })
      if (!purchase) throw new Error('Purchase not found')
      if (purchase.orderStatus === 'cancelled' || purchase.status === 'cancelled') {
        throw new Error('Cancelled purchases cannot be received')
      }
      if (purchase.orderStatus === 'received') {
        throw new Error('Purchase stock has already been received')
      }

      const receivedAt = new Date()
      for (const line of purchase.items) {
        if (line.batch) continue
        const batch = await tx.inventoryBatch.create({
          data: {
            productId: line.productId,
            purchaseItemId: line.id,
            batchNo: line.batchNo,
            initialQtyMilli: line.qtyMilli,
            remainingQtyMilli: line.qtyMilli,
            unitCostPaisa: line.unitCostPaisa,
            unitPricePaisa: line.sellingPricePaisa,
            expiryDate: line.expiryDate,
            receivedAt,
          },
        })

        await tx.product.update({
          where: { id: line.productId },
          data: {
            defaultPurchasePricePaisa: line.unitCostPaisa,
            defaultSellingPricePaisa: line.sellingPricePaisa,
          },
        })

        await tx.stockMovement.create({
          data: {
            productId: line.productId,
            batchId: batch.id,
            movementType: 'purchase',
            deltaQtyMilli: line.qtyMilli,
            previousBatchQtyMilli: 0,
            newBatchQtyMilli: line.qtyMilli,
            referenceType: 'purchase',
            referenceId: purchase.purchaseNo,
            note: v.note || `Received PO ${purchase.purchaseNo} from ${purchase.supplier.name}`,
            createdById: req.authUser!.id,
          },
        })
      }

      if (purchase.subtotalPaisa > 0) {
        const receiptNo = await nextSequence(tx, 'receipt', 'RCP')
        const payment = await tx.payment.create({
          data: {
            receiptNo,
            direction: 'outflow',
            category: 'supplier_payment',
            method: v.paymentMethod,
            amountPaisa: purchase.subtotalPaisa,
            supplierId: purchase.supplierId,
            purchaseId: purchase.id,
            note: v.note || `Purchase settlement ${purchase.purchaseNo}`,
            createdById: req.authUser!.id,
          },
        })
        await tx.paymentAllocation.create({
          data: {
            paymentId: payment.id,
            targetType: 'purchase',
            purchaseId: purchase.id,
            amountPaisa: purchase.subtotalPaisa,
          },
        })
      }

      const rec = await tx.purchase.update({
        where: { id: purchase.id },
        data: {
          orderStatus: 'received',
          paidPaisa: purchase.subtotalPaisa,
          duePaisa: 0,
        },
      })

      await writeActivity(tx, req.authUser!, 'Purchase received', 'purchase', purchase.id, `${purchase.purchaseNo} received into inventory`, ip)
      return rec
    })

    res.json({ purchase: updated })
  } catch (err) {
    const msg = (err as Error).message
    if (/not found|already|cannot/i.test(msg)) return res.status(400).json({ error: msg })
    next(err)
  }
})

suppliersPurchasesRouter.post('/purchases/:id/cancel', requireAuth, requirePermission('purchases.manage'), async (req, res, next) => {
  try {
    const ip = getClientIp(req)
    const cancelled = await runWriteTx(async (tx) => {
      const purchase = await tx.purchase.findUnique({ where: { id: String(req.params.id) } })
      if (!purchase) throw new Error('Purchase not found')
      if (purchase.orderStatus !== 'ordered') {
        throw new Error('Only pending ordered purchases can be cancelled (use Purchase Return for received stock)')
      }
      const updated = await tx.purchase.update({
        where: { id: purchase.id },
        data: { orderStatus: 'cancelled', status: 'cancelled' },
      })
      await writeActivity(tx, req.authUser!, 'Purchase cancelled', 'purchase', purchase.id, `${purchase.purchaseNo} cancelled`, ip)
      return updated
    })
    res.json({ purchase: cancelled })
  } catch (err) {
    const msg = (err as Error).message
    if (/not found|Only pending/i.test(msg)) return res.status(400).json({ error: msg })
    next(err)
  }
})

suppliersPurchasesRouter.get('/purchase-returns', requireAuth, requirePermission('purchases.manage'), async (_req, res, next) => {
  try {
    const prisma = await getPrisma()
    const purchaseReturns = await prisma.purchaseReturn.findMany({
      include: {
        purchase: { select: { id: true, purchaseNo: true } },
        supplier: { select: { id: true, name: true, phone: true } },
        processedBy: { select: { id: true, fullName: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, unit: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
    res.json({ purchaseReturns })
  } catch (err) {
    next(err)
  }
})

suppliersPurchasesRouter.post('/purchase-returns', requireAuth, requirePermission('purchases.manage'), async (req, res, next) => {
  try {
    const parsed = purchaseReturnSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid purchase return' })

    const v = parsed.data
    const ip = getClientIp(req)
    const result = await runWriteTx(async (tx) => {
      if (v.clientRequestId) {
        const dup = await tx.purchaseReturn.findUnique({ where: { clientRequestId: v.clientRequestId } })
        if (dup) return { purchaseReturn: dup, idempotent: true }
      }

      const purchase = await tx.purchase.findUnique({
        where: { id: v.purchaseId },
        include: {
          supplier: true,
          items: {
            include: {
              batch: true,
              product: { select: { id: true, name: true, unit: true } },
            },
          },
        },
      })
      if (!purchase) throw new Error('Purchase not found')
      if (purchase.status !== 'completed' || purchase.orderStatus !== 'received') {
        throw new Error('Can only return items from a received purchase')
      }

      const itemsById = new Map(purchase.items.map((it) => [it.id, it]))
      const prepared: {
        purchaseItemId: string
        productId: string
        qtyMilli: number
        lineTotalPaisa: number
      }[] = []

      for (const reqLine of v.lines) {
        const item = itemsById.get(reqLine.purchaseItemId)
        if (!item) throw new Error('Invalid purchase item selected')
        const qtyMilli = toMilli(reqLine.qty)
        const maxUnreturned = item.qtyMilli - item.returnedQtyMilli
        if (qtyMilli <= 0 || qtyMilli > maxUnreturned) {
          throw new Error(`Cannot return more than remaining purchased quantity for ${item.product.name}`)
        }
        if (!item.batch || item.batch.remainingQtyMilli < qtyMilli) {
          const avail = item.batch ? item.batch.remainingQtyMilli / 1000 : 0
          throw new Error(`Insufficient unsold batch stock for ${item.product.name} (available in batch: ${avail} ${item.product.unit})`)
        }

        const nextBatchQty = item.batch.remainingQtyMilli - qtyMilli
        await tx.inventoryBatch.update({
          where: { id: item.batch.id },
          data: { remainingQtyMilli: nextBatchQty },
        })

        await tx.stockMovement.create({
          data: {
            productId: item.productId,
            batchId: item.batch.id,
            movementType: 'purchase_return',
            deltaQtyMilli: -qtyMilli,
            previousBatchQtyMilli: item.batch.remainingQtyMilli,
            newBatchQtyMilli: nextBatchQty,
            referenceType: 'purchase_return',
            referenceId: purchase.purchaseNo,
            note: `Purchase return on ${purchase.purchaseNo}: ${v.reason}`,
            createdById: req.authUser!.id,
          },
        })

        await tx.purchaseItem.update({
          where: { id: item.id },
          data: { returnedQtyMilli: item.returnedQtyMilli + qtyMilli },
        })

        prepared.push({
          purchaseItemId: item.id,
          productId: item.productId,
          qtyMilli,
          lineTotalPaisa: calcLineCogsPaisa(item.unitCostPaisa, qtyMilli),
        })
      }

      const totalAmountPaisa = prepared.reduce((s, r) => s + r.lineTotalPaisa, 0)
      const returnNo = await nextSequence(tx, 'purchase_return', 'PRET')

      await tx.purchase.update({
        where: { id: purchase.id },
        data: {
          returnedPaisa: purchase.returnedPaisa + totalAmountPaisa,
        },
      })

      const pr = await tx.purchaseReturn.create({
        data: {
          returnNo,
          clientRequestId: v.clientRequestId || null,
          purchaseId: purchase.id,
          supplierId: purchase.supplierId,
          totalAmountPaisa,
          creditAppliedPaisa: 0,
          refundedPaisa: totalAmountPaisa,
          refundMethod: v.refundMethod,
          reason: v.reason,
          processedById: req.authUser!.id,
        },
      })

      for (const line of prepared) {
        await tx.purchaseReturnItem.create({
          data: {
            purchaseReturnId: pr.id,
            purchaseItemId: line.purchaseItemId,
            productId: line.productId,
            qtyMilli: line.qtyMilli,
            lineTotalPaisa: line.lineTotalPaisa,
          },
        })
      }

      if (totalAmountPaisa > 0) {
        const receiptNo = await nextSequence(tx, 'receipt', 'RCP')
        await tx.payment.create({
          data: {
            receiptNo,
            direction: 'inflow',
            category: 'purchase_return_refund',
            method: v.refundMethod,
            amountPaisa: totalAmountPaisa,
            supplierId: purchase.supplierId,
            purchaseId: purchase.id,
            purchaseReturnId: pr.id,
            note: `Supplier refund for ${returnNo} (${purchase.purchaseNo})`,
            createdById: req.authUser!.id,
          },
        })
      }

      await writeActivity(
        tx,
        req.authUser!,
        'Purchase return processed',
        'purchase_return',
        pr.id,
        `${returnNo} on ${purchase.purchaseNo}: ৳${(totalAmountPaisa / 100).toFixed(2)}`,
        ip,
      )
      return { purchaseReturn: pr, idempotent: false }
    })

    res.status(result.idempotent ? 200 : 201).json(result)
  } catch (err) {
    const msg = (err as Error).message
    if (/Cannot return|Insufficient|Invalid purchase|not found|Can only return/i.test(msg)) return res.status(400).json({ error: msg })
    next(err)
  }
})
