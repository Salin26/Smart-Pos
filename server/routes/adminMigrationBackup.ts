import fs from 'node:fs'
import path from 'node:path'
import express, { Router } from 'express'
import { z } from 'zod'
import {
  generateOpaqueToken,
  getClientIp,
  hashPasswordAsync,
  hashToken,
  requireAuth,
  requirePermission,
  requireRoles,
  revokeUserSessions,
} from '../auth'
import {
  BACKUP_DIR,
  createScopedPrisma,
  DB_FILE_PATH,
  disconnectPrisma,
  ensureBootstrapDefaults,
  getPrisma,
  runWriteTx,
  writeActivity,
} from '../db'
import { clearDemoDataset, getDemoStatus, seedDemoDataset } from '../demoSeed'
import { calcLineCogsPaisa, calcLineTotalPaisa, toMilli, toPaisa } from '../money'
import { isBlockedHost, isSafeImageUrl } from '../services/productImages'

export const adminMigrationBackupRouter = Router()

const roleEnum = z.enum(['owner', 'admin', 'manager', 'cashier'])

const ownerProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required'),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may contain letters, numbers, dot, underscore, or dash'),
  email: z.string().trim().email('Invalid email address').optional().or(z.literal('')).nullable(),
  phone: z.string().trim().max(30).optional().default(''),
})

const createUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required'),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may contain letters, numbers, dot, underscore, or dash'),
  email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
  phone: z.string().trim().max(30).optional().default(''),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: roleEnum,
  isActive: z.boolean().default(true),
  mustChangePassword: z.boolean().optional().default(false),
})

const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).optional(),
  email: z.string().trim().email('Invalid email address').optional().or(z.literal('')).nullable(),
  phone: z.string().trim().max(30).optional(),
  role: roleEnum.optional(),
  password: z.string().min(6).optional(),
  isActive: z.boolean().optional(),
  mustChangePassword: z.boolean().optional(),
})

const rolePermissionsSchema = z.object({
  permissions: z.array(z.string().min(1)),
})

const settingsSchema = z.object({
  shopName: z.string().trim().min(1).optional(),
  address: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().optional(),
  logoUrl: z.string().nullable().optional(),
  invoiceFooter: z.string().trim().optional(),
  returnPolicy: z.string().trim().optional(),
  termsAndConditions: z.string().trim().optional(),
  currencySymbol: z.string().trim().min(1).max(6).optional(),
  taxRatePercent: z.number().min(0).max(50).optional(),
  defaultCreditDays: z.number().int().min(1).max(365).optional(),
  expiryWarnDays: z.number().int().min(0).max(365).optional(),
  cashierMaxDiscountPercent: z.number().min(0).max(100).optional(),
  units: z.array(z.string().trim().min(1)).min(1).optional(),
  enabledPaymentMethods: z
    .array(z.enum(['cash', 'card', 'bkash', 'nagad', 'bank']))
    .min(1, 'At least one payment method must remain enabled')
    .optional(),
  invoicePrefix: z
    .string()
    .trim()
    .min(1)
    .max(10)
    .regex(/^[a-zA-Z0-9-]+$/, 'Invoice prefix can only contain letters, numbers, and dash')
    .optional(),
  defaultInvoiceFormat: z.enum(['a4', 'thermal']).optional(),
  dateFormat: z.enum(['dd MMM yyyy', 'yyyy-MM-dd', 'dd/MM/yyyy', 'MM/dd/yyyy']).optional(),
  allowNegativeStock: z.boolean().optional(),
  sessionTtlMinutes: z.number().int().min(15).max(10080).optional(),
})

const OWNER_ONLY_PERMISSIONS = new Set([
  'owner.manage',
  'settings.manage',
  'payments.manage',
  'invoices.manage',
  'backup.manage',
])

// ---------------- USERS & ROLES ----------------
adminMigrationBackupRouter.get('/permissions', requireAuth, async (req, res, next) => {
  try {
    const isOwner = req.authUser!.role === 'owner'
    const canView = isOwner || req.authUser!.permissions.includes('roles.manage')
    if (!canView) return res.status(403).json({ error: 'Permission denied' })

    const prisma = await getPrisma()
    const permissions = await prisma.permission.findMany({ orderBy: { code: 'asc' } })
    const filtered = isOwner ? permissions : permissions.filter((p) => !OWNER_ONLY_PERMISSIONS.has(p.code))
    res.json({ permissions: filtered })
  } catch (err) {
    next(err)
  }
})

adminMigrationBackupRouter.get('/roles', requireAuth, async (req, res, next) => {
  try {
    const isOwner = req.authUser!.role === 'owner'
    const allowed =
      isOwner ||
      req.authUser!.permissions.includes('users.manage') ||
      req.authUser!.permissions.includes('roles.manage')
    if (!allowed) return res.status(403).json({ error: 'Permission denied' })

    const prisma = await getPrisma()
    const roles = await prisma.role.findMany({
      where: isOwner ? undefined : { name: { in: ['manager', 'cashier'] } },
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true } },
      },
      orderBy: { name: 'asc' },
    })
    const order = { owner: 0, admin: 1, manager: 2, cashier: 3 } as Record<string, number>
    roles.sort((a, b) => (order[a.name] ?? 9) - (order[b.name] ?? 9))
    res.json({
      roles: roles.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        userCount: r._count.users,
        permissions: r.permissions.map((rp) => rp.permission.code),
      })),
    })
  } catch (err) {
    next(err)
  }
})

