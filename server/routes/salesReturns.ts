import { Router } from 'express'
import { z } from 'zod'
import { getClientIp, requireAuth, requirePermission, verifySupervisorCredentials } from '../auth'
import { getPrisma, nextSequence, runWriteTx, writeActivity } from '../db'
import {
  addDaysKey,
  calcLineCogsPaisa,
  calcLineTotalPaisa,
  calcPercentDiscountPaisa,
  dayKeyUTCOrLocal,
  roundHalfUpBigInt,
  toMilli,
  toPaisa,
} from '../money'

export const salesReturnsRouter = Router()

function isValidDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false
  const [y, m, d] = key.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

const paymentMethodEnum = z.enum(['cash', 'bkash', 'card', 'nagad', 'bank'])

const overrideCredsSchema = z
  .object({
    username: z.string().trim().min(1),
    password: z.string().min(1),
  })
  .optional()

const saleInputSchema = z.object({
  clientRequestId: z.string().trim().optional(),
  replaceSaleId: z.string().optional(),
  saleType: z.enum(['pos', 'baki']).optional().default('pos'),
  customerId: z.string().trim().optional().nullable(),
  dueDate: z.string().trim().optional().nullable(),
  customerName: z.string().trim().max(100).optional().default(''),
  customerPhone: z.string().trim().max(30).optional().default(''),
  discountType: z.enum(['percent', 'fixed']).default('fixed'),
  discountValue: z.number().min(0).default(0),
  cash: z.number().min(0).default(0),
  bkash: z.number().min(0).default(0),
  card: z.number().min(0).default(0),
  nagad: z.number().min(0).default(0),
  bank: z.number().min(0).default(0),
  cashTendered: z.number().min(0).optional(),
  note: z.string().trim().default(''),
  overrideCredentials: overrideCredsSchema,
  lines: z
    .array(
      z.object({
        productId: z.string().min(1),
        qty: z.number().positive('Quantity must be greater than zero'),
        unitPrice: z.number().min(0).optional(),
      }),
    )
    .min(1, 'Add at least one product to the cart'),
})

const cancelSaleSchema = z.object({
  reason: z.string().trim().min(1, 'A cancellation reason is required'),
  overrideCredentials: overrideCredsSchema,
})

const returnInputSchema = z.object({
  clientRequestId: z.string().trim().optional(),
  saleId: z.string().min(1),
  refundMethod: paymentMethodEnum.default('cash'),
  reason: z.string().trim().min(1, 'A return reason is required'),
  overrideCredentials: overrideCredsSchema,
  lines: z
    .array(
      z.object({
        saleItemId: z.string().min(1),
        qty: z.number().positive(),
      }),
    )
    .min(1, 'Select at least one item to return'),
})

function hasSupervisorPower(user: Express.Request['authUser'] | undefined, permCode: string): boolean {
  if (!user) return false
  return user.role === 'owner' || user.role === 'admin' || user.role === 'manager' || user.permissions.includes(permCode)
}

function canViewAllSales(user: Express.Request['authUser'] | undefined): boolean {
  if (!user) return false
  return user.role === 'owner' || user.role === 'admin' || user.role === 'manager' || user.permissions.includes('sale.view_all')
}

function parseEnabledMethods(jsonStr?: string | null): Set<string> {
  try {
    const arr = jsonStr ? (JSON.parse(jsonStr) as unknown) : null
    if (Array.isArray(arr) && arr.length > 0) {
      return new Set(arr.map((x) => String(x)))
    }
  } catch {
    // fallback
  }
  return new Set(['cash', 'card', 'bkash', 'nagad', 'bank'])
}

salesReturnsRouter.get('/sales', requireAuth, async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const user = req.authUser!
    const hideCost = !user.permissions.includes('reports.profit') && user.role !== 'owner' && user.role !== 'admin'
    const viewAll = canViewAllSales(user)
    const limit = Math.min(300, Math.max(20, Number(req.query.limit) || 150))

    const fromKey = String(req.query.from ?? '').trim().slice(0, 10)
    const toKey = String(req.query.to ?? '').trim().slice(0, 10)
    const statusFilter = String(req.query.status ?? '').trim()
    const cashierIdFilter = String(req.query.cashierId ?? '').trim()
    const methodFilter = String(req.query.method ?? '').trim()
    const searchQ = String(req.query.q ?? '').trim()

    const dueOnly = req.query.dueOnly === 'true'
    const saleTypeFilter = String(req.query.saleType ?? '').trim()

    const andConditions: Record<string, unknown>[] = []
    if (!viewAll) {
      andConditions.push({ cashierId: user.id })
    } else if (cashierIdFilter) {
      andConditions.push({ cashierId: cashierIdFilter })
    }
    if (fromKey && !isValidDateKey(fromKey)) {
      return res.status(400).json({ error: 'Invalid from date filter. Use YYYY-MM-DD.' })
    }
    if (toKey && !isValidDateKey(toKey)) {
      return res.status(400).json({ error: 'Invalid to date filter. Use YYYY-MM-DD.' })
    }
    if (fromKey && toKey && fromKey > toKey) {
      return res.status(400).json({ error: 'Invalid date range filter. Use YYYY-MM-DD.' })
    }
    if (fromKey || toKey) {
      const range: Record<string, Date> = {}
      if (fromKey) range.gte = new Date(`${fromKey}T00:00:00.000`)
      if (toKey) range.lte = new Date(`${toKey}T23:59:59.999`)
      andConditions.push({ createdAt: range })
    }
    if (statusFilter === 'completed' || statusFilter === 'cancelled') {
      andConditions.push({ status: statusFilter })
    } else if (statusFilter === 'due') {
      andConditions.push({ status: 'completed', duePaisa: { gt: 0 } })
    }
    if (dueOnly) {
      andConditions.push({ status: 'completed', duePaisa: { gt: 0 } })
    }
    if (saleTypeFilter === 'pos' || saleTypeFilter === 'baki') {
      andConditions.push({ saleType: saleTypeFilter })
    }
    if (methodFilter === 'cash') andConditions.push({ paidCashPaisa: { gt: 0 } })
    if (methodFilter === 'bkash') andConditions.push({ paidBkashPaisa: { gt: 0 } })
    if (methodFilter === 'card') andConditions.push({ paidCardPaisa: { gt: 0 } })
    if (methodFilter === 'nagad') andConditions.push({ paidNagadPaisa: { gt: 0 } })
    if (methodFilter === 'bank') andConditions.push({ paidBankPaisa: { gt: 0 } })

    if (searchQ) {
      andConditions.push({
        OR: [
          { invoiceNumber: { contains: searchQ } },
          { customerName: { contains: searchQ } },
          { customerPhone: { contains: searchQ } },
          { customer: { name: { contains: searchQ } } },
          { customer: { phone: { contains: searchQ } } },
        ],
      })
    }

    const sales = await prisma.sale.findMany({
      where: andConditions.length > 0 ? { AND: andConditions } : undefined,
      include: {
        cashier: { select: { id: true, fullName: true, username: true } },
        authorizedBy: { select: { id: true, fullName: true } },
        customer: { select: { id: true, name: true, phone: true, address: true, creditLimitPaisa: true } },
        items: {
          include: {
            product: { select: { id: true, sku: true, barcode: true, brand: true, isDemo: true } },
          },
        },
        returns: {
          include: { items: true },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    })

    const mapped = sales.map((s) => ({
      ...s,
      customer:
        s.customer ??
        (s.customerName
          ? { id: 'walkin', name: s.customerName, phone: s.customerPhone }
          : null),
      items: s.items.map((it) => ({
        ...it,
        cogsPaisa: hideCost ? null : it.cogsPaisa,
      })),
    }))
    res.json({ sales: mapped, scopedToCashier: !viewAll })
  } catch (err) {
    next(err)
  }
})

