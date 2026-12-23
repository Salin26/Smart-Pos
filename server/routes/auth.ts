import crypto from 'node:crypto'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import {
  checkLoginRateLimit,
  clearAuthCookies,
  clearLoginFailures,
  createUserSession,
  ensureCsrfCookie,
  findUserByIdentifier,
  getClientIp,
  hashPasswordAsync,
  hashToken,
  loadSessionUser,
  recordLoginFailure,
  requireAuth,
  revokeUserSessions,
  SESSION_COOKIE,
  setCookie,
  verifyPasswordAsync,
} from '../auth'
import { getPrisma, runWriteTx, writeActivity } from '../db'

export const authRouter = Router()

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().optional().default(true),
})

const bootstrapSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required'),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may contain letters, numbers, dot, underscore, or dash'),
  email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
  phone: z.string().trim().optional().default(''),
  password: z.string().min(8, 'Password must be at least 8 characters'),
})

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
})

const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your username or email'),
})

const resetPasswordSchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required'),
  resetCode: z.string().trim().min(6, 'Valid reset code is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
})

const FORBIDDEN_DEFAULT_PASSWORDS = new Set(['owner123', 'admin123', 'password'])

async function handlePortalLogin(
  portal: 'owner' | 'admin',
  allowedRoles: ('owner' | 'admin')[],
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = loginSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid credentials' })
    }

    const rawIdentifier = parsed.data.username.trim()
    const identifierLower = rawIdentifier.toLowerCase()
    const ip = getClientIp(req) || 'unknown'
    const rateKey = `${portal}:${identifierLower}:${ip}`

    const limit = await checkLoginRateLimit(rateKey)
    if (limit.blocked) {
      res.setHeader('Retry-After', String(limit.retryAfterSec))
      return res.status(429).json({
        error: `Too many failed login attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minute(s).`,
      })
    }

    const user = await findUserByIdentifier(rawIdentifier)
    if (!user) {
      await recordLoginFailure(rateKey)
      return res.status(401).json({ error: 'Invalid username, email, or password' })
    }

    const ok = await verifyPasswordAsync(parsed.data.password, user.passwordHash, user.passwordSalt)
    if (!ok) {
      await recordLoginFailure(rateKey)
      return res.status(401).json({ error: 'Invalid username, email, or password' })
    }

    const roleName = user.role.name as 'owner' | 'admin' | 'manager' | 'cashier'
    if (!allowedRoles.includes(roleName as 'owner' | 'admin')) {
      await recordLoginFailure(rateKey)
      const msg =
        portal === 'owner'
          ? 'Access denied: Only Store Owner accounts can sign in here.'
          : 'Access denied: Only Store Admin accounts can sign in at the Admin Portal.'
      return res.status(403).json({ error: msg })
    }

    if (!user.isActive) {
      return res.status(403).json({ error: 'This user account has been deactivated. Contact the Store Owner.' })
    }

    await clearLoginFailures(rateKey)
    const prisma = await getPrisma()
    const setting = await prisma.businessSetting.findUnique({ where: { id: 'default' } })
    const configuredTtl = setting?.sessionTtlMinutes ?? 720
    const sessionTtl = parsed.data.rememberMe ? Math.max(configuredTtl, 10080) : Math.min(configuredTtl, 480)
    const session = await createUserSession(user.id, req, sessionTtl)

    const activityAction = portal === 'owner' ? 'Owner portal login' : 'Admin portal login'

    await runWriteTx(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
      await writeActivity(tx, user, activityAction, 'auth', user.id, `Signed in via ${portal} portal (${user.role.name})`, ip)
    })

    setCookie(res, SESSION_COOKIE, session.rawToken, {
      httpOnly: true,
      maxAgeSec: parsed.data.rememberMe ? sessionTtl * 60 : undefined,
      req,
    })
    const csrfToken = ensureCsrfCookie(req, res)

    return res.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        phone: user.phone,
        role: user.role.name,
        permissions: user.role.permissions.map((rp) => rp.permission.code),
        isActive: user.isActive,
        mustChangePassword: Boolean(user.mustChangePassword),
      },
      csrfToken,
    })
  } catch (err) {
    return next(err)
  }
}