adminMigrationBackupRouter.patch('/roles/:id/permissions', requireAuth, async (req, res, next) => {
  try {
    const isOwner = req.authUser!.role === 'owner'
    const canEditRoles = isOwner || req.authUser!.permissions.includes('roles.manage')
    if (!canEditRoles) {
      return res.status(403).json({ error: 'Permission denied: requires Store Owner or Admin authorization' })
    }

    const parsed = rolePermissionsSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid permissions' })

    const ip = getClientIp(req)
    const updatedRole = await runWriteTx(async (tx) => {
      const role = await tx.role.findUnique({ where: { id: String(req.params.id) } })
      if (!role) throw new Error('Role not found')
      if (role.name === 'owner') {
        throw new Error('FORBIDDEN:Store Owner role always retains unrestricted business ownership permissions')
      }
      if (!isOwner && role.name === 'admin') {
        throw new Error('FORBIDDEN:Only the Store Owner can modify Store Admin role permissions')
      }
      if (!isOwner && parsed.data.permissions.some((p) => OWNER_ONLY_PERMISSIONS.has(p))) {
        throw new Error('FORBIDDEN:Only the Store Owner can grant system, settings, or ownership privileges')
      }

      const validPerms = await tx.permission.findMany({
        where: { code: { in: parsed.data.permissions } },
      })

      await tx.rolePermission.deleteMany({ where: { roleId: role.id } })
      for (const perm of validPerms) {
        await tx.rolePermission.create({
          data: { roleId: role.id, permissionId: perm.id },
        })
      }

      await writeActivity(
        tx,
        req.authUser!,
        'Role permissions updated',
        'role',
        role.id,
        `${role.name}: ${validPerms.map((p) => p.code).join(', ') || 'none'}`,
        ip,
      )
      return { role, permissions: validPerms.map((p) => p.code) }
    })

    res.json({ role: { id: updatedRole.role.id, name: updatedRole.role.name, permissions: updatedRole.permissions } })
  } catch (err) {
    const msg = (err as Error).message
    if (msg.startsWith('FORBIDDEN:')) return res.status(403).json({ error: msg.replace('FORBIDDEN:', '') })
    if (/not found/i.test(msg)) return res.status(400).json({ error: msg })
    next(err)
  }
})

adminMigrationBackupRouter.get('/users', requireAuth, requirePermission('users.manage'), async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const isOwner = req.authUser!.role === 'owner'
    const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : ''

    const users = await prisma.user.findMany({
      where: isOwner
        ? roleFilter
          ? { role: { name: roleFilter } }
          : undefined
        : {
            role: {
              name: {
                in:
                  roleFilter === 'admin' || roleFilter === 'manager' || roleFilter === 'cashier'
                    ? [roleFilter]
                    : ['admin', 'manager', 'cashier'],
              },
            },
          },
      include: {
        role: true,
        sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true } },
      },
      orderBy: { createdAt: 'asc' },
    })
    res.json({
      users: users.map((u) => {
        const isProtectedOwner = u.role.name === 'owner'
        return {
          id: u.id,
          fullName: u.fullName,
          username: u.username,
          email: u.email ?? null,
          phone: u.phone ?? '',
          role: u.role.name,
          isActive: u.isActive,
          mustChangePassword: Boolean(u.mustChangePassword),
          isProtectedOwner,
          activeSessions: u.sessions.length,
          lastLoginAt: u.lastLoginAt,
          createdAt: u.createdAt,
        }
      }),
    })
  } catch (err) {
    next(err)
  }
})

adminMigrationBackupRouter.get('/users/:id/activity', requireAuth, requirePermission('users.manage'), async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const target = await prisma.user.findUnique({ where: { id: String(req.params.id) }, include: { role: true } })
    if (!target) return res.status(404).json({ error: 'User not found' })
    if (req.authUser!.role !== 'owner' && target.role.name === 'owner') {
      return res.status(403).json({ error: 'Owner activity logs are restricted to the Store Owner' })
    }
    const logs = await prisma.activityLog.findMany({
      where: { userId: String(req.params.id) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    res.json({ logs })
  } catch (err) {
    next(err)
  }
})

adminMigrationBackupRouter.post('/users', requireAuth, requirePermission('users.manage'), async (req, res, next) => {
  try {
    const parsed = createUserSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid user' })

    const v = parsed.data
    const ip = getClientIp(req)
    if (v.role === 'owner') {
      return res.status(403).json({ error: 'Additional Owner accounts cannot be created or transferred through user management' })
    }

    const cleanUsername = v.username.trim()
    const cleanEmail = v.email?.trim() ? v.email.trim().toLowerCase() : null
    const { hash, salt } = await hashPasswordAsync(v.password)
    const created = await runWriteTx(async (tx) => {
      const existingUsername = (await tx.$queryRaw`
        SELECT id FROM User WHERE LOWER(username) = LOWER(${cleanUsername}) LIMIT 1
      `) as { id: string }[]
      if (existingUsername.length > 0) {
        throw new Error('UNIQUE:Username already exists')
      }

      const role = await tx.role.findUnique({ where: { name: v.role } })
      if (!role) throw new Error('Role not found')
      const user = await tx.user.create({
        data: {
          fullName: v.fullName,
          username: cleanUsername,
          email: cleanEmail,
          phone: v.phone?.trim() || '',
          passwordHash: hash,
          passwordSalt: salt,
          roleId: role.id,
          isActive: v.isActive,
          mustChangePassword: Boolean(v.mustChangePassword),
        },
        include: { role: true },
      })
      await writeActivity(tx, req.authUser!, 'User created', 'user', user.id, `${user.username} (${user.role.name})`, ip)
      return user
    })

    res.status(201).json({
      user: {
        id: created.id,
        fullName: created.fullName,
        username: created.username,
        email: created.email,
        phone: created.phone,
        role: created.role.name,
        isActive: created.isActive,
        mustChangePassword: created.mustChangePassword,
      },
    })
  } catch (err) {
    const msg = String((err as Error).message ?? '')
    if (msg.startsWith('UNIQUE:')) {
      return res.status(409).json({ error: msg.replace('UNIQUE:', '') })
    }
    if ((err as { code?: string }).code === 'P2002') {
      return res.status(409).json({ error: /email/i.test(msg) ? 'Email address already in use' : 'Username already exists' })
    }
    next(err)
  }
})

adminMigrationBackupRouter.patch('/users/:id', requireAuth, requirePermission('users.manage'), async (req, res, next) => {
  try {
    const parsed = updateUserSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update' })

    const v = parsed.data
    const ip = getClientIp(req)
    const newCreds = v.password ? await hashPasswordAsync(v.password) : null

    const result = await runWriteTx(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: String(req.params.id) },
        include: { role: true },
      })
      if (!target) throw new Error('User not found')

      if (req.authUser!.role !== 'owner' && (target.role.name === 'owner' || v.role === 'owner')) {
        throw new Error('FORBIDDEN:Only the Store Owner can modify the Owner account')
      }
      if (v.role === 'owner' && target.role.name !== 'owner') {
        throw new Error('FORBIDDEN:Business ownership cannot be transferred or assigned to another user')
      }
      if (target.id === req.authUser!.id && v.isActive === false) {
        throw new Error('You cannot deactivate your own active account')
      }

      if (target.role.name === 'owner' && ((v.role && v.role !== 'owner') || v.isActive === false)) {
        const otherActiveOwners = await tx.user.count({
          where: {
            id: { not: target.id },
            isActive: true,
            role: { name: 'owner' },
          },
        })
        if (otherActiveOwners === 0) {
          throw new Error('Cannot deactivate or demote the Store Owner account')
        }
      }

      let nextRoleId = target.roleId
      if (v.role && v.role !== target.role.name) {
        const r = await tx.role.findUnique({ where: { name: v.role } })
        if (!r) throw new Error('Role not found')
        nextRoleId = r.id
      }

      const nextEmail =
        v.email === undefined ? target.email : v.email && v.email.trim() ? v.email.trim().toLowerCase() : null

      const updated = await tx.user.update({
        where: { id: target.id },
        data: {
          fullName: v.fullName ?? target.fullName,
          email: nextEmail,
          phone: v.phone !== undefined ? v.phone.trim() : target.phone,
          roleId: nextRoleId,
          isActive: v.isActive !== undefined ? v.isActive : target.isActive,
          mustChangePassword:
            v.mustChangePassword !== undefined ? v.mustChangePassword : newCreds ? false : target.mustChangePassword,
          passwordHash: newCreds ? newCreds.hash : target.passwordHash,
          passwordSalt: newCreds ? newCreds.salt : target.passwordSalt,
        },
        include: { role: true },
      })

      const shouldRevoke = Boolean(newCreds) || v.isActive === false || (v.role && v.role !== target.role.name)
      if (shouldRevoke) {
        await tx.session.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: new Date() },
        })
      }

      await writeActivity(tx, req.authUser!, 'User updated', 'user', updated.id, `${updated.username} (${updated.role.name})`, ip)
      return updated
    })

    res.json({
      user: {
        id: result.id,
        fullName: result.fullName,
        username: result.username,
        email: result.email,
        phone: result.phone,
        role: result.role.name,
        isActive: result.isActive,
        mustChangePassword: result.mustChangePassword,
      },
    })
  } catch (err) {
    const msg = (err as Error).message
    if ((err as { code?: string }).code === 'P2002') {
      return res.status(409).json({ error: 'Email address is already assigned to another user' })
    }
    if (msg.startsWith('FORBIDDEN:')) return res.status(403).json({ error: msg.replace('FORBIDDEN:', '') })
    if (/deactivate|demote|not found/i.test(msg)) return res.status(400).json({ error: msg })
    next(err)
  }
})

