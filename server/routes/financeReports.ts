import fs from 'node:fs'
import { Router } from 'express'
import { z } from 'zod'
import { getClientIp, requireAuth, requirePermission, requireRoles, verifySupervisorCredentials } from '../auth'
import { DB_FILE_PATH, getPrisma, runWriteTx, UPLOADS_DIR, writeActivity } from '../db'
import {
  addDaysKey,
  calcLineCogsPaisa,
  calcLineTotalPaisa,
  dayKeyUTCOrLocal,
  roundHalfUpBigInt,
  toPaisa,
} from '../money'

export const financeReportsRouter = Router()

const paymentMethodEnum = z.enum(['cash', 'bkash', 'card', 'nagad', 'bank'])

const expenseSchema = z.object({
  category: z.string().trim().min(1, 'Category is required'),
  description: z.string().trim().default(''),
  amount: z.number().positive('Amount must be greater than zero'),
  method: paymentMethodEnum.default('cash'),
  expenseDate: z.string().optional(),
})

const deleteExpenseSchema = z
  .object({
    overrideCredentials: z
      .object({
        username: z.string().trim().min(1),
        password: z.string().min(1),
      })
      .optional(),
  })
  .optional()

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

function isValidDateKey(key: string): boolean {
  if (!DATE_KEY_RE.test(key)) return false
  const parsed = new Date(`${key}T12:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === key
}

function dateRangeBounds(fromKey: string, toKey: string) {
  const from = new Date(`${fromKey}T00:00:00.000`)
  const to = new Date(`${toKey}T23:59:59.999`)
  return { from, to }
}

function diffDaysKey(fromDateKey: string, toDateKey: string): number {
  const a = Date.parse(`${fromDateKey}T00:00:00Z`)
  const b = Date.parse(`${toDateKey}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0
  return Math.floor((b - a) / 86400000)
}

financeReportsRouter.get('/expenses', requireAuth, requirePermission('expenses.manage'), async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const fromKey = String(req.query.from ?? '').trim()
    const toKey = String(req.query.to ?? '').trim()
    if ((fromKey && !isValidDateKey(fromKey)) || (toKey && !isValidDateKey(toKey))) {
      return res.status(400).json({ error: 'Invalid date filter format. Use YYYY-MM-DD.' })
    }
    if (fromKey && toKey && fromKey > toKey) {
      return res.status(400).json({ error: 'From date must not be after To date.' })
    }
    const where =
      fromKey || toKey
        ? {
            expenseDate: {
              ...(fromKey ? { gte: new Date(`${fromKey}T00:00:00.000`) } : {}),
              ...(toKey ? { lte: new Date(`${toKey}T23:59:59.999`) } : {}),
            },
          }
        : undefined

    const expenses = await prisma.expense.findMany({
      where,
      include: { createdBy: { select: { id: true, fullName: true } } },
      orderBy: { expenseDate: 'desc' },
      take: 300,
    })
    res.json({ expenses })
  } catch (err) {
    next(err)
  }
})

financeReportsRouter.post('/expenses', requireAuth, requirePermission('expenses.manage'), async (req, res, next) => {
  try {
    const parsed = expenseSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense' })

    const v = parsed.data
    const trimmedDate = v.expenseDate ? v.expenseDate.trim().slice(0, 10) : ''
    if (trimmedDate && !isValidDateKey(trimmedDate)) {
      return res.status(400).json({ error: 'Invalid expense date format. Use YYYY-MM-DD.' })
    }
    const ip = getClientIp(req)
    const amountPaisa = toPaisa(v.amount)
    const expenseDate = trimmedDate ? new Date(`${trimmedDate}T12:00:00.000`) : new Date()

    const expense = await runWriteTx(async (tx) => {
      const created = await tx.expense.create({
        data: {
          category: v.category,
          description: v.description,
          amountPaisa,
          method: v.method,
          expenseDate,
          createdById: req.authUser!.id,
        },
      })
      await writeActivity(
        tx,
        req.authUser!,
        'Expense recorded',
        'expense',
        created.id,
        `${created.category} ৳${(amountPaisa / 100).toFixed(2)} (${created.method})`,
        ip,
      )
      return created
    })
    res.status(201).json({ expense })
  } catch (err) {
    next(err)
  }
})

financeReportsRouter.delete('/expenses/:id', requireAuth, requirePermission('expenses.manage'), async (req, res, next) => {
  try {
    const parsed = deleteExpenseSchema.safeParse(req.body)
    const ip = getClientIp(req)
    const isSupervisor =
      req.authUser!.role === 'owner' ||
      req.authUser!.role === 'admin' ||
      req.authUser!.role === 'manager'
    let actor = req.authUser!

    if (!isSupervisor) {
      const creds = parsed.success ? parsed.data?.overrideCredentials : undefined
      if (!creds) {
        return res.status(403).json({ error: 'Deleting an expense requires supervisor authorization', needsOverride: true })
      }
      const verified = await verifySupervisorCredentials(creds.username, creds.password)
      if (!verified) return res.status(403).json({ error: 'Invalid supervisor override credentials' })
      actor = verified
    }

    await runWriteTx(async (tx) => {
      const ex = await tx.expense.findUnique({ where: { id: String(req.params.id) } })
      if (!ex) throw new Error('Expense not found')
      await tx.expense.delete({ where: { id: ex.id } })
      await writeActivity(tx, actor, 'Expense deleted', 'expense', ex.id, `${ex.category} ৳${(ex.amountPaisa / 100).toFixed(2)}`, ip)
    })
    res.json({ ok: true })
  } catch (err) {
    const msg = (err as Error).message
    if (/not found/i.test(msg)) return res.status(404).json({ error: msg })
    next(err)
  }
})