authRouter.get('/me', async (req, res, next) => {
  try {
    const csrfToken = ensureCsrfCookie(req, res)
    const prisma = await getPrisma()
    const [userCount, ownerCount, settings, loaded] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: { name: 'owner' }, isActive: true } }),
      prisma.businessSetting.findUnique({ where: { id: 'default' } }),
      loadSessionUser(req),
    ])

    res.json({
      user: loaded?.user ?? null,
      needsSetup: userCount === 0,
      needsOwnerSetup: ownerCount === 0,
      settings,
      csrfToken,
    })
  } catch (err) {
    next(err)
  }
})

authRouter.post('/bootstrap', async (req, res, next) => {
  try {
    const parsed = bootstrapSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' })
    }

    const { fullName, username, email, phone, password } = parsed.data
    if (FORBIDDEN_DEFAULT_PASSWORDS.has(password.toLowerCase())) {
      return res.status(400).json({ error: 'Please choose a stronger personal password instead of a default password' })
    }
    const normalizedUsername = username.toLowerCase()
    const normalizedEmail = email?.trim() ? email.trim().toLowerCase() : null
    const { hash, salt } = await hashPasswordAsync(password)
    const ip = getClientIp(req)

    const created = await runWriteTx(async (tx) => {
      const existingUsers = await tx.user.count()
      if (existingUsers > 0) {
        throw new Error('Initial store owner has already been created. Please sign in.')
      }
      const ownerRole = await tx.role.findUnique({ where: { name: 'owner' } })
      if (!ownerRole) {
        throw new Error('Owner role is not initialized')
      }

      const user = await tx.user.create({
        data: {
          fullName,
          username: normalizedUsername,
          email: normalizedEmail,
          phone: phone?.trim() || '',
          passwordHash: hash,
          passwordSalt: salt,
          roleId: ownerRole.id,
          isActive: true,
          mustChangePassword: false,
          lastLoginAt: new Date(),
        },
        include: {
          role: { include: { permissions: { include: { permission: true } } } },
        },
      })

      await writeActivity(tx, user, 'Owner bootstrapped', 'user', user.id, `Initialized store owner ${user.username}`, ip)
      return user
    })

    const prisma = await getPrisma()
    const setting = await prisma.businessSetting.findUnique({ where: { id: 'default' } })
    const ttl = setting?.sessionTtlMinutes ?? 720
    const session = await createUserSession(created.id, req, ttl)

    setCookie(res, SESSION_COOKIE, session.rawToken, {
      httpOnly: true,
      maxAgeSec: ttl * 60,
      req,
    })
    const csrfToken = ensureCsrfCookie(req, res)

    return res.status(201).json({
      user: {
        id: created.id,
        fullName: created.fullName,
        username: created.username,
        email: created.email,
        phone: created.phone,
        role: created.role.name,
        permissions: created.role.permissions.map((rp) => rp.permission.code),
        isActive: created.isActive,
        mustChangePassword: created.mustChangePassword,
      },
      csrfToken,
    })
  } catch (err) {
    const msg = (err as Error).message
    if (/already been created/i.test(msg)) {
      return res.status(409).json({ error: msg })
    }
    return next(err)
  }
})