salesReturnsRouter.get('/sales/:id', requireAuth, async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const user = req.authUser!
    const hideCost = !user.permissions.includes('reports.profit') && user.role !== 'owner' && user.role !== 'admin'
    const sale = await prisma.sale.findUnique({
      where: { id: String(req.params.id) },
      include: {
        cashier: { select: { id: true, fullName: true, username: true } },
        authorizedBy: { select: { id: true, fullName: true } },
        customer: { select: { id: true, name: true, phone: true, address: true, creditLimitPaisa: true } },
        items: {
          include: {
            product: { select: { id: true, sku: true, barcode: true, brand: true, isDemo: true } },
            batchAllocations: true,
          },
        },
        payments: true,
        returns: { include: { items: true } },
      },
    })
    if (!sale) return res.status(404).json({ error: 'Sale not found' })
    if (!canViewAllSales(user) && sale.cashierId !== user.id) {
      return res.status(403).json({ error: 'Permission denied: you can only view your own sales invoices' })
    }

    res.json({
      sale: {
        ...sale,
        customer:
          sale.customer ??
          (sale.customerName
            ? { id: 'walkin', name: sale.customerName, phone: sale.customerPhone }
            : null),
        items: sale.items.map((it) => ({
          ...it,
          cogsPaisa: hideCost ? null : it.cogsPaisa,
        })),
      },
    })
  } catch (err) {
    next(err)
  }
})