adminMigrationBackupRouter.post('/users/:id/reset-token', requireAuth, requirePermission('users.manage'), async (req, res, next) => {
  try {
    const ip = getClientIp(req)
    const rawCode = generateOpaqueToken(4).toUpperCase() // 8 hex chars
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000)
    const tokenHash = hashToken(rawCode)

    const target = await runWriteTx(async (tx) => {
      const u = await tx.user.findUnique({ where: { id: String(req.params.id) }, include: { role: true } })
      if (!u) throw new Error('User not found')
      if (req.authUser!.role !== 'owner' && u.role.name === 'owner') {
        throw new Error('FORBIDDEN:Only the Store Owner can issue a reset code for the Owner account')
      }
      await tx.user.update({
        where: { id: u.id },
        data: { resetTokenHash: tokenHash, resetTokenExpiresAt: expiresAt },
      })
      await writeActivity(tx, req.authUser!, 'Reset code issued', 'user', u.id, `Issued 15-minute reset code for ${u.username}`, ip)
      return u
    })

    res.json({
      username: target.username,
      resetCode: rawCode,
      expiresAt,
    })
  } catch (err) {
    const msg = (err as Error).message
    if (msg.startsWith('FORBIDDEN:')) return res.status(403).json({ error: msg.replace('FORBIDDEN:', '') })
    if (/not found/i.test(msg)) return res.status(404).json({ error: msg })
    next(err)
  }
})

adminMigrationBackupRouter.delete('/users/:id', requireAuth, requirePermission('users.manage'), async (req, res, next) => {
  try {
    const targetId = String(req.params.id)
    const ip = getClientIp(req)
    if (targetId === req.authUser!.id) {
      return res.status(400).json({ error: 'You cannot delete your own active user account' })
    }

    await runWriteTx(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: targetId },
        include: { role: true },
      })
      if (!target) throw new Error('User not found')
      if (req.authUser!.role !== 'owner' && target.role.name === 'owner') {
        throw new Error('FORBIDDEN:Only the Store Owner can manage the Owner account')
      }
      if (target.role.name === 'owner' && target.isActive) {
        const otherActiveOwners = await tx.user.count({
          where: { id: { not: target.id }, isActive: true, role: { name: 'owner' } },
        })
        if (otherActiveOwners === 0) {
          throw new Error('Cannot delete the last active Store Owner')
        }
      }

      const [salesRef, purchasesRef, returnsRef, paymentsRef, expensesRef] = await Promise.all([
        tx.sale.count({ where: { cashierId: target.id } }),
        tx.purchase.count({ where: { createdById: target.id } }),
        tx.returnRecord.count({ where: { processedById: target.id } }),
        tx.payment.count({ where: { createdById: target.id } }),
        tx.expense.count({ where: { createdById: target.id } }),
      ])
      if (salesRef + purchasesRef + returnsRef + paymentsRef + expensesRef > 0) {
        throw new Error(
          'REF_EXISTS:This user has recorded sales, purchases, payments, or expenses. Deactivate the user instead to preserve financial audit records.',
        )
      }

      await tx.session.deleteMany({ where: { userId: target.id } })
      await tx.user.delete({ where: { id: target.id } })
      await writeActivity(tx, req.authUser!, 'User deleted', 'user', target.id, `Deleted user ${target.username} (${target.role.name})`, ip)
    })

    res.json({ ok: true })
  } catch (err) {
    const msg = (err as Error).message
    if (msg.startsWith('FORBIDDEN:')) return res.status(403).json({ error: msg.replace('FORBIDDEN:', '') })
    if (msg.startsWith('REF_EXISTS:')) return res.status(409).json({ error: msg.replace('REF_EXISTS:', '') })
    if (/last active|not found/i.test(msg)) return res.status(400).json({ error: msg })
    next(err)
  }
})

