import fs from 'node:fs'
import path from 'node:path'
import { PrismaClient, type Prisma } from '@prisma/client'
import { hashPasswordAsync } from './auth'

export const DATA_DIR = path.resolve(process.cwd(), 'data')
function resolveConfiguredDbFilePath(): string {
  const envUrl = (process.env.DATABASE_URL || '').trim()
  if (envUrl.startsWith('file:')) {
    let rawPath = envUrl.slice('file:'.length).split('?')[0]
    try {
      rawPath = decodeURIComponent(rawPath)
    } catch {
      // Keep rawPath as-is if not percent-encoded
    }
    if (rawPath) {
      if (path.isAbsolute(rawPath) || /^[a-zA-Z]:[\\/]/.test(rawPath)) {
        return rawPath
      }
      // Prisma CLI always resolves relative SQLite file: URLs relative to prisma/schema.prisma
      return path.resolve(process.cwd(), 'prisma', rawPath)
    }
  }
  return path.join(DATA_DIR, 'smart-pos.db')
}
export const DB_FILE_PATH = resolveConfiguredDbFilePath()
export const LEGACY_DB_FILE_PATH = path.join(DATA_DIR, 'smart-baki-khata.db')
export const BACKUP_DIR = path.join(DATA_DIR, 'backups')
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads')

fs.mkdirSync(DATA_DIR, { recursive: true })
fs.mkdirSync(path.dirname(DB_FILE_PATH), { recursive: true })
fs.mkdirSync(BACKUP_DIR, { recursive: true })
fs.mkdirSync(UPLOADS_DIR, { recursive: true })

// Non-destructive upgrade: preserve existing local database if smart-pos.db does not exist yet
if (
  !process.env.DATABASE_URL &&
  !fs.existsSync(DB_FILE_PATH) &&
  fs.existsSync(LEGACY_DB_FILE_PATH)
) {
  fs.copyFileSync(LEGACY_DB_FILE_PATH, DB_FILE_PATH)
}

export function getResolvedDbUrl(filePath = DB_FILE_PATH): string {
  return `file:${filePath.replace(/\\/g, '/')}`
}

let prismaInstance: PrismaClient | null = null
let writeQueue: Promise<unknown> = Promise.resolve()

async function configurePragmas(client: PrismaClient) {
  await client.$queryRawUnsafe('PRAGMA foreign_keys = ON;')
  await client.$queryRawUnsafe('PRAGMA journal_mode = WAL;')
  await client.$queryRawUnsafe('PRAGMA synchronous = NORMAL;')
  await client.$queryRawUnsafe('PRAGMA busy_timeout = 5000;')
}

export async function getPrisma(): Promise<PrismaClient> {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient({
      datasources: {
        db: { url: getResolvedDbUrl() },
      },
    })
    await prismaInstance.$connect()
    await configurePragmas(prismaInstance)
  }
  return prismaInstance
}

export async function disconnectPrisma(): Promise<void> {
  if (prismaInstance) {
    await prismaInstance.$disconnect()
    prismaInstance = null
  }
}

export async function createScopedPrisma(filePath: string): Promise<PrismaClient> {
  const client = new PrismaClient({
    datasources: {
      db: { url: getResolvedDbUrl(filePath) },
    },
  })
  await client.$connect()
  await client.$queryRawUnsafe('PRAGMA foreign_keys = ON;')
  return client
}

/**
 * Serializes mutating SQLite transactions to prevent SQLITE_BUSY write contention
 * and retries transient lock errors with short jitter.
 */
export function runWriteTx<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  const exec = async (): Promise<T> => {
    const prisma = await getPrisma()
    const maxAttempts = 4
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await prisma.$transaction(async (tx) => fn(tx), {
          maxWait: 5000,
          timeout: 30000,
        })
      } catch (err) {
        const msg = String((err as Error)?.message ?? '')
        const isBusy = /SQLITE_BUSY|database is locked|P2034/i.test(msg)
        if (!isBusy || attempt === maxAttempts) throw err
        await new Promise((r) => setTimeout(r, 40 * attempt + Math.floor(Math.random() * 40)))
      }
    }
    throw new Error('Transaction failed after retries')
  }

  const next = writeQueue.then(exec, exec)
  writeQueue = next.catch(() => undefined)
  return next
}