financeReportsRouter.get('/cash-summary', requireAuth, requirePermission('cashbook.view'), async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const dateKey = String(req.query.date ?? dayKeyUTCOrLocal()).slice(0, 10)
    if (!isValidDateKey(dateKey)) {
      return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD.' })
    }
    const { from: dayStart, to: dayEnd } = dateRangeBounds(dateKey, dateKey)

    const [priorPayments, priorExpenses, dayPayments, dayExpenses] = await Promise.all([
      prisma.payment.findMany({ where: { createdAt: { lt: dayStart } } }),
      prisma.expense.findMany({ where: { expenseDate: { lt: dayStart } } }),
      prisma.payment.findMany({
        where: { createdAt: { gte: dayStart, lte: dayEnd } },
        include: {
          customer: { select: { name: true } },
          supplier: { select: { name: true } },
          sale: { select: { customerName: true, invoiceNumber: true } },
          createdBy: { select: { fullName: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.expense.findMany({
        where: { expenseDate: { gte: dayStart, lte: dayEnd } },
        include: { createdBy: { select: { fullName: true } } },
        orderBy: { expenseDate: 'asc' },
      }),
    ])

    const methods = ['cash', 'card', 'bkash', 'nagad', 'bank'] as const
    const summaryByMethod: Record<
      string,
      { openingPaisa: number; inflowPaisa: number; outflowPaisa: number; closingPaisa: number }
    > = {}

    for (const m of methods) {
      const openIn = priorPayments
        .filter((p) => p.method === m && p.direction === 'inflow')
        .reduce((s, p) => s + p.amountPaisa, 0)
      const openOut =
        priorPayments
          .filter((p) => p.method === m && p.direction === 'outflow')
          .reduce((s, p) => s + p.amountPaisa, 0) +
        priorExpenses.filter((e) => e.method === m).reduce((s, e) => s + e.amountPaisa, 0)

      const openingPaisa = openIn - openOut
      const inflowPaisa = dayPayments
        .filter((p) => p.method === m && p.direction === 'inflow')
        .reduce((s, p) => s + p.amountPaisa, 0)
      const outflowPaisa =
        dayPayments
          .filter((p) => p.method === m && p.direction === 'outflow')
          .reduce((s, p) => s + p.amountPaisa, 0) +
        dayExpenses.filter((e) => e.method === m).reduce((s, e) => s + e.amountPaisa, 0)

      summaryByMethod[m] = {
        openingPaisa,
        inflowPaisa,
        outflowPaisa,
        closingPaisa: openingPaisa + inflowPaisa - outflowPaisa,
      }
    }

    const entries = [
      ...dayPayments.map((p) => ({
        id: p.id,
        time: p.createdAt.toISOString(),
        direction: p.direction,
        category: p.category,
        method: p.method,
        amountPaisa: p.amountPaisa,
        party: p.supplier?.name || p.customer?.name || p.sale?.customerName || 'Walk-in',
        note: p.note || p.receiptNo,
        userName: p.createdBy.fullName,
      })),
      ...dayExpenses.map((e) => ({
        id: e.id,
        time: e.expenseDate.toISOString(),
        direction: 'outflow',
        category: 'expense',
        method: e.method,
        amountPaisa: e.amountPaisa,
        party: e.category,
        note: e.description || e.category,
        userName: e.createdBy.fullName,
      })),
    ].sort((a, b) => a.time.localeCompare(b.time))

    res.json({ date: dateKey, summaryByMethod, entries })
  } catch (err) {
    next(err)
  }
})

financeReportsRouter.get('/reports', requireAuth, requirePermission('reports.view'), async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const canSeeProfit =
      req.authUser!.role === 'owner' ||
      req.authUser!.role === 'admin' ||
      req.authUser!.permissions.includes('reports.profit')
    const today = dayKeyUTCOrLocal()
    const defaultFrom = addDaysKey(today, -29)
    const fromKey = String(req.query.from ?? defaultFrom).slice(0, 10)
    const toKey = String(req.query.to ?? today).slice(0, 10)
    if (!isValidDateKey(fromKey) || !isValidDateKey(toKey) || fromKey > toKey) {
      return res.status(400).json({ error: 'Invalid report date range. Use YYYY-MM-DD with from <= to.' })
    }
    const { from, to } = dateRangeBounds(fromKey, toKey)

    const [sales, returns, expenses, payments, products, customers] = await Promise.all([
      prisma.sale.findMany({
        where: { status: 'completed', createdAt: { gte: from, lte: to } },
        include: {
          customer: { select: { id: true, name: true, phone: true } },
          items: { include: { product: { include: { category: true } } } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.returnRecord.findMany({
        where: { createdAt: { gte: from, lte: to }, sale: { status: 'completed' } },
        include: { items: true },
      }),
      prisma.expense.findMany({
        where: { expenseDate: { gte: from, lte: to } },
      }),
      prisma.payment.findMany({
        where: { createdAt: { gte: from, lte: to } },
        include: {
          customer: { select: { id: true, name: true, phone: true } },
          sale: { select: { invoiceNumber: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.product.findMany({
        include: {
          category: true,
          batches: { where: { remainingQtyMilli: { gt: 0 } } },
        },
      }),
      prisma.customer.findMany({
        where: { isActive: true },
        include: {
          openings: { where: { remainingAmountPaisa: { gt: 0 } } },
          sales: { where: { status: 'completed', duePaisa: { gt: 0 } } },
        },
      }),
    ])

    const grossSalesPaisa = sales.reduce((s, x) => s + x.subtotalPaisa, 0)
    const discountsPaisa = sales.reduce((s, x) => s + x.discountPaisa, 0)
    const taxPaisa = sales.reduce((s, x) => s + x.taxPaisa, 0)
    const returnsPaisa = returns.reduce((s, r) => s + r.totalAmountPaisa, 0)
    const netSalesPaisa = grossSalesPaisa - discountsPaisa + taxPaisa - returnsPaisa

    const salesCogsPaisa = sales.reduce((s, x) => s + x.items.reduce((a, i) => a + i.cogsPaisa, 0), 0)
    const returnsCogsPaisa = returns.reduce((s, r) => s + r.items.reduce((a, i) => a + i.cogsPaisa, 0), 0)
    const netCogsPaisa = salesCogsPaisa - returnsCogsPaisa

    const expensesPaisa = expenses.reduce((s, e) => s + e.amountPaisa, 0)
    const grossProfitPaisa = netSalesPaisa - netCogsPaisa
    const netProfitPaisa = grossProfitPaisa - expensesPaisa

    const dailyMap = new Map<string, { date: string; salesPaisa: number; expensesPaisa: number; profitPaisa: number }>()
    let cursor = fromKey
    while (cursor <= toKey) {
      dailyMap.set(cursor, { date: cursor, salesPaisa: 0, expensesPaisa: 0, profitPaisa: 0 })
      cursor = addDaysKey(cursor, 1)
    }

    for (const s of sales) {
      const k = dayKeyUTCOrLocal(s.createdAt)
      const row = dailyMap.get(k)
      if (row) {
        row.salesPaisa += s.totalPaisa
        const cogs = s.items.reduce((a, i) => a + i.cogsPaisa, 0)
        row.profitPaisa += s.totalPaisa - cogs
      }
    }
    for (const r of returns) {
      const k = dayKeyUTCOrLocal(r.createdAt)
      const row = dailyMap.get(k)
      if (row) {
        row.salesPaisa -= r.totalAmountPaisa
        const cogs = r.items.reduce((a, i) => a + i.cogsPaisa, 0)
        row.profitPaisa -= r.totalAmountPaisa - cogs
      }
    }
    for (const e of expenses) {
      const k = dayKeyUTCOrLocal(e.expenseDate)
      const row = dailyMap.get(k)
      if (row) {
        row.expensesPaisa += e.amountPaisa
        row.profitPaisa -= e.amountPaisa
      }
    }

    const prodAgg = new Map<
      string,
      { productId: string; name: string; sku: string; categoryName: string; qtyMilli: number; salesPaisa: number; profitPaisa: number }
    >()
    const catAgg = new Map<string, { categoryName: string; salesPaisa: number }>()

    for (const s of sales) {
      for (const it of s.items) {
        const netQtyMilli = Math.max(0, it.qtyMilli - it.returnedQtyMilli)
        const netLinePaisa =
          it.qtyMilli > 0
            ? Number(roundHalfUpBigInt(BigInt(it.lineTotalPaisa) * BigInt(netQtyMilli), BigInt(it.qtyMilli)))
            : it.lineTotalPaisa
        const netItemCogsPaisa =
          it.qtyMilli > 0
            ? Number(roundHalfUpBigInt(BigInt(it.cogsPaisa) * BigInt(netQtyMilli), BigInt(it.qtyMilli)))
            : it.cogsPaisa
        const catName = it.product?.category?.name ?? 'Uncategorized'
        const prev = prodAgg.get(it.productId) ?? {
          productId: it.productId,
          name: it.productName,
          sku: it.product?.sku ?? '',
          categoryName: catName,
          qtyMilli: 0,
          salesPaisa: 0,
          profitPaisa: 0,
        }
        prev.qtyMilli += netQtyMilli
        prev.salesPaisa += netLinePaisa
        prev.profitPaisa += netLinePaisa - netItemCogsPaisa
        prodAgg.set(it.productId, prev)

        const cPrev = catAgg.get(catName) ?? { categoryName: catName, salesPaisa: 0 }
        cPrev.salesPaisa += netLinePaisa
        catAgg.set(catName, cPrev)
      }
    }

    const expCatMap = new Map<string, number>()
    for (const e of expenses) {
      expCatMap.set(e.category, (expCatMap.get(e.category) ?? 0) + e.amountPaisa)
    }

    const inventoryItems = products
      .filter((p) => p.isActive)
      .map((p) => {
        const stockMilli = p.batches.reduce((s, b) => s + b.remainingQtyMilli, 0)
        const costValuePaisa = p.batches.reduce(
          (s, b) => s + calcLineCogsPaisa(b.unitCostPaisa, b.remainingQtyMilli),
          0,
        )
        const retailValuePaisa = p.batches.reduce(
          (s, b) => s + calcLineTotalPaisa(b.unitPricePaisa, b.remainingQtyMilli),
          0,
        )
        return {
          productId: p.id,
          name: p.name,
          sku: p.sku,
          unit: p.unit,
          imageUrl: p.imageUrl,
          categoryName: p.category?.name ?? 'Uncategorized',
          stockMilli,
          reorderLevelMilli: p.reorderLevelMilli,
          purchasePricePaisa: canSeeProfit ? p.defaultPurchasePricePaisa : null,
          sellingPricePaisa: p.defaultSellingPricePaisa,
          costValuePaisa: canSeeProfit ? costValuePaisa : null,
          retailValuePaisa,
        }
      })

    const lowStockItems = inventoryItems
      .filter((item) => item.stockMilli <= item.reorderLevelMilli)
      .sort((a, b) => a.stockMilli - b.stockMilli)

    const monthlyMap = new Map<
      string,
      {
        month: string
        saleCount: number
        creditSaleCount: number
        salesPaisa: number
        creditSalesPaisa: number
        returnsPaisa: number
        dueCollectedPaisa: number
        netSalesPaisa: number
      }
    >()
    const ensureMonthRow = (month: string) => {
      let row = monthlyMap.get(month)
      if (!row) {
        row = {
          month,
          saleCount: 0,
          creditSaleCount: 0,
          salesPaisa: 0,
          creditSalesPaisa: 0,
          returnsPaisa: 0,
          dueCollectedPaisa: 0,
          netSalesPaisa: 0,
        }
        monthlyMap.set(month, row)
      }
      return row
    }
    for (const s of sales) {
      const mKey = dayKeyUTCOrLocal(s.createdAt).slice(0, 7)
      const row = ensureMonthRow(mKey)
      row.saleCount += 1
      row.salesPaisa += s.totalPaisa
      if (s.saleType === 'baki' || s.duePaisa > 0) {
        row.creditSaleCount += 1
        row.creditSalesPaisa += s.totalPaisa
      }
    }
    for (const r of returns) {
      const mKey = dayKeyUTCOrLocal(r.createdAt).slice(0, 7)
      const row = ensureMonthRow(mKey)
      row.returnsPaisa += r.totalAmountPaisa
    }
    for (const p of payments) {
      if (p.direction === 'inflow' && p.category === 'due_collection') {
        const mKey = dayKeyUTCOrLocal(p.createdAt).slice(0, 7)
        const row = ensureMonthRow(mKey)
        row.dueCollectedPaisa += p.amountPaisa
      }
    }
    const monthlySummary = Array.from(monthlyMap.values())
      .map((m) => ({ ...m, netSalesPaisa: Math.max(0, m.salesPaisa - m.returnsPaisa) }))
      .sort((a, b) => b.month.localeCompare(a.month))

    const salesHistory = sales.map((s) => {
      const paidPaisa = s.paidCashPaisa + s.paidCardPaisa + s.paidBkashPaisa + s.paidNagadPaisa + s.paidBankPaisa
      return {
        id: s.id,
        invoiceNumber: s.invoiceNumber,
        createdAt: s.createdAt,
        customerId: s.customerId,
        customerName: s.customer?.name || s.customerName || 'Walk-in Customer',
        customerPhone: s.customer?.phone || s.customerPhone || '',
        saleType: s.saleType,
        itemCount: s.items.length,
        subtotalPaisa: s.subtotalPaisa,
        discountPaisa: s.discountPaisa,
        taxPaisa: s.taxPaisa,
        totalPaisa: s.totalPaisa,
        paidCashPaisa: s.paidCashPaisa,
        paidPaisa,
        duePaisa: s.duePaisa,
        dueDate: s.dueDate,
        returnedPaisa: s.returnedPaisa,
      }
    })

    const creditSales = salesHistory.filter((s) => s.saleType === 'baki' || s.duePaisa > 0)

    const dueCollections = payments
      .filter((p) => p.direction === 'inflow' && p.category === 'due_collection')
      .map((p) => ({
        id: p.id,
        receiptNo: p.receiptNo,
        createdAt: p.createdAt,
        customerId: p.customerId,
        customerName: p.customer?.name || 'Customer',
        customerPhone: p.customer?.phone || '',
        method: p.method,
        amountPaisa: p.amountPaisa,
        note: p.note,
      }))

    const collectedByMethod = {
      cashPaisa: payments.filter((p) => p.direction === 'inflow' && p.method === 'cash').reduce((s, p) => s + p.amountPaisa, 0),
      cardPaisa: payments.filter((p) => p.direction === 'inflow' && p.method === 'card').reduce((s, p) => s + p.amountPaisa, 0),
      bkashPaisa: payments.filter((p) => p.direction === 'inflow' && p.method === 'bkash').reduce((s, p) => s + p.amountPaisa, 0),
      nagadPaisa: payments.filter((p) => p.direction === 'inflow' && p.method === 'nagad').reduce((s, p) => s + p.amountPaisa, 0),
      bankPaisa: payments.filter((p) => p.direction === 'inflow' && p.method === 'bank').reduce((s, p) => s + p.amountPaisa, 0),
    }

    const customerDues = customers
      .map((c) => {
        const openingDuePaisa = c.openings.reduce((s, o) => s + o.remainingAmountPaisa, 0)
        const salesDuePaisa = c.sales.reduce((s, x) => s + x.duePaisa, 0)
        const totalDuePaisa = openingDuePaisa + salesDuePaisa
        const overdueDuePaisa =
          c.openings.filter((o) => o.dueDate < today).reduce((s, o) => s + o.remainingAmountPaisa, 0) +
          c.sales.filter((x) => x.dueDate && x.dueDate < today).reduce((s, x) => s + x.duePaisa, 0)
        const dates = [
          ...c.openings.map((o) => o.dueDate),
          ...c.sales.map((x) => x.dueDate).filter((d): d is string => Boolean(d)),
        ].sort()

        let currentPaisa = 0
        let days1to30Paisa = 0
        let days31to60Paisa = 0
        let days61to90Paisa = 0
        let days90PlusPaisa = 0

        const bucketAmount = (amt: number, dueDate: string | null) => {
          if (amt <= 0) return
          if (!dueDate || dueDate >= today) {
            currentPaisa += amt
            return
          }
          const overdueDays = diffDaysKey(dueDate, today)
          if (overdueDays <= 30) days1to30Paisa += amt
          else if (overdueDays <= 60) days31to60Paisa += amt
          else if (overdueDays <= 90) days61to90Paisa += amt
          else days90PlusPaisa += amt
        }

        for (const o of c.openings) bucketAmount(o.remainingAmountPaisa, o.dueDate)
        for (const x of c.sales) bucketAmount(x.duePaisa, x.dueDate)

        return {
          customerId: c.id,
          name: c.name,
          phone: c.phone,
          creditLimitPaisa: c.creditLimitPaisa,
          creditDays: c.creditDays ?? null,
          openingDuePaisa,
          salesDuePaisa,
          totalDuePaisa,
          overdueDuePaisa,
          currentPaisa,
          days1to30Paisa,
          days31to60Paisa,
          days61to90Paisa,
          days90PlusPaisa,
          isOverdue: overdueDuePaisa > 0,
          oldestDueDate: dates[0] ?? null,
        }
      })
      .filter((c) => c.totalDuePaisa > 0)
      .sort((a, b) => b.totalDuePaisa - a.totalDuePaisa)

    const agingSummary = {
      currentPaisa: customerDues.reduce((s, c) => s + c.currentPaisa, 0),
      days1to30Paisa: customerDues.reduce((s, c) => s + c.days1to30Paisa, 0),
      days31to60Paisa: customerDues.reduce((s, c) => s + c.days31to60Paisa, 0),
      days61to90Paisa: customerDues.reduce((s, c) => s + c.days61to90Paisa, 0),
      days90PlusPaisa: customerDues.reduce((s, c) => s + c.days90PlusPaisa, 0),
      totalDuePaisa: customerDues.reduce((s, c) => s + c.totalDuePaisa, 0),
    }

    const totalReceivablePaisa = customerDues.reduce((s, c) => s + c.totalDuePaisa, 0)
    const overdueDuePaisa = customerDues.reduce((s, c) => s + c.overdueDuePaisa, 0)
    const dueCollectedPaisa = dueCollections.reduce((s, p) => s + p.amountPaisa, 0)
    const creditSalesTotalPaisa = creditSales.reduce((s, c) => s + c.totalPaisa, 0)

    res.json({
      from: fromKey,
      to: toKey,
      canSeeProfit,
      summary: {
        saleCount: sales.length,
        returnCount: returns.length,
        grossSalesPaisa,
        discountsPaisa,
        taxPaisa,
        returnsPaisa,
        netSalesPaisa,
        cogsPaisa: canSeeProfit ? netCogsPaisa : null,
        grossProfitPaisa: canSeeProfit ? grossProfitPaisa : null,
        expensesPaisa,
        netProfitPaisa: canSeeProfit ? netProfitPaisa : null,
        collectedByMethod,
        totalReceivablePaisa,
        overdueDuePaisa,
        dueCollectedPaisa,
        creditSalesTotalPaisa,
      },
      agingSummary,
      dailyTrend: Array.from(dailyMap.values()).map((d) => ({
        date: d.date,
        salesPaisa: d.salesPaisa,
        expensesPaisa: d.expensesPaisa,
        profitPaisa: canSeeProfit ? d.profitPaisa : null,
      })),
      monthlySummary,
      salesHistory,
      creditSales,
      dueCollections,
      lowStockItems,
      topProducts: Array.from(prodAgg.values())
        .sort((a, b) => b.salesPaisa - a.salesPaisa)
        .map((p) => ({ ...p, profitPaisa: canSeeProfit ? p.profitPaisa : null })),
      categorySales: Array.from(catAgg.values()).sort((a, b) => b.salesPaisa - a.salesPaisa),
      expenseBreakdown: Array.from(expCatMap.entries()).map(([category, amountPaisa]) => ({ category, amountPaisa })),
      inventoryValuation: inventoryItems,
      customerDues,
    })
  } catch (err) {
    next(err)
  }
})

financeReportsRouter.get('/alerts', requireAuth, async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const today = dayKeyUTCOrLocal()
    const setting = await prisma.businessSetting.findUnique({ where: { id: 'default' } })
    const warnDays = setting?.expiryWarnDays ?? 30
    const warnLimit = addDaysKey(today, warnDays)
    const canSeeBaki =
      req.authUser!.role === 'owner' ||
      req.authUser!.permissions.includes('customers.manage') ||
      req.authUser!.permissions.includes('baki.collect') ||
      req.authUser!.permissions.includes('reports.view')

    const [products, batches, customers] = await Promise.all([
      prisma.product.findMany({
        where: { isActive: true },
        include: { batches: { where: { remainingQtyMilli: { gt: 0 } } } },
      }),
      prisma.inventoryBatch.findMany({
        where: { remainingQtyMilli: { gt: 0 }, expiryDate: { not: null } },
        include: { product: { select: { name: true, unit: true } } },
      }),
      canSeeBaki
        ? prisma.customer.findMany({
            where: { isActive: true },
            include: {
              openings: { where: { remainingAmountPaisa: { gt: 0 }, dueDate: { lt: today } } },
              sales: { where: { status: 'completed', duePaisa: { gt: 0 }, dueDate: { lt: today } } },
            },
          })
        : Promise.resolve([]),
    ])

    const alerts: { key: string; kind: 'low' | 'expiring' | 'expired' | 'overdue'; title: string; detail: string }[] = []

    for (const c of customers) {
      const overdueAmt =
        c.openings.reduce((s, o) => s + o.remainingAmountPaisa, 0) +
        c.sales.reduce((s, x) => s + x.duePaisa, 0)
      if (overdueAmt > 0) {
        const earliest = [
          ...c.openings.map((o) => o.dueDate),
          ...c.sales.map((x) => x.dueDate).filter((d): d is string => Boolean(d)),
        ].sort()[0]
        alerts.push({
          key: `overdue-${c.id}`,
          kind: 'overdue',
          title: `Overdue Baki: ${c.name}`,
          detail: `৳${(overdueAmt / 100).toFixed(2)} overdue${earliest ? ` (since ${earliest})` : ''}`,
        })
      }
    }

    for (const p of products) {
      const stockMilli = p.batches.reduce((s, b) => s + b.remainingQtyMilli, 0)
      if (p.reorderLevelMilli > 0 && stockMilli <= p.reorderLevelMilli) {
        alerts.push({
          key: `low-${p.id}`,
          kind: 'low',
          title: `Low stock: ${p.name}`,
          detail: `${stockMilli / 1000} ${p.unit} remaining (reorder at ${p.reorderLevelMilli / 1000})`,
        })
      }
    }

    for (const b of batches) {
      if (!b.expiryDate) continue
      if (b.expiryDate < today) {
        alerts.push({
          key: `exp-${b.id}`,
          kind: 'expired',
          title: `Expired: ${b.product.name}`,
          detail: `Batch ${b.batchNo} expired ${b.expiryDate} (${b.remainingQtyMilli / 1000} ${b.product.unit})`,
        })
      } else if (b.expiryDate <= warnLimit) {
        alerts.push({
          key: `soon-${b.id}`,
          kind: 'expiring',
          title: `Expiring soon: ${b.product.name}`,
          detail: `Batch ${b.batchNo} expires ${b.expiryDate} (${b.remainingQtyMilli / 1000} ${b.product.unit})`,
        })
      }
    }

    res.json({ alerts })
  } catch (err) {
    next(err)
  }
})

financeReportsRouter.get('/activity-logs', requireAuth, requirePermission('logs.view'), async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const isOwner = req.authUser!.role === 'owner'
    const limit = Math.min(500, Math.max(20, Number(req.query.limit) || 200))
    const userId = String(req.query.userId ?? '').trim()
    const action = String(req.query.action ?? '').trim()
    const entityType = String(req.query.entityType ?? '').trim()
    const fromKey = String(req.query.from ?? '').trim().slice(0, 10)
    const toKey = String(req.query.to ?? '').trim().slice(0, 10)
    const q = String(req.query.q ?? '').trim()

    const andConditions: Record<string, unknown>[] = []
    if (!isOwner) {
      andConditions.push({
        OR: [{ userId: null }, { user: { role: { name: { not: 'owner' } } } }],
      })
      andConditions.push({
        entityType: { notIn: ['backup', 'settings', 'migration'] },
      })
    }
    if (userId) andConditions.push({ userId })
    if (action) andConditions.push({ action: { contains: action } })
    if (entityType) andConditions.push({ entityType })
    if (fromKey && !isValidDateKey(fromKey)) {
      return res.status(400).json({ error: 'Invalid activity log from date. Use YYYY-MM-DD.' })
    }
    if (toKey && !isValidDateKey(toKey)) {
      return res.status(400).json({ error: 'Invalid activity log to date. Use YYYY-MM-DD.' })
    }
    if (fromKey && toKey && fromKey > toKey) {
      return res.status(400).json({ error: 'Invalid activity log date range. Use YYYY-MM-DD.' })
    }
    if (fromKey || toKey) {
      const range: Record<string, Date> = {}
      if (fromKey) range.gte = new Date(`${fromKey}T00:00:00.000`)
      if (toKey) range.lte = new Date(`${toKey}T23:59:59.999`)
      andConditions.push({ createdAt: range })
    }
    if (q) {
      andConditions.push({
        OR: [
          { userName: { contains: q } },
          { action: { contains: q } },
          { detail: { contains: q } },
          { entityType: { contains: q } },
        ],
      })
    }

    const logs = await prisma.activityLog.findMany({
      where: andConditions.length > 0 ? { AND: andConditions } : undefined,
      orderBy: { createdAt: 'desc' },
      take: limit,
    })
    res.json({ logs })
  } catch (err) {
    next(err)
  }
})

financeReportsRouter.get('/dashboard', requireAuth, requirePermission('reports.view'), async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const canSeeProfit =
      req.authUser!.role === 'owner' ||
      req.authUser!.role === 'admin' ||
      req.authUser!.permissions.includes('reports.profit')
    const today = dayKeyUTCOrLocal()
    const weekStart = addDaysKey(today, -6)
    const { from: todayStart, to: todayEnd } = dateRangeBounds(today, today)

    const [
      allCompletedSales,
      allReturns,
      allPurchases,
      allExpenses,
      products,
      demoProductsCount,
      openCustomerOpenings,
      todayDuePayments,
    ] = await Promise.all([
      prisma.sale.findMany({
        where: { status: 'completed' },
        include: {
          customer: { select: { name: true, isActive: true } },
          items: {
            include: {
              product: { select: { id: true, sku: true, imageUrl: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.returnRecord.findMany({
        where: { sale: { status: 'completed' } },
        include: { items: true },
      }),
      prisma.purchase.findMany({
        where: { status: 'completed' },
        include: {
          supplier: { select: { name: true } },
          items: { select: { id: true } },
        },
        orderBy: { purchasedAt: 'desc' },
      }),
      prisma.expense.findMany(),
      prisma.product.findMany({
        where: { isActive: true },
        include: {
          category: { select: { name: true } },
          batches: { where: { remainingQtyMilli: { gt: 0 } } },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.product.count({ where: { isDemo: true } }),
      prisma.customerOpening.findMany({
        where: { remainingAmountPaisa: { gt: 0 } },
        include: { customer: { select: { id: true, name: true, isActive: true } } },
      }),
      prisma.payment.findMany({
        where: {
          category: 'due_collection',
          direction: 'inflow',
          createdAt: { gte: todayStart, lte: todayEnd },
        },
      }),
    ])

    let todaySalesPaisa = 0
    let todayOrders = 0
    let grossSalesAfterDiscountPaisa = 0
    let totalSalesCogsPaisa = 0

    const weeklyMap = new Map<string, { date: string; salesPaisa: number; orders: number; profitPaisa: number }>()
    let cursor = weekStart
    while (cursor <= today) {
      weeklyMap.set(cursor, { date: cursor, salesPaisa: 0, orders: 0, profitPaisa: 0 })
      cursor = addDaysKey(cursor, 1)
    }

    const topProdMap = new Map<
      string,
      { productId: string; name: string; sku: string; imageUrl: string | null; qtyMilli: number; salesPaisa: number }
    >()

    for (const s of allCompletedSales) {
      const k = dayKeyUTCOrLocal(s.createdAt)
      const saleCogs = s.items.reduce((a, i) => a + i.cogsPaisa, 0)
      grossSalesAfterDiscountPaisa += s.totalPaisa
      totalSalesCogsPaisa += saleCogs

      if (k === today) {
        todaySalesPaisa += s.totalPaisa
        todayOrders += 1
      }

      const wRow = weeklyMap.get(k)
      if (wRow) {
        wRow.salesPaisa += s.totalPaisa
        wRow.orders += 1
        wRow.profitPaisa += s.totalPaisa - saleCogs
      }

      for (const it of s.items) {
        const netQtyMilli = Math.max(0, it.qtyMilli - it.returnedQtyMilli)
        if (netQtyMilli <= 0) continue
        const netAmt =
          it.qtyMilli > 0
            ? Number(roundHalfUpBigInt(BigInt(it.lineTotalPaisa) * BigInt(netQtyMilli), BigInt(it.qtyMilli)))
            : it.lineTotalPaisa
        const prev = topProdMap.get(it.productId) ?? {
          productId: it.productId,
          name: it.productName,
          sku: it.product?.sku ?? '',
          imageUrl: it.product?.imageUrl ?? null,
          qtyMilli: 0,
          salesPaisa: 0,
        }
        prev.qtyMilli += netQtyMilli
        prev.salesPaisa += netAmt
        topProdMap.set(it.productId, prev)
      }
    }

    let returnsTotalPaisa = 0
    let returnsCogsPaisa = 0
    for (const r of allReturns) {
      const k = dayKeyUTCOrLocal(r.createdAt)
      const rCogs = r.items.reduce((a, i) => a + i.cogsPaisa, 0)
      returnsTotalPaisa += r.totalAmountPaisa
      returnsCogsPaisa += rCogs
      if (k === today) {
        todaySalesPaisa -= r.totalAmountPaisa
      }
      const wRow = weeklyMap.get(k)
      if (wRow) {
        wRow.salesPaisa -= r.totalAmountPaisa
        wRow.profitPaisa -= r.totalAmountPaisa - rCogs
      }
    }

    const totalExpensesPaisa = allExpenses.reduce((s, e) => s + e.amountPaisa, 0)
    const netSalesPaisa = Math.max(0, grossSalesAfterDiscountPaisa - returnsTotalPaisa)
    const netCogsPaisa = Math.max(0, totalSalesCogsPaisa - returnsCogsPaisa)
    const grossProfitPaisa = netSalesPaisa - netCogsPaisa
    const estimatedProfitPaisa = grossProfitPaisa - totalExpensesPaisa
    const totalPurchasesPaisa = allPurchases.reduce((s, p) => s + Math.max(0, p.subtotalPaisa - p.returnedPaisa), 0)

    const overdueCustIds = new Set<string>()
    let totalReceivablePaisa = 0
    let overdueDuePaisa = 0

    for (const op of openCustomerOpenings) {
      if (!op.customer?.isActive) continue
      totalReceivablePaisa += op.remainingAmountPaisa
      if (op.dueDate < today) {
        overdueDuePaisa += op.remainingAmountPaisa
        overdueCustIds.add(op.customerId)
      }
    }
    for (const s of allCompletedSales) {
      if (s.duePaisa > 0 && (!s.customerId || s.customer?.isActive !== false)) {
        totalReceivablePaisa += s.duePaisa
        if (s.dueDate && s.dueDate < today) {
          overdueDuePaisa += s.duePaisa
          if (s.customerId) overdueCustIds.add(s.customerId)
        }
      }
    }
    const todayDueCollectedPaisa = todayDuePayments.reduce((s, p) => s + p.amountPaisa, 0)

    const lowStockAlerts = products
      .map((p) => {
        const stockMilli = p.batches.reduce((s, b) => s + b.remainingQtyMilli, 0)
        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          unit: p.unit,
          imageUrl: p.imageUrl,
          categoryName: p.category?.name ?? 'General',
          stockMilli,
          reorderLevelMilli: p.reorderLevelMilli,
          isDemo: p.isDemo,
        }
      })
      .filter((p) => p.stockMilli <= p.reorderLevelMilli)
      .sort((a, b) => a.stockMilli - b.stockMilli)

    const recentTransactions = allCompletedSales.slice(0, 8).map((s) => ({
      id: s.id,
      invoiceNumber: s.invoiceNumber,
      customerName: s.customer?.name || s.customerName || 'Walk-in Customer',
      totalPaisa: s.totalPaisa,
      paidPaisa: s.paidCashPaisa + s.paidBkashPaisa + s.paidCardPaisa + s.paidNagadPaisa + s.paidBankPaisa,
      duePaisa: s.duePaisa,
      saleType: s.saleType,
      returnedPaisa: s.returnedPaisa,
      itemCount: s.items.length,
      isDemo: s.isDemo,
      createdAt: s.createdAt,
    }))

    const recentPurchases = allPurchases.slice(0, 5).map((p) => ({
      id: p.id,
      purchaseNo: p.purchaseNo,
      supplierName: p.supplier.name,
      subtotalPaisa: p.subtotalPaisa,
      orderStatus: p.orderStatus,
      returnedPaisa: p.returnedPaisa,
      itemCount: p.items.length,
      isDemo: p.isDemo,
      purchasedAt: p.purchasedAt,
    }))

    res.json({
      canSeeProfit,
      hasDemoData: demoProductsCount > 0,
      kpis: {
        todaySalesPaisa: Math.max(0, todaySalesPaisa),
        todayOrders,
        totalSalesPaisa: netSalesPaisa,
        totalOrders: allCompletedSales.length,
        totalProducts: products.length,
        lowStockCount: lowStockAlerts.length,
        totalPurchasesPaisa,
        estimatedProfitPaisa: canSeeProfit ? estimatedProfitPaisa : null,
        grossProfitPaisa: canSeeProfit ? grossProfitPaisa : null,
        totalReceivablePaisa,
        overdueDuePaisa,
        overdueCustomersCount: overdueCustIds.size,
        todayDueCollectedPaisa,
      },
      weeklySales: Array.from(weeklyMap.values()).map((w) => ({
        ...w,
        profitPaisa: canSeeProfit ? w.profitPaisa : null,
      })),
      recentTransactions,
      topSellingProducts: Array.from(topProdMap.values())
        .sort((a, b) => b.salesPaisa - a.salesPaisa)
        .slice(0, 5),
      lowStockAlerts,
      recentPurchases,
    })
  } catch (err) {
    next(err)
  }
})

function buildAnalyticsBuckets(
  period: string,
  today: string,
  sales: { createdAt: Date; totalPaisa: number; items: { cogsPaisa: number }[] }[],
  returns: { createdAt: Date; totalAmountPaisa: number; items: { cogsPaisa: number }[] }[],
  includeProfit: boolean,
) {
  const map = new Map<string, { label: string; salesPaisa: number; orders: number; profitPaisa: number }>()
  if (period === 'monthly') {
    for (let i = 5; i >= 0; i--) {
      const d = new Date()
      d.setMonth(d.getMonth() - i)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      map.set(key, { label: key, salesPaisa: 0, orders: 0, profitPaisa: 0 })
    }
    for (const s of sales) {
      const key = dayKeyUTCOrLocal(s.createdAt).slice(0, 7)
      const row = map.get(key)
      if (row) {
        row.salesPaisa += s.totalPaisa
        row.orders += 1
        row.profitPaisa += s.totalPaisa - s.items.reduce((a, i) => a + i.cogsPaisa, 0)
      }
    }
    for (const r of returns) {
      const key = dayKeyUTCOrLocal(r.createdAt).slice(0, 7)
      const row = map.get(key)
      if (row) {
        row.salesPaisa -= r.totalAmountPaisa
        row.profitPaisa -= r.totalAmountPaisa - r.items.reduce((a, i) => a + i.cogsPaisa, 0)
      }
    }
  } else if (period === 'weekly') {
    for (let i = 7; i >= 0; i--) {
      const end = addDaysKey(today, -(i * 7))
      const start = addDaysKey(end, -6)
      map.set(start, { label: `${start.slice(5)}`, salesPaisa: 0, orders: 0, profitPaisa: 0 })
    }
    const starts = Array.from(map.keys()).sort()
    for (const s of sales) {
      const k = dayKeyUTCOrLocal(s.createdAt)
      const bucket = [...starts].reverse().find((st) => k >= st)
      if (bucket) {
        const row = map.get(bucket)!
        row.salesPaisa += s.totalPaisa
        row.orders += 1
        row.profitPaisa += s.totalPaisa - s.items.reduce((a, i) => a + i.cogsPaisa, 0)
      }
    }
    for (const r of returns) {
      const k = dayKeyUTCOrLocal(r.createdAt)
      const bucket = [...starts].reverse().find((st) => k >= st)
      if (bucket) {
        const row = map.get(bucket)!
        row.salesPaisa -= r.totalAmountPaisa
        row.profitPaisa -= r.totalAmountPaisa - r.items.reduce((a, i) => a + i.cogsPaisa, 0)
      }
    }
  } else {
    for (let i = 13; i >= 0; i--) {
      const k = addDaysKey(today, -i)
      map.set(k, { label: k, salesPaisa: 0, orders: 0, profitPaisa: 0 })
    }
    for (const s of sales) {
      const k = dayKeyUTCOrLocal(s.createdAt)
      const row = map.get(k)
      if (row) {
        row.salesPaisa += s.totalPaisa
        row.orders += 1
        row.profitPaisa += s.totalPaisa - s.items.reduce((a, i) => a + i.cogsPaisa, 0)
      }
    }
    for (const r of returns) {
      const k = dayKeyUTCOrLocal(r.createdAt)
      const row = map.get(k)
      if (row) {
        row.salesPaisa -= r.totalAmountPaisa
        row.profitPaisa -= r.totalAmountPaisa - r.items.reduce((a, i) => a + i.cogsPaisa, 0)
      }
    }
  }
  return Array.from(map.values()).map((a) => ({
    ...a,
    profitPaisa: includeProfit ? a.profitPaisa : null,
  }))
}

async function buildOwnerOverview(period: string) {
  const prisma = await getPrisma()
  const today = dayKeyUTCOrLocal()
  const { from: todayStart, to: todayEnd } = dateRangeBounds(today, today)
  const setting = await prisma.businessSetting.findUnique({ where: { id: 'default' } })
  const warnLimit = addDaysKey(today, setting?.expiryWarnDays ?? 30)

  const [
    allCompletedSales,
    allReturns,
    allPurchases,
    allPurchaseReturns,
    allExpenses,
    products,
    users,
    totalCustomers,
    openOpenings,
    allPayments,
    totalSuppliers,
    activeSessions,
    recentActivities,
    latestBackup,
  ] = await Promise.all([
    prisma.sale.findMany({
      where: { status: 'completed' },
      include: {
        cashier: { select: { fullName: true } },
        customer: { select: { name: true, isActive: true } },
        items: { include: { product: { select: { id: true, sku: true, imageUrl: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.returnRecord.findMany({
      where: { sale: { status: 'completed' } },
      include: { items: true },
    }),
    prisma.purchase.findMany({
      where: { status: 'completed' },
      include: { supplier: { select: { name: true } }, items: { select: { id: true } } },
      orderBy: { purchasedAt: 'desc' },
    }),
    prisma.purchaseReturn.findMany(),
    prisma.expense.findMany(),
    prisma.product.findMany({
      where: { isActive: true },
      include: {
        category: { select: { name: true } },
        batches: { where: { remainingQtyMilli: { gt: 0 } } },
      },
    }),
    prisma.user.findMany({ include: { role: true } }),
    prisma.customer.count({ where: { isActive: true } }),
    prisma.customerOpening.findMany({
      where: { remainingAmountPaisa: { gt: 0 }, customer: { isActive: true } },
    }),
    prisma.payment.findMany({
      where: { category: { in: ['sale_payment', 'due_collection', 'sale_refund'] } },
      select: { direction: true, category: true, method: true, amountPaisa: true, createdAt: true },
    }),
    prisma.supplier.count({ where: { isActive: true } }),
    prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
    prisma.activityLog.findMany({ orderBy: { createdAt: 'desc' }, take: 12 }),
    prisma.backupHistory.findFirst({ orderBy: { createdAt: 'desc' } }),
  ])

  const monthPrefix = today.slice(0, 7)
  let todayRevenuePaisa = 0
  let todayOrders = 0
  let monthlyRevenuePaisa = 0
  let monthlyOrders = 0
  let grossSubtotalPaisa = 0
  let discountsPaisa = 0
  let grossSalesAfterDiscountPaisa = 0
  let salesCogsPaisa = 0
  const paymentBreakdown = { cashPaisa: 0, cardPaisa: 0, bkashPaisa: 0, nagadPaisa: 0, bankPaisa: 0 }
  const topProdMap = new Map<
    string,
    { productId: string; name: string; sku: string; imageUrl: string | null; qtyMilli: number; salesPaisa: number }
  >()
  let salesReceivablePaisa = 0
  let overdueReceivablePaisa = 0
  const overdueCustIds = new Set<string>()

  for (const s of allCompletedSales) {
    const k = dayKeyUTCOrLocal(s.createdAt)
    const cogs = s.items.reduce((a, i) => a + i.cogsPaisa, 0)
    grossSubtotalPaisa += s.subtotalPaisa
    discountsPaisa += s.discountPaisa
    grossSalesAfterDiscountPaisa += s.totalPaisa
    salesCogsPaisa += cogs
    if (k === today) {
      todayRevenuePaisa += s.totalPaisa
      todayOrders += 1
    }
    if (k.startsWith(monthPrefix)) {
      monthlyRevenuePaisa += s.totalPaisa
      monthlyOrders += 1
    }
    if (s.duePaisa > 0 && (!s.customerId || s.customer?.isActive !== false)) {
      salesReceivablePaisa += s.duePaisa
      if (s.dueDate && s.dueDate < today) {
        overdueReceivablePaisa += s.duePaisa
        if (s.customerId) overdueCustIds.add(s.customerId)
      }
    }
    for (const it of s.items) {
      const netQtyMilli = Math.max(0, it.qtyMilli - it.returnedQtyMilli)
      if (netQtyMilli <= 0) continue
      const netAmt =
        it.qtyMilli > 0
          ? Number(roundHalfUpBigInt(BigInt(it.lineTotalPaisa) * BigInt(netQtyMilli), BigInt(it.qtyMilli)))
          : it.lineTotalPaisa
      const prev = topProdMap.get(it.productId) ?? {
        productId: it.productId,
        name: it.productName,
        sku: it.product?.sku ?? '',
        imageUrl: it.product?.imageUrl ?? null,
        qtyMilli: 0,
        salesPaisa: 0,
      }
      prev.qtyMilli += netQtyMilli
      prev.salesPaisa += netAmt
      topProdMap.set(it.productId, prev)
    }
  }

  for (const op of openOpenings) {
    salesReceivablePaisa += op.remainingAmountPaisa
    if (op.dueDate < today) {
      overdueReceivablePaisa += op.remainingAmountPaisa
      overdueCustIds.add(op.customerId)
    }
  }
  let todayDueCollectedPaisa = 0
  for (const p of allPayments) {
    if (p.category === 'due_collection' && p.direction === 'inflow' && p.createdAt >= todayStart && p.createdAt <= todayEnd) {
      todayDueCollectedPaisa += p.amountPaisa
    }
    const delta = p.direction === 'inflow' ? p.amountPaisa : -p.amountPaisa
    if (p.method === 'cash') paymentBreakdown.cashPaisa += delta
    else if (p.method === 'card') paymentBreakdown.cardPaisa += delta
    else if (p.method === 'bkash') paymentBreakdown.bkashPaisa += delta
    else if (p.method === 'nagad') paymentBreakdown.nagadPaisa += delta
    else if (p.method === 'bank') paymentBreakdown.bankPaisa += delta
  }
  paymentBreakdown.cashPaisa = Math.max(0, paymentBreakdown.cashPaisa)
  paymentBreakdown.cardPaisa = Math.max(0, paymentBreakdown.cardPaisa)
  paymentBreakdown.bkashPaisa = Math.max(0, paymentBreakdown.bkashPaisa)
  paymentBreakdown.nagadPaisa = Math.max(0, paymentBreakdown.nagadPaisa)
  paymentBreakdown.bankPaisa = Math.max(0, paymentBreakdown.bankPaisa)

  let returnsPaisa = 0
  let returnsCogsPaisa = 0
  for (const r of allReturns) {
    const k = dayKeyUTCOrLocal(r.createdAt)
    returnsPaisa += r.totalAmountPaisa
    returnsCogsPaisa += r.items.reduce((a, i) => a + i.cogsPaisa, 0)
    if (k === today) todayRevenuePaisa -= r.totalAmountPaisa
    if (k.startsWith(monthPrefix)) monthlyRevenuePaisa -= r.totalAmountPaisa
  }

  const totalExpensesPaisa = allExpenses.reduce((s, e) => s + e.amountPaisa, 0)
  const netSalesPaisa = Math.max(0, grossSalesAfterDiscountPaisa - returnsPaisa)
  const netCogsPaisa = Math.max(0, salesCogsPaisa - returnsCogsPaisa)
  const grossProfitPaisa = netSalesPaisa - netCogsPaisa
  const netProfitPaisa = grossProfitPaisa - totalExpensesPaisa
  const profitMarginPct = netSalesPaisa > 0 ? Number(((netProfitPaisa / netSalesPaisa) * 100).toFixed(1)) : 0

  let totalStockQtyMilli = 0
  let stockCostValuePaisa = 0
  let stockRetailValuePaisa = 0
  let outOfStockCount = 0
  let expiringSoonCount = 0

  const lowStockAlerts = products
    .map((p) => {
      const stockMilli = p.batches.reduce((s, b) => s + b.remainingQtyMilli, 0)
      totalStockQtyMilli += stockMilli
      if (stockMilli <= 0) outOfStockCount += 1
      for (const b of p.batches) {
        stockCostValuePaisa += calcLineCogsPaisa(b.unitCostPaisa, b.remainingQtyMilli)
        stockRetailValuePaisa += calcLineTotalPaisa(b.unitPricePaisa, b.remainingQtyMilli)
        if (b.expiryDate && b.expiryDate <= warnLimit) expiringSoonCount += 1
      }
      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        unit: p.unit,
        imageUrl: p.imageUrl,
        categoryName: p.category?.name ?? 'General',
        stockMilli,
        reorderLevelMilli: p.reorderLevelMilli,
      }
    })
    .filter((p) => p.stockMilli <= p.reorderLevelMilli)
    .sort((a, b) => a.stockMilli - b.stockMilli)

  const totalPurchasesPaisa = allPurchases.reduce((s, p) => s + Math.max(0, p.subtotalPaisa - p.returnedPaisa), 0)
  const purchaseReturnsPaisa = allPurchaseReturns.reduce((s, pr) => s + pr.totalAmountPaisa, 0)

  const totalUsers = users.length
  const activeUsers = users.filter((u) => u.isActive).length
  const totalManagers = users.filter((u) => u.role.name === 'manager').length
  const totalCashiers = users.filter((u) => u.role.name === 'cashier').length
  const totalOwners = users.filter((u) => u.role.name === 'owner').length

  let dbSizeBytes = 0
  try {
    dbSizeBytes = fs.existsSync(DB_FILE_PATH) ? fs.statSync(DB_FILE_PATH).size : 0
  } catch {
    dbSizeBytes = 0
  }
  let uploadedImagesCount = 0
  try {
    uploadedImagesCount = fs.existsSync(UPLOADS_DIR) ? fs.readdirSync(UPLOADS_DIR).length : 0
  } catch {
    uploadedImagesCount = 0
  }
  let enabledMethods: string[] = ['cash', 'card', 'bkash', 'nagad', 'bank']
  try {
    if (setting?.enabledPaymentMethodsJson) enabledMethods = JSON.parse(setting.enabledPaymentMethodsJson)
  } catch {
    // default
  }

  const totalCollectedPayments =
    paymentBreakdown.cashPaisa +
    paymentBreakdown.cardPaisa +
    paymentBreakdown.bkashPaisa +
    paymentBreakdown.nagadPaisa +
    paymentBreakdown.bankPaisa

  return {
    portal: 'owner' as const,
    kpis: {
      totalRevenuePaisa: netSalesPaisa,
      todayRevenuePaisa: Math.max(0, todayRevenuePaisa),
      monthlyRevenuePaisa: Math.max(0, monthlyRevenuePaisa),
      todayOrders,
      monthlyOrders,
      totalOrders: allCompletedSales.length,
      totalProducts: products.length,
      totalStockQtyMilli,
      totalUsers,
      activeUsers,
      totalOwners,
      totalManagers,
      totalCashiers,
      lowStockCount: lowStockAlerts.length,
      totalSuppliers,
      totalCustomers,
      totalReceivablePaisa: salesReceivablePaisa,
      overdueDuePaisa: overdueReceivablePaisa,
      overdueCustomersCount: overdueCustIds.size,
      todayDueCollectedPaisa,
    },
    inventoryOverview: {
      totalProducts: products.length,
      totalStockQtyMilli,
      stockCostValuePaisa,
      stockRetailValuePaisa,
      lowStockCount: lowStockAlerts.length,
      outOfStockCount,
      expiringSoonCount,
    },
    lowStockAlerts,
    profitLoss: {
      grossSubtotalPaisa,
      discountsPaisa,
      returnsPaisa,
      netSalesPaisa,
      cogsPaisa: netCogsPaisa,
      grossProfitPaisa,
      expensesPaisa: totalExpensesPaisa,
      netProfitPaisa,
      profitMarginPct,
    },
    period,
    salesAnalytics: buildAnalyticsBuckets(period, today, allCompletedSales, allReturns, true),
    purchaseAnalytics: {
      totalPurchasesCount: allPurchases.length,
      receivedCount: allPurchases.filter((p) => p.orderStatus === 'received').length,
      orderedCount: allPurchases.filter((p) => p.orderStatus === 'ordered').length,
      totalPurchasesPaisa,
      purchaseReturnsPaisa,
      recentPurchases: allPurchases.slice(0, 6).map((p) => ({
        id: p.id,
        purchaseNo: p.purchaseNo,
        supplierName: p.supplier.name,
        subtotalPaisa: p.subtotalPaisa,
        orderStatus: p.orderStatus,
        itemCount: p.items.length,
        purchasedAt: p.purchasedAt,
      })),
    },
    businessPerformance: {
      avgOrderValuePaisa: allCompletedSales.length > 0 ? Math.round(netSalesPaisa / allCompletedSales.length) : 0,
      collectionRatePct:
        netSalesPaisa > 0 ? Math.min(100, Number(((totalCollectedPayments / netSalesPaisa) * 100).toFixed(1))) : 100,
      paymentBreakdown,
      bestSellingProducts: Array.from(topProdMap.values())
        .sort((a, b) => b.salesPaisa - a.salesPaisa)
        .slice(0, 6),
      recentTransactions: allCompletedSales.slice(0, 8).map((s) => ({
        id: s.id,
        invoiceNumber: s.invoiceNumber,
        customerName: s.customer?.name || s.customerName || 'Walk-in Customer',
        cashierName: s.cashier.fullName,
        totalPaisa: s.totalPaisa,
        paidPaisa: s.paidCashPaisa + s.paidCardPaisa + s.paidBkashPaisa + s.paidNagadPaisa + s.paidBankPaisa,
        duePaisa: s.duePaisa,
        saleType: s.saleType,
        itemCount: s.items.length,
        createdAt: s.createdAt,
      })),
    },
    recentActivities,
    systemOverview: {
      dbSizeBytes,
      uploadedImagesCount,
      activeSessions,
      enabledPaymentMethods: enabledMethods,
      allowNegativeStock: Boolean(setting?.allowNegativeStock),
      defaultInvoiceFormat: setting?.defaultInvoiceFormat ?? 'a4',
      lastBackupAt: latestBackup?.createdAt ?? null,
      lastBackupFile: latestBackup?.fileName ?? null,
    },
  }
}

financeReportsRouter.get('/owner/overview', requireAuth, requireRoles('owner'), async (req, res, next) => {
  try {
    const period = String(req.query.period ?? 'daily')
    const data = await buildOwnerOverview(period)
    res.json(data)
  } catch (err) {
    next(err)
  }
})

financeReportsRouter.get('/admin/overview', requireAuth, requireRoles('owner', 'admin'), async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const today = dayKeyUTCOrLocal()
    const isOwner = req.authUser!.role === 'owner'

    const [
      products,
      totalCustomers,
      completedSales,
      recentSalesRows,
      allReturns,
      openOpenings,
      pendingOverrides,
      recentActivities,
      activeUsersCount,
      totalSuppliers,
    ] = await Promise.all([
      prisma.product.findMany({
        where: { isActive: true },
        include: {
          category: { select: { name: true } },
          batches: { where: { remainingQtyMilli: { gt: 0 } } },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.customer.count({ where: { isActive: true } }),
      prisma.sale.findMany({
        where: { status: 'completed' },
        select: {
          id: true,
          totalPaisa: true,
          duePaisa: true,
          dueDate: true,
          customerId: true,
          customer: { select: { isActive: true } },
          createdAt: true,
        },
      }),
      prisma.sale.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { name: true } },
          cashier: { select: { fullName: true } },
          items: { select: { id: true } },
        },
      }),
      prisma.returnRecord.findMany({
        where: { sale: { status: 'completed' } },
        select: { totalAmountPaisa: true, createdAt: true },
      }),
      prisma.customerOpening.findMany({
        where: { remainingAmountPaisa: { gt: 0 }, customer: { isActive: true } },
        select: { remainingAmountPaisa: true, dueDate: true, customerId: true },
      }),
      prisma.creditOverrideRequest.findMany({
        where: { status: 'pending' },
        include: {
          customer: { select: { id: true, name: true, phone: true, creditLimitPaisa: true } },
          requestedBy: { select: { id: true, fullName: true, username: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.activityLog.findMany({
        where: isOwner
          ? undefined
          : {
              OR: [{ userId: null }, { user: { role: { name: { not: 'owner' } } } }],
              entityType: { notIn: ['backup', 'settings', 'migration'] },
            },
        orderBy: { createdAt: 'desc' },
        take: 12,
      }),
      prisma.user.count({ where: { isActive: true, role: { name: { not: 'owner' } } } }),
      prisma.supplier.count({ where: { isActive: true } }),
    ])

    let todaySalesPaisa = 0
    let todayOrders = 0
    let salesDuePaisa = 0
    let overdueDuePaisa = 0
    const overdueCustomerIds = new Set<string>()

    for (const s of completedSales) {
      if (dayKeyUTCOrLocal(s.createdAt) === today) {
        todaySalesPaisa += s.totalPaisa
        todayOrders += 1
      }
      if (s.duePaisa > 0 && (!s.customerId || s.customer?.isActive !== false)) {
        salesDuePaisa += s.duePaisa
        if (s.dueDate && s.dueDate < today) {
          overdueDuePaisa += s.duePaisa
          if (s.customerId) overdueCustomerIds.add(s.customerId)
        }
      }
    }
    for (const r of allReturns) {
      if (dayKeyUTCOrLocal(r.createdAt) === today) {
        todaySalesPaisa -= r.totalAmountPaisa
      }
    }
    let openingDuePaisa = 0
    for (const op of openOpenings) {
      openingDuePaisa += op.remainingAmountPaisa
      if (op.dueDate < today) {
        overdueDuePaisa += op.remainingAmountPaisa
        overdueCustomerIds.add(op.customerId)
      }
    }

    let outOfStockCount = 0
    const lowStockProducts = products
      .map((p) => {
        const stockMilli = p.batches.reduce((s, b) => s + b.remainingQtyMilli, 0)
        if (stockMilli <= 0) outOfStockCount += 1
        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          unit: p.unit,
          imageUrl: p.imageUrl,
          categoryName: p.category?.name ?? 'General',
          stockMilli,
          reorderLevelMilli: p.reorderLevelMilli,
        }
      })
      .filter((p) => p.stockMilli <= p.reorderLevelMilli)
      .sort((a, b) => a.stockMilli - b.stockMilli)

    const recentSales = recentSalesRows.map((s) => ({
      id: s.id,
      invoiceNumber: s.invoiceNumber,
      customerName: s.customer?.name || s.customerName || 'Walk-in Customer',
      cashierName: s.cashier.fullName,
      totalPaisa: s.totalPaisa,
      paidPaisa: s.paidCashPaisa + s.paidCardPaisa + s.paidBkashPaisa + s.paidNagadPaisa + s.paidBankPaisa,
      duePaisa: s.duePaisa,
      saleType: s.saleType,
      status: s.status,
      itemCount: s.items.length,
      createdAt: s.createdAt,
    }))

    res.json({
      kpis: {
        totalProducts: products.length,
        totalCustomers,
        todaySalesPaisa: Math.max(0, todaySalesPaisa),
        todayOrders,
        totalOutstandingDuePaisa: salesDuePaisa + openingDuePaisa,
        overdueDuePaisa,
        overdueCustomersCount: overdueCustomerIds.size,
        lowStockCount: lowStockProducts.length,
        outOfStockCount,
        pendingOverrideCount: pendingOverrides.length,
        activeUsersCount,
        totalSuppliers,
      },
      lowStockProducts,
      pendingOverrides,
      recentSales,
      recentActivities,
    })
  } catch (err) {
    next(err)
  }
})