salesReturnsRouter.post('/sales', requireAuth, requirePermission('pos.sell'), async (req, res, next) => {
  try {
    const parsed = saleInputSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid sale' })

    const v = parsed.data
    const isBakiSale = v.saleType === 'baki'
    if (isBakiSale && req.authUser!.role !== 'owner' && !req.authUser!.permissions.includes('baki.collect')) {
      return res.status(403).json({ error: 'Permission denied: Baki Khata credit sales require supervisor authorization' })
    }

    const ip = getClientIp(req)
    const cashPaisa = toPaisa(v.cash)
    const bkashPaisa = toPaisa(v.bkash)
    const cardPaisa = toPaisa(v.card)
    const nagadPaisa = toPaisa(v.nagad)
    const bankPaisa = toPaisa(v.bank)
    const today = dayKeyUTCOrLocal()

    let verifiedSupervisor: Awaited<ReturnType<typeof verifySupervisorCredentials>> = null
    if (v.overrideCredentials) {
      verifiedSupervisor = await verifySupervisorCredentials(
        v.overrideCredentials.username,
        v.overrideCredentials.password,
      )
      if (!verifiedSupervisor) {
        return res.status(403).json({ error: 'Invalid supervisor override credentials' })
      }
    }

    const result = await runWriteTx(async (tx) => {
      if (v.clientRequestId) {
        const dup = await tx.sale.findUnique({
          where: { clientRequestId: v.clientRequestId },
          include: {
            cashier: { select: { id: true, fullName: true } },
            items: { include: { product: { select: { id: true, sku: true, barcode: true, brand: true, isDemo: true } } } },
          },
        })
        if (dup) return { sale: dup, idempotent: true }
      }

      const setting = await tx.businessSetting.findUnique({ where: { id: 'default' } })
      const cashierMaxDiscountBps = setting?.cashierMaxDiscountBps ?? 1000
      const taxRateBps = setting?.taxRateBps ?? 0
      const invoicePrefix = (setting?.invoicePrefix || 'INV').trim().toUpperCase()
      const enabledMethods = parseEnabledMethods(setting?.enabledPaymentMethodsJson)
      const allowNegativeStock =
        Boolean(setting?.allowNegativeStock) && (req.authUser!.role === 'owner' || req.authUser!.role === 'admin')

      for (const [mKey, amt] of [
        ['cash', cashPaisa],
        ['bkash', bkashPaisa],
        ['card', cardPaisa],
        ['nagad', nagadPaisa],
        ['bank', bankPaisa],
      ] as const) {
        if (amt > 0 && !enabledMethods.has(mKey)) {
          throw new Error(`Payment method "${mKey}" is disabled in Payment Settings`)
        }
      }

      let resolvedCustomer: {
        id: string
        name: string
        phone: string
        creditLimitPaisa: number
        creditDays: number | null
        currentDuePaisa: number
      } | null = null

      if (v.customerId && v.customerId !== 'walkin') {
        const cust = await tx.customer.findUnique({
          where: { id: v.customerId },
          include: {
            openings: { where: { remainingAmountPaisa: { gt: 0 } } },
            sales: { where: { status: 'completed', duePaisa: { gt: 0 } } },
          },
        })
        if (!cust || !cust.isActive) throw new Error('Selected customer account was not found or is inactive')
        const currentDuePaisa =
          cust.openings.reduce((s, o) => s + o.remainingAmountPaisa, 0) +
          cust.sales.reduce((s, x) => s + x.duePaisa, 0)
        resolvedCustomer = {
          id: cust.id,
          name: cust.name,
          phone: cust.phone,
          creditLimitPaisa: cust.creditLimitPaisa,
          creditDays: cust.creditDays ?? null,
          currentDuePaisa,
        }
      } else if (isBakiSale) {
        throw new Error('Select a registered customer for a Baki Khata credit sale')
      }

      let targetInvoiceNumber: string | null = null
      let replaceTargetId: string | null = null
      let oldSaleDueRemovedPaisa = 0

      if (v.replaceSaleId) {
        if (!hasSupervisorPower(req.authUser, 'sale.edit') && !verifiedSupervisor) {
          throw new Error('OVERRIDE_REQUIRED:Editing an existing sale requires supervisor authorization')
        }
        const oldSale = await tx.sale.findUnique({
          where: { id: v.replaceSaleId },
          include: {
            items: { include: { batchAllocations: true } },
            returns: true,
            allocations: true,
          },
        })
        if (!oldSale) throw new Error('Sale to edit not found')
        if (oldSale.status !== 'completed') throw new Error('Only completed sales can be edited')
        if (oldSale.returnedPaisa > 0 || oldSale.returns.length > 0) {
          throw new Error('Sales with returns cannot be edited')
        }
        if (oldSale.allocations.length > 0) {
          throw new Error('Sales with collected Baki payments allocated cannot be edited')
        }

        if (oldSale.duePaisa > 0 && oldSale.customerId) {
          oldSaleDueRemovedPaisa = oldSale.duePaisa
          const oldCustOpenings = await tx.customerOpening.findMany({
            where: { customerId: oldSale.customerId, remainingAmountPaisa: { gt: 0 } },
          })
          const oldCustSales = await tx.sale.findMany({
            where: { customerId: oldSale.customerId, status: 'completed', duePaisa: { gt: 0 } },
          })
          const prevBal =
            oldCustOpenings.reduce((s, o) => s + o.remainingAmountPaisa, 0) +
            oldCustSales.reduce((s, x) => s + x.duePaisa, 0)
          await tx.customerLedgerEntry.create({
            data: {
              customerId: oldSale.customerId,
              entryType: 'sale_cancel',
              referenceType: 'sale_edit',
              referenceId: oldSale.invoiceNumber,
              debitPaisa: 0,
              creditPaisa: oldSale.duePaisa,
              balanceAfterPaisa: Math.max(0, prevBal - oldSale.duePaisa),
              note: `Reversed due while editing ${oldSale.invoiceNumber}`,
              createdById: req.authUser!.id,
            },
          })
          if (resolvedCustomer && resolvedCustomer.id === oldSale.customerId) {
            resolvedCustomer.currentDuePaisa = Math.max(0, resolvedCustomer.currentDuePaisa - oldSale.duePaisa)
          }
        }

        for (const item of oldSale.items) {
          for (const alloc of item.batchAllocations) {
            const unreturned = alloc.qtyMilli - alloc.returnedQtyMilli
            if (unreturned <= 0) continue
            const batch = await tx.inventoryBatch.findUnique({ where: { id: alloc.batchId } })
            if (batch) {
              const nextQty = batch.remainingQtyMilli + unreturned
              await tx.inventoryBatch.update({ where: { id: batch.id }, data: { remainingQtyMilli: nextQty } })
              await tx.stockMovement.create({
                data: {
                  productId: item.productId,
                  batchId: batch.id,
                  movementType: 'edit',
                  deltaQtyMilli: unreturned,
                  previousBatchQtyMilli: batch.remainingQtyMilli,
                  newBatchQtyMilli: nextQty,
                  referenceType: 'sale',
                  referenceId: oldSale.invoiceNumber,
                  note: `Restored while editing ${oldSale.invoiceNumber}`,
                  createdById: req.authUser!.id,
                },
              })
            }
          }
        }

        await tx.payment.deleteMany({ where: { saleId: oldSale.id, category: 'sale_payment' } })
        await tx.saleItem.deleteMany({ where: { saleId: oldSale.id } })
        targetInvoiceNumber = oldSale.invoiceNumber
        replaceTargetId = oldSale.id
      }
      void oldSaleDueRemovedPaisa

      const invoiceNumber = targetInvoiceNumber ?? (await nextSequence(tx, 'invoice', invoicePrefix))

      const preparedItems: {
        productId: string
        productName: string
        unit: string
        qtyMilli: number
        unitPricePaisa: number
        lineTotalPaisa: number
        cogsPaisa: number
        batchAllocs: { batchId: string; qtyMilli: number; unitCostPaisa: number; unitPricePaisa: number }[]
      }[] = []

      for (const line of v.lines) {
        const prod = await tx.product.findUnique({ where: { id: line.productId } })
        if (!prod || !prod.isActive) throw new Error('Product unavailable')
        const qtyMilli = toMilli(line.qty)
        if (qtyMilli <= 0) throw new Error(`Quantity for ${prod.name} must be > 0`)

        const overridePricePaisa = line.unitPrice !== undefined ? toPaisa(line.unitPrice) : null
        const batches = await tx.inventoryBatch.findMany({
          where: {
            productId: prod.id,
            remainingQtyMilli: { gt: 0 },
            OR: [{ expiryDate: null }, { expiryDate: { gte: today } }],
          },
          orderBy: [{ receivedAt: 'asc' }, { expiryDate: 'asc' }, { id: 'asc' }],
        })

        const totalAvail = batches.reduce((s, b) => s + b.remainingQtyMilli, 0)
        if (totalAvail < qtyMilli && !allowNegativeStock) {
          throw new Error(
            `Insufficient sellable stock for ${prod.name} (need ${qtyMilli / 1000}, available ${totalAvail / 1000} ${prod.unit})`,
          )
        }

        let rem = qtyMilli
        let lineTotalPaisa = 0
        let cogsPaisa = 0
        const batchAllocs: { batchId: string; qtyMilli: number; unitCostPaisa: number; unitPricePaisa: number }[] = []

        for (const b of batches) {
          if (rem <= 0) break
          const take = Math.min(rem, b.remainingQtyMilli)
          if (take <= 0) continue
          const discountedProductPrice =
            prod.discountedPricePaisa !== null &&
            prod.discountedPricePaisa > 0 &&
            prod.discountedPricePaisa < b.unitPricePaisa
              ? prod.discountedPricePaisa
              : b.unitPricePaisa
          const unitPricePaisa = overridePricePaisa ?? discountedProductPrice
          const partTotal = calcLineTotalPaisa(unitPricePaisa, take)
          const partCogs = calcLineCogsPaisa(b.unitCostPaisa, take)

          const nextBatchQty = b.remainingQtyMilli - take
          await tx.inventoryBatch.update({
            where: { id: b.id },
            data: { remainingQtyMilli: nextBatchQty },
          })
          await tx.stockMovement.create({
            data: {
              productId: prod.id,
              batchId: b.id,
              movementType: 'sale',
              deltaQtyMilli: -take,
              previousBatchQtyMilli: b.remainingQtyMilli,
              newBatchQtyMilli: nextBatchQty,
              referenceType: 'sale',
              referenceId: invoiceNumber,
              note: `Sold in ${invoiceNumber}`,
              createdById: req.authUser!.id,
            },
          })

          batchAllocs.push({
            batchId: b.id,
            qtyMilli: take,
            unitCostPaisa: b.unitCostPaisa,
            unitPricePaisa,
          })
          lineTotalPaisa += partTotal
          cogsPaisa += partCogs
          rem -= take
        }

        if (rem > 0 && allowNegativeStock) {
          let negBatch = await tx.inventoryBatch.findFirst({
            where: { productId: prod.id },
            orderBy: { receivedAt: 'desc' },
          })
          const defaultPrice =
            prod.discountedPricePaisa !== null && prod.discountedPricePaisa > 0 && prod.discountedPricePaisa < prod.defaultSellingPricePaisa
              ? prod.discountedPricePaisa
              : prod.defaultSellingPricePaisa
          if (!negBatch) {
            negBatch = await tx.inventoryBatch.create({
              data: {
                productId: prod.id,
                batchNo: `NEG-${Date.now().toString().slice(-5)}`,
                initialQtyMilli: 0,
                remainingQtyMilli: 0,
                unitCostPaisa: prod.defaultPurchasePricePaisa,
                unitPricePaisa: defaultPrice,
              },
            })
          }
          const unitPricePaisa = overridePricePaisa ?? defaultPrice
          const partTotal = calcLineTotalPaisa(unitPricePaisa, rem)
          const partCogs = calcLineCogsPaisa(negBatch.unitCostPaisa, rem)
          const nextQty = negBatch.remainingQtyMilli - rem

          await tx.inventoryBatch.update({
            where: { id: negBatch.id },
            data: { remainingQtyMilli: nextQty },
          })
          await tx.stockMovement.create({
            data: {
              productId: prod.id,
              batchId: negBatch.id,
              movementType: 'sale',
              deltaQtyMilli: -rem,
              previousBatchQtyMilli: negBatch.remainingQtyMilli,
              newBatchQtyMilli: nextQty,
              referenceType: 'negative_override',
              referenceId: invoiceNumber,
              note: `[Negative Stock Override] Sold in ${invoiceNumber}`,
              createdById: req.authUser!.id,
            },
          })
          await writeActivity(
            tx,
            req.authUser!,
            'Negative stock override',
            'inventory',
            prod.id,
            `${prod.name} oversold by ${rem / 1000} ${prod.unit} on ${invoiceNumber}`,
            ip,
          )
          batchAllocs.push({
            batchId: negBatch.id,
            qtyMilli: rem,
            unitCostPaisa: negBatch.unitCostPaisa,
            unitPricePaisa,
          })
          lineTotalPaisa += partTotal
          cogsPaisa += partCogs
          rem = 0
        }

        const effectiveUnitPrice = Number(roundHalfUpBigInt(BigInt(lineTotalPaisa) * 1000n, BigInt(qtyMilli)))
        preparedItems.push({
          productId: prod.id,
          productName: prod.name,
          unit: prod.unit,
          qtyMilli,
          unitPricePaisa: effectiveUnitPrice,
          lineTotalPaisa,
          cogsPaisa,
          batchAllocs,
        })
      }

      const subtotalPaisa = preparedItems.reduce((s, x) => s + x.lineTotalPaisa, 0)
      const discountRaw = v.discountType === 'percent' ? Math.round(v.discountValue * 100) : toPaisa(v.discountValue)
      const discountPaisa =
        v.discountType === 'percent' ? calcPercentDiscountPaisa(subtotalPaisa, discountRaw) : discountRaw

      if (discountPaisa < 0 || discountPaisa > subtotalPaisa) {
        throw new Error('Discount cannot exceed subtotal')
      }

      const effectiveDiscountBps =
        subtotalPaisa > 0 ? Number(roundHalfUpBigInt(BigInt(discountPaisa) * 10000n, BigInt(subtotalPaisa))) : 0
      if (
        req.authUser!.role === 'cashier' &&
        effectiveDiscountBps > cashierMaxDiscountBps &&
        !verifiedSupervisor
      ) {
        throw new Error(
          `OVERRIDE_REQUIRED:Discount above ${(cashierMaxDiscountBps / 100).toFixed(1)}% requires owner/manager authorization`,
        )
      }

      const taxablePaisa = Math.max(0, subtotalPaisa - discountPaisa)
      const taxPaisa = taxRateBps > 0 ? Number(roundHalfUpBigInt(BigInt(taxablePaisa) * BigInt(taxRateBps), 10000n)) : 0
      const totalPaisa = taxablePaisa + taxPaisa
      const paidTotalPaisa = cashPaisa + bkashPaisa + cardPaisa + nagadPaisa + bankPaisa

      if (!isBakiSale && paidTotalPaisa < totalPaisa) {
        throw new Error('Regular POS sales require full payment. Switch to Baki Khata for customer credit.')
      }
      if (paidTotalPaisa > totalPaisa) {
        throw new Error('Allocated payments exceed bill total. Use Cash Tendered for customer change.')
      }

      const duePaisa = isBakiSale ? Math.max(0, totalPaisa - paidTotalPaisa) : 0
      let approvedOverrideId: string | null = null
      let approvedOverrideReviewerId: string | null = null

      if (isBakiSale && duePaisa > 0 && resolvedCustomer) {
        const canBypassCreditLimit =
          req.authUser!.role === 'owner' ||
          req.authUser!.role === 'admin' ||
          req.authUser!.permissions.includes('credit.overrides.approve')
        if (
          resolvedCustomer.creditLimitPaisa > 0 &&
          resolvedCustomer.currentDuePaisa + duePaisa > resolvedCustomer.creditLimitPaisa &&
          !verifiedSupervisor &&
          !canBypassCreditLimit
        ) {
          const preApproved = await tx.creditOverrideRequest.findFirst({
            where: {
              customerId: resolvedCustomer.id,
              status: 'approved',
              requestedDuePaisa: { gte: duePaisa },
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
            orderBy: { reviewedAt: 'desc' },
          })
          if (preApproved) {
            approvedOverrideId = preApproved.id
            approvedOverrideReviewerId = preApproved.reviewedById
          } else {
            const ctxPayload = {
              customerId: resolvedCustomer.id,
              customerName: resolvedCustomer.name,
              saleAmountPaisa: totalPaisa,
              paidAmountPaisa: paidTotalPaisa,
              requestedDuePaisa: duePaisa,
              currentDuePaisa: resolvedCustomer.currentDuePaisa,
              creditLimitPaisa: resolvedCustomer.creditLimitPaisa,
              projectedDuePaisa: resolvedCustomer.currentDuePaisa + duePaisa,
              excessAmountPaisa: resolvedCustomer.currentDuePaisa + duePaisa - resolvedCustomer.creditLimitPaisa,
            }
            throw new Error(
              `CREDIT_OVERRIDE_REQUIRED:${JSON.stringify(ctxPayload)}::Customer Baki limit (৳${(resolvedCustomer.creditLimitPaisa / 100).toFixed(2)}) would be exceeded; Admin or supervisor authorization required`,
            )
          }
        }
      }

      const customDueDate = v.dueDate?.trim() || ''
      if (isBakiSale && duePaisa > 0 && customDueDate && !isValidDateKey(customDueDate)) {
        throw new Error('Invalid due date format. Use YYYY-MM-DD.')
      }
      const dueDate =
        isBakiSale && duePaisa > 0
          ? customDueDate || addDaysKey(today, resolvedCustomer?.creditDays ?? setting?.defaultCreditDays ?? 15)
          : null

      const rawCashTenderedPaisa = v.cashTendered !== undefined ? toPaisa(v.cashTendered) : cashPaisa
      if (cashPaisa > 0 && v.cashTendered !== undefined && rawCashTenderedPaisa < cashPaisa) {
        throw new Error('Cash tendered cannot be less than cash payment amount')
      }
      const cashTenderedPaisa = cashPaisa > 0 ? Math.max(cashPaisa, rawCashTenderedPaisa) : 0
      const changePaisa = Math.max(0, cashTenderedPaisa - cashPaisa)

      const saleData = {
        invoiceNumber,
        clientRequestId: v.clientRequestId || null,
        customerId: resolvedCustomer?.id ?? null,
        customerName: resolvedCustomer ? resolvedCustomer.name : v.customerName?.trim() || '',
        customerPhone: resolvedCustomer ? resolvedCustomer.phone : v.customerPhone?.trim() || '',
        cashierId: req.authUser!.id,
        authorizedById: verifiedSupervisor?.id ?? approvedOverrideReviewerId ?? null,
        subtotalPaisa,
        discountType: v.discountType,
        discountRaw,
        discountPaisa,
        taxRateBps,
        taxPaisa,
        totalPaisa,
        paidCashPaisa: cashPaisa,
        paidBkashPaisa: bkashPaisa,
        paidCardPaisa: cardPaisa,
        paidNagadPaisa: nagadPaisa,
        paidBankPaisa: bankPaisa,
        cashTenderedPaisa,
        changePaisa,
        duePaisa,
        dueDate,
        saleType: isBakiSale ? 'baki' : 'pos',
        status: 'completed',
        note: v.note,
        ...(replaceTargetId ? { editedAt: new Date() } : {}),
      }

      const sale = replaceTargetId
        ? await tx.sale.update({ where: { id: replaceTargetId }, data: saleData })
        : await tx.sale.create({ data: saleData })

      for (const item of preparedItems) {
        const sItem = await tx.saleItem.create({
          data: {
            saleId: sale.id,
            productId: item.productId,
            productName: item.productName,
            unit: item.unit,
            qtyMilli: item.qtyMilli,
            unitPricePaisa: item.unitPricePaisa,
            lineTotalPaisa: item.lineTotalPaisa,
            cogsPaisa: item.cogsPaisa,
          },
        })
        for (const ba of item.batchAllocs) {
          await tx.saleBatchAllocation.create({
            data: {
              saleItemId: sItem.id,
              batchId: ba.batchId,
              qtyMilli: ba.qtyMilli,
              unitCostPaisa: ba.unitCostPaisa,
              unitPricePaisa: ba.unitPricePaisa,
            },
          })
        }
      }

      const methodEntries: { method: 'cash' | 'bkash' | 'card' | 'nagad' | 'bank'; amountPaisa: number }[] = (
        [
          { method: 'cash' as const, amountPaisa: cashPaisa },
          { method: 'bkash' as const, amountPaisa: bkashPaisa },
          { method: 'card' as const, amountPaisa: cardPaisa },
          { method: 'nagad' as const, amountPaisa: nagadPaisa },
          { method: 'bank' as const, amountPaisa: bankPaisa },
        ]
      ).filter((m) => m.amountPaisa > 0)

      for (const m of methodEntries) {
        const receiptNo = await nextSequence(tx, 'receipt', 'RCP')
        await tx.payment.create({
          data: {
            receiptNo,
            direction: 'inflow',
            category: 'sale_payment',
            method: m.method,
            amountPaisa: m.amountPaisa,
            customerId: resolvedCustomer?.id ?? null,
            saleId: sale.id,
            note: `Payment on ${invoiceNumber}`,
            createdById: req.authUser!.id,
          },
        })
      }

      if (isBakiSale && duePaisa > 0 && resolvedCustomer) {
        const cashNotePart = cashPaisa > 0 ? `, Cash Received ৳${(cashPaisa / 100).toFixed(2)}` : ''
        await tx.customerLedgerEntry.create({
          data: {
            customerId: resolvedCustomer.id,
            entryType: 'sale_due',
            referenceType: 'sale',
            referenceId: invoiceNumber,
            debitPaisa: duePaisa,
            creditPaisa: 0,
            balanceAfterPaisa: resolvedCustomer.currentDuePaisa + duePaisa,
            note: `Baki sale ${invoiceNumber}: Total ৳${(totalPaisa / 100).toFixed(2)}, Paid ৳${(paidTotalPaisa / 100).toFixed(2)}${cashNotePart}, Due ৳${(duePaisa / 100).toFixed(2)}${dueDate ? ` (due ${dueDate})` : ''}`,
            createdById: req.authUser!.id,
          },
        })
      }

      if (approvedOverrideId) {
        await tx.creditOverrideRequest.update({
          where: { id: approvedOverrideId },
          data: { status: 'used', saleId: sale.id },
        })
      }

      await writeActivity(
        tx,
        verifiedSupervisor ?? req.authUser!,
        replaceTargetId ? 'Sale edited' : isBakiSale ? 'Baki sale created' : 'Sale created',
        'sale',
        sale.id,
        `${invoiceNumber} total ৳${(totalPaisa / 100).toFixed(2)} ${
          duePaisa > 0 ? `(Baki Due ৳${(duePaisa / 100).toFixed(2)})` : '(PAID)'
        }`,
        ip,
      )

      const fullSale = await tx.sale.findUnique({
        where: { id: sale.id },
        include: {
          cashier: { select: { id: true, fullName: true } },
          authorizedBy: { select: { id: true, fullName: true } },
          customer: { select: { id: true, name: true, phone: true, address: true, creditLimitPaisa: true } },
          items: {
            include: {
              product: { select: { id: true, sku: true, barcode: true, brand: true, isDemo: true } },
            },
          },
        },
      })
      return {
        sale: fullSale
          ? {
              ...fullSale,
              customer:
                fullSale.customer ??
                (fullSale.customerName
                  ? { id: 'walkin', name: fullSale.customerName, phone: fullSale.customerPhone }
                  : null),
            }
          : null,
        idempotent: false,
      }
    })

    res.status(result.idempotent ? 200 : 201).json(result)
  } catch (err) {
    const msg = (err as Error).message
    if (msg.startsWith('CREDIT_OVERRIDE_REQUIRED:')) {
      const rest = msg.replace('CREDIT_OVERRIDE_REQUIRED:', '')
      const sep = rest.indexOf('::')
      let creditOverrideContext: Record<string, unknown> | undefined
      try {
        if (sep > 0) creditOverrideContext = JSON.parse(rest.slice(0, sep))
      } catch {
        // ignore parse failure
      }
      const errText = sep > 0 ? rest.slice(sep + 2) : rest
      return res.status(403).json({ error: errText, needsOverride: true, creditOverrideContext })
    }
    if (msg.startsWith('OVERRIDE_REQUIRED:')) {
      return res.status(403).json({ error: msg.replace('OVERRIDE_REQUIRED:', ''), needsOverride: true })
    }
    if (/Insufficient|Discount|Regular POS|Select a registered|disabled|Cash tendered|exceed|unavailable|not found|cannot be edited|Only completed|Invalid due date/i.test(msg)) {
      return res.status(400).json({ error: msg })
    }
    next(err)
  }
})

salesReturnsRouter.post('/sales/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const parsed = cancelSaleSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' })

    const v = parsed.data
    const ip = getClientIp(req)
    let verifiedSupervisor: Awaited<ReturnType<typeof verifySupervisorCredentials>> = null
    if (!hasSupervisorPower(req.authUser, 'sale.cancel')) {
      if (!v.overrideCredentials) {
        return res.status(403).json({ error: 'Cancelling a sale requires owner/manager authorization', needsOverride: true })
      }
      verifiedSupervisor = await verifySupervisorCredentials(v.overrideCredentials.username, v.overrideCredentials.password)
      if (!verifiedSupervisor) {
        return res.status(403).json({ error: 'Invalid owner/manager override credentials' })
      }
    }

    const cancelled = await runWriteTx(async (tx) => {
      const sale = await tx.sale.findUnique({
        where: { id: String(req.params.id) },
        include: {
          items: { include: { batchAllocations: true } },
          returns: { select: { id: true } },
          allocations: { select: { id: true } },
        },
      })
      if (!sale) throw new Error('Sale not found')
      if (sale.status !== 'completed') throw new Error('Sale is already cancelled')
      if (sale.returns.length > 0 || sale.allocations.length > 0 || sale.returnedPaisa > 0) {
        throw new Error('Cannot cancel a sale that has returns or Baki due collection allocations')
      }

      for (const item of sale.items) {
        for (const ba of item.batchAllocations) {
          const left = ba.qtyMilli - ba.returnedQtyMilli
          if (left <= 0) continue
          const batch = await tx.inventoryBatch.findUnique({ where: { id: ba.batchId } })
          if (batch) {
            const nextQty = batch.remainingQtyMilli + left
            await tx.inventoryBatch.update({ where: { id: batch.id }, data: { remainingQtyMilli: nextQty } })
            await tx.stockMovement.create({
              data: {
                productId: item.productId,
                batchId: batch.id,
                movementType: 'cancel',
                deltaQtyMilli: left,
                previousBatchQtyMilli: batch.remainingQtyMilli,
                newBatchQtyMilli: nextQty,
                referenceType: 'sale',
                referenceId: sale.invoiceNumber,
                note: `Cancelled ${sale.invoiceNumber}: ${v.reason}`,
                createdById: req.authUser!.id,
              },
            })
          }
        }
      }

      if (sale.duePaisa > 0 && sale.customerId) {
        const [openings, dueSales] = await Promise.all([
          tx.customerOpening.findMany({ where: { customerId: sale.customerId, remainingAmountPaisa: { gt: 0 } } }),
          tx.sale.findMany({ where: { customerId: sale.customerId, status: 'completed', duePaisa: { gt: 0 } } }),
        ])
        const currentDue =
          openings.reduce((s, o) => s + o.remainingAmountPaisa, 0) +
          dueSales.reduce((s, x) => s + x.duePaisa, 0)
        await tx.customerLedgerEntry.create({
          data: {
            customerId: sale.customerId,
            entryType: 'sale_cancel',
            referenceType: 'sale',
            referenceId: sale.invoiceNumber,
            debitPaisa: 0,
            creditPaisa: sale.duePaisa,
            balanceAfterPaisa: Math.max(0, currentDue - sale.duePaisa),
            note: `Cancelled Baki sale ${sale.invoiceNumber}: ${v.reason}`,
            createdById: req.authUser!.id,
          },
        })
      }

      for (const [m, amt] of [
        ['cash', sale.paidCashPaisa],
        ['bkash', sale.paidBkashPaisa],
        ['card', sale.paidCardPaisa],
        ['nagad', sale.paidNagadPaisa],
        ['bank', sale.paidBankPaisa],
      ] as const) {
        if (amt <= 0) continue
        const receiptNo = await nextSequence(tx, 'receipt', 'RCP')
        await tx.payment.create({
          data: {
            receiptNo,
            direction: 'outflow',
            category: 'sale_refund',
            method: m,
            amountPaisa: amt,
            customerId: sale.customerId ?? null,
            saleId: sale.id,
            note: `Cancellation of ${sale.invoiceNumber}`,
            createdById: req.authUser!.id,
          },
        })
      }

      const updated = await tx.sale.update({
        where: { id: sale.id },
        data: {
          status: 'cancelled',
          duePaisa: 0,
          paidCashPaisa: 0,
          paidBkashPaisa: 0,
          paidCardPaisa: 0,
          paidNagadPaisa: 0,
          paidBankPaisa: 0,
          cancelReason: v.reason,
          authorizedById: verifiedSupervisor?.id ?? req.authUser!.id,
        },
      })

      await writeActivity(
        tx,
        verifiedSupervisor ?? req.authUser!,
        'Sale cancelled',
        'sale',
        sale.id,
        `${sale.invoiceNumber}: ${v.reason}`,
        ip,
      )
      return updated
    })

    res.json({ sale: cancelled })
  } catch (err) {
    const msg = (err as Error).message
    if (/already cancelled|not found|Cannot cancel/i.test(msg)) return res.status(400).json({ error: msg })
    next(err)
  }
})