export const ALL_PERMISSIONS: { code: string; description: string }[] = [
  { code: 'pos.sell', description: 'Create POS sales and paid invoices' },
  { code: 'sale.view_all', description: 'View all cashiers sales and storewide sales history' },
  { code: 'sale.edit', description: 'Edit completed sales' },
  { code: 'sale.cancel', description: 'Cancel completed sales' },
  { code: 'sale.return', description: 'Process item returns and refunds' },
  { code: 'products.manage', description: 'Create, edit, and archive products and categories' },
  { code: 'inventory.adjust', description: 'View batches, receive stock, and adjust inventory' },
  { code: 'suppliers.manage', description: 'Manage supplier directory' },
  { code: 'purchases.manage', description: 'Create and receive supplier purchase orders' },
  { code: 'customers.manage', description: 'Manage Baki Khata customer directory, credit limits, and opening balances' },
  { code: 'baki.collect', description: 'Create Baki Khata credit sales and collect customer dues' },
  { code: 'credit.limits.manage', description: 'Configure customer credit limits and allowed due days' },
  { code: 'credit.overrides.approve', description: 'Review, approve, or reject credit limit override requests' },
  { code: 'expenses.manage', description: 'Record and manage store expenses' },
  { code: 'cashbook.view', description: 'View cashbook and payment method settlements' },
  { code: 'reports.view', description: 'View operational sales, dues, and inventory reports' },
  { code: 'reports.profit', description: 'View purchase costs, COGS, and profit reports' },
  { code: 'logs.view', description: 'View immutable system activity logs' },
  { code: 'users.manage', description: 'Create, edit, reset, and deactivate staff accounts' },
  { code: 'roles.manage', description: 'Configure role permissions matrix' },
  { code: 'settings.manage', description: 'Modify store and business settings' },
  { code: 'payments.manage', description: 'Enable and configure accepted payment methods' },
  { code: 'invoices.manage', description: 'Configure invoice prefix, format, and policies' },
  { code: 'backup.manage', description: 'Create backups, restore database, and manage data migration' },
  { code: 'owner.manage', description: 'Full business ownership, user management, and critical business controls' },
]

export const ROLE_PERMISSION_MAP: Record<string, string[]> = {
  owner: ALL_PERMISSIONS.map((p) => p.code),
  admin: [
    'pos.sell',
    'sale.view_all',
    'sale.edit',
    'sale.cancel',
    'sale.return',
    'products.manage',
    'inventory.adjust',
    'suppliers.manage',
    'purchases.manage',
    'customers.manage',
    'baki.collect',
    'credit.limits.manage',
    'credit.overrides.approve',
    'expenses.manage',
    'cashbook.view',
    'reports.view',
    'reports.profit',
    'logs.view',
    'users.manage',
    'roles.manage',
  ],
  manager: [
    'pos.sell',
    'sale.view_all',
    'sale.edit',
    'sale.cancel',
    'sale.return',
    'products.manage',
    'inventory.adjust',
    'suppliers.manage',
    'purchases.manage',
    'customers.manage',
    'baki.collect',
    'expenses.manage',
    'cashbook.view',
    'reports.view',
    'reports.profit',
  ],
  cashier: ['pos.sell', 'sale.return'],
}

export const GROCERY_DEFAULT_UNITS = ['kg', 'gram', 'litre', 'ml', 'packet', 'piece', 'dozen', 'bottle', 'box']

