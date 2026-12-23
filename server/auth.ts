import crypto from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { getPrisma, runWriteTx } from './db'

export const SESSION_COOKIE = 'smartpos_session'
export const CSRF_COOKIE = 'smartpos_csrf'

const SCRYPT_KEYLEN = 64
const SCRYPT_OPTS: crypto.ScryptOptions = { N: 16384, r: 8, p: 1 }

const LOGIN_WINDOW_MS = 15 * 60 * 1000
const LOGIN_MAX_FAILURES = 5
const LOGIN_LOCK_MS = 15 * 60 * 1000

export interface AuthUser {
  id: string
  fullName: string
  username: string
  email: string | null
  phone: string
  role: 'owner' | 'admin' | 'manager' | 'cashier'
  permissions: string[]
  isActive: boolean
  mustChangePassword: boolean
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser
      sessionId?: string
    }
  }
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for']
  if (fwd) {
    const first = String(Array.isArray(fwd) ? fwd[0] : fwd).split(',')[0]?.trim()
    if (first) return first.slice(0, 64)
  }
  return String(req.ip || req.socket.remoteAddress || '').slice(0, 64)
}

export function hashPasswordAsync(password: string, existingSalt?: string): Promise<{ hash: string; salt: string }> {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex')
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTS, (err, derived) => {
      if (err) return reject(err)
      resolve({ hash: derived.toString('hex'), salt })
    })
  })
}

export async function verifyPasswordAsync(password: string, storedHash: string, storedSalt: string): Promise<boolean> {
  if (!storedHash || !storedSalt) return false
  const { hash } = await hashPasswordAsync(password, storedSalt)
  const a = Buffer.from(hash, 'hex')
  const b = Buffer.from(storedHash, 'hex')
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex')
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex')
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie
  if (!header) return {}
  const out: Record<string, string> = {}
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const k = part.slice(0, idx).trim()
    const v = part.slice(idx + 1).trim()
    try {
      out[k] = decodeURIComponent(v)
    } catch {
      out[k] = v
    }
  }
  return out
}

export function setCookie(
  res: Response,
  name: string,
  value: string,
  opts: { httpOnly?: boolean; maxAgeSec?: number; req?: Request } = {},
) {
  const fwdProtoRaw = opts.req?.headers['x-forwarded-proto']
  const fwdProto = String(Array.isArray(fwdProtoRaw) ? fwdProtoRaw[0] : fwdProtoRaw ?? '')
    .split(',')[0]
    ?.trim()
    .toLowerCase()
  const isHttps = Boolean(opts.req?.secure) || fwdProto === 'https'
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ]
  if (opts.httpOnly) parts.push('HttpOnly')
  if (isHttps) {
    parts.push('Secure')
    parts.push('Partitioned')
  }
  if (opts.maxAgeSec !== undefined) parts.push(`Max-Age=${opts.maxAgeSec}`)
  res.append('Set-Cookie', parts.join('; '))
}

export function clearAuthCookies(res: Response, req?: Request) {
  setCookie(res, SESSION_COOKIE, '', { httpOnly: true, maxAgeSec: 0, req })
}

export function ensureCsrfCookie(req: Request, res: Response): string {
  const cookies = parseCookies(req)
  let token = cookies[CSRF_COOKIE]
  if (!token || token.length < 32) {
    token = generateOpaqueToken(24)
    setCookie(res, CSRF_COOKIE, token, { httpOnly: false, maxAgeSec: 60 * 60 * 24 * 7, req })
  }
  return token
}

export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next()
  }

  const forwardedHost = req.headers['x-forwarded-host']
  const host = String(
    Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost || req.headers.host || '',
  )
    .split(',')[0]
    .trim()
    .toLowerCase()
  const origin = req.headers.origin
  const referer = req.headers.referer

  if (origin) {
    try {
      if (new URL(origin).host.toLowerCase() !== host) {
        return res.status(403).json({ error: 'Cross-origin request rejected' })
      }
    } catch {
      return res.status(403).json({ error: 'Invalid request origin' })
    }
  } else if (referer) {
    try {
      if (new URL(referer).host.toLowerCase() !== host) {
        return res.status(403).json({ error: 'Cross-site referer rejected' })
      }
    } catch {
      return res.status(403).json({ error: 'Invalid request referer' })
    }
  }

  const cookies = parseCookies(req)
  const cookieToken = cookies[CSRF_COOKIE] ?? ''
  const headerToken = String(req.headers['x-csrf-token'] ?? '')

  if (!cookieToken || !headerToken || cookieToken.length !== headerToken.length) {
    return res.status(403).json({ error: 'Invalid or missing CSRF token. Refresh the page and try again.' })
  }

  const ok = crypto.timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken))
  if (!ok) {
    return res.status(403).json({ error: 'CSRF token mismatch' })
  }
  return next()
}

export async function createUserSession(
  userId: string,
  req: Request,
  ttlMinutes = 720,
): Promise<{ rawToken: string; expiresAt: Date }> {
  const prisma = await getPrisma()
  const rawToken = generateOpaqueToken(32)
  const tokenHash = hashToken(rawToken)
  const expiresAt = new Date(Date.now() + Math.max(15, ttlMinutes) * 60 * 1000)
  const ipAddress = getClientIp(req)
  const userAgent = String(req.headers['user-agent'] ?? '').slice(0, 200)

  await prisma.session.create({
    data: {
      tokenHash,
      userId,
      ipAddress,
      userAgent,
      expiresAt,
    },
  })

  return { rawToken, expiresAt }
}