// One-time Store Owner initialization when zero Owner accounts exist
authRouter.post('/bootstrap-owner', async (req, res, next) => {
  try {
    const parsed = bootstrapSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' })
    }

    const { fullName, username, email, phone, password } = parsed.data
    if (FORBIDDEN_DEFAULT_PASSWORDS.has(password.toLowerCase())) {
      return res.status(400).json({ error: 'Please choose a stronger personal password instead of a default password' })
    }
    const normalizedUsername = username.toLowerCase()
    const normalizedEmail = email?.trim() ? email.trim().toLowerCase() : null
    const { hash, salt } = await hashPasswordAsync(password)
    const ip = getClientIp(req)

    const created = await runWriteTx(async (tx) => {
      const existingOwners = await tx.user.count({ where: { role: { name: 'owner' } } })
      if (existingOwners > 0) {
        throw new Error('A Store Owner account already exists. Please sign in as Owner.')
      }
      const existingUsername = (await tx.$queryRaw`
        SELECT id FROM User WHERE LOWER(username) = LOWER(${normalizedUsername}) LIMIT 1
      `) as { id: string }[]
      if (existingUsername.length > 0) {
        throw new Error('Username is already in use by an existing account. Choose a distinct username for Store Owner.')
      }

      const ownerRole = await tx.role.findUnique({ where: { name: 'owner' } })
      if (!ownerRole) {
        throw new Error('Owner role is not initialized')
      }

      const user = await tx.user.create({
        data: {
          fullName,
          username: normalizedUsername,
          email: normalizedEmail,
          phone: phone?.trim() || '',
          passwordHash: hash,
          passwordSalt: salt,
          roleId: ownerRole.id,
          isActive: true,
          mustChangePassword: false,
          lastLoginAt: new Date(),
        },
        include: {
          role: { include: { permissions: { include: { permission: true } } } },
        },
      })

      await writeActivity(
        tx,
        user,
        'Store Owner initialized',
        'user',
        user.id,
        `Created dedicated Store Owner account (${user.username})`,
        ip,
      )
      return user
    })

    const prisma = await getPrisma()
    const setting = await prisma.businessSetting.findUnique({ where: { id: 'default' } })
    const ttl = setting?.sessionTtlMinutes ?? 720
    const session = await createUserSession(created.id, req, ttl)

    setCookie(res, SESSION_COOKIE, session.rawToken, {
      httpOnly: true,
      maxAgeSec: ttl * 60,
      req,
    })
    const csrfToken = ensureCsrfCookie(req, res)

    return res.status(201).json({
      user: {
        id: created.id,
        fullName: created.fullName,
        username: created.username,
        email: created.email,
        phone: created.phone,
        role: created.role.name,
        permissions: created.role.permissions.map((rp) => rp.permission.code),
        isActive: created.isActive,
        mustChangePassword: created.mustChangePassword,
      },
      csrfToken,
    })
  } catch (err) {
    const msg = (err as Error).message
    if (/already exists|already in use/i.test(msg)) {
      return res.status(409).json({ error: msg })
    }
    if ((err as { code?: string }).code === 'P2002') {
      return res.status(409).json({ error: 'Username or email is already in use by an existing account. Choose a distinct username for Store Owner.' })
    }
    return next(err)
  }
})

// Separate portal login endpoints: Owner (/owner/login), Admin (/admin/login)
authRouter.post('/owner/login', (req, res, next) => handlePortalLogin('owner', ['owner'], req, res, next))
authRouter.post('/admin/login', (req, res, next) => handlePortalLogin('admin', ['admin'], req, res, next))

authRouter.get('/sessions', requireAuth, async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const sessions = await prisma.session.findMany({
      where: {
        userId: req.authUser!.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        expiresAt: true,
        createdAt: true,
      },
    })
    res.json({
      sessions: sessions.map((s) => ({
        ...s,
        isCurrent: s.id === req.sessionId,
      })),
    })
  } catch (err) {
    next(err)
  }
})

authRouter.post('/sessions/revoke-others', requireAuth, async (req, res, next) => {
  try {
    const ip = getClientIp(req)
    await revokeUserSessions(req.authUser!.id, req.sessionId)
    await runWriteTx(async (tx) => {
      await writeActivity(tx, req.authUser!, 'Other sessions revoked', 'auth', req.authUser!.id, 'Signed out all other active devices', ip)
    })
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

authRouter.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid password input' })
    }

    const { currentPassword, newPassword } = parsed.data
    if (currentPassword === newPassword) {
      return res.status(400).json({ error: 'New password must be different from your current password' })
    }
    if (FORBIDDEN_DEFAULT_PASSWORDS.has(newPassword.toLowerCase())) {
      return res.status(400).json({ error: 'Please choose a stronger personal password instead of a default password' })
    }

    const prisma = await getPrisma()
    const user = await prisma.user.findUnique({ where: { id: req.authUser!.id } })
    if (!user) return res.status(404).json({ error: 'Account not found' })

    const valid = await verifyPasswordAsync(currentPassword, user.passwordHash, user.passwordSalt)
    if (!valid) {
      return res.status(400).json({ error: 'Current password is incorrect' })
    }

    const { hash, salt } = await hashPasswordAsync(newPassword)
    const ip = getClientIp(req)

    await runWriteTx(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash: hash,
          passwordSalt: salt,
          mustChangePassword: false,
          resetTokenHash: null,
          resetTokenExpiresAt: null,
        },
      })
      await writeActivity(tx, user, 'Password changed', 'auth', user.id, 'User updated account password', ip)
    })

    await revokeUserSessions(user.id, req.sessionId)
    res.json({ ok: true, message: 'Password updated successfully' })
  } catch (err) {
    next(err)
  }
})

