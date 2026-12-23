import { Router } from 'express'
import { z } from 'zod'
import { getClientIp, requireAuth, requirePermission } from '../auth'
import { getPrisma, nextSequence, runWriteTx, writeActivity } from '../db'
import { addDaysKey, dayKeyUTCOrLocal, toPaisa } from '../money'

export const customersBakiRouter = Router()

function isValidDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false
  const parsed = new Date(`${key}T12:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === key
}

const paymentMethodEnum = z.enum(['cash', 'bkash', 'card', 'nagad', 'bank'])

const createCustomerSchema = z.object({
  name: z.string().trim().min(2, 'Customer name is required').max(120),
  phone: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(240).optional().default(''),
  creditLimit: z.number().min(0).optional().default(0),
  creditDays: z.number().int().min(0).max(365).nullable().optional().default(null),
  openingBalance: z.number().min(0).optional().default(0),
  openingDueDate: z.string().trim().optional(),
  openingNote: z.string().trim().max(200).optional(),
})

const updateCustomerSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(240).optional(),
  creditLimit: z.number().min(0).optional(),
  creditDays: z.number().int().min(0).max(365).nullable().optional(),
  isActive: z.boolean().optional(),
})

const creditOverrideCreateSchema = z.object({
  customerId: z.string().min(1, 'Customer is required'),
  saleAmount: z.number().min(0).optional().default(0),
  paidAmount: z.number().min(0).optional().default(0),
  requestedDue: z.number().positive('Requested credit due amount must be greater than zero'),
  reason: z.string().trim().max(300).optional().default(''),
})

const creditOverrideReviewSchema = z.object({
  reviewNote: z.string().trim().max(300).optional().default(''),
  validHours: z.number().int().min(1).max(720).optional().default(24),
})

const addOpeningSchema = z.object({
  amount: z.number().positive('Opening balance must be greater than zero'),
  dueDate: z.string().trim().optional(),
  note: z.string().trim().max(200).optional(),
})

const collectDueSchema = z.object({
  clientRequestId: z.string().trim().optional(),
  amount: z.number().positive('Collection amount must be greater than zero'),
  method: paymentMethodEnum.default('cash'),
  note: z.string().trim().max(240).optional().default(''),
  targetSaleId: z.string().trim().optional(),
})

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

function canReadCustomers(user: Express.Request['authUser'] | undefined): boolean {
  if (!user) return false
  return (
    user.role === 'owner' ||
    user.permissions.includes('customers.manage') ||
    user.permissions.includes('baki.collect') ||
    user.permissions.includes('reports.view') ||
    user.permissions.includes('pos.sell')
  )
}

function canViewCustomerLedger(user: Express.Request['authUser'] | undefined): boolean {
  if (!user) return false
  return (
    user.role === 'owner' ||
    user.permissions.includes('customers.manage') ||
    user.permissions.includes('baki.collect') ||
    user.permissions.includes('reports.view')
  )
}

customersBakiRouter.get('/customers', requireAuth, async (req, res, next) => {
  try {
    if (!canReadCustomers(req.authUser)) {
      return res.status(403).json({ error: 'Permission denied' })
    }

    const prisma = await getPrisma()
    const today = dayKeyUTCOrLocal()
    const includeInactive = req.query.includeInactive === 'true' && req.authUser!.role !== 'cashier'
    const searchQ = String(req.query.q ?? '').trim().toLowerCase()
    const filter = String(req.query.filter ?? 'all').trim()

    const [setting, customers] = await Promise.all([
      prisma.businessSetting.findUnique({ where: { id: 'default' } }),
      prisma.customer.findMany({
        where: includeInactive ? undefined : { isActive: true },
        include: {
          openings: {
            where: { remainingAmountPaisa: { gt: 0 } },
            orderBy: [{ dueDate: 'asc' }, { issuedDate: 'asc' }],
          },
          sales: {
            where: { status: 'completed', duePaisa: { gt: 0 } },
            orderBy: [{ createdAt: 'asc' }],
            select: {
              id: true,
              invoiceNumber: true,
              duePaisa: true,
              dueDate: true,
              totalPaisa: true,
              createdAt: true,
            },
          },
          _count: {
            select: { sales: true },
          },
        },
        orderBy: { name: 'asc' },
      }),
    ])
    const defaultCreditDays = setting?.defaultCreditDays ?? 15

    let mapped = customers.map((c) => {
      const openingDuePaisa = c.openings.reduce((s, o) => s + o.remainingAmountPaisa, 0)
      const salesDuePaisa = c.sales.reduce((s, x) => s + x.duePaisa, 0)
      const totalDuePaisa = openingDuePaisa + salesDuePaisa
      const overdueDuePaisa =
        c.openings.filter((o) => o.dueDate < today).reduce((s, o) => s + o.remainingAmountPaisa, 0) +
        c.sales.filter((x) => x.dueDate && x.dueDate < today).reduce((s, x) => s + x.duePaisa, 0)
      const dueDates = [
        ...c.openings.map((o) => o.dueDate),
        ...c.sales.map((x) => x.dueDate).filter((d): d is string => Boolean(d)),
      ].sort()

      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        address: c.address,
        creditLimitPaisa: c.creditLimitPaisa,
        creditDays: c.creditDays ?? null,
        effectiveCreditDays: c.creditDays ?? defaultCreditDays,
        isDemo: c.isDemo,
        isActive: c.isActive,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        openingDuePaisa,
        salesDuePaisa,
        totalDuePaisa,
        overdueDuePaisa,
        isOverdue: overdueDuePaisa > 0,
        oldestDueDate: dueDates[0] ?? null,
        openReceivableCount: c.openings.length + c.sales.length,
        totalSalesCount: c._count.sales,
      }
    })

    if (searchQ) {
      mapped = mapped.filter(
        (c) =>
          c.name.toLowerCase().includes(searchQ) ||
          c.phone.toLowerCase().includes(searchQ) ||
          c.address.toLowerCase().includes(searchQ),
      )
    }

    if (filter === 'due') {
      mapped = mapped.filter((c) => c.totalDuePaisa > 0)
    } else if (filter === 'overdue') {
      mapped = mapped.filter((c) => c.overdueDuePaisa > 0)
    } else if (filter === 'clear') {
      mapped = mapped.filter((c) => c.totalDuePaisa === 0)
    }

    const totals = {
      totalCustomers: mapped.length,
      customersWithDue: mapped.filter((c) => c.totalDuePaisa > 0).length,
      overdueCustomers: mapped.filter((c) => c.isOverdue).length,
      totalReceivablePaisa: mapped.reduce((s, c) => s + c.totalDuePaisa, 0),
      totalOverduePaisa: mapped.reduce((s, c) => s + c.overdueDuePaisa, 0),
    }

    res.json({ customers: mapped, totals })
  } catch (err) {
    next(err)
  }
})

customersBakiRouter.get('/baki/overview', requireAuth, async (req, res, next) => {
  try {
    if (!canViewCustomerLedger(req.authUser)) {
      return res.status(403).json({ error: 'Permission denied: Baki Khata access required' })
    }

    const prisma = await getPrisma()
    const today = dayKeyUTCOrLocal()
    const fromKey = String(req.query.from ?? '').trim().slice(0, 10)
    const toKey = String(req.query.to ?? '').trim().slice(0, 10)
    const customerIdFilter = String(req.query.customerId ?? '').trim()

    if ((fromKey && !isValidDateKey(fromKey)) || (toKey && !isValidDateKey(toKey))) {
      return res.status(400).json({ error: 'Invalid date filter format. Use YYYY-MM-DD.' })
    }
    if (fromKey && toKey && fromKey > toKey) {
      return res.status(400).json({ error: 'From date must not be after To date.' })
    }

    const dateFilter: { gte?: Date; lte?: Date } | undefined =
      fromKey || toKey
        ? {
            ...(fromKey ? { gte: new Date(`${fromKey}T00:00:00.000`) } : {}),
            ...(toKey ? { lte: new Date(`${toKey}T23:59:59.999`) } : {}),
          }
        : undefined

    const [customers, allBakiSales, allDueCollections, filteredCreditSales, filteredCollections, filteredLedger] =
      await Promise.all([
        prisma.customer.findMany({
          where: { isActive: true },
          include: {
            openings: { where: { remainingAmountPaisa: { gt: 0 } } },
            sales: { where: { status: 'completed', duePaisa: { gt: 0 } } },
          },
          orderBy: { name: 'asc' },
        }),
        prisma.sale.findMany({
          where: { status: 'completed', saleType: 'baki' },
          include: { customer: { select: { id: true, name: true, phone: true } } },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.payment.findMany({
          where: { direction: 'inflow', category: 'due_collection' },
          include: { customer: { select: { id: true, name: true, phone: true } } },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.sale.findMany({
          where: {
            status: 'completed',
            saleType: 'baki',
            ...(customerIdFilter ? { customerId: customerIdFilter } : {}),
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
          include: { customer: { select: { id: true, name: true, phone: true } } },
          orderBy: { createdAt: 'desc' },
          take: 250,
        }),
        prisma.payment.findMany({
          where: {
            direction: 'inflow',
            category: 'due_collection',
            ...(customerIdFilter ? { customerId: customerIdFilter } : {}),
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
          include: {
            customer: { select: { id: true, name: true, phone: true } },
            createdBy: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 250,
        }),
        prisma.customerLedgerEntry.findMany({
          where: {
            ...(customerIdFilter ? { customerId: customerIdFilter } : {}),
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
          include: {
            customer: { select: { id: true, name: true, phone: true } },
            createdBy: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 300,
        }),
      ])

    const customerDues = customers
      .map((c) => {
        const openingDuePaisa = c.openings.reduce((s, o) => s + o.remainingAmountPaisa, 0)
        const salesDuePaisa = c.sales.reduce((s, x) => s + x.duePaisa, 0)
        const totalDuePaisa = openingDuePaisa + salesDuePaisa
        const overdueDuePaisa =
          c.openings.filter((o) => o.dueDate < today).reduce((s, o) => s + o.remainingAmountPaisa, 0) +
          c.sales.filter((x) => x.dueDate && x.dueDate < today).reduce((s, x) => s + x.duePaisa, 0)
        return {
          customerId: c.id,
          name: c.name,
          phone: c.phone,
          openingDuePaisa,
          salesDuePaisa,
          totalDuePaisa,
          overdueDuePaisa,
        }
      })
      .filter((c) => c.totalDuePaisa > 0)
      .sort((a, b) => b.totalDuePaisa - a.totalDuePaisa)

    const totalOutstandingDuePaisa = customerDues.reduce((s, c) => s + c.totalDuePaisa, 0)
    const totalCreditSalesPaisa = allBakiSales.reduce((s, x) => s + x.totalPaisa, 0)
    const totalDueCollectedPaisa = allDueCollections.reduce((s, p) => s + p.amountPaisa, 0)
    const todayDueCollectedPaisa = allDueCollections
      .filter((p) => dayKeyUTCOrLocal(p.createdAt) === today)
      .reduce((s, p) => s + p.amountPaisa, 0)

    const mapSale = (s: (typeof allBakiSales)[number]) => ({
      id: s.id,
      invoiceNumber: s.invoiceNumber,
      customerId: s.customerId,
      customerName: s.customer?.name || s.customerName || 'Customer',
      customerPhone: s.customer?.phone || s.customerPhone || '',
      totalPaisa: s.totalPaisa,
      paidCashPaisa: s.paidCashPaisa,
      paidPaisa: s.paidCashPaisa + s.paidBkashPaisa + s.paidCardPaisa + s.paidNagadPaisa + s.paidBankPaisa,
      duePaisa: s.duePaisa,
      dueDate: s.dueDate,
      createdAt: s.createdAt,
    })

    const mapPayment = (p: (typeof allDueCollections)[number]) => ({
      id: p.id,
      receiptNo: p.receiptNo,
      customerId: p.customerId,
      customerName: p.customer?.name || 'Customer',
      customerPhone: p.customer?.phone || '',
      method: p.method,
      amountPaisa: p.amountPaisa,
      note: p.note,
      createdAt: p.createdAt,
    })

    res.json({
      kpis: {
        totalOutstandingDuePaisa,
        totalCreditSalesPaisa,
        totalDueCollectedPaisa,
        todayDueCollectedPaisa,
        customersWithDuesCount: customerDues.length,
        totalCustomersCount: customers.length,
      },
      recentCreditSales: allBakiSales.slice(0, 12).map(mapSale),
      recentCollections: allDueCollections.slice(0, 12).map(mapPayment),
      customerDues,
      reportCreditSales: filteredCreditSales.map(mapSale),
      reportCollections: filteredCollections.map(mapPayment),
      reportLedger: filteredLedger.map((e) => ({
        id: e.id,
        customerId: e.customerId,
        customerName: e.customer.name,
        customerPhone: e.customer.phone,
        entryType: e.entryType,
        referenceId: e.referenceId,
        debitPaisa: e.debitPaisa,
        creditPaisa: e.creditPaisa,
        balanceAfterPaisa: e.balanceAfterPaisa,
        note: e.note,
        createdByName: e.createdBy?.fullName ?? '',
        createdAt: e.createdAt,
      })),
    })
  } catch (err) {
    next(err)
  }
})

customersBakiRouter.get('/customers/:id/ledger', requireAuth, async (req, res, next) => {
  try {
    if (!canViewCustomerLedger(req.authUser)) {
      return res.status(403).json({ error: 'Permission denied: Baki Khata ledger access required' })
    }

    const prisma = await getPrisma()
    const today = dayKeyUTCOrLocal()
    const customer = await prisma.customer.findUnique({
      where: { id: String(req.params.id) },
      include: {
        openings: { orderBy: [{ issuedDate: 'asc' }, { id: 'asc' }] },
        sales: {
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: {
            cashier: { select: { id: true, fullName: true } },
            items: { select: { id: true, productName: true, qtyMilli: true, unit: true, lineTotalPaisa: true } },
          },
        },
        payments: {
          where: { category: 'due_collection' },
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: {
            createdBy: { select: { fullName: true } },
            allocations: {
              include: {
                sale: { select: { invoiceNumber: true } },
                customerOpening: { select: { note: true, issuedDate: true } },
              },
            },
          },
        },
        ledgerEntries: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: {
            createdBy: { select: { fullName: true } },
          },
        },
      },
    })

    if (!customer) return res.status(404).json({ error: 'Customer not found' })

    const openOpenings = customer.openings.filter((o) => o.remainingAmountPaisa > 0)
    const dueSales = customer.sales.filter((s) => s.status === 'completed' && s.duePaisa > 0)
    const openingDuePaisa = openOpenings.reduce((s, o) => s + o.remainingAmountPaisa, 0)
    const salesDuePaisa = dueSales.reduce((s, x) => s + x.duePaisa, 0)
    const totalDuePaisa = openingDuePaisa + salesDuePaisa
    const overdueDuePaisa =
      openOpenings.filter((o) => o.dueDate < today).reduce((s, o) => s + o.remainingAmountPaisa, 0) +
      dueSales.filter((x) => x.dueDate && x.dueDate < today).reduce((s, x) => s + x.duePaisa, 0)

    const setting = await prisma.businessSetting.findUnique({ where: { id: 'default' } })
    res.json({
      customer: {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        address: customer.address,
        creditLimitPaisa: customer.creditLimitPaisa,
        creditDays: customer.creditDays ?? null,
        effectiveCreditDays: customer.creditDays ?? setting?.defaultCreditDays ?? 15,
        isDemo: customer.isDemo,
        isActive: customer.isActive,
        createdAt: customer.createdAt,
        openingDuePaisa,
        salesDuePaisa,
        totalDuePaisa,
        overdueDuePaisa,
        isOverdue: overdueDuePaisa > 0,
      },
      openings: customer.openings,
      dueSales: [...dueSales].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
      sales: customer.sales,
      payments: customer.payments,
      ledgerEntries: customer.ledgerEntries,
    })
  } catch (err) {
    next(err)
  }
})

customersBakiRouter.post('/customers', requireAuth, requirePermission('customers.manage'), async (req, res, next) => {
  try {
    const parsed = createCustomerSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid customer data' })

    const v = parsed.data
    const ip = getClientIp(req)
    const today = dayKeyUTCOrLocal()
    const creditLimitPaisa = toPaisa(v.creditLimit)
    const openingPaisa = toPaisa(v.openingBalance)

    const customOpeningDueDate = v.openingDueDate?.trim() || ''
    if (customOpeningDueDate && !isValidDateKey(customOpeningDueDate)) {
      return res.status(400).json({ error: 'Invalid opening due date format. Use YYYY-MM-DD.' })
    }

    const customer = await runWriteTx(async (tx) => {
      const setting = await tx.businessSetting.findUnique({ where: { id: 'default' } })
      const effectiveDays = v.creditDays !== null && v.creditDays !== undefined ? v.creditDays : (setting?.defaultCreditDays ?? 15)
      const defaultDueDate = addDaysKey(today, effectiveDays)
      const dueDate = customOpeningDueDate || defaultDueDate

      const created = await tx.customer.create({
        data: {
          name: v.name,
          phone: v.phone.trim(),
          address: v.address.trim(),
          creditLimitPaisa,
          creditDays: v.creditDays ?? null,
          isActive: true,
        },
      })

      if (openingPaisa > 0) {
        const opening = await tx.customerOpening.create({
          data: {
            customerId: created.id,
            originalAmountPaisa: openingPaisa,
            remainingAmountPaisa: openingPaisa,
            dueDate,
            note: v.openingNote?.trim() || 'Opening Baki balance',
            createdById: req.authUser!.id,
          },
        })
        await tx.customerLedgerEntry.create({
          data: {
            customerId: created.id,
            entryType: 'opening',
            referenceType: 'opening',
            referenceId: opening.id,
            debitPaisa: openingPaisa,
            creditPaisa: 0,
            balanceAfterPaisa: openingPaisa,
            note: opening.note,
            createdById: req.authUser!.id,
          },
        })
      }

      await writeActivity(
        tx,
        req.authUser!,
        'Customer created',
        'customer',
        created.id,
        `${created.name}${created.phone ? ` (${created.phone})` : ''}${openingPaisa > 0 ? ` • Opening ৳${(openingPaisa / 100).toFixed(2)}` : ''}`,
        ip,
      )
      return created
    })

    res.status(201).json({ customer })
  } catch (err) {
    const msg = String((err as Error).message ?? '')
    if ((err as { code?: string }).code === 'P2002' || /UNIQUE constraint failed.*Customer/i.test(msg)) {
      return res.status(409).json({ error: 'A customer with this phone number already exists' })
    }
    next(err)
  }
})

customersBakiRouter.patch('/customers/:id', requireAuth, async (req, res, next) => {
  try {
    const user = req.authUser!
    const canManageCustomers = user.role === 'owner' || user.permissions.includes('customers.manage')
    const canManageCredit = user.role === 'owner' || user.permissions.includes('credit.limits.manage')
    if (!canManageCustomers && !canManageCredit) {
      return res.status(403).json({ error: 'Permission denied: customer or credit limit access required' })
    }

    const parsed = updateCustomerSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update' })

    const v = parsed.data
    if (!canManageCustomers && (v.name !== undefined || v.phone !== undefined || v.address !== undefined || v.isActive !== undefined)) {
      return res.status(403).json({ error: 'Permission denied: only credit limit and due days can be modified' })
    }

    const ip = getClientIp(req)
    const updated = await runWriteTx(async (tx) => {
      const existing = await tx.customer.findUnique({ where: { id: String(req.params.id) } })
      if (!existing) throw new Error('Customer not found')

      const nextLimitPaisa = v.creditLimit !== undefined ? toPaisa(v.creditLimit) : existing.creditLimitPaisa
      const nextCreditDays = v.creditDays !== undefined ? v.creditDays : existing.creditDays

      const nextRow = await tx.customer.update({
        where: { id: existing.id },
        data: {
          name: v.name ?? existing.name,
          phone: v.phone !== undefined ? v.phone.trim() : existing.phone,
          address: v.address !== undefined ? v.address.trim() : existing.address,
          creditLimitPaisa: nextLimitPaisa,
          creditDays: nextCreditDays,
          isActive: v.isActive !== undefined ? v.isActive : existing.isActive,
        },
      })

      const creditChanged = nextLimitPaisa !== existing.creditLimitPaisa || nextCreditDays !== existing.creditDays
      const action = creditChanged && v.name === undefined ? 'Credit limit & due days updated' : 'Customer updated'
      const detail = creditChanged
        ? `${nextRow.name} • Limit ${nextLimitPaisa > 0 ? `৳${(nextLimitPaisa / 100).toFixed(2)}` : 'Unlimited'} • Due Days ${nextCreditDays ?? 'Default'}d`
        : nextRow.name

      await writeActivity(tx, req.authUser!, action, creditChanged && v.name === undefined ? 'credit_limit' : 'customer', nextRow.id, detail, ip)
      return nextRow
    })

    res.json({ customer: updated })
  } catch (err) {
    const msg = String((err as Error).message ?? '')
    if ((err as { code?: string }).code === 'P2002' || /UNIQUE constraint failed.*Customer/i.test(msg)) {
      return res.status(409).json({ error: 'A customer with this phone number already exists' })
    }
    if (/not found/i.test(msg)) return res.status(404).json({ error: msg })
    next(err)
  }
})

customersBakiRouter.post(
  '/customers/:id/opening',
  requireAuth,
  requirePermission('customers.manage'),
  async (req, res, next) => {
    try {
      const parsed = addOpeningSchema.safeParse(req.body)
      if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid opening balance' })

      const v = parsed.data
      const ip = getClientIp(req)
      const customDueDate = v.dueDate?.trim() || ''
      if (customDueDate && !isValidDateKey(customDueDate)) {
        return res.status(400).json({ error: 'Invalid due date format. Use YYYY-MM-DD.' })
      }
      const amountPaisa = toPaisa(v.amount)
      const today = dayKeyUTCOrLocal()

      const result = await runWriteTx(async (tx) => {
        const [customer, setting] = await Promise.all([
          tx.customer.findUnique({
            where: { id: String(req.params.id) },
            include: {
              openings: { where: { remainingAmountPaisa: { gt: 0 } } },
              sales: { where: { status: 'completed', duePaisa: { gt: 0 } } },
            },
          }),
          tx.businessSetting.findUnique({ where: { id: 'default' } }),
        ])
        if (!customer) throw new Error('Customer not found')

        const prevDuePaisa =
          customer.openings.reduce((s, o) => s + o.remainingAmountPaisa, 0) +
          customer.sales.reduce((s, x) => s + x.duePaisa, 0)
        const dueDate = customDueDate || addDaysKey(today, customer.creditDays ?? setting?.defaultCreditDays ?? 15)

        const opening = await tx.customerOpening.create({
          data: {
            customerId: customer.id,
            originalAmountPaisa: amountPaisa,
            remainingAmountPaisa: amountPaisa,
            dueDate,
            note: v.note?.trim() || 'Opening Baki balance',
            createdById: req.authUser!.id,
          },
        })

        const nextBalance = prevDuePaisa + amountPaisa
        await tx.customerLedgerEntry.create({
          data: {
            customerId: customer.id,
            entryType: 'opening',
            referenceType: 'opening',
            referenceId: opening.id,
            debitPaisa: amountPaisa,
            creditPaisa: 0,
            balanceAfterPaisa: nextBalance,
            note: opening.note,
            createdById: req.authUser!.id,
          },
        })

        await writeActivity(
          tx,
          req.authUser!,
          'Opening due added',
          'customer',
          customer.id,
          `${customer.name}: +৳${(amountPaisa / 100).toFixed(2)} (Balance ৳${(nextBalance / 100).toFixed(2)})`,
          ip,
        )

        return { opening, balanceAfterPaisa: nextBalance }
      })

      res.status(201).json(result)
    } catch (err) {
      const msg = (err as Error).message
      if (/not found/i.test(msg)) return res.status(404).json({ error: msg })
      next(err)
    }
  },
)

type PrismaClientOrTx = Awaited<ReturnType<typeof getPrisma>> | Parameters<Parameters<typeof runWriteTx>[0]>[0]

async function buildDueCollectionReceipt(prismaOrTx: PrismaClientOrTx, paymentId: string) {
  const payment = await prismaOrTx.payment.findUnique({
    where: { id: paymentId },
    include: {
      customer: { select: { id: true, name: true, phone: true, address: true } },
      createdBy: { select: { id: true, fullName: true } },
      allocations: {
        include: {
          sale: { select: { invoiceNumber: true } },
          customerOpening: { select: { note: true, issuedDate: true } },
        },
      },
    },
  })

  if (!payment || payment.direction !== 'inflow' || payment.category !== 'due_collection' || !payment.customer) {
    return null
  }

  const ledgerEntry = await prismaOrTx.customerLedgerEntry.findFirst({
    where: {
      customerId: payment.customer.id,
      referenceType: 'payment',
      referenceId: payment.receiptNo,
    },
    orderBy: { createdAt: 'desc' },
  })

  let remainingDuePaisa = ledgerEntry?.balanceAfterPaisa
  if (remainingDuePaisa === undefined) {
    const entriesUpTo = await prismaOrTx.customerLedgerEntry.findMany({
      where: {
        customerId: payment.customer.id,
        createdAt: { lte: payment.createdAt },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { debitPaisa: true, creditPaisa: true },
    })
    remainingDuePaisa = Math.max(
      0,
      entriesUpTo.reduce((acc, row) => acc + row.debitPaisa - row.creditPaisa, 0),
    )
  }

  const previousDuePaisa = remainingDuePaisa + payment.amountPaisa
  const allocations = payment.allocations.map((a) => ({
    targetType: (a.targetType === 'opening_balance' ? 'opening_balance' : 'sale') as 'opening_balance' | 'sale',
    label:
      a.targetType === 'opening_balance'
        ? a.customerOpening?.note || 'Opening Balance'
        : a.sale?.invoiceNumber || 'Credit Invoice',
    amountPaisa: a.amountPaisa,
  }))

  return {
    receiptNo: payment.receiptNo,
    method: payment.method,
    previousDuePaisa,
    collectedPaisa: payment.amountPaisa,
    remainingDuePaisa,
    note: payment.note,
    createdByName: payment.createdBy?.fullName ?? 'Staff',
    customer: {
      id: payment.customer.id,
      name: payment.customer.name,
      phone: payment.customer.phone,
      address: payment.customer.address,
    },
    allocations,
    payment: {
      id: payment.id,
      receiptNo: payment.receiptNo,
      direction: payment.direction,
      category: payment.category,
      method: payment.method,
      amountPaisa: payment.amountPaisa,
      note: payment.note,
      createdAt: payment.createdAt,
      createdBy: payment.createdBy ? { id: payment.createdBy.id, fullName: payment.createdBy.fullName } : undefined,
    },
  }
}

customersBakiRouter.get('/baki/collections/:id/receipt', requireAuth, async (req, res, next) => {
  try {
    if (!canViewCustomerLedger(req.authUser)) {
      return res.status(403).json({ error: 'Permission denied: Baki Khata access required' })
    }

    const prisma = await getPrisma()
    const receipt = await buildDueCollectionReceipt(prisma, String(req.params.id))
    if (!receipt) {
      return res.status(404).json({ error: 'Due collection receipt not found' })
    }

    res.json(receipt)
  } catch (err) {
    next(err)
  }
})

customersBakiRouter.post(
  '/customers/:id/collect',
  requireAuth,
  requirePermission('baki.collect'),
  async (req, res, next) => {
    try {
      const parsed = collectDueSchema.safeParse(req.body)
      if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid due collection' })

      const v = parsed.data
      const ip = getClientIp(req)
      const collectPaisa = toPaisa(v.amount)

      const result = await runWriteTx(async (tx) => {
        if (v.clientRequestId) {
          const dup = await tx.payment.findUnique({
            where: { clientRequestId: v.clientRequestId },
            select: { id: true },
          })
          if (dup) {
            const built = await buildDueCollectionReceipt(tx, dup.id)
            if (built) {
              return { idempotent: true, ...built }
            }
          }
        }

        const [customer, setting] = await Promise.all([
          tx.customer.findUnique({
            where: { id: String(req.params.id) },
            include: {
              openings: {
                where: { remainingAmountPaisa: { gt: 0 } },
                orderBy: [{ dueDate: 'asc' }, { issuedDate: 'asc' }, { id: 'asc' }],
              },
              sales: {
                where: { status: 'completed', duePaisa: { gt: 0 } },
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              },
            },
          }),
          tx.businessSetting.findUnique({ where: { id: 'default' } }),
        ])
        if (!customer) throw new Error('Customer not found')

        const enabledMethods = parseEnabledMethods(setting?.enabledPaymentMethodsJson)
        if (!enabledMethods.has(v.method)) {
          throw new Error(`Payment method "${v.method}" is disabled in Payment Settings`)
        }

        const totalOpeningDue = customer.openings.reduce((s, o) => s + o.remainingAmountPaisa, 0)
        const totalSalesDue = customer.sales.reduce((s, x) => s + x.duePaisa, 0)
        const previousDuePaisa = totalOpeningDue + totalSalesDue

        if (previousDuePaisa <= 0) {
          throw new Error('This customer has no outstanding Baki balance')
        }
        if (collectPaisa > previousDuePaisa) {
          throw new Error(
            `Collection amount (৳${(collectPaisa / 100).toFixed(2)}) exceeds customer due balance (৳${(previousDuePaisa / 100).toFixed(2)})`,
          )
        }

        const receiptNo = await nextSequence(tx, 'receipt', 'RCP')
        const payment = await tx.payment.create({
          data: {
            receiptNo,
            clientRequestId: v.clientRequestId || null,
            direction: 'inflow',
            category: 'due_collection',
            method: v.method,
            amountPaisa: collectPaisa,
            customerId: customer.id,
            saleId: null,
            note: v.note || `Due collection from ${customer.name}`,
            createdById: req.authUser!.id,
          },
        })

        let rem = collectPaisa
        const allocationsSummary: { targetType: 'opening_balance' | 'sale'; label: string; amountPaisa: number }[] = []

        const orderedSales = [...customer.sales]
        if (v.targetSaleId) {
          const idx = orderedSales.findIndex((s) => s.id === v.targetSaleId)
          if (idx === -1) {
            throw new Error('Selected invoice has no remaining Baki due for this customer')
          }
          if (idx > 0) {
            const [picked] = orderedSales.splice(idx, 1)
            orderedSales.unshift(picked)
          }
        }

        // If targetSaleId was selected explicitly, allocate to it first before FIFO openings
        if (v.targetSaleId && orderedSales[0]?.id === v.targetSaleId) {
          const pickedSale = orderedSales.shift()!
          const take = Math.min(rem, pickedSale.duePaisa)
          if (take > 0) {
            await tx.sale.update({
              where: { id: pickedSale.id },
              data: {
                duePaisa: pickedSale.duePaisa - take,
                ...(v.method === 'cash' ? { paidCashPaisa: pickedSale.paidCashPaisa + take } : {}),
                ...(v.method === 'bkash' ? { paidBkashPaisa: pickedSale.paidBkashPaisa + take } : {}),
                ...(v.method === 'card' ? { paidCardPaisa: pickedSale.paidCardPaisa + take } : {}),
                ...(v.method === 'nagad' ? { paidNagadPaisa: pickedSale.paidNagadPaisa + take } : {}),
                ...(v.method === 'bank' ? { paidBankPaisa: pickedSale.paidBankPaisa + take } : {}),
              },
            })
            await tx.paymentAllocation.create({
              data: {
                paymentId: payment.id,
                targetType: 'sale',
                saleId: pickedSale.id,
                amountPaisa: take,
              },
            })
            allocationsSummary.push({ targetType: 'sale', label: pickedSale.invoiceNumber, amountPaisa: take })
            rem -= take
          }
        }

        // FIFO 1: Opening balances
        for (const op of customer.openings) {
          if (rem <= 0) break
          const take = Math.min(rem, op.remainingAmountPaisa)
          if (take <= 0) continue

          await tx.customerOpening.update({
            where: { id: op.id },
            data: { remainingAmountPaisa: op.remainingAmountPaisa - take },
          })
          await tx.paymentAllocation.create({
            data: {
              paymentId: payment.id,
              targetType: 'opening_balance',
              customerOpeningId: op.id,
              amountPaisa: take,
            },
          })
          allocationsSummary.push({
            targetType: 'opening_balance',
            label: op.note || 'Opening Balance',
            amountPaisa: take,
          })
          rem -= take
        }

        // FIFO 2: Unpaid credit sales
        for (const s of orderedSales) {
          if (rem <= 0) break
          const take = Math.min(rem, s.duePaisa)
          if (take <= 0) continue

          await tx.sale.update({
            where: { id: s.id },
            data: {
              duePaisa: s.duePaisa - take,
              ...(v.method === 'cash' ? { paidCashPaisa: s.paidCashPaisa + take } : {}),
              ...(v.method === 'bkash' ? { paidBkashPaisa: s.paidBkashPaisa + take } : {}),
              ...(v.method === 'card' ? { paidCardPaisa: s.paidCardPaisa + take } : {}),
              ...(v.method === 'nagad' ? { paidNagadPaisa: s.paidNagadPaisa + take } : {}),
              ...(v.method === 'bank' ? { paidBankPaisa: s.paidBankPaisa + take } : {}),
            },
          })
          await tx.paymentAllocation.create({
            data: {
              paymentId: payment.id,
              targetType: 'sale',
              saleId: s.id,
              amountPaisa: take,
            },
          })
          allocationsSummary.push({ targetType: 'sale', label: s.invoiceNumber, amountPaisa: take })
          rem -= take
        }

        const remainingDuePaisa = previousDuePaisa - collectPaisa
        const allocText = allocationsSummary.map((a) => `${a.label} (৳${(a.amountPaisa / 100).toFixed(2)})`).join(', ')

        await tx.customerLedgerEntry.create({
          data: {
            customerId: customer.id,
            entryType: 'payment',
            referenceType: 'payment',
            referenceId: payment.receiptNo,
            debitPaisa: 0,
            creditPaisa: collectPaisa,
            balanceAfterPaisa: remainingDuePaisa,
            note: v.note ? `${v.note} • ${allocText}` : `Payment ${payment.receiptNo} via ${v.method.toUpperCase()} • ${allocText}`,
            createdById: req.authUser!.id,
          },
        })

        await writeActivity(
          tx,
          req.authUser!,
          'Baki due collected',
          'customer',
          customer.id,
          `${customer.name}: collected ৳${(collectPaisa / 100).toFixed(2)} via ${v.method.toUpperCase()} (${receiptNo})`,
          ip,
        )

        return {
          idempotent: false,
          payment,
          receiptNo: payment.receiptNo,
          note: payment.note,
          createdByName: req.authUser!.fullName,
          customer: { id: customer.id, name: customer.name, phone: customer.phone, address: customer.address },
          method: v.method,
          previousDuePaisa,
          collectedPaisa: collectPaisa,
          remainingDuePaisa,
          allocations: allocationsSummary,
        }
      })

      res.status(result.idempotent ? 200 : 201).json(result)
    } catch (err) {
      const msg = (err as Error).message
      if (/not found|disabled|no outstanding|exceeds|Selected invoice/i.test(msg)) return res.status(400).json({ error: msg })
      next(err)
    }
  },
)

// ---------------- CREDIT LIMIT OVERRIDE REQUESTS ----------------
customersBakiRouter.get('/credit-overrides', requireAuth, async (req, res, next) => {
  try {
    const user = req.authUser!
    const canReview =
      user.role === 'owner' ||
      user.role === 'admin' ||
      user.permissions.includes('credit.overrides.approve') ||
      user.permissions.includes('credit.limits.manage')
    const canViewOwn = canReview || user.permissions.includes('baki.collect') || user.permissions.includes('pos.sell')
    if (!canViewOwn) {
      return res.status(403).json({ error: 'Permission denied' })
    }

    const prisma = await getPrisma()
    const statusFilter = String(req.query.status ?? 'all').trim()
    const q = String(req.query.q ?? '').trim().toLowerCase()

    const whereClause: Record<string, unknown> = {}
    if (!canReview) {
      whereClause.requestedById = user.id
    }
    if (statusFilter !== 'all' && ['pending', 'approved', 'rejected', 'used'].includes(statusFilter)) {
      whereClause.status = statusFilter
    }

    const [allRows, countsRaw] = await Promise.all([
      prisma.creditOverrideRequest.findMany({
        where: whereClause,
        include: {
          customer: { select: { id: true, name: true, phone: true, creditLimitPaisa: true, creditDays: true } },
          requestedBy: { select: { id: true, fullName: true, username: true } },
          reviewedBy: { select: { id: true, fullName: true, username: true } },
        },
        orderBy: [{ createdAt: 'desc' }],
        take: 200,
      }),
      prisma.creditOverrideRequest.groupBy({
        by: ['status'],
        where: canReview ? undefined : { requestedById: user.id },
        _count: { _all: true },
      }),
    ])

    const filtered = q
      ? allRows.filter(
          (r) =>
            r.requestNo.toLowerCase().includes(q) ||
            r.customer.name.toLowerCase().includes(q) ||
            r.customer.phone.toLowerCase().includes(q) ||
            r.requestedBy.fullName.toLowerCase().includes(q) ||
            r.reason.toLowerCase().includes(q),
        )
      : allRows

    const countMap = new Map(countsRaw.map((c) => [c.status, c._count._all]))
    const pending = countMap.get('pending') ?? 0
    const approved = countMap.get('approved') ?? 0
    const rejected = countMap.get('rejected') ?? 0
    const used = countMap.get('used') ?? 0

    res.json({
      requests: filtered,
      counts: {
        pending,
        approved,
        rejected,
        used,
        total: pending + approved + rejected + used,
      },
    })
  } catch (err) {
    next(err)
  }
})

customersBakiRouter.post('/credit-overrides', requireAuth, async (req, res, next) => {
  try {
    const user = req.authUser!
    const allowed =
      user.role === 'owner' ||
      user.role === 'admin' ||
      user.permissions.includes('pos.sell') ||
      user.permissions.includes('baki.collect') ||
      user.permissions.includes('credit.overrides.approve')
    if (!allowed) return res.status(403).json({ error: 'Permission denied' })

    const parsed = creditOverrideCreateSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' })

    const v = parsed.data
    const ip = getClientIp(req)
    const saleAmountPaisa = toPaisa(v.saleAmount)
    const paidAmountPaisa = toPaisa(v.paidAmount)
    const requestedDuePaisa = toPaisa(v.requestedDue)

    const created = await runWriteTx(async (tx) => {
      const cust = await tx.customer.findUnique({
        where: { id: v.customerId },
        include: {
          openings: { where: { remainingAmountPaisa: { gt: 0 } } },
          sales: { where: { status: 'completed', duePaisa: { gt: 0 } } },
        },
      })
      if (!cust || !cust.isActive) throw new Error('Customer not found or inactive')

      const currentDuePaisa =
        cust.openings.reduce((s, o) => s + o.remainingAmountPaisa, 0) +
        cust.sales.reduce((s, x) => s + x.duePaisa, 0)
      const projectedDuePaisa = currentDuePaisa + requestedDuePaisa
      const excessAmountPaisa =
        cust.creditLimitPaisa > 0 ? Math.max(0, projectedDuePaisa - cust.creditLimitPaisa) : 0

      const requestNo = await nextSequence(tx, 'credit_override', 'OVR')
      const reqRow = await tx.creditOverrideRequest.create({
        data: {
          requestNo,
          customerId: cust.id,
          requestedById: user.id,
          saleAmountPaisa,
          paidAmountPaisa,
          requestedDuePaisa,
          currentDuePaisa,
          creditLimitPaisa: cust.creditLimitPaisa,
          projectedDuePaisa,
          excessAmountPaisa,
          reason: v.reason || `Baki sale exceeds credit limit for ${cust.name}`,
          status: 'pending',
        },
        include: {
          customer: { select: { id: true, name: true, phone: true, creditLimitPaisa: true, creditDays: true } },
          requestedBy: { select: { id: true, fullName: true, username: true } },
        },
      })

      await writeActivity(
        tx,
        user,
        'Credit override requested',
        'credit_override',
        reqRow.id,
        `${requestNo} • ${cust.name}: Requested due ৳${(requestedDuePaisa / 100).toFixed(2)} (Limit ৳${(cust.creditLimitPaisa / 100).toFixed(2)})`,
        ip,
      )
      return reqRow
    })

    res.status(201).json({ request: created })
  } catch (err) {
    const msg = (err as Error).message
    if (/not found|inactive/i.test(msg)) return res.status(400).json({ error: msg })
    next(err)
  }
})

customersBakiRouter.post(
  '/credit-overrides/:id/approve',
  requireAuth,
  requirePermission('credit.overrides.approve'),
  async (req, res, next) => {
    try {
      const parsed = creditOverrideReviewSchema.safeParse(req.body ?? {})
      if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' })

      const v = parsed.data
      const ip = getClientIp(req)
      const updated = await runWriteTx(async (tx) => {
        const existing = await tx.creditOverrideRequest.findUnique({
          where: { id: String(req.params.id) },
          include: { customer: { select: { name: true } } },
        })
        if (!existing) throw new Error('Credit override request not found')
        if (existing.status !== 'pending') {
          throw new Error(`Request is already ${existing.status}`)
        }

        const expiresAt = new Date(Date.now() + v.validHours * 60 * 60 * 1000)
        const row = await tx.creditOverrideRequest.update({
          where: { id: existing.id },
          data: {
            status: 'approved',
            reviewedById: req.authUser!.id,
            reviewNote: v.reviewNote || 'Approved by Admin',
            reviewedAt: new Date(),
            expiresAt,
          },
          include: {
            customer: { select: { id: true, name: true, phone: true, creditLimitPaisa: true, creditDays: true } },
            requestedBy: { select: { id: true, fullName: true, username: true } },
            reviewedBy: { select: { id: true, fullName: true, username: true } },
          },
        })

        await writeActivity(
          tx,
          req.authUser!,
          'Credit override approved',
          'credit_override',
          row.id,
          `${row.requestNo} approved for ${existing.customer.name} (Due ৳${(row.requestedDuePaisa / 100).toFixed(2)})`,
          ip,
        )
        return row
      })

      res.json({ request: updated })
    } catch (err) {
      const msg = (err as Error).message
      if (/not found|already/i.test(msg)) return res.status(400).json({ error: msg })
      next(err)
    }
  },
)

customersBakiRouter.post(
  '/credit-overrides/:id/reject',
  requireAuth,
  requirePermission('credit.overrides.approve'),
  async (req, res, next) => {
    try {
      const parsed = creditOverrideReviewSchema.safeParse(req.body ?? {})
      if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' })

      const v = parsed.data
      const ip = getClientIp(req)
      const updated = await runWriteTx(async (tx) => {
        const existing = await tx.creditOverrideRequest.findUnique({
          where: { id: String(req.params.id) },
          include: { customer: { select: { name: true } } },
        })
        if (!existing) throw new Error('Credit override request not found')
        if (existing.status !== 'pending') {
          throw new Error(`Request is already ${existing.status}`)
        }

        const row = await tx.creditOverrideRequest.update({
          where: { id: existing.id },
          data: {
            status: 'rejected',
            reviewedById: req.authUser!.id,
            reviewNote: v.reviewNote || 'Rejected by Admin',
            reviewedAt: new Date(),
          },
          include: {
            customer: { select: { id: true, name: true, phone: true, creditLimitPaisa: true, creditDays: true } },
            requestedBy: { select: { id: true, fullName: true, username: true } },
            reviewedBy: { select: { id: true, fullName: true, username: true } },
          },
        })

        await writeActivity(
          tx,
          req.authUser!,
          'Credit override rejected',
          'credit_override',
          row.id,
          `${row.requestNo} rejected for ${existing.customer.name}${v.reviewNote ? ` • ${v.reviewNote}` : ''}`,
          ip,
        )
        return row
      })

      res.json({ request: updated })
    } catch (err) {
      const msg = (err as Error).message
      if (/not found|already/i.test(msg)) return res.status(400).json({ error: msg })
      next(err)
    }
  },
)
