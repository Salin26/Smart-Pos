import { hashPasswordAsync } from './auth'
import { getPrisma, nextSequence, runWriteTx } from './db'
import {
  addDaysKey,
  calcLineCogsPaisa,
  calcLineTotalPaisa,
  calcPercentDiscountPaisa,
  dayKeyUTCOrLocal,
  roundHalfUpBigInt,
  toMilli,
  toPaisa,
} from './money'

const ACTIVITY_SEED_KEY = 'grocery_realistic_activity_v1'

type PayMethod = 'cash' | 'bkash' | 'card' | 'nagad' | 'bank'

interface NewCustomerDef {
  name: string
  phone: string
  address: string
  creditLimit: number
  creditDays: number | null
}

const ADDITIONAL_CUSTOMERS: NewCustomerDef[] = [
  { name: 'Kamrul Hasan', phone: '01721-334101', address: 'House 14, Road 6, Mirpur-10, Dhaka', creditLimit: 12000, creditDays: 15 },
  { name: 'Farhana Yasmin', phone: '01822-334102', address: 'Flat 3B, Uttara Sector-7, Dhaka', creditLimit: 8000, creditDays: 15 },
  { name: 'Shafiqul Islam', phone: '01923-334103', address: '22/A Tajmahal Road, Mohammadpur, Dhaka', creditLimit: 15000, creditDays: 30 },
  { name: 'Naimur Rahman', phone: '01724-334104', address: 'Badda Link Road, Gulshan, Dhaka', creditLimit: 10000, creditDays: 15 },
  { name: 'Taslima Begum', phone: '01625-334105', address: '45 Rampura Bazar Lane, Dhaka', creditLimit: 6000, creditDays: 10 },
  { name: 'Ashraful Alam', phone: '01726-334106', address: '18 Khilgaon Taltola, Dhaka', creditLimit: 14000, creditDays: 20 },
  { name: 'Mizanur Rahman', phone: '01827-334107', address: '92 Dhanmondi Road 8A, Dhaka', creditLimit: 18000, creditDays: 30 },
  { name: 'Sabina Akter', phone: '01928-334108', address: 'House 7, Banani Block-C, Dhaka', creditLimit: 7000, creditDays: 15 },
  { name: 'Jahangir Alam', phone: '01729-334109', address: '31 Motijheel Commercial Area, Dhaka', creditLimit: 16000, creditDays: 20 },
  { name: 'Roksana Parvin', phone: '01830-334110', address: '11/C Jatrabari Chowrasta, Dhaka', creditLimit: 5000, creditDays: 10 },
  { name: 'Tariqul Haque', phone: '01931-334111', address: '64 Indira Road, Farmgate, Dhaka', creditLimit: 11000, creditDays: 15 },
  { name: 'Nasrin Sultana', phone: '01732-334112', address: '29 Lalmatia Block-D, Dhaka', creditLimit: 9000, creditDays: 15 },
  { name: 'Belal Hossain', phone: '01633-334113', address: '102 Station Road, Tongi, Gazipur', creditLimit: 12000, creditDays: 20 },
  { name: 'Marufa Khatun', phone: '01834-334114', address: '17 Shyamoli Square Lane, Dhaka', creditLimit: 6500, creditDays: 10 },
  { name: 'Habibur Rahman', phone: '01735-334115', address: '88 Chashara Balur Math, Narayanganj', creditLimit: 15000, creditDays: 30 },
  { name: 'Sharmin Akhter', phone: '01936-334116', address: '53 Pallabi Mirpur-11, Dhaka', creditLimit: 8500, creditDays: 15 },
  { name: 'Rezaul Karim', phone: '01737-334117', address: '41 Bashundhara R/A Block-B, Dhaka', creditLimit: 20000, creditDays: 30 },
  { name: 'Monira Chowdhury', phone: '01838-334118', address: '12/2 Moghbazar Wireless Gate, Dhaka', creditLimit: 7500, creditDays: 15 },
]

// Safe timestamp builder strictly inside the intended local/UTC calendar date and <= current time - 60s
function makeSafeDate(dayKey: string, hour: number, minute: number, second = 0): Date {
  const safeMsLimit = Date.now() - 60_000
  const candidate = new Date(
    `${dayKey}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}.000`,
  )
  if (candidate.getTime() <= safeMsLimit) return candidate

  // Clamp within the same calendar day before now (for "today" timestamps)
  const dayStart = new Date(`${dayKey}T00:01:00.000`).getTime()
  const clamped = Math.max(dayStart, safeMsLimit - ((23 - hour) * 60 + (60 - minute)) * 2_000)
  return new Date(Math.min(clamped, safeMsLimit))
}

function createRng(seed = 20261216) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

