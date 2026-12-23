# 07 — Backend and API

> **Important:** After editing `server.ts` or any file inside `server/`, restart `npm run dev` (`Ctrl+C`, then `npm run dev`) so Express loads your changes.

## Shortcuts & Verified Original Paths
| Shortcut (`EDIT_*` symlink / `.cmd`) | Original File (click in Preview) | Mounted At / Purpose |
| --- | --- | --- |
| `EDIT_SERVER_ENTRY.ts` / `.cmd` | [`server.ts`](../../server.ts) | Express entry, middleware, Vite/static & healthcheck |
| `EDIT_API_CLIENT.ts` / `.cmd` | [`src/lib/api.ts`](../../src/lib/api.ts) | Frontend `api.*` client + CSRF header |
| `EDIT_SHARED_TYPES.ts` / `.cmd` | [`src/lib/types.ts`](../../src/lib/types.ts) | TypeScript interfaces matching API JSON |
| `EDIT_ROUTE_AUTH.ts` / `.cmd` | [`server/routes/auth.ts`](../../server/routes/auth.ts) | `/api/auth` — login, bootstrap, logout, password |
| `EDIT_ROUTE_CATALOG.ts` / `.cmd` | [`server/routes/catalog.ts`](../../server/routes/catalog.ts) | `/api` — categories, products, images, inventory |
| `EDIT_ROUTE_CUSTOMERS_BAKI.ts` / `.cmd` | [`server/routes/customersBaki.ts`](../../server/routes/customersBaki.ts) | `/api` — customers, Baki, credit overrides |
| `EDIT_ROUTE_SUPPLIERS_PURCHASES.ts` / `.cmd` | [`server/routes/suppliersPurchases.ts`](../../server/routes/suppliersPurchases.ts) | `/api` — suppliers, POs, purchase returns |
| `EDIT_ROUTE_SALES_RETURNS.ts` / `.cmd` | [`server/routes/salesReturns.ts`](../../server/routes/salesReturns.ts) | `/api` — sales, checkout, cancel, delete, returns |
| `EDIT_ROUTE_FINANCE_REPORTS.ts` / `.cmd` | [`server/routes/financeReports.ts`](../../server/routes/financeReports.ts) | `/api` — expenses, reports, dashboards, logs |
| `EDIT_ROUTE_ADMIN_BACKUP.ts` / `.cmd` | [`server/routes/adminMigrationBackup.ts`](../../server/routes/adminMigrationBackup.ts) | `/api` — users, roles, settings, backups |
| `EDIT_BACKEND_AUTH_HELPERS.ts` / `.cmd` | [`server/auth.ts`](../../server/auth.ts) | `scrypt` hashing, cookies, CSRF, RBAC, lockout |
| `EDIT_BACKEND_MONEY_HELPERS.ts` / `.cmd` | [`server/money.ts`](../../server/money.ts) | Exact BigInt paisa/milli helpers |
| `EDIT_PRODUCT_IMAGE_SERVICE.ts` / `.cmd` | [`server/services/productImages.ts`](../../server/services/productImages.ts) | Image URL safety & caching |

## Request Flow (Frontend → Backend → Database)
```text
React Page (src/pages/*.tsx)
  → api.<method>() in src/lib/api.ts (adds credentials: 'include' + X-CSRF-Token)
  → server.ts (security headers → csrfProtection → router)
  → server/routes/*.ts (requireAuth → requirePermission → Zod safeParse → runWriteTx)
  → Prisma Client → SQLite (data/smart-pos.db)
```

## Example: Reading & Returning Data in an Express Route
```ts
catalogRouter.get('/categories', requireAuth, async (_req, res, next) => {
  try {
    const prisma = await getPrisma()
    const categories = await prisma.category.findMany({ orderBy: { name: 'asc' } })
    res.json({ categories })
  } catch (err) {
    next(err)
  }
})
```

## Step-by-Step Common Exam Tasks
1. **Trace where a UI action hits the backend:** Search the page for `api.` → open `EDIT_API_CLIENT.ts` to see the HTTP method & URL → open the matching route file in this folder.
2. **Add a new API endpoint:** Define it in the appropriate `server/routes/*.ts` router with `requireAuth` (and `requirePermission` if restricted), wrap database writes in `runWriteTx`, then add a matching method in `src/lib/api.ts`.
3. **Verify your backend still compiles:** Run `npm run lint:server`.

## Scope: One Page vs. Entire App
- **Entire app:** `server.ts`, `server/auth.ts`, `server/money.ts`, `src/lib/api.ts`, `src/lib/types.ts`.
- **Single module:** Individual files under `server/routes/`.

## Do NOT Modify
- `csrfProtection`, `requireAuth`, `requirePermission`, `requireRoles`, or password hashing in `server/auth.ts`.
- SSRF/host/IP guards in `server/services/productImages.ts`.
- Payment/refund insertion and detachment order in `DELETE /sales/:id` (`server/routes/salesReturns.ts`) — SQLite trigger `trg_payment_validate_insert` depends on it.

## Common Mistakes & How to Avoid Them
- **Forgetting to restart `npm run dev`** after editing any backend file.
- **Forgetting `try / catch (err) { next(err) }`** in async Express 4 handlers (unhandled rejections can hang requests).
- **Forgetting `X-CSRF-Token` when testing with `curl`:** Browser requests add it automatically via `src/lib/api.ts`.