adminMigrationBackupRouter.post('/users/:id/revoke-sessions', requireAuth, requirePermission('users.manage'), async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const target = await prisma.user.findUnique({ where: { id: String(req.params.id) }, include: { role: true } })
    if (!target) return res.status(404).json({ error: 'User not found' })
    if (req.authUser!.role !== 'owner' && target.role.name === 'owner') {
      return res.status(403).json({ error: 'Only the Store Owner can revoke Owner sessions' })
    }
    const ip = getClientIp(req)
    await revokeUserSessions(String(req.params.id))
    await runWriteTx(async (tx) => {
      await writeActivity(tx, req.authUser!, 'Sessions revoked', 'user', String(req.params.id), 'Forced sign-out of user sessions', ip)
    })
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

adminMigrationBackupRouter.patch('/owner/profile', requireAuth, requireRoles('owner'), async (req, res, next) => {
  try {
    const parsed = ownerProfileSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile' })

    const v = parsed.data
    const ip = getClientIp(req)
    const cleanUsername = v.username.trim()
    const cleanEmail = v.email?.trim() ? v.email.trim().toLowerCase() : null

    const updated = await runWriteTx(async (tx) => {
      const existingByUsername = (await tx.$queryRaw`
        SELECT id FROM User WHERE LOWER(username) = LOWER(${cleanUsername}) AND id != ${req.authUser!.id} LIMIT 1
      `) as { id: string }[]
      if (existingByUsername.length > 0) {
        throw new Error('UNIQUE:Username is already in use')
      }

      const row = await tx.user.update({
        where: { id: req.authUser!.id },
        data: {
          fullName: v.fullName,
          username: cleanUsername,
          email: cleanEmail,
          phone: v.phone?.trim() ?? '',
        },
        include: {
          role: { include: { permissions: { include: { permission: true } } } },
        },
      })
      await writeActivity(tx, req.authUser!, 'Owner profile updated', 'user', row.id, `${row.fullName} (@${row.username})`, ip)
      return row
    })

    res.json({
      user: {
        id: updated.id,
        fullName: updated.fullName,
        username: updated.username,
        email: updated.email,
        phone: updated.phone,
        role: updated.role.name,
        permissions: updated.role.permissions.map((rp) => rp.permission.code),
        isActive: updated.isActive,
        mustChangePassword: Boolean(updated.mustChangePassword),
      },
    })
  } catch (err) {
    const msg = String((err as Error).message ?? '')
    if (msg.startsWith('UNIQUE:')) return res.status(409).json({ error: msg.replace('UNIQUE:', '') })
    if ((err as { code?: string }).code === 'P2002') {
      return res.status(409).json({ error: 'Email or username is already in use' })
    }
    next(err)
  }
})

// ---------------- SETTINGS ----------------
adminMigrationBackupRouter.get('/settings', requireAuth, async (_req, res, next) => {
  try {
    const prisma = await getPrisma()
    const settings = await prisma.businessSetting.findUnique({ where: { id: 'default' } })
    res.json({ settings })
  } catch (err) {
    next(err)
  }
})

adminMigrationBackupRouter.patch('/settings', requireAuth, async (req, res, next) => {
  try {
    const user = req.authUser!
    const isOwner = user.role === 'owner'
    const canBusiness = isOwner || user.permissions.includes('settings.manage')
    const canPayments = isOwner || user.permissions.includes('payments.manage')
    const canInvoices = isOwner || user.permissions.includes('invoices.manage')

    if (!canBusiness && !canPayments && !canInvoices) {
      return res.status(403).json({ error: 'Permission denied: settings modification requires Owner authorization' })
    }

    const parsed = settingsSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings' })

    const v = parsed.data
    const ip = getClientIp(req)
    if (v.allowNegativeStock !== undefined && !isOwner) {
      return res.status(403).json({ error: 'Only the Store Owner can toggle the Negative Stock Policy' })
    }
    if (canBusiness && v.logoUrl) {
      if (!isSafeImageUrl(v.logoUrl)) {
        return res.status(400).json({ error: 'Invalid logo URL scheme or path' })
      }
      if (/^https?:\/\//i.test(v.logoUrl)) {
        try {
          if (isBlockedHost(new URL(v.logoUrl).hostname)) {
            return res.status(400).json({ error: 'External logo host is not allowed' })
          }
        } catch {
          return res.status(400).json({ error: 'Invalid logo URL' })
        }
      }
    }

    const settings = await runWriteTx(async (tx) => {
      const existing = await tx.businessSetting.findUnique({ where: { id: 'default' } })
      const updated = await tx.businessSetting.update({
        where: { id: 'default' },
        data: {
          shopName: canBusiness && v.shopName !== undefined ? v.shopName : existing?.shopName ?? 'SMART POS',
          address: canBusiness && v.address !== undefined ? v.address : existing?.address ?? '',
          phone: canBusiness && v.phone !== undefined ? v.phone : existing?.phone ?? '',
          email: canBusiness && v.email !== undefined ? v.email : existing?.email ?? '',
          logoUrl: canBusiness && v.logoUrl !== undefined ? v.logoUrl : existing?.logoUrl,
          invoiceFooter: canInvoices && v.invoiceFooter !== undefined ? v.invoiceFooter : existing?.invoiceFooter ?? '',
          returnPolicy: canInvoices && v.returnPolicy !== undefined ? v.returnPolicy : existing?.returnPolicy ?? '',
          termsAndConditions:
            canInvoices && v.termsAndConditions !== undefined ? v.termsAndConditions : existing?.termsAndConditions ?? '',
          currencySymbol: canBusiness && v.currencySymbol !== undefined ? v.currencySymbol : existing?.currencySymbol ?? '৳',
          taxRateBps:
            canBusiness && v.taxRatePercent !== undefined ? Math.round(v.taxRatePercent * 100) : existing?.taxRateBps ?? 0,
          defaultCreditDays:
            canBusiness && v.defaultCreditDays !== undefined ? v.defaultCreditDays : existing?.defaultCreditDays ?? 15,
          expiryWarnDays: canBusiness && v.expiryWarnDays !== undefined ? v.expiryWarnDays : existing?.expiryWarnDays ?? 30,
          cashierMaxDiscountBps:
            canBusiness && v.cashierMaxDiscountPercent !== undefined
              ? Math.round(v.cashierMaxDiscountPercent * 100)
              : existing?.cashierMaxDiscountBps ?? 1000,
          unitsJson: canBusiness && v.units ? JSON.stringify(v.units) : existing?.unitsJson,
          enabledPaymentMethodsJson:
            canPayments && v.enabledPaymentMethods
              ? JSON.stringify(v.enabledPaymentMethods)
              : existing?.enabledPaymentMethodsJson,
          invoicePrefix:
            canInvoices && v.invoicePrefix !== undefined
              ? v.invoicePrefix.toUpperCase()
              : existing?.invoicePrefix ?? 'INV',
          defaultInvoiceFormat:
            canInvoices && v.defaultInvoiceFormat !== undefined
              ? v.defaultInvoiceFormat
              : existing?.defaultInvoiceFormat ?? 'a4',
          dateFormat: canBusiness && v.dateFormat !== undefined ? v.dateFormat : existing?.dateFormat ?? 'dd MMM yyyy',
          allowNegativeStock:
            isOwner && v.allowNegativeStock !== undefined ? v.allowNegativeStock : existing?.allowNegativeStock ?? false,
          sessionTtlMinutes:
            canBusiness && v.sessionTtlMinutes !== undefined ? v.sessionTtlMinutes : existing?.sessionTtlMinutes ?? 720,
        },
      })
      await writeActivity(tx, req.authUser!, 'Settings updated', 'settings', 'default', updated.shopName, ip)
      return updated
    })

    res.json({ settings })
  } catch (err) {
    next(err)
  }
})

// ---------------- BACKUP & RESTORE ----------------
export async function createVerifiedSnapshot(targetPath: string): Promise<number> {
  const prisma = await getPrisma()
  const escaped = targetPath.replace(/\\/g, '/').replace(/'/g, "''")
  if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath)
  await prisma.$executeRawUnsafe(`VACUUM INTO '${escaped}';`)

  const scoped = await createScopedPrisma(targetPath)
  try {
    const check = (await scoped.$queryRawUnsafe('PRAGMA integrity_check;')) as { integrity_check: string }[]
    const ok = check.some((r) => String(r.integrity_check).toLowerCase() === 'ok')
    if (!ok) throw new Error('Snapshot failed PRAGMA integrity_check')
    return fs.statSync(targetPath).size
  } finally {
    await scoped.$disconnect()
  }
}

adminMigrationBackupRouter.get('/backup/history', requireAuth, requirePermission('backup.manage'), async (_req, res, next) => {
  try {
    const prisma = await getPrisma()
    const history = await prisma.backupHistory.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    res.json({ history })
  } catch (err) {
    next(err)
  }
})

adminMigrationBackupRouter.get('/backup/download-db', requireAuth, requirePermission('backup.manage'), async (req, res, next) => {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const fileName = `smart-pos-${stamp}.db`
  const tempPath = path.join(BACKUP_DIR, `download-${stamp}-${Date.now()}.db`)
  const ip = getClientIp(req)
  try {
    const sizeBytes = await createVerifiedSnapshot(tempPath)
    await runWriteTx(async (tx) => {
      await tx.backupHistory.create({
        data: {
          fileName,
          backupType: 'manual_db',
          sizeBytes,
          status: 'verified',
          note: 'Manual SQLite backup downloaded',
          createdById: req.authUser!.id,
          createdByName: req.authUser!.fullName,
        },
      })
      await writeActivity(tx, req.authUser!, 'Backup downloaded', 'backup', fileName, `SQLite backup (${sizeBytes} bytes)`, ip)
    })

    res.download(tempPath, fileName, () => {
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath)
      } catch {
        // ignore cleanup error
      }
    })
  } catch (err) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath)
    } catch {
      // ignore
    }
    next(err)
  }
})

