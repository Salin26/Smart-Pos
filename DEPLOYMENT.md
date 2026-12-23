# SMART POS — Deployment & Operations Guide

This guide covers building, running, migrating, backing up, and operating **SMART POS** (React, TypeScript, Vite, Node.js, Express, Prisma, SQLite) in production.

## 1. Prerequisites
- **Node.js** 20+ (LTS recommended)
- **npm** (or Bun)
- Persistent writable storage for `./data/` (contains `smart-pos.db`, WAL sidecars, backups, and uploaded images)

## 2. Environment Configuration
Copy `.env.example` to `.env` (or inject variables via your process manager / container platform — runtime environment variables take precedence because `dotenv.config()` does not override existing vars):

- `NODE_ENV=production`
- `PORT=3000`
- `DATABASE_URL="file:../data/smart-pos.db"` (Prisma CLI path relative to `prisma/`; runtime automatically resolves `./data/smart-pos.db`)
- `SESSION_SECRET`: random 32+ byte secret
- `INITIAL_OWNER_USERNAME` / `INITIAL_OWNER_PASSWORD`: only used when bootstrapping an empty database
- `INITIAL_ADMIN_USERNAME` / `INITIAL_ADMIN_PASSWORD`: only used when bootstrapping an empty database

## 3. Install, Migrate & Build
```bash
npm ci
npm run db:generate
npm run db:setup        # runs prisma generate && prisma migrate deploy
npm run lint            # frontend TypeScript check
npm run lint:server     # backend TypeScript check
npm run build           # prisma generate && vite build -> dist/
```

## 4. Start Production Server
```bash
NODE_ENV=production npm start
```
On startup, the server:
1. Runs `prisma migrate deploy` automatically.
2. Enables SQLite foreign keys, WAL mode, synchronous=NORMAL, and 5s busy timeout.
3. Serves compiled frontend assets from `dist/` and API routes under `/api/*`.
4. Exposes `GET /api/health` returning `{"ok": true}` when database connectivity is healthy.

## 5. Reverse Proxy & HTTPS
Run behind Nginx, Caddy, or a managed cloud load balancer that terminates TLS (HTTPS) and forwards:
- `Host` / `X-Forwarded-Host`
- `X-Forwarded-Proto: https`
- `X-Forwarded-For`

When `X-Forwarded-Proto` begins with `https`, session and CSRF cookies are issued with `Secure`, `SameSite=None`, and `Partitioned` (and `HttpOnly` on the session cookie).

## 6. Database Backups & Restore
Because SQLite runs in WAL mode, **never copy `smart-pos.db` directly with `cp` while the server is running**. Always create a consistent snapshot using `VACUUM INTO`:

### CLI Backup
```bash
npm run db:backup
```
Creates a verified snapshot in `./data/backups/smart-pos-manual-<timestamp>.db` and verifies `PRAGMA integrity_check;`.

### In-App Backup & Restore (Owner Only)
- Navigate to **Settings → Backup & Restore** to download a verified `.db` snapshot or JSON export.
- Uploading a `.db` backup validates the SQLite magic header, runs `PRAGMA integrity_check;` and table presence checks, takes an automatic pre-restore safety snapshot, swaps the database, and rolls back automatically if post-restore integrity or foreign-key checks fail.

### Manual Offline Restore Procedure
1. Stop the application process.
2. Save a copy of the current `data/smart-pos.db*` files to a safe location.
3. Remove stale `data/smart-pos.db-wal` and `data/smart-pos.db-shm` sidecars.
4. Copy the verified backup `.db` file to `data/smart-pos.db`.
5. Start the application and verify `GET /api/health` returns `{"ok": true}`.

### Recommended Schedule
- Automated daily backup via cron/systemd timer running `npm run db:backup`.
- Retain 7 daily, 4 weekly, and 3 monthly snapshots off-host.

## 7. Security & Operations Checklist
- Change default Owner/Admin credentials immediately on first login.
- Restrict filesystem permissions on `./data/` to the service user only.
- Monitor `GET /api/health` from your uptime monitor.
- Rotate backups and verify restore tests periodically on a staging copy.
- **Known transitive dependency advisories**: `bun audit` reported two high-severity advisories inside transitive toolchain dependencies (`deepmerge-ts@7.1.5` via `prisma > @prisma/config`, and `effect@3.21.0` via `@hookform/resolvers` and `prisma > @prisma/config`). Track upstream Prisma 6.x / `@hookform/resolvers` releases and upgrade after testing schema/migration compatibility.