export async function ensureBootstrapDefaults(): Promise<void> {
  const prisma = await getPrisma()

  for (const perm of ALL_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: perm.code },
      update: { description: perm.description },
      create: perm,
    })
  }

  const allPerms = await prisma.permission.findMany()
  const permByCode = new Map(allPerms.map((p) => [p.code, p.id]))

  const roleDefs: { name: string; description: string }[] = [
    { name: 'owner', description: 'Primary Store Owner with unrestricted access across all shop modules' },
    { name: 'admin', description: 'Store Admin managing products, inventory, customers, credit rules, sales, users, suppliers, reports, and audit logs' },
    { name: 'manager', description: 'Store manager for products, inventory, sales, Baki Khata, and reports' },
    { name: 'cashier', description: 'Front-counter POS billing and permitted sales history' },
  ]

  // Ensure any leftover legacy 'shop_owner' role is consolidated into 'manager' without deleting users
  const legacyOwnerRole = await prisma.role.findUnique({ where: { name: 'shop_owner' } })
  const managerRole = await prisma.role.upsert({
    where: { name: 'manager' },
    update: { description: roleDefs[2].description },
    create: roleDefs[2],
  })
  if (legacyOwnerRole && legacyOwnerRole.id !== managerRole.id) {
    await prisma.user.updateMany({
      where: { roleId: legacyOwnerRole.id },
      data: { roleId: managerRole.id },
    })
    await prisma.role.delete({ where: { id: legacyOwnerRole.id } })
  }

  const roleInitFlag = await prisma.sequenceCounter.findUnique({ where: { name: 'roles_v5_admin_portal' } })

  for (const r of roleDefs) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description },
      create: r,
    })

    const existingCount = await prisma.rolePermission.count({ where: { roleId: role.id } })
    if (!roleInitFlag || r.name === 'owner' || existingCount === 0) {
      if (!roleInitFlag && (r.name === 'owner' || r.name === 'admin')) {
        await prisma.rolePermission.deleteMany({ where: { roleId: role.id } })
      }
      if (!roleInitFlag && existingCount === 0 && r.name !== 'owner' && r.name !== 'admin') {
        await prisma.rolePermission.deleteMany({ where: { roleId: role.id } })
      }
      if (r.name === 'owner' || r.name === 'admin' || existingCount === 0) {
        const codes = ROLE_PERMISSION_MAP[r.name] ?? []
        for (const code of codes) {
          const pid = permByCode.get(code)
          if (!pid) continue
          await prisma.rolePermission.upsert({
            where: { roleId_permissionId: { roleId: role.id, permissionId: pid } },
            update: {},
            create: { roleId: role.id, permissionId: pid },
          })
        }
      }
    }
  }

  if (!roleInitFlag) {
    await prisma.sequenceCounter.upsert({
      where: { name: 'roles_v5_admin_portal' },
      update: { value: 1 },
      create: { name: 'roles_v5_admin_portal', value: 1 },
    })
  }

  const existingSetting = await prisma.businessSetting.findUnique({ where: { id: 'default' } })
  if (existingSetting) {
    const updates: Prisma.BusinessSettingUpdateInput = {}
    if (
      existingSetting.shopName === 'Smart Baki Khata Store' ||
      existingSetting.shopName === 'Smart Baki Khata' ||
      existingSetting.shopName === 'Smart POS'
    ) {
      updates.shopName = 'SMART POS'
    }
    try {
      const parsedUnits = JSON.parse(existingSetting.unitsJson) as unknown
      if (
        !Array.isArray(parsedUnits) ||
        JSON.stringify(parsedUnits) === JSON.stringify(['pcs', 'kg', 'ltr', 'pack', 'dozen'])
      ) {
        updates.unitsJson = JSON.stringify(GROCERY_DEFAULT_UNITS)
      }
    } catch {
      updates.unitsJson = JSON.stringify(GROCERY_DEFAULT_UNITS)
    }
    if (Object.keys(updates).length > 0) {
      await prisma.businessSetting.update({ where: { id: 'default' }, data: updates })
    }
  }

  await prisma.businessSetting.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      shopName: 'SMART POS',
      address: '',
      phone: '',
      email: '',
      invoiceFooter: 'Thank you for shopping with us!',
      returnPolicy: 'Items can be returned or exchanged within 7 days with original invoice in intact condition.',
      termsAndConditions: 'Goods once sold are subject to store return policy. Please retain this invoice for returns.',
      currencySymbol: '৳',
      taxRateBps: 0,
      defaultCreditDays: 15,
      expiryWarnDays: 30,
      cashierMaxDiscountBps: 1000,
      unitsJson: JSON.stringify(GROCERY_DEFAULT_UNITS),
      enabledPaymentMethodsJson: JSON.stringify(['cash', 'card', 'bkash', 'nagad', 'bank']),
      invoicePrefix: 'INV',
      defaultInvoiceFormat: 'a4',
      dateFormat: 'dd MMM yyyy',
      allowNegativeStock: false,
      sessionTtlMinutes: 720,
    },
  })

  // Ensure primary Owner account exists without resetting DB or overwriting existing passwords.
  const findUserByUsernameCI = async (uname: string) => {
    const rows = (await prisma.$queryRaw`
      SELECT id FROM User WHERE LOWER(username) = LOWER(${uname}) LIMIT 1
    `) as { id: string }[]
    if (!rows[0]?.id) return null
    return prisma.user.findUnique({
      where: { id: rows[0].id },
      include: { role: true },
    })
  }

  const ownerRole = await prisma.role.findUnique({ where: { name: 'owner' } })
  if (!ownerRole) {
    throw new Error('Owner role must be initialized before account provisioning')
  }

  const existingOwnerByRole = await prisma.user.findFirst({
    where: { roleId: ownerRole.id },
    include: { role: true },
  })
  const existingOwnerByUsername = await findUserByUsernameCI('owner')

  if (existingOwnerByRole) {
    if (!existingOwnerByRole.isActive) {
      await prisma.user.update({ where: { id: existingOwnerByRole.id }, data: { isActive: true } })
    }
  } else if (existingOwnerByUsername) {
    console.warn(
      `[bootstrap] Conflict: username "${existingOwnerByUsername.username}" already exists with role "${existingOwnerByUsername.role.name}" instead of "owner". Existing account and password were not modified.`,
    )
  } else {
    const initialOwnerPassword = process.env.INITIAL_OWNER_PASSWORD || 'owner123'
    const { hash, salt } = await hashPasswordAsync(initialOwnerPassword)
    await runWriteTx(async (tx) => {
      const doubleCheck = await tx.user.findFirst({ where: { roleId: ownerRole.id } })
      if (doubleCheck) return
      const createdOwner = await tx.user.create({
        data: {
          fullName: 'Store Owner',
          username: 'owner',
          email: null,
          phone: '',
          passwordHash: hash,
          passwordSalt: salt,
          roleId: ownerRole.id,
          isActive: true,
          mustChangePassword: true,
        },
      })
      await writeActivity(
        tx,
        createdOwner,
        'Initial owner created',
        'user',
        createdOwner.id,
        `Initialized primary Owner account (${createdOwner.username}); password change required on first login`,
      )
    })
  }

  // Ensure initial Store Admin account exists idempotently without overwriting existing credentials.
  const adminRole = await prisma.role.findUnique({ where: { name: 'admin' } })
  if (adminRole) {
    const existingAdminByRole = await prisma.user.findFirst({
      where: { roleId: adminRole.id },
      include: { role: true },
    })
    const existingAdminByUsername = await findUserByUsernameCI('admin')

    if (existingAdminByRole) {
      const { verifyPasswordAsync } = await import('./auth')
      const adminSeedFlag = await prisma.sequenceCounter.findUnique({ where: { name: 'admin_seed_123_v1' } })
      if (!adminSeedFlag) {
        if (
          existingAdminByRole.username === 'admin' &&
          existingAdminByRole.lastLoginAt === null &&
          (await verifyPasswordAsync('admin123', existingAdminByRole.passwordHash, existingAdminByRole.passwordSalt))
        ) {
          const { hash, salt } = await hashPasswordAsync('123')
          await prisma.user.update({
            where: { id: existingAdminByRole.id },
            data: { passwordHash: hash, passwordSalt: salt, mustChangePassword: false },
          })
        }
        await prisma.sequenceCounter.upsert({
          where: { name: 'admin_seed_123_v1' },
          update: { value: 1 },
          create: { name: 'admin_seed_123_v1', value: 1 },
        })
      }
    } else if (existingAdminByUsername) {
      console.warn(
        `[bootstrap] Conflict: username "${existingAdminByUsername.username}" already exists with role "${existingAdminByUsername.role.name}" instead of "admin". Existing account and password were not modified.`,
      )
    } else {
      const { hash, salt } = await hashPasswordAsync('123')
      await runWriteTx(async (tx) => {
        const doubleCheck = await tx.user.findFirst({ where: { roleId: adminRole.id } })
        if (doubleCheck) return
        const createdAdmin = await tx.user.create({
          data: {
            fullName: 'Store Admin',
            username: 'admin',
            email: null,
            phone: '',
            passwordHash: hash,
            passwordSalt: salt,
            roleId: adminRole.id,
            isActive: true,
            mustChangePassword: false,
          },
        })
        await tx.sequenceCounter.upsert({
          where: { name: 'admin_seed_123_v1' },
          update: { value: 1 },
          create: { name: 'admin_seed_123_v1', value: 1 },
        })
        await writeActivity(
          tx,
          createdAdmin,
          'Initial admin created',
          'user',
          createdAdmin.id,
          `Initialized Store Admin account (${createdAdmin.username})`,
        )
      })
    }
  }
}

export async function nextSequence(
  tx: Prisma.TransactionClient,
  counterName: string,
  prefix: string,
  pad = 5,
): Promise<string> {
  const row = await tx.sequenceCounter.upsert({
    where: { name: counterName },
    update: { value: { increment: 1 } },
    create: { name: counterName, value: 1 },
  })
  return `${prefix}-${String(row.value).padStart(pad, '0')}`
}

export async function writeActivity(
  tx: Prisma.TransactionClient,
  actor: { id?: string | null; fullName: string },
  action: string,
  entityType: string,
  entityId: string,
  detail: string,
  ipAddress = '',
): Promise<void> {
  await tx.activityLog.create({
    data: {
      userId: actor.id ?? null,
      userName: actor.fullName,
      action,
      entityType,
      entityId,
      detail,
      ipAddress,
    },
  })
}