adminMigrationBackupRouter.get('/backup/download-json', requireAuth, requirePermission('backup.manage'), async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const ip = getClientIp(req)
    const [
      settings,
      categories,
      products,
      suppliers,
      customers,
      customerOpenings,
      customerLedgerEntries,
      purchases,
      batches,
      movements,
      sales,
      returns,
      payments,
      expenses,
    ] = await Promise.all([
      prisma.businessSetting.findUnique({ where: { id: 'default' } }),
      prisma.category.findMany(),
      prisma.product.findMany(),
      prisma.supplier.findMany(),
      prisma.customer.findMany(),
      prisma.customerOpening.findMany(),
      prisma.customerLedgerEntry.findMany(),
      prisma.purchase.findMany({ include: { items: true } }),
      prisma.inventoryBatch.findMany(),
      prisma.stockMovement.findMany(),
      prisma.sale.findMany({ include: { items: { include: { batchAllocations: true } } } }),
      prisma.returnRecord.findMany({ include: { items: true } }),
      prisma.payment.findMany({ include: { allocations: true } }),
      prisma.expense.findMany(),
    ])

    const payload = {
      format: 'smart-pos-sqlite-json-v3',
      exportedAt: new Date().toISOString(),
      settings,
      categories,
      products,
      suppliers,
      customers,
      customerOpenings,
      customerLedgerEntries,
      purchases,
      batches,
      movements,
      sales,
      returns,
      payments,
      expenses,
    }
    const stamp = new Date().toISOString().slice(0, 10)
    const fileName = `smart-pos-export-${stamp}.json`
    const jsonText = JSON.stringify(payload, null, 2)

    await runWriteTx(async (tx) => {
      await tx.backupHistory.create({
        data: {
          fileName,
          backupType: 'manual_json',
          sizeBytes: Buffer.byteLength(jsonText, 'utf8'),
          status: 'verified',
          note: 'JSON export downloaded',
          createdById: req.authUser!.id,
          createdByName: req.authUser!.fullName,
        },
      })
      await writeActivity(tx, req.authUser!, 'JSON export downloaded', 'backup', fileName, 'Exported store JSON backup', ip)
    })

    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
    res.send(jsonText)
  } catch (err) {
    next(err)
  }
})