export async function revokeUserSessions(userId: string, exceptSessionId?: string): Promise<void> {
  const prisma = await getPrisma()
  await prisma.session.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  })
}

export async function loadSessionUser(req: Request): Promise<{ user: AuthUser; sessionId: string } | null> {
  const cookies = parseCookies(req)
  const rawToken = cookies[SESSION_COOKIE]
  if (!rawToken) return null

  const prisma = await getPrisma()
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: {
      user: {
        include: {
          role: {
            include: {
              permissions: {
                include: { permission: true },
              },
            },
          },
        },
      },
    },
  })

  if (!session) return null
  if (session.revokedAt) return null
  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    })
    return null
  }
  if (!session.user.isActive) return null

  return {
    sessionId: session.id,
    user: {
      id: session.user.id,
      fullName: session.user.fullName,
      username: session.user.username,
      email: session.user.email ?? null,
      phone: session.user.phone ?? '',
      role: session.user.role.name as AuthUser['role'],
      permissions: session.user.role.permissions.map((rp) => rp.permission.code),
      isActive: session.user.isActive,
      mustChangePassword: Boolean(session.user.mustChangePassword),
    },
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const loaded = await loadSessionUser(req)
    if (!loaded) {
      return res.status(401).json({ error: 'Authentication required' })
    }
    req.authUser = loaded.user
    req.sessionId = loaded.sessionId
    return next()
  } catch (err) {
    return next(err)
  }
}

export function requirePermission(code: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.authUser
    if (!user) return res.status(401).json({ error: 'Authentication required' })
    if (user.role === 'owner' || user.permissions.includes(code)) {
      return next()
    }
    return res.status(403).json({ error: `Permission denied: requires ${code}` })
  }
}

export function requireRoles(...roles: AuthUser['role'][]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.authUser
    if (!user) return res.status(401).json({ error: 'Authentication required' })
    if (!roles.includes(user.role)) {
      return res.status(403).json({ error: 'Insufficient role privileges' })
    }
    return next()
  }
}

export async function checkLoginRateLimit(identifier: string): Promise<{ blocked: boolean; retryAfterSec: number }> {
  const prisma = await getPrisma()
  const row = await prisma.loginAttempt.findUnique({ where: { identifier } })
  if (!row) return { blocked: false, retryAfterSec: 0 }

  const now = Date.now()
  if (row.lockedUntil && row.lockedUntil.getTime() > now) {
    return { blocked: true, retryAfterSec: Math.ceil((row.lockedUntil.getTime() - now) / 1000) }
  }
  return { blocked: false, retryAfterSec: 0 }
}

export async function recordLoginFailure(identifier: string): Promise<void> {
  await runWriteTx(async (tx) => {
    const now = new Date()
    const existing = await tx.loginAttempt.findUnique({ where: { identifier } })

    if (!existing || now.getTime() - existing.windowStartAt.getTime() > LOGIN_WINDOW_MS) {
      await tx.loginAttempt.upsert({
        where: { identifier },
        update: { failedCount: 1, windowStartAt: now, lockedUntil: null },
        create: { identifier, failedCount: 1, windowStartAt: now, lockedUntil: null },
      })
      return
    }

    const nextCount = existing.failedCount + 1
    const lockedUntil = nextCount >= LOGIN_MAX_FAILURES ? new Date(now.getTime() + LOGIN_LOCK_MS) : null
    await tx.loginAttempt.update({
      where: { identifier },
      data: { failedCount: nextCount, lockedUntil },
    })
  })
}

export async function clearLoginFailures(identifier: string): Promise<void> {
  const prisma = await getPrisma()
  await prisma.loginAttempt.deleteMany({ where: { identifier } })
}

export async function findUserByIdentifier(rawIdentifier: string) {
  const prisma = await getPrisma()
  const clean = rawIdentifier.trim()
  if (!clean) return null
  const rows = (await prisma.$queryRaw`
    SELECT id FROM User WHERE LOWER(username) = LOWER(${clean}) OR LOWER(email) = LOWER(${clean}) LIMIT 1
  `) as { id: string }[]
  if (!rows[0]?.id) return null
  return prisma.user.findUnique({
    where: { id: rows[0].id },
    include: {
      role: {
        include: {
          permissions: { include: { permission: true } },
        },
      },
    },
  })
}

export async function verifySupervisorCredentials(identifier: string, password: string): Promise<AuthUser | null> {
  const u = await findUserByIdentifier(identifier)
  if (!u || !u.isActive) return null
  if (u.role.name !== 'owner' && u.role.name !== 'admin' && u.role.name !== 'manager') return null

  const valid = await verifyPasswordAsync(password, u.passwordHash, u.passwordSalt)
  if (!valid) return null

  return {
    id: u.id,
    fullName: u.fullName,
    username: u.username,
    email: u.email ?? null,
    phone: u.phone ?? '',
    role: u.role.name as AuthUser['role'],
    permissions: u.role.permissions.map((rp) => rp.permission.code),
    isActive: u.isActive,
    mustChangePassword: Boolean(u.mustChangePassword),
  }
}