export async function seedRealisticActivityIfNeeded(prismaArg?: Awaited<ReturnType<typeof getPrisma>>) {
  const prisma = prismaArg ?? (await getPrisma())
  const done = await prisma.sequenceCounter.findUnique({ where: { name: ACTIVITY_SEED_KEY } })
  if (done) return

  const productCount = await prisma.product.count({ where: { isActive: true } })
  if (productCount === 0) return

  const staffPasswordHash = await hashPasswordAsync('123456')

  await runWriteTx(async (tx) => {
    const insideDone = await tx.sequenceCounter.findUnique({ where: { name: ACTIVITY_SEED_KEY } })
    if (insideDone) return

    const rng = createRng(20261117)
    const randInt = (min: number, max: number) => Math.floor(rng() * (max - min + 1)) + min
    const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)]

    // 1. Clean up any temporary test user/logs if present & unreferenced
    const leftoverTestManagers = await tx.user.findMany({
      where: { username: { startsWith: '__test_' } },
      select: { id: true },
    })
    for (const tm of leftoverTestManagers) {
      const refs =
        (await tx.sale.count({ where: { cashierId: tm.id } })) +
        (await tx.purchase.count({ where: { createdById: tm.id } })) +
        (await tx.payment.count({ where: { createdById: tm.id } })) +
        (await tx.expense.count({ where: { createdById: tm.id } })) +
        (await tx.returnRecord.count({ where: { processedById: tm.id } }))
      if (refs === 0) {
        await tx.session.deleteMany({ where: { userId: tm.id } })
        await tx.activityLog.deleteMany({ where: { userId: tm.id } })
        await tx.user.delete({ where: { id: tm.id } })
      }
    }
    await tx.activityLog.deleteMany({
      where: {
        OR: [
          { userName: { startsWith: 'Test ' } },
          { detail: { contains: 'INV-00002' } },
        ],
      },
    })

    // 2. Ensure realistic store staff accounts exist alongside Owner & Admin
    const [ownerUser, adminUser, managerRole, cashierRole] = await Promise.all([
      tx.user.findFirst({ where: { role: { name: 'owner' }, isActive: true } }),
      tx.user.findFirst({ where: { role: { name: 'admin' }, isActive: true } }),
      tx.role.findUnique({ where: { name: 'manager' } }),
      tx.role.findUnique({ where: { name: 'cashier' } }),
    ])
    if (!ownerUser) return

    let managerUser = await tx.user.findFirst({ where: { role: { name: 'manager' }, isActive: true } })
    if (!managerUser && managerRole) {
      managerUser = await tx.user.create({
        data: {
          fullName: 'Imran Hossain',
          username: 'imran',
          email: 'imran@smartbaki.local',
          phone: '01710-440201',
          passwordHash: staffPasswordHash.hash,
          passwordSalt: staffPasswordHash.salt,
          roleId: managerRole.id,
          isActive: true,
          mustChangePassword: false,
        },
      })
    }

    let cashierUser = await tx.user.findFirst({ where: { role: { name: 'cashier' }, isActive: true } })
    if (!cashierUser && cashierRole) {
      cashierUser = await tx.user.create({
        data: {
          fullName: 'Sajib Chowdhury',
          username: 'sajib',
          email: 'sajib@smartbaki.local',
          phone: '01810-440202',
          passwordHash: staffPasswordHash.hash,
          passwordSalt: staffPasswordHash.salt,
          roleId: cashierRole.id,
          isActive: true,
          mustChangePassword: false,
        },
      })
    }

    const salesStaff = [cashierUser ?? ownerUser, cashierUser ?? ownerUser, managerUser ?? ownerUser, ownerUser]
    const supervisorUser = adminUser ?? managerUser ?? ownerUser

    // 3. Backdate existing opening batches & initial customers to 2026-11-15 for chronological FIFO
    const initTime = new Date('2026-11-15T09:00:00.000Z')
    await tx.inventoryBatch.updateMany({
      where: { batchNo: { startsWith: 'GRC-INIT-' } },
      data: { receivedAt: initTime, createdAt: initTime },
    })
    await tx.stockMovement.updateMany({
      where: { referenceType: 'starter_catalog' },
      data: { createdAt: initTime },
    })
    // Ensure one dairy batch triggers an authentic Expiring Soon alert (~20 days from 2026-12-16)
    await tx.inventoryBatch.updateMany({
      where: { batchNo: 'GRC-INIT-001' },
      data: { expiryDate: '2027-01-05' },
    })
    await tx.customer.updateMany({
      where: { createdAt: { gt: new Date('2026-11-16T00:00:00.000Z') } },
      data: { createdAt: initTime },
    })

    // 4. Add 18 realistic Bangladeshi customers (total ~28 customers)
    for (const c of ADDITIONAL_CUSTOMERS) {
      const exists = await tx.customer.findFirst({ where: { phone: c.phone } })
      if (exists) continue
      await tx.customer.create({
        data: {
          name: c.name,
          phone: c.phone,
          address: c.address,
          creditLimitPaisa: toPaisa(c.creditLimit),
          creditDays: c.creditDays,
          isDemo: false,
          isActive: true,
          createdAt: new Date('2026-11-15T10:15:00.000Z'),
        },
      })
    }

    // Load all active products, suppliers, and customers
    const [products, suppliers, customers] = await Promise.all([
      tx.product.findMany({
        where: { isActive: true },
        include: {
          batches: {
            where: { remainingQtyMilli: { gt: 0 } },
            orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }],
          },
        },
        orderBy: { sku: 'asc' },
      }),
      tx.supplier.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
      tx.customer.findMany({
        where: { isActive: true },
        include: {
          openings: { where: { remainingAmountPaisa: { gt: 0 } } },
          sales: { where: { status: 'completed', duePaisa: { gt: 0 } } },
        },
        orderBy: { name: 'asc' },
      }),
    ])

    const prodBySku = new Map(products.map((p) => [p.sku, p]))
    const supplierByName = (substr: string) =>
      suppliers.find((s) => s.name.toLowerCase().includes(substr.toLowerCase())) ?? suppliers[0]

    // Track mutable in-memory FIFO batch list per productId
    interface LiveBatch {
      id: string
      productId: string
      remainingQtyMilli: number
      unitCostPaisa: number
      unitPricePaisa: number
      receivedAt: Date
    }
    const batchesByProduct = new Map<string, LiveBatch[]>()
    for (const p of products) {
      batchesByProduct.set(
        p.id,
        p.batches.map((b) => ({
          id: b.id,
          productId: p.id,
          remainingQtyMilli: b.remainingQtyMilli,
          unitCostPaisa: b.unitCostPaisa,
          unitPricePaisa:
            p.discountedPricePaisa !== null && p.discountedPricePaisa > 0 && p.discountedPricePaisa < b.unitPricePaisa
              ? p.discountedPricePaisa
              : b.unitPricePaisa,
          receivedAt: b.receivedAt,
        })),
      )
    }

    const totalAvailMilli = (productId: string) =>
      (batchesByProduct.get(productId) ?? []).reduce((s, b) => s + b.remainingQtyMilli, 0)

    // Track customer running ledger balance and open receivables chronologically
    const custBalanceMap = new Map<string, number>()
    const custOpenOpenings = new Map<string, { id: string; note: string; remainingPaisa: number }[]>()
    const custOpenSales = new Map<
      string,
      {
        id: string
        invoiceNumber: string
        duePaisa: number
        paidCashPaisa: number
        paidBkashPaisa: number
        paidCardPaisa: number
        paidNagadPaisa: number
        paidBankPaisa: number
      }[]
    >()

    for (const c of customers) {
      const opSum = c.openings.reduce((s, o) => s + o.remainingAmountPaisa, 0)
      const sSum = c.sales.reduce((s, x) => s + x.duePaisa, 0)
      custBalanceMap.set(c.id, opSum + sSum)
      custOpenOpenings.set(
        c.id,
        c.openings.map((o) => ({ id: o.id, note: o.note, remainingPaisa: o.remainingAmountPaisa })),
      )
      custOpenSales.set(
        c.id,
        c.sales.map((s) => ({
          id: s.id,
          invoiceNumber: s.invoiceNumber,
          duePaisa: s.duePaisa,
          paidCashPaisa: s.paidCashPaisa,
          paidBkashPaisa: s.paidBkashPaisa,
          paidCardPaisa: s.paidCardPaisa,
          paidNagadPaisa: s.paidNagadPaisa,
          paidBankPaisa: s.paidBankPaisa,
        })),
      )
    }

    // 5. Historical Opening Balances (Nov 13 - Nov 15) on 3 customers for aging & ledger richness
    const custByName = (substr: string) =>
      customers.find((c) => c.name.toLowerCase().includes(substr.toLowerCase())) ?? customers[0]

    const openingSeeds = [
      { customer: custByName('Karim Ahmed'), day: '2026-11-12', dueDate: '2026-11-27', taka: 1450, note: 'Previous month grocery Khata balance' },
      { customer: custByName('Shafiqul Islam'), day: '2026-11-14', dueDate: '2026-12-02', taka: 2200, note: 'Brought forward household Baki' },
      { customer: custByName('Belal Hossain'), day: '2026-11-15', dueDate: '2026-12-08', taka: 980, note: 'Opening Baki balance' },
    ]
    for (const opSeed of openingSeeds) {
      const amtPaisa = toPaisa(opSeed.taka)
      const dt = makeSafeDate(opSeed.day, 10, 30)
      const opRow = await tx.customerOpening.create({
        data: {
          customerId: opSeed.customer.id,
          originalAmountPaisa: amtPaisa,
          remainingAmountPaisa: amtPaisa,
          issuedDate: dt,
          dueDate: opSeed.dueDate,
          note: opSeed.note,
          isDemo: false,
          createdById: ownerUser.id,
          createdAt: dt,
        },
      })
      const nextBal = (custBalanceMap.get(opSeed.customer.id) ?? 0) + amtPaisa
      custBalanceMap.set(opSeed.customer.id, nextBal)
      custOpenOpenings.get(opSeed.customer.id)!.push({
        id: opRow.id,
        note: opRow.note,
        remainingPaisa: amtPaisa,
      })
      await tx.customerLedgerEntry.create({
        data: {
          customerId: opSeed.customer.id,
          entryType: 'opening',
          referenceType: 'opening',
          referenceId: opRow.id,
          debitPaisa: amtPaisa,
          creditPaisa: 0,
          balanceAfterPaisa: nextBal,
          note: opSeed.note,
          isDemo: false,
          createdById: ownerUser.id,
          createdAt: dt,
        },
      })
    }

    // 6. Supplier Purchase Schedule across 2026-11-16 .. 2026-12-15
    interface PurchasePlan {
      day: string
      hour: number
      supplierKey: string
      orderStatus: 'received' | 'ordered'
      method: PayMethod
      note: string
      lines: { sku: string; qty: number; expiry?: string }[]
    }

    const purchaseSchedule: PurchasePlan[] = [
      {
        day: '2026-11-16',
        hour: 9,
        supplierKey: 'Padma',
        orderStatus: 'received',
        method: 'bank',
        note: 'Mid-November staples restock',
        lines: [
          { sku: 'GRC-007', qty: 45, expiry: '2027-09-15' },
          { sku: 'GRC-010', qty: 50, expiry: '2027-10-20' },
          { sku: 'GRC-014', qty: 45, expiry: '2027-08-30' },
          { sku: 'GRC-008', qty: 40, expiry: '2028-02-01' },
        ],
      },
      {
        day: '2026-11-19',
        hour: 8,
        supplierKey: 'Dhaka Dairy & Bakery',
        orderStatus: 'received',
        method: 'cash',
        note: 'Fresh dairy & UHT milk delivery',
        lines: [
          { sku: 'GRC-001', qty: 35, expiry: '2027-01-22' },
          { sku: 'GRC-002', qty: 40, expiry: '2027-06-15' },
          { sku: 'GRC-003', qty: 25, expiry: '2027-01-25' },
          { sku: 'GRC-004', qty: 45, expiry: '2027-07-10' },
        ],
      },
      {
        day: '2026-11-22',
        hour: 10,
        supplierKey: 'Bengal Beverage',
        orderStatus: 'received',
        method: 'bkash',
        note: 'Soft drinks & mango beverage replenishment',
        lines: [
          { sku: 'GRC-015', qty: 40, expiry: '2027-06-30' },
          { sku: 'GRC-017', qty: 45, expiry: '2027-07-15' },
          { sku: 'GRC-018', qty: 40, expiry: '2027-07-20' },
          { sku: 'GRC-019', qty: 35, expiry: '2027-07-20' },
        ],
      },
      {
        day: '2026-11-25',
        hour: 11,
        supplierKey: 'Olympic & Danish',
        orderStatus: 'received',
        method: 'cash',
        note: 'Biscuits & snacks bulk carton',
        lines: [
          { sku: 'GRC-020', qty: 60, expiry: '2027-08-01' },
          { sku: 'GRC-021', qty: 50, expiry: '2027-08-01' },
          { sku: 'GRC-022', qty: 30, expiry: '2027-08-15' },
          { sku: 'GRC-023', qty: 25, expiry: '2027-08-15' },
          { sku: 'GRC-025', qty: 65, expiry: '2027-05-30' },
        ],
      },
      {
        day: '2026-11-28',
        hour: 9,
        supplierKey: 'Bangla Spice & Tea',
        orderStatus: 'received',
        method: 'cash',
        note: 'Spice packets & noodles delivery',
        lines: [
          { sku: 'GRC-011', qty: 25, expiry: '2027-11-10' },
          { sku: 'GRC-012', qty: 25, expiry: '2027-11-10' },
          { sku: 'GRC-026', qty: 25, expiry: '2027-09-01' },
        ],
      },
      {
        day: '2026-12-02',
        hour: 9,
        supplierKey: 'Padma',
        orderStatus: 'received',
        method: 'bank',
        note: 'Early December high-demand staples stock-in',
        lines: [
          { sku: 'GRC-007', qty: 40, expiry: '2027-10-15' },
          { sku: 'GRC-009', qty: 35, expiry: '2028-03-01' },
          { sku: 'GRC-010', qty: 45, expiry: '2027-11-20' },
          { sku: 'GRC-014', qty: 40, expiry: '2027-09-25' },
        ],
      },
      {
        day: '2026-12-05',
        hour: 8,
        supplierKey: 'Dhaka Dairy & Beverage',
        orderStatus: 'received',
        method: 'bkash',
        note: 'Dairy & flavored milk restock',
        lines: [
          { sku: 'GRC-001', qty: 30, expiry: '2027-01-28' },
          { sku: 'GRC-002', qty: 35, expiry: '2027-07-05' },
          { sku: 'GRC-004', qty: 40, expiry: '2027-08-05' },
          { sku: 'GRC-006', qty: 35, expiry: '2027-06-20' },
        ],
      },
      {
        day: '2026-12-08',
        hour: 10,
        supplierKey: 'Bengal Beverage',
        orderStatus: 'received',
        method: 'cash',
        note: 'Cold drinks & laundry care replenishment',
        lines: [
          { sku: 'GRC-017', qty: 35, expiry: '2027-08-10' },
          { sku: 'GRC-018', qty: 35, expiry: '2027-08-12' },
          { sku: 'GRC-028', qty: 30, expiry: '2028-06-01' },
          { sku: 'GRC-029', qty: 30, expiry: '2028-05-01' },
        ],
      },
      {
        day: '2026-12-11',
        hour: 11,
        supplierKey: 'Bangla Spice & Masala',
        orderStatus: 'received',
        method: 'cash',
        note: 'Kitchen spices & snack replenishment',
        lines: [
          { sku: 'GRC-011', qty: 20, expiry: '2027-12-01' },
          { sku: 'GRC-012', qty: 20, expiry: '2027-12-01' },
          { sku: 'GRC-020', qty: 40, expiry: '2027-09-01' },
          { sku: 'GRC-026', qty: 20, expiry: '2027-10-01' },
        ],
      },
      {
        day: '2026-12-13',
        hour: 10,
        supplierKey: 'Padma',
        orderStatus: 'received',
        method: 'bank',
        note: 'Mid-December staples & beverage top-up',
        lines: [
          { sku: 'GRC-010', qty: 30, expiry: '2027-12-15' },
          { sku: 'GRC-014', qty: 25, expiry: '2027-10-10' },
          { sku: 'GRC-015', qty: 30, expiry: '2027-07-30' },
          { sku: 'GRC-019', qty: 25, expiry: '2027-08-25' },
        ],
      },
      // 2 pending POs (ordered, awaiting delivery for low-stock items)
      {
        day: '2026-12-14',
        hour: 15,
        supplierKey: 'Bangla Spice & Masala',
        orderStatus: 'ordered',
        method: 'cash',
        note: 'Pending PO for low-stock masala & winter care',
        lines: [
          { sku: 'GRC-013', qty: 30 },
          { sku: 'GRC-027', qty: 25 },
        ],
      },
      {
        day: '2026-12-15',
        hour: 16,
        supplierKey: 'Dhaka Dairy & Bakery',
        orderStatus: 'ordered',
        method: 'bkash',
        note: 'Pending PO for dairy & malt drink restock',
        lines: [
          { sku: 'GRC-005', qty: 25 },
          { sku: 'GRC-016', qty: 20 },
          { sku: 'GRC-024', qty: 15 },
        ],
      },
    ]

    const purchasesByDay = new Map<string, PurchasePlan[]>()
    for (const p of purchaseSchedule) {
      const list = purchasesByDay.get(p.day) ?? []
      list.push(p)
      purchasesByDay.set(p.day, list)
    }

    const executePurchase = async (plan: PurchasePlan) => {
      const supplier = supplierByName(plan.supplierKey)
      const dt = makeSafeDate(plan.day, plan.hour, randInt(10, 45))
      const purchaseNo = await nextSequence(tx, 'purchase', 'PUR')
      const actor = managerUser ?? ownerUser

      let subtotalPaisa = 0
      const itemsPrepared = plan.lines
        .map((line, idx) => {
          const prod = prodBySku.get(line.sku)
          if (!prod) return null
          const qtyMilli = toMilli(line.qty)
          const unitCostPaisa = prod.defaultPurchasePricePaisa
          const sellingPricePaisa =
            prod.discountedPricePaisa !== null && prod.discountedPricePaisa > 0 && prod.discountedPricePaisa < prod.defaultSellingPricePaisa
              ? prod.discountedPricePaisa
              : prod.defaultSellingPricePaisa
          const lineTotalPaisa = calcLineCogsPaisa(unitCostPaisa, qtyMilli)
          subtotalPaisa += lineTotalPaisa
          return {
            product: prod,
            batchNo: `${purchaseNo}-${String(idx + 1).padStart(2, '0')}`,
            qtyMilli,
            unitCostPaisa,
            sellingPricePaisa,
            expiryDate: line.expiry ?? null,
            lineTotalPaisa,
          }
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)

      const isReceived = plan.orderStatus === 'received'
      const purchase = await tx.purchase.create({
        data: {
          purchaseNo,
          supplierId: supplier.id,
          createdById: actor.id,
          subtotalPaisa,
          paidPaisa: isReceived ? subtotalPaisa : 0,
          duePaisa: 0,
          status: 'completed',
          orderStatus: plan.orderStatus,
          note: plan.note,
          isDemo: false,
          purchasedAt: dt,
          createdAt: dt,
        },
      })

      for (const item of itemsPrepared) {
        const pItem = await tx.purchaseItem.create({
          data: {
            purchaseId: purchase.id,
            productId: item.product.id,
            batchNo: item.batchNo,
            qtyMilli: item.qtyMilli,
            unitCostPaisa: item.unitCostPaisa,
            sellingPricePaisa: item.sellingPricePaisa,
            expiryDate: item.expiryDate,
            lineTotalPaisa: item.lineTotalPaisa,
          },
        })

        if (isReceived) {
          const batch = await tx.inventoryBatch.create({
            data: {
              productId: item.product.id,
              purchaseItemId: pItem.id,
              batchNo: item.batchNo,
              initialQtyMilli: item.qtyMilli,
              remainingQtyMilli: item.qtyMilli,
              unitCostPaisa: item.unitCostPaisa,
              unitPricePaisa: item.sellingPricePaisa,
              expiryDate: item.expiryDate,
              isDemo: false,
              receivedAt: dt,
              createdAt: dt,
            },
          })

          batchesByProduct.get(item.product.id)!.push({
            id: batch.id,
            productId: item.product.id,
            remainingQtyMilli: item.qtyMilli,
            unitCostPaisa: item.unitCostPaisa,
            unitPricePaisa: item.sellingPricePaisa,
            receivedAt: dt,
          })

          await tx.stockMovement.create({
            data: {
              productId: item.product.id,
              batchId: batch.id,
              movementType: 'purchase',
              deltaQtyMilli: item.qtyMilli,
              previousBatchQtyMilli: 0,
              newBatchQtyMilli: item.qtyMilli,
              referenceType: 'purchase',
              referenceId: purchaseNo,
              note: `Purchase received from ${supplier.name}`,
              isDemo: false,
              createdById: actor.id,
              createdAt: dt,
            },
          })
        }
      }

      if (isReceived && subtotalPaisa > 0) {
        const receiptNo = await nextSequence(tx, 'receipt', 'RCP')
        const pay = await tx.payment.create({
          data: {
            receiptNo,
            direction: 'outflow',
            category: 'supplier_payment',
            method: plan.method,
            amountPaisa: subtotalPaisa,
            supplierId: supplier.id,
            purchaseId: purchase.id,
            note: `Purchase settlement ${purchaseNo}`,
            isDemo: false,
            createdById: actor.id,
            createdAt: dt,
          },
        })
        await tx.paymentAllocation.create({
          data: {
            paymentId: pay.id,
            targetType: 'purchase',
            purchaseId: purchase.id,
            amountPaisa: subtotalPaisa,
            createdAt: dt,
          },
        })
      }

      await tx.activityLog.create({
        data: {
          userId: actor.id,
          userName: actor.fullName,
          action: isReceived ? 'Purchase received' : 'Purchase ordered',
          entityType: 'purchase',
          entityId: purchase.id,
          detail: `${purchaseNo} from ${supplier.name} (${itemsPrepared.length} items, ${plan.orderStatus})`,
          ipAddress: '103.7.250.167',
          createdAt: dt,
        },
      })
    }

    // Products intentionally kept low-stock at end (reserve floor qtyMilli so they remain > 0 and <= reorderLevelMilli)
    const lowStockReserveMilli = new Map<string, number>()
    const setReserve = (sku: string, keepUnits: number) => {
      const prod = prodBySku.get(sku)
      if (prod) lowStockReserveMilli.set(prod.id, toMilli(keepUnits))
    }
    setReserve('GRC-013', 4) // Radhuni Borhani Masala (reorder 10)
    setReserve('GRC-027', 3) // Meril Petroleum Jelly (reorder 10)
    setReserve('GRC-005', 5) // Farm Fresh Milk (reorder 10)
    setReserve('GRC-016', 6) // Frutika Mango Drink (reorder 10)
    setReserve('GRC-024', 4) // Danish Ovaltine (reorder 8)
    setReserve('GRC-030', 7) // Surf Excel (reorder 10)

    // Keep track of created sales for later returns & due collections
    interface CreatedSaleRef {
      id: string
      invoiceNumber: string
      dayKey: string
      customerId: string | null
      saleType: 'pos' | 'baki'
      subtotalPaisa: number
      totalPaisa: number
      duePaisa: number
      paidCashPaisa: number
      paidBkashPaisa: number
      paidCardPaisa: number
      paidNagadPaisa: number
      paidBankPaisa: number
      items: {
        id: string
        productId: string
        productName: string
        qtyMilli: number
        unitPricePaisa: number
        batchAllocs: { id: string; batchId: string; qtyMilli: number; unitCostPaisa: number; unitPricePaisa: number }[]
      }[]
    }
    const createdSales: CreatedSaleRef[] = []

    // 7. Scheduled Returns (4 realistic returns across the month)
    const returnDays = new Map<string, { hour: number; reason: string; method: PayMethod; preferBaki?: boolean }>([
      ['2026-11-25', { hour: 17, reason: 'Damaged seal noticed at home', method: 'cash' }],
      ['2026-12-01', { hour: 16, reason: 'Customer exchanged extra packet', method: 'bkash' }],
      ['2026-12-07', { hour: 18, reason: 'Duplicate item purchased by mistake', method: 'cash', preferBaki: true }],
      ['2026-12-13', { hour: 15, reason: 'Packaging tear on delivery', method: 'cash' }],
    ])

    // 8. Scheduled Baki Due Collections (15 payments across Nov 23 .. Dec 16, including 2 today)
    // Hours are strictly after same-day sales so CustomerLedgerEntry timestamps are monotonically ordered
    const dueCollectionPlan = new Map<string, { customerSubstr: string; hour: number; method: PayMethod; fraction: number }[]>([
      ['2026-11-23', [{ customerSubstr: 'Karim Ahmed', hour: 20, method: 'cash', fraction: 0.6 }]],
      ['2026-11-26', [{ customerSubstr: 'Rahim Uddin', hour: 20, method: 'bkash', fraction: 0.5 }]],
      ['2026-11-29', [{ customerSubstr: 'Kamrul Hasan', hour: 20, method: 'cash', fraction: 0.7 }]],
      ['2026-12-02', [{ customerSubstr: 'Shafiqul Islam', hour: 20, method: 'bank', fraction: 0.55 }]],
      ['2026-12-04', [{ customerSubstr: 'Abdullah Hossain', hour: 20, method: 'nagad', fraction: 0.65 }]],
      ['2026-12-06', [{ customerSubstr: 'Nusrat Jahan', hour: 20, method: 'bkash', fraction: 0.75 }]],
      ['2026-12-08', [{ customerSubstr: 'Ashraful Alam', hour: 20, method: 'cash', fraction: 0.5 }]],
      ['2026-12-10', [
        { customerSubstr: 'Mizanur Rahman', hour: 20, method: 'card', fraction: 0.6 },
        { customerSubstr: 'Belal Hossain', hour: 21, method: 'cash', fraction: 0.5 },
      ]],
      ['2026-12-12', [{ customerSubstr: 'Jahangir Alam', hour: 21, method: 'bkash', fraction: 0.65 }]],
      ['2026-12-14', [
        { customerSubstr: 'Hasan Mahmud', hour: 20, method: 'nagad', fraction: 0.6 },
        { customerSubstr: 'Tariqul Haque', hour: 21, method: 'cash', fraction: 0.5 },
      ]],
      ['2026-12-15', [{ customerSubstr: 'Habibur Rahman', hour: 21, method: 'bank', fraction: 0.5 }]],
      ['2026-12-16', [
        { customerSubstr: 'Rahim Uddin', hour: 7, method: 'cash', fraction: 0.5 },
        { customerSubstr: 'Rezaul Karim', hour: 7, method: 'bkash', fraction: 0.6 },
      ]],
    ])

    // 9. Scheduled Operating Expenses (10 realistic store expenses totaling ৳11,950)
    const expensePlan = new Map<string, { category: string; description: string; taka: number; method: PayMethod; hour: number }[]>([
      ['2026-11-18', [{ category: 'Packaging', description: 'Eco carry bags & thermal POS paper rolls', taka: 650, method: 'cash', hour: 11 }]],
      ['2026-11-21', [{ category: 'Transport & Delivery', description: 'Wholesale van unloading & local delivery fare', taka: 580, method: 'cash', hour: 13 }]],
      ['2026-11-25', [{ category: 'Cleaning & Maintenance', description: 'Store sanitization & shelf repair', taka: 450, method: 'cash', hour: 15 }]],
      ['2026-11-29', [{ category: 'Utilities', description: 'DESCO prepaid electricity meter recharge', taka: 1450, method: 'bkash', hour: 12 }]],
      ['2026-12-01', [{ category: 'Shop Rent', description: 'December monthly shop rent (Block-B)', taka: 4500, method: 'bank', hour: 10 }]],
      ['2026-12-03', [{ category: 'Staff Salary', description: 'Staff wage advance & helper allowance', taka: 2600, method: 'cash', hour: 14 }]],
      ['2026-12-06', [{ category: 'Internet & Phone', description: 'Fiber broadband & store hotline bill', taka: 600, method: 'bkash', hour: 11 }]],
      ['2026-12-09', [{ category: 'Transport & Delivery', description: 'Rickshaw van freight for beverage cartons', taka: 390, method: 'cash', hour: 16 }]],
      ['2026-12-12', [{ category: 'Refreshments', description: 'Staff tea & customer drinking water jars', taka: 310, method: 'cash', hour: 17 }]],
      ['2026-12-15', [{ category: 'Packaging', description: 'Grocery poly packs & weighing scale rolls', taka: 420, method: 'cash', hour: 13 }]],
    ])

    // Weighted customer & product pools for realistic repeat purchasing and best-sellers
    const scheduledBakiNames = new Set([
      'Karim Ahmed', 'Rahim Uddin', 'Kamrul Hasan', 'Shafiqul Islam', 'Abdullah Hossain',
      'Nusrat Jahan', 'Ashraful Alam', 'Mizanur Rahman', 'Belal Hossain', 'Jahangir Alam',
      'Hasan Mahmud', 'Tariqul Haque', 'Habibur Rahman', 'Rezaul Karim', 'Mehedi Hasan', 'Fatema Akter',
    ])
    const repeatBakiCustomers = customers.filter((c) => scheduledBakiNames.has(c.name))
    const regularPosCustomers = customers.filter((c, idx) => idx % 2 === 1 || !scheduledBakiNames.has(c.name))
    const fastMovers = ['GRC-001', 'GRC-002', 'GRC-004', 'GRC-007', 'GRC-008', 'GRC-010', 'GRC-014', 'GRC-015', 'GRC-017', 'GRC-018', 'GRC-020', 'GRC-025', 'GRC-026', 'GRC-028', 'GRC-029']
    const midMovers = ['GRC-003', 'GRC-006', 'GRC-009', 'GRC-011', 'GRC-012', 'GRC-019', 'GRC-021', 'GRC-022', 'GRC-023']
    const slowLowStockItems = ['GRC-005', 'GRC-013', 'GRC-016', 'GRC-024', 'GRC-027', 'GRC-030']

    // Daily sales volume curve across 30 days (2026-11-17 .. 2026-12-16) -> total 75 sales
    // Pattern creates organic peaks (weekends Fri/Sat & early Dec salary days) and valleys
    const dailyPlan: { dayKey: string; count: number; scale: 'light' | 'medium' | 'heavy' }[] = [
      { dayKey: '2026-11-17', count: 2, scale: 'light' },
      { dayKey: '2026-11-18', count: 2, scale: 'medium' },
      { dayKey: '2026-11-19', count: 1, scale: 'light' },
      { dayKey: '2026-11-20', count: 3, scale: 'heavy' }, // Fri
      { dayKey: '2026-11-21', count: 4, scale: 'heavy' }, // Sat
      { dayKey: '2026-11-22', count: 2, scale: 'medium' },
      { dayKey: '2026-11-23', count: 2, scale: 'light' },
      { dayKey: '2026-11-24', count: 3, scale: 'medium' },
      { dayKey: '2026-11-25', count: 2, scale: 'light' },
      { dayKey: '2026-11-26', count: 2, scale: 'medium' },
      { dayKey: '2026-11-27', count: 3, scale: 'heavy' }, // Fri
      { dayKey: '2026-11-28', count: 3, scale: 'heavy' }, // Sat
      { dayKey: '2026-11-29', count: 2, scale: 'medium' },
      { dayKey: '2026-11-30', count: 2, scale: 'light' },
      { dayKey: '2026-12-01', count: 4, scale: 'heavy' }, // Month start
      { dayKey: '2026-12-02', count: 3, scale: 'heavy' },
      { dayKey: '2026-12-03', count: 2, scale: 'medium' },
      { dayKey: '2026-12-04', count: 3, scale: 'heavy' }, // Fri
      { dayKey: '2026-12-05', count: 4, scale: 'heavy' }, // Sat
      { dayKey: '2026-12-06', count: 2, scale: 'medium' },
      { dayKey: '2026-12-07', count: 2, scale: 'light' },
      { dayKey: '2026-12-08', count: 3, scale: 'medium' },
      { dayKey: '2026-12-09', count: 1, scale: 'light' },
      { dayKey: '2026-12-10', count: 2, scale: 'medium' },
      { dayKey: '2026-12-11', count: 3, scale: 'heavy' }, // Fri
      { dayKey: '2026-12-12', count: 4, scale: 'heavy' }, // Sat
      { dayKey: '2026-12-13', count: 2, scale: 'medium' },
      { dayKey: '2026-12-14', count: 2, scale: 'medium' },
      { dayKey: '2026-12-15', count: 3, scale: 'heavy' },
      { dayKey: '2026-12-16', count: 4, scale: 'medium' }, // Today
    ]

    const methodPool: PayMethod[] = [
      'cash', 'cash', 'cash', 'cash', 'cash', 'cash',
      'bkash', 'bkash', 'bkash',
      'card', 'card',
      'nagad', 'nagad',
      'bank',
    ]

    let globalSaleIdx = 0

    // Run simulation chronologically day by day: 2026-11-16 first (purchases), then 2026-11-17..2026-12-16
    for (const pur of purchasesByDay.get('2026-11-16') ?? []) {
      await executePurchase(pur)
    }

    for (const dayPlan of dailyPlan) {
      const { dayKey, count, scale } = dayPlan

      // Morning supplier deliveries on this date
      for (const pur of purchasesByDay.get(dayKey) ?? []) {
        await executePurchase(pur)
      }

      // Operating expenses on this date
      for (const exp of expensePlan.get(dayKey) ?? []) {
        const dt = makeSafeDate(dayKey, exp.hour, randInt(5, 50))
        const expRow = await tx.expense.create({
          data: {
            category: exp.category,
            description: exp.description,
            amountPaisa: toPaisa(exp.taka),
            method: exp.method,
            isDemo: false,
            expenseDate: dt,
            createdById: ownerUser.id,
            createdAt: dt,
          },
        })
        await tx.activityLog.create({
          data: {
            userId: ownerUser.id,
            userName: ownerUser.fullName,
            action: 'Expense recorded',
            entityType: 'expense',
            entityId: expRow.id,
            detail: `${exp.category} ৳${exp.taka.toFixed(2)} (${exp.method})`,
            ipAddress: '103.7.250.167',
            createdAt: dt,
          },
        })
      }

      // Sales for this date
      const isToday = dayKey === '2026-12-16'
      for (let slot = 0; slot < count; slot++) {
        globalSaleIdx += 1
        const hour = isToday ? [1, 2, 4, 6][slot] ?? 6 : 9 + slot * 2 + randInt(0, 1)
        const minute = randInt(8, 52)
        const dt = makeSafeDate(dayKey, hour, minute)

        const cashier = salesStaff[(globalSaleIdx + slot) % salesStaff.length]
        const invoiceNumber = await nextSequence(tx, 'invoice', 'INV')

        // ~32% Baki sales, ~68% Regular POS sales
        const isBaki = globalSaleIdx % 3 === 0
        const registeredCustomer = isBaki
          ? repeatBakiCustomers[(globalSaleIdx + slot * 2) % repeatBakiCustomers.length]
          : globalSaleIdx % 5 === 0
            ? null // walk-in customer
            : regularPosCustomers[(globalSaleIdx + slot) % regularPosCustomers.length]

        const lineCount = scale === 'heavy' ? randInt(4, 7) : scale === 'medium' ? randInt(3, 6) : randInt(2, 4)

        // Pick unique products with sufficient sellable stock above reserve floor
        const chosenSkus = new Set<string>()
        const itemCandidates: { prod: (typeof products)[number]; qtyMilli: number }[] = []

        for (let attempt = 0; attempt < 35 && itemCandidates.length < lineCount; attempt++) {
          const poolRoll = rng()
          const sku =
            poolRoll < 0.55
              ? pick(fastMovers)
              : poolRoll < 0.82
                ? pick(midMovers)
                : pick(slowLowStockItems)
          if (chosenSkus.has(sku)) continue
          const prod = prodBySku.get(sku)
          if (!prod) continue

          const avail = totalAvailMilli(prod.id)
          const reserve = lowStockReserveMilli.get(prod.id) ?? toMilli(3)
          const sellable = avail - reserve
          if (sellable < 1000) continue

          let wantUnits = scale === 'heavy' ? randInt(3, 6) : scale === 'medium' ? randInt(2, 4) : randInt(1, 3)
          if (prod.unit === 'kg' && rng() < 0.35 && wantUnits >= 2) {
            wantUnits = wantUnits - 0.5
          }
          let qtyMilli = toMilli(wantUnits)
          if (qtyMilli > sellable) {
            qtyMilli = Math.floor(sellable / 1000) * 1000
          }
          if (qtyMilli <= 0) continue

          chosenSkus.add(sku)
          itemCandidates.push({ prod, qtyMilli })
        }

        // Fallback if candidate pool was tight
        if (itemCandidates.length === 0) {
          for (const prod of products) {
            const avail = totalAvailMilli(prod.id)
            const reserve = lowStockReserveMilli.get(prod.id) ?? 1000
            if (avail - reserve >= 1000) {
              itemCandidates.push({ prod, qtyMilli: 1000 })
              if (itemCandidates.length >= 2) break
            }
          }
        }
        if (itemCandidates.length === 0) continue

        // FIFO allocate batches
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

        for (const cand of itemCandidates) {
          const liveBatches = batchesByProduct.get(cand.prod.id) ?? []
          let rem = cand.qtyMilli
          let lineTotalPaisa = 0
          let cogsPaisa = 0
          const batchAllocs: { batchId: string; qtyMilli: number; unitCostPaisa: number; unitPricePaisa: number }[] = []

          for (const b of liveBatches) {
            if (rem <= 0) break
            if (b.remainingQtyMilli <= 0) continue
            const take = Math.min(rem, b.remainingQtyMilli)
            const prevQty = b.remainingQtyMilli
            const nextQty = prevQty - take
            b.remainingQtyMilli = nextQty

            await tx.inventoryBatch.update({
              where: { id: b.id },
              data: { remainingQtyMilli: nextQty },
            })
            await tx.stockMovement.create({
              data: {
                productId: cand.prod.id,
                batchId: b.id,
                movementType: 'sale',
                deltaQtyMilli: -take,
                previousBatchQtyMilli: prevQty,
                newBatchQtyMilli: nextQty,
                referenceType: 'sale',
                referenceId: invoiceNumber,
                note: `Sold in ${invoiceNumber}`,
                isDemo: false,
                createdById: cashier.id,
                createdAt: dt,
              },
            })

            const partTotal = calcLineTotalPaisa(b.unitPricePaisa, take)
            const partCogs = calcLineCogsPaisa(b.unitCostPaisa, take)
            batchAllocs.push({
              batchId: b.id,
              qtyMilli: take,
              unitCostPaisa: b.unitCostPaisa,
              unitPricePaisa: b.unitPricePaisa,
            })
            lineTotalPaisa += partTotal
            cogsPaisa += partCogs
            rem -= take
          }

          const soldQty = cand.qtyMilli - rem
          if (soldQty <= 0) continue
          const effectiveUnitPrice = Number(roundHalfUpBigInt(BigInt(lineTotalPaisa) * 1000n, BigInt(soldQty)))
          preparedItems.push({
            productId: cand.prod.id,
            productName: cand.prod.name,
            unit: cand.prod.unit,
            qtyMilli: soldQty,
            unitPricePaisa: effectiveUnitPrice,
            lineTotalPaisa,
            cogsPaisa,
            batchAllocs,
          })
        }

        if (preparedItems.length === 0) continue

        const subtotalPaisa = preparedItems.reduce((s, x) => s + x.lineTotalPaisa, 0)
        let discountType: 'fixed' | 'percent' = 'fixed'
        let discountRaw = 0
        let discountPaisa = 0
        if (subtotalPaisa >= toPaisa(600) && globalSaleIdx % 5 === 0) {
          discountType = 'percent'
          discountRaw = 500 // 5.00%
          discountPaisa = calcPercentDiscountPaisa(subtotalPaisa, discountRaw)
        } else if (subtotalPaisa >= toPaisa(350) && globalSaleIdx % 7 === 0) {
          discountType = 'fixed'
          discountRaw = toPaisa(20)
          discountPaisa = toPaisa(20)
        }

        const totalPaisa = Math.max(0, subtotalPaisa - discountPaisa)

        let paidCashPaisa = 0
        let paidBkashPaisa = 0
        let paidCardPaisa = 0
        let paidNagadPaisa = 0
        let paidBankPaisa = 0
        let cashTenderedPaisa = 0
        let changePaisa = 0
        let duePaisa = 0

        if (isBaki && registeredCustomer) {
          const isPartial = globalSaleIdx % 2 === 0
          if (isPartial) {
            const partialTarget = Math.max(toPaisa(50), Math.round((totalPaisa * 0.45) / 5000) * 5000)
            const paidNow = Math.min(totalPaisa - toPaisa(50), partialTarget)
            if (paidNow > 0) {
              const pMethod: PayMethod = globalSaleIdx % 4 === 0 ? 'bkash' : 'cash'
              if (pMethod === 'cash') {
                paidCashPaisa = paidNow
                cashTenderedPaisa = paidNow
              } else {
                paidBkashPaisa = paidNow
              }
            }
          }
          const paidSum = paidCashPaisa + paidBkashPaisa + paidCardPaisa + paidNagadPaisa + paidBankPaisa
          duePaisa = Math.max(0, totalPaisa - paidSum)
        } else {
          // Regular POS full payment (mix of single and split methods)
          const isSplit = globalSaleIdx % 14 === 0 && totalPaisa >= toPaisa(300)
          if (isSplit) {
            const half = Math.round(totalPaisa / 2 / 100) * 100
            paidCashPaisa = half
            cashTenderedPaisa = half
            if (globalSaleIdx % 28 === 0) {
              paidCardPaisa = totalPaisa - half
            } else {
              paidBkashPaisa = totalPaisa - half
            }
          } else {
            const m = methodPool[globalSaleIdx % methodPool.length]
            if (m === 'cash') {
              paidCashPaisa = totalPaisa
              const roundedUp = Math.ceil(totalPaisa / 50000) * 50000
              cashTenderedPaisa = roundedUp >= totalPaisa && roundedUp - totalPaisa <= 50000 ? roundedUp : totalPaisa
              changePaisa = Math.max(0, cashTenderedPaisa - paidCashPaisa)
            } else if (m === 'bkash') paidBkashPaisa = totalPaisa
            else if (m === 'card') paidCardPaisa = totalPaisa
            else if (m === 'nagad') paidNagadPaisa = totalPaisa
            else paidBankPaisa = totalPaisa
          }
        }

        const effectiveSaleType: 'pos' | 'baki' = isBaki && duePaisa > 0 && registeredCustomer ? 'baki' : 'pos'
        const dueDate =
          effectiveSaleType === 'baki' && registeredCustomer
            ? addDaysKey(dayKey, registeredCustomer.creditDays ?? 15)
            : null

        const sale = await tx.sale.create({
          data: {
            invoiceNumber,
            saleType: effectiveSaleType,
            customerId: registeredCustomer?.id ?? null,
            cashierId: cashier.id,
            subtotalPaisa,
            discountType,
            discountRaw,
            discountPaisa,
            taxRateBps: 0,
            taxPaisa: 0,
            totalPaisa,
            paidCashPaisa,
            paidBkashPaisa,
            paidCardPaisa,
            paidNagadPaisa,
            paidBankPaisa,
            cashTenderedPaisa,
            changePaisa,
            duePaisa,
            dueDate,
            customerName: registeredCustomer ? registeredCustomer.name : 'Walk-in Customer',
            customerPhone: registeredCustomer ? registeredCustomer.phone : '',
            status: 'completed',
            note: effectiveSaleType === 'baki' ? 'Credit grocery purchase' : '',
            isDemo: false,
            createdAt: dt,
          },
        })

        const createdItemsRef: CreatedSaleRef['items'] = []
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
          const allocRefs: CreatedSaleRef['items'][number]['batchAllocs'] = []
          for (const ba of item.batchAllocs) {
            const baRow = await tx.saleBatchAllocation.create({
              data: {
                saleItemId: sItem.id,
                batchId: ba.batchId,
                qtyMilli: ba.qtyMilli,
                unitCostPaisa: ba.unitCostPaisa,
                unitPricePaisa: ba.unitPricePaisa,
              },
            })
            allocRefs.push({
              id: baRow.id,
              batchId: ba.batchId,
              qtyMilli: ba.qtyMilli,
              unitCostPaisa: ba.unitCostPaisa,
              unitPricePaisa: ba.unitPricePaisa,
            })
          }
          createdItemsRef.push({
            id: sItem.id,
            productId: item.productId,
            productName: item.productName,
            qtyMilli: item.qtyMilli,
            unitPricePaisa: item.unitPricePaisa,
            batchAllocs: allocRefs,
          })
        }

        // Inflow Payment rows for paid portions
        const methodBreakdown: { method: PayMethod; amount: number }[] = (
          [
            { method: 'cash' as const, amount: paidCashPaisa },
            { method: 'bkash' as const, amount: paidBkashPaisa },
            { method: 'card' as const, amount: paidCardPaisa },
            { method: 'nagad' as const, amount: paidNagadPaisa },
            { method: 'bank' as const, amount: paidBankPaisa },
          ]
        ).filter((x) => x.amount > 0)

        for (const m of methodBreakdown) {
          const receiptNo = await nextSequence(tx, 'receipt', 'RCP')
          await tx.payment.create({
            data: {
              receiptNo,
              direction: 'inflow',
              category: 'sale_payment',
              method: m.method,
              amountPaisa: m.amount,
              customerId: registeredCustomer?.id ?? null,
              saleId: sale.id,
              note: `Payment on ${invoiceNumber}`,
              isDemo: false,
              createdById: cashier.id,
              createdAt: dt,
            },
          })
        }

        if (effectiveSaleType === 'baki' && duePaisa > 0 && registeredCustomer) {
          const prevBal = custBalanceMap.get(registeredCustomer.id) ?? 0
          const nextBal = prevBal + duePaisa
          custBalanceMap.set(registeredCustomer.id, nextBal)
          custOpenSales.get(registeredCustomer.id)!.push({
            id: sale.id,
            invoiceNumber,
            duePaisa,
            paidCashPaisa,
            paidBkashPaisa,
            paidCardPaisa,
            paidNagadPaisa,
            paidBankPaisa,
          })

          const paidTotal = totalPaisa - duePaisa
          await tx.customerLedgerEntry.create({
            data: {
              customerId: registeredCustomer.id,
              entryType: 'sale_due',
              referenceType: 'sale',
              referenceId: invoiceNumber,
              debitPaisa: duePaisa,
              creditPaisa: 0,
              balanceAfterPaisa: nextBal,
              note: `Baki sale ${invoiceNumber}: Total ৳${(totalPaisa / 100).toFixed(2)}, Paid ৳${(paidTotal / 100).toFixed(2)}, Due ৳${(duePaisa / 100).toFixed(2)} (due ${dueDate})`,
              isDemo: false,
              createdById: cashier.id,
              createdAt: dt,
            },
          })
        }

        createdSales.push({
          id: sale.id,
          invoiceNumber,
          dayKey,
          customerId: registeredCustomer?.id ?? null,
          saleType: effectiveSaleType,
          subtotalPaisa,
          totalPaisa,
          duePaisa,
          paidCashPaisa,
          paidBkashPaisa,
          paidCardPaisa,
          paidNagadPaisa,
          paidBankPaisa,
          items: createdItemsRef,
        })

        // Write concise audit logs for key/recent sales
        if (dayKey >= '2026-12-12' || effectiveSaleType === 'baki') {
          await tx.activityLog.create({
            data: {
              userId: cashier.id,
              userName: cashier.fullName,
              action: effectiveSaleType === 'baki' ? 'Baki sale created' : 'Sale created',
              entityType: 'sale',
              entityId: sale.id,
              detail: `${invoiceNumber} total ৳${(totalPaisa / 100).toFixed(2)} ${duePaisa > 0 ? `(Baki Due ৳${(duePaisa / 100).toFixed(2)})` : '(PAID)'}`,
              ipAddress: '103.7.250.167',
              createdAt: dt,
            },
          })
        }
      }

      // Process scheduled customer return on this date (from an earlier completed sale)
      const retPlan = returnDays.get(dayKey)
      if (retPlan) {
        const targetSale = [...createdSales].reverse().find((s) => {
          if (s.dayKey >= dayKey) return false
          if (retPlan.preferBaki && s.duePaisa <= 0) return false
          if (!retPlan.preferBaki && s.saleType !== 'pos') return false
          return s.items.some((it) => it.qtyMilli >= 2000 && !lowStockReserveMilli.has(it.productId))
        })

        if (targetSale) {
          const item = targetSale.items.find((it) => it.qtyMilli >= 2000 && !lowStockReserveMilli.has(it.productId))!
          const returnQtyMilli = 1000
          const alloc = item.batchAllocs[0]
          if (alloc && alloc.qtyMilli >= returnQtyMilli) {
            const retDt = makeSafeDate(dayKey, retPlan.hour, 25)
            const grossLinePaisa = calcLineTotalPaisa(alloc.unitPricePaisa, returnQtyMilli)
            const cogsPaisa = calcLineCogsPaisa(alloc.unitCostPaisa, returnQtyMilli)
            const totalAmountPaisa =
              targetSale.subtotalPaisa > 0
                ? Number(roundHalfUpBigInt(BigInt(grossLinePaisa) * BigInt(targetSale.totalPaisa), BigInt(targetSale.subtotalPaisa)))
                : grossLinePaisa

            const creditAppliedPaisa =
              targetSale.duePaisa > 0 && targetSale.customerId ? Math.min(targetSale.duePaisa, totalAmountPaisa) : 0
            const refundedPaisa = Math.max(0, totalAmountPaisa - creditAppliedPaisa)
            const nextDuePaisa = Math.max(0, targetSale.duePaisa - creditAppliedPaisa)
            const returnNo = await nextSequence(tx, 'return', 'RET')

            // Restore batch stock
            const liveBatch = (batchesByProduct.get(item.productId) ?? []).find((b) => b.id === alloc.batchId)
            if (liveBatch) {
              const prevQty = liveBatch.remainingQtyMilli
              const nextQty = prevQty + returnQtyMilli
              liveBatch.remainingQtyMilli = nextQty
              await tx.inventoryBatch.update({ where: { id: liveBatch.id }, data: { remainingQtyMilli: nextQty } })
              await tx.stockMovement.create({
                data: {
                  productId: item.productId,
                  batchId: liveBatch.id,
                  movementType: 'return',
                  deltaQtyMilli: returnQtyMilli,
                  previousBatchQtyMilli: prevQty,
                  newBatchQtyMilli: nextQty,
                  referenceType: 'return',
                  referenceId: targetSale.invoiceNumber,
                  note: `Return on ${targetSale.invoiceNumber}: ${retPlan.reason}`,
                  isDemo: false,
                  createdById: supervisorUser.id,
                  createdAt: retDt,
                },
              })
            }

            await tx.saleBatchAllocation.update({
              where: { id: alloc.id },
              data: { returnedQtyMilli: returnQtyMilli },
            })
            await tx.saleItem.update({
              where: { id: item.id },
              data: { returnedQtyMilli: returnQtyMilli },
            })

            let nextCash = targetSale.paidCashPaisa
            let nextBkash = targetSale.paidBkashPaisa
            let nextCard = targetSale.paidCardPaisa
            let nextNagad = targetSale.paidNagadPaisa
            let nextBank = targetSale.paidBankPaisa
            let remRef = refundedPaisa

            const deduct = (m: PayMethod) => {
              if (remRef <= 0) return
              if (m === 'cash') { const t = Math.min(nextCash, remRef); nextCash -= t; remRef -= t }
              if (m === 'bkash') { const t = Math.min(nextBkash, remRef); nextBkash -= t; remRef -= t }
              if (m === 'card') { const t = Math.min(nextCard, remRef); nextCard -= t; remRef -= t }
              if (m === 'nagad') { const t = Math.min(nextNagad, remRef); nextNagad -= t; remRef -= t }
              if (m === 'bank') { const t = Math.min(nextBank, remRef); nextBank -= t; remRef -= t }
            }
            deduct(retPlan.method)
            for (const m of ['cash', 'bkash', 'card', 'nagad', 'bank'] as PayMethod[]) deduct(m)

            targetSale.duePaisa = nextDuePaisa
            targetSale.paidCashPaisa = nextCash
            targetSale.paidBkashPaisa = nextBkash
            targetSale.paidCardPaisa = nextCard
            targetSale.paidNagadPaisa = nextNagad
            targetSale.paidBankPaisa = nextBank

            await tx.sale.update({
              where: { id: targetSale.id },
              data: {
                duePaisa: nextDuePaisa,
                returnedPaisa: totalAmountPaisa,
                paidCashPaisa: nextCash,
                paidBkashPaisa: nextBkash,
                paidCardPaisa: nextCard,
                paidNagadPaisa: nextNagad,
                paidBankPaisa: nextBank,
              },
            })

            if (creditAppliedPaisa > 0 && targetSale.customerId) {
              const prevBal = custBalanceMap.get(targetSale.customerId) ?? 0
              const nextBal = Math.max(0, prevBal - creditAppliedPaisa)
              custBalanceMap.set(targetSale.customerId, nextBal)
              const openSaleObj = (custOpenSales.get(targetSale.customerId) ?? []).find((x) => x.id === targetSale.id)
              if (openSaleObj) openSaleObj.duePaisa = nextDuePaisa

              await tx.customerLedgerEntry.create({
                data: {
                  customerId: targetSale.customerId,
                  entryType: 'return_credit',
                  referenceType: 'return',
                  referenceId: returnNo,
                  debitPaisa: 0,
                  creditPaisa: creditAppliedPaisa,
                  balanceAfterPaisa: nextBal,
                  note: `Return credit ${returnNo} applied to Baki on ${targetSale.invoiceNumber}`,
                  isDemo: false,
                  createdById: supervisorUser.id,
                  createdAt: retDt,
                },
              })
            }

            const retRec = await tx.returnRecord.create({
              data: {
                returnNo,
                saleId: targetSale.id,
                customerId: targetSale.customerId,
                totalAmountPaisa,
                creditAppliedPaisa,
                refundedPaisa,
                refundMethod: retPlan.method,
                reason: retPlan.reason,
                processedById: supervisorUser.id,
                isDemo: false,
                createdAt: retDt,
              },
            })
            await tx.returnItem.create({
              data: {
                returnId: retRec.id,
                saleItemId: item.id,
                productId: item.productId,
                qtyMilli: returnQtyMilli,
                lineTotalPaisa: totalAmountPaisa,
                cogsPaisa,
              },
            })

            if (refundedPaisa > 0) {
              const receiptNo = await nextSequence(tx, 'receipt', 'RCP')
              await tx.payment.create({
                data: {
                  receiptNo,
                  direction: 'outflow',
                  category: 'sale_refund',
                  method: retPlan.method,
                  amountPaisa: refundedPaisa,
                  customerId: targetSale.customerId,
                  saleId: targetSale.id,
                  returnId: retRec.id,
                  note: `Refund for ${returnNo} (${targetSale.invoiceNumber})`,
                  isDemo: false,
                  createdById: supervisorUser.id,
                  createdAt: retDt,
                },
              })
            }

            await tx.activityLog.create({
              data: {
                userId: supervisorUser.id,
                userName: supervisorUser.fullName,
                action: 'Return processed',
                entityType: 'return',
                entityId: retRec.id,
                detail: `${returnNo} on ${targetSale.invoiceNumber}: total ৳${(totalAmountPaisa / 100).toFixed(2)}`,
                ipAddress: '103.7.250.167',
                createdAt: retDt,
              },
            })
          }
        }
      }

      // Process scheduled Baki due collections on this date
      for (const colPlan of dueCollectionPlan.get(dayKey) ?? []) {
        let customer = custByName(colPlan.customerSubstr)
        let dueAvail = custBalanceMap.get(customer.id) ?? 0
        if (dueAvail < toPaisa(100)) {
          // Pick another customer with open Baki if scheduled customer has no open due yet
          const alt = customers.find((c) => (custBalanceMap.get(c.id) ?? 0) >= toPaisa(200))
          if (!alt) continue
          customer = alt
          dueAvail = custBalanceMap.get(customer.id) ?? 0
        }

        const collectPaisa = Math.min(
          dueAvail,
          Math.max(toPaisa(100), Math.round((dueAvail * colPlan.fraction) / 1000) * 1000),
        )
        if (collectPaisa <= 0) continue

        const colDt = makeSafeDate(dayKey, colPlan.hour, randInt(10, 48))
        const collector = cashierUser ?? ownerUser
        const receiptNo = await nextSequence(tx, 'receipt', 'RCP')

        const payment = await tx.payment.create({
          data: {
            receiptNo,
            direction: 'inflow',
            category: 'due_collection',
            method: colPlan.method,
            amountPaisa: collectPaisa,
            customerId: customer.id,
            note: `Baki due collection from ${customer.name}`,
            isDemo: false,
            createdById: collector.id,
            createdAt: colDt,
          },
        })

        let rem = collectPaisa
        const allocLabels: string[] = []

        // FIFO openings first
        for (const op of custOpenOpenings.get(customer.id) ?? []) {
          if (rem <= 0) break
          if (op.remainingPaisa <= 0) continue
          const take = Math.min(rem, op.remainingPaisa)
          op.remainingPaisa -= take
          rem -= take
          await tx.customerOpening.update({
            where: { id: op.id },
            data: { remainingAmountPaisa: op.remainingPaisa },
          })
          await tx.paymentAllocation.create({
            data: {
              paymentId: payment.id,
              targetType: 'opening_balance',
              customerOpeningId: op.id,
              amountPaisa: take,
              createdAt: colDt,
            },
          })
          allocLabels.push(`${op.note || 'Opening Balance'} (৳${(take / 100).toFixed(2)})`)
        }

        // FIFO open credit sales
        for (const os of custOpenSales.get(customer.id) ?? []) {
          if (rem <= 0) break
          if (os.duePaisa <= 0) continue
          const take = Math.min(rem, os.duePaisa)
          os.duePaisa -= take
          if (colPlan.method === 'cash') os.paidCashPaisa += take
          if (colPlan.method === 'bkash') os.paidBkashPaisa += take
          if (colPlan.method === 'card') os.paidCardPaisa += take
          if (colPlan.method === 'nagad') os.paidNagadPaisa += take
          if (colPlan.method === 'bank') os.paidBankPaisa += take
          rem -= take

          await tx.sale.update({
            where: { id: os.id },
            data: {
              duePaisa: os.duePaisa,
              paidCashPaisa: os.paidCashPaisa,
              paidBkashPaisa: os.paidBkashPaisa,
              paidCardPaisa: os.paidCardPaisa,
              paidNagadPaisa: os.paidNagadPaisa,
              paidBankPaisa: os.paidBankPaisa,
            },
          })
          await tx.paymentAllocation.create({
            data: {
              paymentId: payment.id,
              targetType: 'sale',
              saleId: os.id,
              amountPaisa: take,
              createdAt: colDt,
            },
          })
          allocLabels.push(`${os.invoiceNumber} (৳${(take / 100).toFixed(2)})`)
        }

        const nextBal = Math.max(0, dueAvail - collectPaisa)
        custBalanceMap.set(customer.id, nextBal)

        await tx.customerLedgerEntry.create({
          data: {
            customerId: customer.id,
            entryType: 'payment',
            referenceType: 'payment',
            referenceId: receiptNo,
            debitPaisa: 0,
            creditPaisa: collectPaisa,
            balanceAfterPaisa: nextBal,
            note: `Payment ${receiptNo} via ${colPlan.method.toUpperCase()} • ${allocLabels.join(', ')}`,
            isDemo: false,
            createdById: collector.id,
            createdAt: colDt,
          },
        })

        await tx.activityLog.create({
          data: {
            userId: collector.id,
            userName: collector.fullName,
            action: 'Baki due collected',
            entityType: 'customer',
            entityId: customer.id,
            detail: `${customer.name}: collected ৳${(collectPaisa / 100).toFixed(2)} via ${colPlan.method.toUpperCase()} (${receiptNo})`,
            ipAddress: '103.7.250.167',
            createdAt: colDt,
          },
        })
      }
    }

    // 10. Create 2 realistic Credit Override Requests (1 pending, 1 approved)
    const ovrCustPending = custByName('Mehedi Hasan')
    const ovrCustApproved = custByName('Kamrul Hasan')
    const pendingDue = custBalanceMap.get(ovrCustPending.id) ?? 0
    const reqNo1 = await nextSequence(tx, 'credit_override', 'OVR')
    const reqNo2 = await nextSequence(tx, 'credit_override', 'OVR')

    const ovr1Dt = makeSafeDate(dayKeyUTCOrLocal(), 5, 45)
    const ovr2Dt = makeSafeDate('2026-12-13', 14, 20)

    await tx.creditOverrideRequest.create({
      data: {
        requestNo: reqNo1,
        customerId: ovrCustPending.id,
        requestedById: (cashierUser ?? ownerUser).id,
        saleAmountPaisa: toPaisa(2450),
        paidAmountPaisa: toPaisa(500),
        requestedDuePaisa: toPaisa(1950),
        currentDuePaisa: pendingDue,
        creditLimitPaisa: ovrCustPending.creditLimitPaisa,
        projectedDuePaisa: pendingDue + toPaisa(1950),
        excessAmountPaisa: Math.max(toPaisa(450), pendingDue + toPaisa(1950) - ovrCustPending.creditLimitPaisa),
        reason: 'Regular neighborhood customer requesting weekly family grocery credit extension',
        status: 'pending',
        createdAt: ovr1Dt,
      },
    })

    await tx.creditOverrideRequest.create({
      data: {
        requestNo: reqNo2,
        customerId: ovrCustApproved.id,
        requestedById: (cashierUser ?? ownerUser).id,
        reviewedById: supervisorUser.id,
        saleAmountPaisa: toPaisa(1800),
        paidAmountPaisa: toPaisa(600),
        requestedDuePaisa: toPaisa(1200),
        currentDuePaisa: custBalanceMap.get(ovrCustApproved.id) ?? 0,
        creditLimitPaisa: ovrCustApproved.creditLimitPaisa,
        projectedDuePaisa: (custBalanceMap.get(ovrCustApproved.id) ?? 0) + toPaisa(1200),
        excessAmountPaisa: toPaisa(200),
        reason: 'Approved short-term credit limit relaxation for household groceries',
        status: 'approved',
        reviewNote: 'Approved for loyal customer — collect within 10 days',
        reviewedAt: new Date(ovr2Dt.getTime() + 15 * 60_000),
        expiresAt: new Date(ovr2Dt.getTime() + 72 * 60 * 60_000),
        createdAt: ovr2Dt,
      },
    })

    // Mark idempotency marker
    await tx.sequenceCounter.upsert({
      where: { name: ACTIVITY_SEED_KEY },
      update: { value: 1 },
      create: { name: ACTIVITY_SEED_KEY, value: 1 },
    })
  })
}