adminMigrationBackupRouter.post(
  '/backup/restore-db',
  requireAuth,
  requirePermission('backup.manage'),
  express.raw({ type: 'application/octet-stream', limit: '100mb' }),
  async (req, res, next) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const stagedPath = path.join(BACKUP_DIR, `staged-restore-${stamp}.db`)
    const safetyBackupName = `pre-restore-${stamp}.db`
    const safetyBackupPath = path.join(BACKUP_DIR, safetyBackupName)
    const ip = getClientIp(req)

    try {
      const buf = req.body as Buffer
      if (!Buffer.isBuffer(buf) || buf.length < 100) {
        return res.status(400).json({ error: 'Uploaded file is empty or invalid' })
      }

      const magic = buf.subarray(0, 16).toString('utf8')
      if (magic !== 'SQLite format 3\u0000') {
        return res.status(400).json({ error: 'Invalid file format: not a valid SQLite 3 database (.db)' })
      }

      fs.writeFileSync(stagedPath, buf)

      const stagedClient = await createScopedPrisma(stagedPath)
      try {
        const integrity = (await stagedClient.$queryRawUnsafe('PRAGMA integrity_check;')) as { integrity_check: string }[]
        if (!integrity.some((r) => String(r.integrity_check).toLowerCase() === 'ok')) {
          throw new Error('Uploaded database failed SQLite integrity check')
        }
        const tables = (await stagedClient.$queryRawUnsafe(
          "SELECT name FROM sqlite_master WHERE type='table';",
        )) as { name: string }[]
        const tableNames = new Set(tables.map((t) => t.name))
        for (const reqTable of ['User', 'Product', 'InventoryBatch', 'Sale', 'Payment', 'BusinessSetting']) {
          if (!tableNames.has(reqTable)) {
            throw new Error(`Uploaded database is missing required table: ${reqTable}`)
          }
        }
      } finally {
        await stagedClient.$disconnect()
      }

      const safetySize = await createVerifiedSnapshot(safetyBackupPath)

      await disconnectPrisma()
      for (const suffix of ['-wal', '-shm']) {
        const sidecar = `${DB_FILE_PATH}${suffix}`
        if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar)
      }
      fs.copyFileSync(stagedPath, DB_FILE_PATH)

      try {
        const live = await getPrisma()
        const liveCheck = (await live.$queryRawUnsafe('PRAGMA integrity_check;')) as { integrity_check: string }[]
        if (!liveCheck.some((r) => String(r.integrity_check).toLowerCase() === 'ok')) {
          throw new Error('Post-restore integrity check failed')
        }
        const fkCheck = (await live.$queryRawUnsafe('PRAGMA foreign_key_check;')) as unknown[]
        if (fkCheck.length > 0) {
          throw new Error('Post-restore foreign key check failed')
        }
        await ensureBootstrapDefaults()

        await runWriteTx(async (tx) => {
          await tx.backupHistory.createMany({
            data: [
              {
                fileName: safetyBackupName,
                backupType: 'pre_restore',
                sizeBytes: safetySize,
                status: 'verified',
                note: 'Automatic verified snapshot before database restore',
                createdByName: req.authUser!.fullName,
              },
              {
                fileName: `restored-${stamp}.db`,
                backupType: 'restore_db',
                sizeBytes: buf.length,
                status: 'verified',
                note: `Restored from uploaded SQLite backup (safety snapshot: ${safetyBackupName})`,
                createdByName: req.authUser!.fullName,
              },
            ],
          })
          const actorInRestored = await tx.user.findUnique({
            where: { id: req.authUser!.id },
            select: { id: true },
          })
          await writeActivity(
            tx,
            { id: actorInRestored ? req.authUser!.id : null, fullName: req.authUser!.fullName },
            'Database restored',
            'backup',
            safetyBackupName,
            `Restored SQLite DB (${buf.length} bytes)`,
            ip,
          )
        })
      } catch (postErr) {
        await disconnectPrisma()
        for (const suffix of ['-wal', '-shm']) {
          const sidecar = `${DB_FILE_PATH}${suffix}`
          if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar)
        }
        fs.copyFileSync(safetyBackupPath, DB_FILE_PATH)
        await getPrisma()
        throw postErr
      } finally {
        if (fs.existsSync(stagedPath)) fs.unlinkSync(stagedPath)
      }

      res.json({
        ok: true,
        safetyBackupFile: safetyBackupName,
        message: 'Database restored and verified. Please sign in again if your session changed.',
      })
    } catch (err) {
      if (fs.existsSync(stagedPath)) {
        try {
          fs.unlinkSync(stagedPath)
        } catch {
          // ignore
        }
      }
      const msg = (err as Error).message
      if (/Invalid file|integrity|missing required|foreign key/i.test(msg)) {
        return res.status(400).json({ error: msg })
      }
      next(err)
    }
  },
)

// ---------------- LEGACY INDEXEDDB / JSON IMPORT ----------------
interface LegacyPayload {
  users?: { id: string; name?: string; username?: string; password?: string; role?: string; active?: boolean }[]
  categories?: { id: string; name?: string }[]
  products?: {
    id: string
    name?: string
    sku?: string
    barcode?: string
    categoryId?: string
    unit?: string
    price?: number
    cost?: number
    reorderLevel?: number
    image?: string
    active?: boolean
  }[]
  batches?: {
    id: string
    productId: string
    batchNo?: string
    initQty?: number
    qty?: number
    cost?: number
    price?: number
    expiry?: string | null
    receivedAt?: string
  }[]
  sales?: {
    id: string
    invoice?: string
    date?: string
    userId?: string
    subtotal?: number
    discountType?: string
    discountValue?: number
    discount?: number
    total?: number
    paidCash?: number
    paidBkash?: number
    paidCard?: number
    paidNagad?: number
    paidBank?: number
    status?: string
    cancelReason?: string
    note?: string
    items?: {
      productId: string
      name?: string
      unit?: string
      qty?: number
      price?: number
      amount?: number
      cost?: number
      returnedQty?: number
      batches?: { batchId: string; qty?: number; price?: number; cost?: number; returned?: number }[]
    }[]
  }[]
  expenses?: {
    id?: string
    date?: string
    category?: string
    description?: string
    amount?: number
    method?: string
    userId?: string
  }[]
  settings?: {
    shopName?: string
    address?: string
    phone?: string
    invoiceFooter?: string
    expiryWarnDays?: number
    cashierMaxDiscount?: number
    units?: string[]
  }
}

function unwrapLegacyPayload(raw: unknown): LegacyPayload {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid JSON payload')
  const obj = raw as Record<string, unknown>
  if (obj.data && typeof obj.data === 'object') {
    return obj.data as LegacyPayload
  }
  return obj as LegacyPayload
}

