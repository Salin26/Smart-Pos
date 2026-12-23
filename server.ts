import dotenv from 'dotenv'
dotenv.config()
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import express, { type NextFunction, type Request, type Response } from 'express'
import { csrfProtection } from './server/auth'
import { ensureBootstrapDefaults, getPrisma, getResolvedDbUrl, UPLOADS_DIR } from './server/db'
import { ensureProductImagesHealthy, GROCERY_ASSETS_DIR } from './server/services/productImages'
import { adminMigrationBackupRouter } from './server/routes/adminMigrationBackup'
import { authRouter } from './server/routes/auth'
import { catalogRouter } from './server/routes/catalog'
import { customersBakiRouter } from './server/routes/customersBaki'
import { financeReportsRouter } from './server/routes/financeReports'
import { salesReturnsRouter } from './server/routes/salesReturns'
import { suppliersPurchasesRouter } from './server/routes/suppliersPurchases'

async function startServer() {
  const dbUrl = getResolvedDbUrl()
  process.env.DATABASE_URL = dbUrl

  const prismaCliEntry = path.resolve(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js')
  const migrateEnv = { ...process.env, DATABASE_URL: dbUrl }
  if (fs.existsSync(prismaCliEntry)) {
    execFileSync(process.execPath, [prismaCliEntry, 'migrate', 'deploy'], {
      stdio: 'inherit',
      env: migrateEnv,
    })
  } else {
    const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx'
    execFileSync(npxBin, ['prisma', 'migrate', 'deploy'], {
      stdio: 'inherit',
      env: migrateEnv,
    })
  }

  await getPrisma()
  await ensureBootstrapDefaults()
  const prisma = await getPrisma()
  const { seedInitialGroceryDemoIfNeeded } = await import('./server/demoSeed')
  await seedInitialGroceryDemoIfNeeded(prisma)
  const { seedRealisticActivityIfNeeded } = await import('./server/activitySeed')
  await seedRealisticActivityIfNeeded(prisma)
  await ensureProductImagesHealthy(prisma)

  const app = express()
  const rawPort = Number(process.env.DEFAULT_APP_PORT || process.env.PORT || 3000)
  const PORT = rawPort === 8080 ? 3000 : rawPort

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'SAMEORIGIN')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups')
    next()
  })

  app.use(express.json({ limit: '15mb' }))

  // Serve locally uploaded product & store logo assets cleanly (with verified grocery fallback)
  app.use(
    '/uploads',
    express.static(UPLOADS_DIR, {
      fallthrough: true,
      maxAge: '7d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff')
      },
    }),
  )
  app.use(
    '/uploads',
    express.static(GROCERY_ASSETS_DIR, {
      fallthrough: false,
      maxAge: '7d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff')
      },
    }),
  )
  app.use('/uploads', (_err: Error, _req: Request, res: Response, _next: NextFunction) => {
    res.status(404).json({ error: 'Uploaded file not found' })
  })

  app.use('/api', csrfProtection)

  // API routers
  app.use('/api/auth', authRouter)
  app.use('/api', catalogRouter)
  app.use('/api', customersBakiRouter)
  app.use('/api', suppliersPurchasesRouter)
  app.use('/api', salesReturnsRouter)
  app.use('/api', financeReportsRouter)
  app.use('/api', adminMigrationBackupRouter)

  // Healthcheck
  app.get('/api/health', async (_req, res) => {
    try {
      const prisma = await getPrisma()
      await prisma.$queryRawUnsafe('SELECT 1;')
      res.json({ ok: true })
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message })
    }
  })

  // Unknown API endpoints return JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' })
  })

  // Centralized API error handler
  app.use((err: Error & { status?: number; statusCode?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[server error]', err)
    if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
      return res.status(400).json({ error: 'Invalid JSON request body' })
    }
    if (err.type === 'entity.too.large' || err.status === 413 || err.statusCode === 413) {
      return res.status(413).json({ error: 'Request payload is too large' })
    }
    const status =
      typeof err.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500
    const isProdErr = process.env.NODE_ENV === 'production'
    const safeMsg = status >= 500 && isProdErr ? 'Internal server error' : err.message || 'Internal server error'
    return res.status(status).json({ error: safeMsg })
  })

  // Static / Vite middleware
  const isProd = process.env.NODE_ENV === 'production'
  const distDir = path.resolve(process.cwd(), 'dist')

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite')
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, { index: false }))
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  } else {
    app.get('*', (_req, res) => {
      res.status(500).send('Frontend build not found. Run "npm run build" first.')
    })
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SMART POS server listening on http://localhost:${PORT}`)
  })
}

startServer().catch((err) => {
  console.error('Failed to start server:', err)
  process.exit(1)
})