salesReturnsRouter.delete('/sales/:id', requireAuth, requirePermission('sale.cancel'), async (req, res, next) => {
  try {
    const ip = getClientIp(req)
    const reason = String(req.query.reason ?? 'Deleted by Admin').trim() || 'Deleted by Admin'

    const deletedInfo = await runWriteTx(async (tx) => {
      const sale = await tx.sale.findUnique({
        where: { id: String(req.params.id) },
        include: {
          items: { include: { batchAllocations: true } },
          returns: true,
          allocations: true,
        },
      })
      if (!sale) throw new Error('Sale not found')
      if (sale.returns.length > 0 || sale.allocations.length > 0) {
        throw new Error('Cannot delete a sale that has returns or Baki due collection allocations')
      }

      if (sale.status === 'completed') {
        for (const item of sale.items) {
          for (const ba of item.batchAllocations) {
            const left = ba.qtyMilli - ba.returnedQtyMilli
            if (left <= 0) continue
            const batch = await tx.inventoryBatch.findUnique({ where: { id: ba.batchId } })
            if (batch) {
              const nextQty = batch.remainingQtyMilli + left
              await tx.inventoryBatch.update({ where: { id: batch.id }, data: { remainingQtyMilli: nextQty } })
              await tx.stockMovement.create({
                data: {
                  productId: item.productId,
                  batchId: batch.id,
                  movementType: 'delete',
                  deltaQtyMilli: left,
                  previousBatchQtyMilli: batch.remainingQtyMilli,
                  newBatchQtyMilli: nextQty,
                  referenceType: 'sale',
                  referenceId: sale.invoiceNumber,
                  note: `Restored on deletion of ${sale.invoiceNumber}: ${reason}`,
                  createdById: req.authUser!.id,
                },
              })
            }
          }
        }

        if (sale.duePaisa > 0 && sale.customerId) {
          const [openings, dueSales] = await Promise.all([
            tx.customerOpening.findMany({ where: { customerId: sale.customerId, remainingAmountPaisa: { gt: 0 } } }),
            tx.sale.findMany({ where: { customerId: sale.customerId, status: 'completed', duePaisa: { gt: 0 } } }),
          ])
          const currentDue =
            openings.reduce((s, o) => s + o.remainingAmountPaisa, 0) +
            dueSales.reduce((s, x) => s + x.duePaisa, 0)
          await tx.customerLedgerEntry.create({
            data: {
              customerId: sale.customerId,
              entryType: 'sale_cancel',
              referenceType: 'sale',
              referenceId: sale.invoiceNumber,
              debitPaisa: 0,
              creditPaisa: sale.duePaisa,
              balanceAfterPaisa: Math.max(0, currentDue - sale.duePaisa),
              note: `Deleted Baki sale ${sale.invoiceNumber}: ${reason}`,
              createdById: req.authUser!.id,
            },
          })
        }

        for (const [m, amt] of [
          ['cash', sale.paidCashPaisa],
          ['bkash', sale.paidBkashPaisa],
          ['card', sale.paidCardPaisa],
          ['nagad', sale.paidNagadPaisa],
          ['bank', sale.paidBankPaisa],
        ] as const) {
          if (amt <= 0) continue
          const receiptNo = await nextSequence(tx, 'receipt', 'RCP')
          await tx.payment.create({
            data: {
              receiptNo,
              direction: 'outflow',
              category: 'sale_refund',
              method: m,
              amountPaisa: amt,
              customerId: sale.customerId ?? null,
              saleId: sale.id,
              note: `Refund from deleted sale ${sale.invoiceNumber}`,
              createdById: req.authUser!.id,
            },
          })
        }
      }

      await tx.payment.updateMany({ where: { saleId: sale.id }, data: { saleId: null } })
      await tx.sale.delete({ where: { id: sale.id } })

      await writeActivity(
        tx,
        req.authUser!,
        'Sale deleted',
        'sale',
        sale.id,
        `Deleted ${sale.invoiceNumber} (৳${(sale.totalPaisa / 100).toFixed(2)}): ${reason}`,
        ip,
      )
      return { id: sale.id, invoiceNumber: sale.invoiceNumber }
    })

    res.json({ ok: true, invoiceNumber: deletedInfo.invoiceNumber, deleted: deletedInfo })
  } catch (err) {
    const msg = (err as Error).message
    if (/not found|Cannot delete/i.test(msg)) return res.status(400).json({ error: msg })
    next(err)
  }
})