adminMigrationBackupRouter.post('/migration/preview', requireAuth, requirePermission('backup.manage'), async (req, res) => {
  try {
    const legacy = unwrapLegacyPayload(req.body)
    const prisma = await getPrisma()

    const [existingUsers, existingCats, existingProducts, existingSales] = await Promise.all([
      prisma.user.findMany({ select: { username: true } }),
      prisma.category.findMany({ select: { name: true } }),
      prisma.product.findMany({ select: { sku: true } }),
      prisma.sale.findMany({ select: { invoiceNumber: true } }),
    ])

    const uSet = new Set(existingUsers.map((u) => u.username.toLowerCase()))
    const cSet = new Set(existingCats.map((c) => c.name.toLowerCase()))
    const pSet = new Set(existingProducts.map((p) => p.sku.toLowerCase()))
    const invSet = new Set(existingSales.map((s) => s.invoiceNumber))

    const users = legacy.users ?? []
    const categories = legacy.categories ?? []
    const products = legacy.products ?? []
    const batches = legacy.batches ?? []
    const sales = legacy.sales ?? []
    const expenses = legacy.expenses ?? []

    res.json({
      counts: {
        users: { total: users.length, new: users.filter((u) => u.username && !uSet.has(u.username.toLowerCase())).length },
        categories: { total: categories.length, new: categories.filter((c) => c.name && !cSet.has(c.name.toLowerCase())).length },
        products: { total: products.length, new: products.filter((p) => p.sku && !pSet.has(p.sku.toLowerCase())).length },
        batches: { total: batches.length },
        sales: { total: sales.length, new: sales.filter((s) => s.invoice && !invSet.has(s.invoice)).length },
        expenses: { total: expenses.length },
      },
      warnings: [
        'Existing records with matching usernames, SKUs, or invoice numbers will be mapped cleanly without duplication.',
        'Legacy user passwords will be securely hashed with scrypt before saving.',
        'An automatic verified safety snapshot (.db) will be saved before writing.',
      ],
    })
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Invalid JSON backup payload' })
  }
})