authRouter.post('/forgot-password', async (req, res, next) => {
  try {
    const parsed = forgotPasswordSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Enter your username or email' })
    }

    const ip = getClientIp(req)
    const user = await findUserByIdentifier(parsed.data.identifier)

    if (user && user.isActive) {
      await runWriteTx(async (tx) => {
        await writeActivity(
          tx,
          user,
          'Password reset requested',
          'auth',
          user.id,
          `Recovery requested for ${user.username} from forgot-password form`,
          ip,
        )
      })
    }

    res.json({
      ok: true,
      message:
        'If this account is active, a password recovery request has been logged. Contact your Store Owner to obtain a one-time Reset Code, then set your new password below.',
    })
  } catch (err) {
    next(err)
  }
})

authRouter.post('/reset-password', async (req, res, next) => {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid reset input' })
    }

    const identifier = parsed.data.identifier.trim().toLowerCase()
    const rawCode = parsed.data.resetCode.trim().toUpperCase()
    const newPassword = parsed.data.newPassword
    const ip = getClientIp(req)
    const rateKey = `reset:${identifier}:${ip}`

    const limit = await checkLoginRateLimit(rateKey)
    if (limit.blocked) {
      return res.status(429).json({
        error: `Too many failed reset attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minute(s).`,
      })
    }

    const user = await findUserByIdentifier(parsed.data.identifier)

    if (!user || !user.isActive || !user.resetTokenHash || !user.resetTokenExpiresAt || user.resetTokenExpiresAt.getTime() < Date.now()) {
      await recordLoginFailure(rateKey)
      return res.status(400).json({ error: 'Invalid or expired reset code. Ask an authorized supervisor to generate a fresh code.' })
    }

    const candidateHash = hashToken(rawCode)
    const a = Buffer.from(candidateHash, 'hex')
    const b = Buffer.from(user.resetTokenHash, 'hex')
    const matches = a.length === b.length && crypto.timingSafeEqual(a, b)
    if (!matches) {
      await recordLoginFailure(rateKey)
      return res.status(400).json({ error: 'Invalid or expired reset code. Ask an authorized supervisor to generate a fresh code.' })
    }

    if (FORBIDDEN_DEFAULT_PASSWORDS.has(newPassword.toLowerCase())) {
      return res.status(400).json({ error: 'Cannot reset to a default password' })
    }

    const { hash, salt } = await hashPasswordAsync(newPassword)
    await clearLoginFailures(rateKey)

    await runWriteTx(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash: hash,
          passwordSalt: salt,
          mustChangePassword: false,
          resetTokenHash: null,
          resetTokenExpiresAt: null,
        },
      })
      await writeActivity(tx, user, 'Password reset completed', 'auth', user.id, `Reset via recovery code (${user.username})`, ip)
    })

    await revokeUserSessions(user.id)
    res.json({ ok: true, message: 'Password reset completed. You can now sign in with your new password.' })
  } catch (err) {
    next(err)
  }
})

authRouter.post('/logout', requireAuth, async (req, res, next) => {
  try {
    const prisma = await getPrisma()
    const ip = getClientIp(req)
    await runWriteTx(async (tx) => {
      await writeActivity(tx, req.authUser!, 'User logout', 'auth', req.authUser!.id, `Signed out (${req.authUser!.username})`, ip)
    })
    if (req.sessionId) {
      await prisma.session.updateMany({
        where: { id: req.sessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
    }
    clearAuthCookies(res, req)
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})
