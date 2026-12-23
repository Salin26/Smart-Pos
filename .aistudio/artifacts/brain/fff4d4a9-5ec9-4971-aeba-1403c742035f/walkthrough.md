# Security Summary

A full-stack audit of the SMART POS application (React, TypeScript, Express, Prisma, and SQLite) identified and resolved functional, financial, database, and security issues across backend routes, background helpers, frontend screens, and deployment configuration.

### Key Fixes Applied

- **External URL & Image Fetching Protection**
  - Hardened server-side remote image caching to block private, loopback, link-local, carrier-grade NAT, internal metadata, IPv6 private/mapped, and obfuscated numeric/hex/octal/shorthand IPv4 hosts.
  - Added DNS resolution verification before fetching and manual redirect validation (up to 3 hops) with a 5 MB size cap.
  - Restricted product image URLs and shop logo URLs to safe local `/uploads/` or `/assets/` paths (blocking traversal and backslash/protocol-relative paths), safe raster `data:image/` payloads, or validated `http(s)` URLs.
  - Updated `PATCH /api/settings` to also reject internal or blocked hostnames for external logo URLs.
  - Hardened client-side image URL normalization to reject unsafe URI schemes (`javascript:`, `vbscript:`, SVG data URIs) and path traversal.

- **Authentication, Cookies, & Role Access**
  - Fixed multi-proxy `x-forwarded-proto` parsing so secure cookie attributes (`Secure; SameSite=None; Partitioned`) are applied accurately behind chained reverse proxies.
  - Wrapped login failure tracking in the serialized write queue to prevent parallel brute-force attempts from bypassing the 5-attempt lockout threshold.
  - Enforced default-password rejection during initial bootstrap flows for both Owner and Admin accounts.
  - Aligned permissions across routes and UI navigation: `logs.view` on Admin Audit Log, `admin` access to profit figures in dashboard/reports, `admin` expense deletion, and `owner || admin` negative-stock handling.
  - Kept Owner and Admin login portals and route privileges strictly separated.

- **Database Configuration, Backup & Error Handling**
  - Fixed `server/db.ts` to honor `DATABASE_URL` when configured (`file:` protocol) instead of always writing to the default `data/smart-pos.db` path.
  - Removed `{ override: true }` from `dotenv.config()` so runtime environment variables take precedence.
  - Normalized backup output paths for SQLite `VACUUM INTO`.
  - Improved centralized Express error handling to return `400` for malformed JSON bodies, `413` for oversized payloads, and generic `500` responses in production.
  - Added `404` handling for missing suppliers on `PATCH /api/suppliers/:id`.

- **Financial Accuracy, Inventory & Returns**
  - Fixed a critical `DELETE /api/sales/:id` failure where creating a `sale_refund` payment with `saleId: null` violated the SQLite `trg_payment_validate_insert` trigger and caused HTTP `500` errors on completed paid sales. The refund now attaches `saleId: sale.id` prior to detaching payments and deleting the sale.
  - Reconciled partial and final full sale returns to the exact paisa so the cumulative returned total matches the sale total without rounding drift.
  - Reconciled `/api/reports` net sales (`grossSales - discounts + tax - returns`), top products, category sales, and inventory valuations using BigInt half-up rounding and proportional return deductions.
  - Fixed sign-safe rounding in server and client money helpers.
  - Prevented zero-cost `stock_in` adjustments from overwriting existing default purchase or selling prices.
  - Derived Owner overview payment breakdowns from actual payment ledger inflows minus refund outflows.
  - Added full calendar `YYYY-MM-DD` validation on date filters across `/api/sales`, `/api/reports`, `/api/expenses`, `/api/cash-summary`, and `/api/activity-logs` (including single-bound `from` or `to` filters).

- **Frontend Robustness & Data Safety**
  - Fixed HTML escaping and neutralized CSV formula injection in exported spreadsheets (preserving numeric cells).
  - Added delete confirmation modal for products, validation for supplier purchase lines, `try/catch` error handling around async sale detail and session revocation actions, stable React row keys in sale editing, and inactive-product retention when editing historical sales.
  - Eliminated a duplicate-fetch loop in the Admin Audit Log view.

### Deployment & Remaining Notes

- Complete production environment templates (`.env.example`), strict server TypeScript configuration (`tsconfig.server.json`), `"lint:server"` script, and deployment/backup/restore guidance (`DEPLOYMENT.md`) are in place.
- Consistent pre-audit SQLite snapshot is preserved intact at `data/backups/pre-audit-consistent.db`.
- Known transitive dependency advisories (`deepmerge-ts` and `effect` via Prisma/resolver packages) are documented in `DEPLOYMENT.md` for planned future upgrades rather than introducing breaking Prisma major-version changes during stabilization.

## PoC Verification

All functional, financial, security, and database invariant checks were executed against an isolated temporary copy of `data/backups/pre-audit-consistent.db` (leaving the live `data/smart-pos.db` untouched):

- **Isolated End-to-End Verification Suite**: `14 passed, 0 failed`
  - Money sign-safe half-up rounding
  - External URL host/IP blocking including IPv4 obfuscation (`0177.0.0.1`, `0x7f.0.0.1`, `127.1`, `2130706433`), private ranges, IPv6 private/mapped, and cloud metadata endpoints
  - Image URL validator rejection of unsafe schemes and traversal paths (both server and client helpers)
  - Direct `downloadAndCacheImage` blocking of localhost, IPv6 loopback, and metadata targets
  - Multi-proxy `x-forwarded-proto: https, http` setting `Secure; SameSite=None; Partitioned` cookies
  - Parallel brute-force login failures locking accurately at 5 attempts
  - Owner vs Admin portal authentication and role separation (`admin` receives `403` on `/api/owner/overview` and `200` on `/api/activity-logs`)
  - Product creation and shop settings rejecting unsafe image/logo URLs and blocked internal hosts
  - Malformed and single-bound date query parameters returning `400` across `/api/sales`, `/api/reports`, `/api/expenses`, `/api/cash-summary`, and `/api/activity-logs`
  - Missing supplier update returning `404`; product create, zero-cost `stock_in` price preservation, purchase order -> receive -> purchase return -> over-return rejection
  - Credit-limit enforcement blocking Baki credit sales, credit override request creation, self-approval rejection, Admin approval, and subsequent Baki sale succeeding and consuming the override
  - Sale idempotency, partial + final full return exact paisa reconciliation (`12967 + 25933 = 38900`), and deletion of a completed paid sale without trigger errors
  - Admin expense creation/deletion and dashboard/report financial cross-reconciliation
  - SQLite `PRAGMA integrity_check === 'ok'`, `PRAGMA foreign_key_check === []`, zero negative stock batches, and zero sales where `returnedPaisa > totalPaisa`