adminMigrationBackupRouter.post('/migration/execute', requireAuth, requirePermission('backup.manage'), async (req, res) => {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const safetyName = `pre-migration-${stamp}.db`
  const safetyPath = path.join(BACKUP_DIR, safetyName)
  const ip = getClientIp(req)

  try {
    const legacy = unwrapLegacyPayload(req.body)

    const preparedUsers: {
      oldId: string
      fullName: string
      username: string
      roleName: 'owner' | 'manager' | 'cashier'
      isActive: boolean
      hash: string
      salt: string
    }[] = []
    for (const u of legacy.users ?? []) {
      const uname = (u.username ?? '').trim().toLowerCase()
      if (!uname) continue
      const rawRole = (u.role ?? 'cashier').toLowerCase()
      const roleName: 'owner' | 'manager' | 'cashier' =
        rawRole === 'owner'
          ? 'owner'
          : rawRole === 'admin' || rawRole === 'super_admin' || rawRole === 'shop_owner' || rawRole === 'manager'
            ? 'manager'
            : 'cashier'
      const { hash, salt } = await hashPasswordAsync(u.password?.trim() || 'ChangeMe123!')
      preparedUsers.push({
        oldId: u.id,
        fullName: u.name?.trim() || uname,
        username: uname,
        roleName,
        isActive: u.active ?? true,
        hash,
        salt,
      })
    }

    const safetySize = await createVerifiedSnapshot(safetyPath)

    const summary = await runWriteTx(async (tx) => {
      const roles = await tx.role.findMany()
      const roleIdByName = new Map(roles.map((r) => [r.name, r.id]))

      const userIdMap = new Map<string, string>()
      let usersImported = 0
      for (const u of preparedUsers) {
        const existing = await tx.user.findUnique({ where: { username: u.username } })
        if (existing) {
          userIdMap.set(u.oldId, existing.id)
          continue
        }
        const created = await tx.user.create({
          data: {
            fullName: u.fullName,
            username: u.username,
            passwordHash: u.hash,
            passwordSalt: u.salt,
            roleId: roleIdByName.get(u.roleName) ?? roleIdByName.get('cashier')!,
            isActive: u.isActive,
          },
        })
        userIdMap.set(u.oldId, created.id)
        usersImported++
      }
      const resolveUserId = (oldId?: string | null) => (oldId && userIdMap.get(oldId)) || req.authUser!.id

      const catIdMap = new Map<string, string>()
      let categoriesImported = 0
      for (const c of legacy.categories ?? []) {
        const name = (c.name ?? '').trim()
        if (!name) continue
        const existing = await tx.category.findFirst({ where: { name } })
        if (existing) {
          catIdMap.set(c.id, existing.id)
          continue
        }
        const created = await tx.category.create({ data: { name } })
        catIdMap.set(c.id, created.id)
        categoriesImported++
      }

      const prodIdMap = new Map<string, string>()
      let productsImported = 0
      for (const p of legacy.products ?? []) {
        const sku = (p.sku ?? '').trim()
        const name = (p.name ?? '').trim()
        if (!sku || !name) continue
        const existing = await tx.product.findUnique({ where: { sku } })
        if (existing) {
          prodIdMap.set(p.id, existing.id)
          continue
        }
        const created = await tx.product.create({
          data: {
            name,
            sku,
            barcode: p.barcode?.trim() || null,
            categoryId: p.categoryId ? catIdMap.get(p.categoryId) ?? null : null,
            unit: p.unit?.trim() || 'pcs',
            defaultPurchasePricePaisa: toPaisa(Math.max(0, Number(p.cost ?? 0))),
            defaultSellingPricePaisa: toPaisa(Math.max(0, Number(p.price ?? 0))),
            reorderLevelMilli: toMilli(Math.max(0, Number(p.reorderLevel ?? 5))),
            imageUrl: p.image?.trim() || null,
            isActive: p.active ?? true,
          },
        })
        prodIdMap.set(p.id, created.id)
        productsImported++
      }

      const batchIdMap = new Map<string, string>()
      let batchesImported = 0
      for (const b of legacy.batches ?? []) {
        const newProdId = prodIdMap.get(b.productId)
        if (!newProdId) continue
        const initMilli = toMilli(Math.max(0, Number(b.initQty ?? b.qty ?? 0)))
        const remMilli = toMilli(Math.max(0, Number(b.qty ?? 0)))
        const batchNo = (b.batchNo ?? '').trim() || `MIG-${batchesImported + 1}`

        const created = await tx.inventoryBatch.create({
          data: {
            productId: newProdId,
            batchNo,
            initialQtyMilli: Math.max(initMilli, remMilli),
            remainingQtyMilli: remMilli,
            unitCostPaisa: toPaisa(Math.max(0, Number(b.cost ?? 0))),
            unitPricePaisa: toPaisa(Math.max(0, Number(b.price ?? 0))),
            expiryDate: b.expiry || null,
            receivedAt: b.receivedAt ? new Date(b.receivedAt) : new Date(),
          },
        })
        batchIdMap.set(b.id, created.id)
        if (remMilli > 0) {
          await tx.stockMovement.create({
            data: {
              productId: newProdId,
              batchId: created.id,
              movementType: 'stock_in',
              deltaQtyMilli: remMilli,
              previousBatchQtyMilli: 0,
              newBatchQtyMilli: remMilli,
              referenceType: 'migration',
              referenceId: batchNo,
              note: 'Imported from JSON backup',
              createdById: req.authUser!.id,
            },
          })
        }
        batchesImported++
      }

      let salesImported = 0
      for (const s of legacy.sales ?? []) {
        const inv = (s.invoice ?? '').trim() || `MIG-INV-${salesImported + 1}`
        const existingSale = await tx.sale.findUnique({ where: { invoiceNumber: inv } })
        if (existingSale) continue

        const subtotalPaisa = toPaisa(Math.max(0, Number(s.subtotal ?? 0)))
        const discountType = s.discountType === 'percent' ? 'percent' : 'fixed'
        const discountRaw =
          discountType === 'percent' ? Math.round(Number(s.discountValue ?? 0) * 100) : toPaisa(Math.max(0, Number(s.discount ?? 0)))
        const discountPaisa = toPaisa(Math.max(0, Number(s.discount ?? 0)))
        const totalPaisa = toPaisa(Math.max(0, Number(s.total ?? 0)))
        const paidCashPaisa = toPaisa(Math.max(0, Number(s.paidCash ?? 0)))
        const paidBkashPaisa = toPaisa(Math.max(0, Number(s.paidBkash ?? 0)))
        const paidCardPaisa = toPaisa(Math.max(0, Number(s.paidCard ?? 0)))
        const paidNagadPaisa = toPaisa(Math.max(0, Number(s.paidNagad ?? 0)))
        const paidBankPaisa = toPaisa(Math.max(0, Number(s.paidBank ?? 0)))
        const createdAt = s.date ? new Date(s.date) : new Date()

        const createdSale = await tx.sale.create({
          data: {
            invoiceNumber: inv,
            cashierId: resolveUserId(s.userId),
            subtotalPaisa,
            discountType,
            discountRaw,
            discountPaisa,
            totalPaisa,
            paidCashPaisa,
            paidBkashPaisa,
            paidCardPaisa,
            paidNagadPaisa,
            paidBankPaisa,
            duePaisa: 0,
            status: s.status === 'cancelled' ? 'cancelled' : 'completed',
            cancelReason: s.cancelReason ?? '',
            note: s.note ?? '',
            createdAt,
          },
        })
        salesImported++

        for (const it of s.items ?? []) {
          const newPid = prodIdMap.get(it.productId)
          if (!newPid) continue
          const qtyMilli = toMilli(Math.max(0.001, Number(it.qty ?? 1)))
          const unitPricePaisa = toPaisa(Math.max(0, Number(it.price ?? 0)))
          const lineTotalPaisa = toPaisa(Math.max(0, Number(it.amount ?? calcLineTotalPaisa(unitPricePaisa, qtyMilli) / 100)))
          const cogsPaisa = toPaisa(Math.max(0, Number(it.cost ?? 0)))

          const sItem = await tx.saleItem.create({
            data: {
              saleId: createdSale.id,
              productId: newPid,
              productName: it.name || 'Imported item',
              unit: it.unit || 'pcs',
              qtyMilli,
              returnedQtyMilli: toMilli(Math.max(0, Number(it.returnedQty ?? 0))),
              unitPricePaisa,
              lineTotalPaisa,
              cogsPaisa,
            },
          })

          for (const ba of it.batches ?? []) {
            const newBid = batchIdMap.get(ba.batchId)
            if (!newBid) continue
            await tx.saleBatchAllocation.create({
              data: {
                saleItemId: sItem.id,
                batchId: newBid,
                qtyMilli: toMilli(Math.max(0, Number(ba.qty ?? 0))),
                returnedQtyMilli: toMilli(Math.max(0, Number(ba.returned ?? 0))),
                unitCostPaisa: toPaisa(Math.max(0, Number(ba.cost ?? 0))),
                unitPricePaisa: toPaisa(Math.max(0, Number(ba.price ?? 0))),
              },
            })
          }
        }
      }

      let expensesImported = 0
      for (const e of legacy.expenses ?? []) {
        const amt = toPaisa(Math.max(0, Number(e.amount ?? 0)))
        if (amt <= 0) continue
        const method =
          e.method === 'bkash' || e.method === 'card' || e.method === 'nagad' || e.method === 'bank' ? e.method : 'cash'
        await tx.expense.create({
          data: {
            category: (e.category ?? 'General').trim() || 'General',
            description: (e.description ?? '').trim(),
            amountPaisa: amt,
            method,
            expenseDate: e.date ? new Date(e.date) : new Date(),
            createdById: resolveUserId(e.userId),
          },
        })
        expensesImported++
      }

      await tx.backupHistory.create({
        data: {
          fileName: safetyName,
          backupType: 'pre_migration',
          sizeBytes: safetySize,
          status: 'verified',
          note: `Pre-import snapshot before importing ${productsImported} products & ${salesImported} sales`,
          createdById: req.authUser!.id,
          createdByName: req.authUser!.fullName,
        },
      })

      await writeActivity(
        tx,
        req.authUser!,
        'Legacy data imported',
        'migration',
        'sqlite',
        `Imported ${productsImported} products, ${batchesImported} batches, ${salesImported} sales`,
        ip,
      )

      return {
        usersImported,
        categoriesImported,
        productsImported,
        batchesImported,
        salesImported,
        expensesImported,
      }
    })

    res.json({
      ok: true,
      safetyBackupFile: safetyName,
      summary,
    })
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Import failed; database rolled back cleanly.' })
  }
})

// ---------------- STARTER CATALOG MANAGEMENT ----------------
adminMigrationBackupRouter.get('/demo/status', requireAuth, async (_req, res, next) => {
  try {
    const prisma = await getPrisma()
    const status = await getDemoStatus(prisma)
    res.json(status)
  } catch (err) {
    next(err)
  }
})

adminMigrationBackupRouter.post('/demo/seed', requireAuth, requirePermission('backup.manage'), async (req, res, next) => {
  try {
    const result = await seedDemoDataset(req.authUser!)
    const prisma = await getPrisma()
    const status = await getDemoStatus(prisma)
    res.json({ ...result, status })
  } catch (err) {
    next(err)
  }
})

adminMigrationBackupRouter.post('/demo/clear', requireAuth, requirePermission('backup.manage'), async (req, res, next) => {
  try {
    const result = await clearDemoDataset(req.authUser!)
    const prisma = await getPrisma()
    const status = await getDemoStatus(prisma)
    res.json({ ...result, status })
  } catch (err) {
    next(err)
  }
})