salesReturnsRouter.get('/returns', requireAuth, async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const user = req.authUser!
    const viewAll = canViewAllSales(user)

    const returns = await prisma.returnRecord.findMany({
      where: viewAll ? undefined : { OR: [{ processedById: user.id }, { sale: { cashierId: user.id } }] },
      include: {
        sale: { select: { id: true, invoiceNumber: true, customerName: true, customerPhone: true, saleType: true } },
        customer: { select: { id: true, name: true, phone: true } },
        processedBy: { select: { id: true, fullName: true } },
        items: { include: { product: { select: { id: true, name: true, unit: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
    res.json({ returns })
  } catch (err) {
    next(err)
  }
})

salesReturnsRouter.post('/returns', requireAuth, requirePermission('sale.return'), async (req, res, next) => {
  try {
    const parsed = returnInputSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid return' })

    const v = parsed.data
    const ip = getClientIp(req)
    let verifiedSupervisor: Awaited<ReturnType<typeof verifySupervisorCredentials>> = null
    if (v.overrideCredentials) {
      verifiedSupervisor = await verifySupervisorCredentials(v.overrideCredentials.username, v.overrideCredentials.password)
      if (!verifiedSupervisor) return res.status(403).json({ error: 'Invalid owner/manager override credentials' })
    }

    const result = await runWriteTx(async (tx) => {
      if (v.clientRequestId) {
        const dup = await tx.returnRecord.findUnique({ where: { clientRequestId: v.clientRequestId } })
        if (dup) return { returnRecord: dup, idempotent: true }
      }

      const sale = await tx.sale.findUnique({
        where: { id: v.saleId },
        include: {
          items: {
            include: {
              batchAllocations: { orderBy: { id: 'asc' } },
            },
          },
        },
      })
      if (!sale) throw new Error('Sale not found')
      if (sale.status !== 'completed') throw new Error('Cannot return items from a cancelled sale')
      if (!canViewAllSales(req.authUser) && sale.cashierId !== req.authUser!.id) {
        throw new Error('Cashiers can only process returns for their own sales')
      }

      const saleItemsById = new Map(sale.items.map((it) => [it.id, it]))
      const preparedReturnItems: {
        saleItemId: string
        productId: string
        qtyMilli: number
        lineTotalPaisa: number
        cogsPaisa: number
      }[] = []

      for (const reqLine of v.lines) {
        const item = saleItemsById.get(reqLine.saleItemId)
        if (!item) throw new Error('Invalid sale item in return')
        const qtyMilli = toMilli(reqLine.qty)
        const maxReturnable = item.qtyMilli - item.returnedQtyMilli
        if (qtyMilli <= 0 || qtyMilli > maxReturnable) {
          throw new Error(`Cannot return more than remaining sold quantity for ${item.productName}`)
        }

        let rem = qtyMilli
        let grossLinePaisa = 0
        let cogsPaisa = 0

        for (const ba of [...item.batchAllocations].reverse()) {
          if (rem <= 0) break
          const availInAlloc = ba.qtyMilli - ba.returnedQtyMilli
          const take = Math.min(rem, availInAlloc)
          if (take <= 0) continue

          await tx.saleBatchAllocation.update({
            where: { id: ba.id },
            data: { returnedQtyMilli: ba.returnedQtyMilli + take },
          })

          const batch = await tx.inventoryBatch.findUnique({ where: { id: ba.batchId } })
          if (batch) {
            const nextQty = batch.remainingQtyMilli + take
            await tx.inventoryBatch.update({
              where: { id: batch.id },
              data: { remainingQtyMilli: nextQty },
            })
            await tx.stockMovement.create({
              data: {
                productId: item.productId,
                batchId: batch.id,
                movementType: 'return',
                deltaQtyMilli: take,
                previousBatchQtyMilli: batch.remainingQtyMilli,
                newBatchQtyMilli: nextQty,
                referenceType: 'return',
                referenceId: sale.invoiceNumber,
                note: `Return on ${sale.invoiceNumber}: ${v.reason}`,
                createdById: req.authUser!.id,
              },
            })
          }

          grossLinePaisa += calcLineTotalPaisa(ba.unitPricePaisa, take)
          cogsPaisa += calcLineCogsPaisa(ba.unitCostPaisa, take)
          rem -= take
        }

        const netLinePaisa =
          sale.subtotalPaisa > 0
            ? Number(roundHalfUpBigInt(BigInt(grossLinePaisa) * BigInt(sale.totalPaisa), BigInt(sale.subtotalPaisa)))
            : grossLinePaisa

        await tx.saleItem.update({
          where: { id: item.id },
          data: { returnedQtyMilli: item.returnedQtyMilli + qtyMilli },
        })

        preparedReturnItems.push({
          saleItemId: item.id,
          productId: item.productId,
          qtyMilli,
          lineTotalPaisa: netLinePaisa,
          cogsPaisa,
        })
      }

      const remainingReturnablePaisa = Math.max(0, sale.totalPaisa - sale.returnedPaisa)
      const returnedQtyByItem = new Map(preparedReturnItems.map((r) => [r.saleItemId, r.qtyMilli]))
      const isFinalFullReturn = sale.items.every(
        (it) => it.returnedQtyMilli + (returnedQtyByItem.get(it.id) ?? 0) >= it.qtyMilli,
      )
      let totalAmountPaisa = preparedReturnItems.reduce((s, r) => s + r.lineTotalPaisa, 0)
      if (isFinalFullReturn || totalAmountPaisa > remainingReturnablePaisa) {
        const diff = remainingReturnablePaisa - totalAmountPaisa
        if (preparedReturnItems.length > 0 && diff !== 0) {
          const last = preparedReturnItems[preparedReturnItems.length - 1]
          last.lineTotalPaisa = Math.max(0, last.lineTotalPaisa + diff)
        }
        totalAmountPaisa = remainingReturnablePaisa
      }
      const creditAppliedPaisa = sale.duePaisa > 0 && sale.customerId ? Math.min(sale.duePaisa, totalAmountPaisa) : 0
      const refundedPaisa = Math.max(0, totalAmountPaisa - creditAppliedPaisa)
      const nextDuePaisa = Math.max(0, sale.duePaisa - creditAppliedPaisa)
      const returnNo = await nextSequence(tx, 'return', 'RET')

      let nextCash = sale.paidCashPaisa
      let nextBkash = sale.paidBkashPaisa
      let nextCard = sale.paidCardPaisa
      let nextNagad = sale.paidNagadPaisa
      let nextBank = sale.paidBankPaisa
      let remRefund = refundedPaisa

      const deductMethod = (m: 'cash' | 'bkash' | 'card' | 'nagad' | 'bank') => {
        if (remRefund <= 0) return
        if (m === 'cash') {
          const take = Math.min(nextCash, remRefund)
          nextCash -= take
          remRefund -= take
        } else if (m === 'bkash') {
          const take = Math.min(nextBkash, remRefund)
          nextBkash -= take
          remRefund -= take
        } else if (m === 'card') {
          const take = Math.min(nextCard, remRefund)
          nextCard -= take
          remRefund -= take
        } else if (m === 'nagad') {
          const take = Math.min(nextNagad, remRefund)
          nextNagad -= take
          remRefund -= take
        } else {
          const take = Math.min(nextBank, remRefund)
          nextBank -= take
          remRefund -= take
        }
      }
      deductMethod(v.refundMethod)
      for (const m of ['cash', 'bkash', 'card', 'nagad', 'bank'] as const) deductMethod(m)

      if (creditAppliedPaisa > 0 && sale.customerId) {
        const [openings, dueSales] = await Promise.all([
          tx.customerOpening.findMany({ where: { customerId: sale.customerId, remainingAmountPaisa: { gt: 0 } } }),
          tx.sale.findMany({ where: { customerId: sale.customerId, status: 'completed', duePaisa: { gt: 0 } } }),
        ])
        const currentDue =
          openings.reduce((s, o) => s + o.remainingAmountPaisa, 0) +
          dueSales.reduce((s, x) => s + x.duePaisa, 0)
        await tx.customerLedgerEntry.create({
          data: {
            customerId: sale.customerId,
            entryType: 'return_credit',
            referenceType: 'return',
            referenceId: returnNo,
            debitPaisa: 0,
            creditPaisa: creditAppliedPaisa,
            balanceAfterPaisa: Math.max(0, currentDue - creditAppliedPaisa),
            note: `Return credit ${returnNo} applied to Baki on ${sale.invoiceNumber}`,
            createdById: req.authUser!.id,
          },
        })
      }

      await tx.sale.update({
        where: { id: sale.id },
        data: {
          duePaisa: nextDuePaisa,
          returnedPaisa: sale.returnedPaisa + totalAmountPaisa,
          paidCashPaisa: nextCash,
          paidBkashPaisa: nextBkash,
          paidCardPaisa: nextCard,
          paidNagadPaisa: nextNagad,
          paidBankPaisa: nextBank,
        },
      })

      const returnRecord = await tx.returnRecord.create({
        data: {
          returnNo,
          clientRequestId: v.clientRequestId || null,
          saleId: sale.id,
          customerId: sale.customerId ?? null,
          totalAmountPaisa,
          creditAppliedPaisa,
          refundedPaisa,
          refundMethod: v.refundMethod,
          reason: v.reason,
          processedById: req.authUser!.id,
          authorizedById: verifiedSupervisor?.id ?? null,
        },
      })

      for (const ri of preparedReturnItems) {
        await tx.returnItem.create({
          data: {
            returnId: returnRecord.id,
            saleItemId: ri.saleItemId,
            productId: ri.productId,
            qtyMilli: ri.qtyMilli,
            lineTotalPaisa: ri.lineTotalPaisa,
            cogsPaisa: ri.cogsPaisa,
          },
        })
      }

      if (refundedPaisa > 0) {
        const receiptNo = await nextSequence(tx, 'receipt', 'RCP')
        await tx.payment.create({
          data: {
            receiptNo,
            direction: 'outflow',
            category: 'sale_refund',
            method: v.refundMethod,
            amountPaisa: refundedPaisa,
            customerId: sale.customerId ?? null,
            saleId: sale.id,
            returnId: returnRecord.id,
            note: `Refund for ${returnNo} (${sale.invoiceNumber})`,
            createdById: req.authUser!.id,
          },
        })
      }

      await writeActivity(
        tx,
        verifiedSupervisor ?? req.authUser!,
        'Return processed',
        'return',
        returnRecord.id,
        `${returnNo} on ${sale.invoiceNumber}: total ৳${(totalAmountPaisa / 100).toFixed(2)}${
          creditAppliedPaisa > 0 ? ` (Baki reduced ৳${(creditAppliedPaisa / 100).toFixed(2)})` : ''
        }`,
        ip,
      )

      return { returnRecord, idempotent: false }
    })

    res.status(result.idempotent ? 200 : 201).json(result)
  } catch (err) {
    const msg = (err as Error).message
    if (/Cannot return|Invalid sale|not found|Cashiers can only/i.test(msg)) return res.status(400).json({ error: msg })
    next(err)
  }
})
