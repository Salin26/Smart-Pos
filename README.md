# SMART POS

**SMART POS** is a production-ready, local-first Retail Point of Sale & Inventory Management application built with **React 19, TypeScript, Tailwind CSS, Node.js, Express, Prisma ORM, and SQLite**.

Designed for Grocery Stores, Fashion Shops, Electronics Stores, Cosmetics Shops, Stationery Shops, and General Retail Stores.

---

## Key Features
- **Paid-Only POS Terminal**: Fast barcode/SKU/name lookup, keyboard-friendly checkout, unit pricing & discounts, VAT/Tax support, split payments across **Cash, Card, bKash, Nagad, and Bank Payment**, cash tendered & automatic change return.
- **A4 & 80mm Thermal Invoices**: Instant preview, browser print, and client-side PDF download (`SmartPOS-<INVOICE>-A4.pdf` / `80mm.pdf`) with configurable store logo, prefix, footer, return policy, and terms.
- **FIFO Inventory & Batch Tracking**: Multi-batch stock intake, expiry warnings, server-side stock deduction via FEFO/FIFO allocations, stock movement ledger, and Admin-configurable Negative Stock Policy.
- **Purchase Orders & Suppliers**: Supplier directory, pending purchase orders (`Ordered` → `Receive Stock` or `Cancel`), immediate stock receipts, and supplier purchase returns.
- **13-Module Admin Portal**: Dedicated Admin Dashboard (live KPIs, analytics chart, payment breakdown, best-sellers, low-stock alerts, system overview), User Management (create/edit/deactivate/delete, session revocation, user activity inspection, 15-min password reset codes), Role & Permissions Matrix, Business Settings, Payment Settings, Invoice Settings, Filtered Activity Logs with CSV/PDF export, and Verified SQLite Backup & Restore.
- **Security Hardening**: `crypto.scrypt` password hashing, HTTP-only session cookies, CSRF double-submit protection, login brute-force throttling, forced first-login password change, IP-logged audit trail, and strict backend RBAC.

---

## Quick Start (Single Command)

Make sure **Node.js 20+** is installed, then run:

```bash
npm install
npm run dev
```

That's it — `npm run dev` automatically:
1. Ensures Prisma Client is generated (if missing)
2. Applies all SQLite database migrations to `./data/smart-pos.db`
3. Starts the Express API backend and the Vite React frontend together on `http://localhost:3000`

No `.env` file or manual database setup command is required for local development. (If you want custom settings, copy `.env.example` to `.env`.)

### Production Build & Run

```bash
npm run build
npm start
```

Open `http://localhost:3000`.

---

## Useful Scripts
- `npm run dev` — Auto-prepare database & run Express + Vite together on `http://localhost:3000`
- `npm start` — Run server on port `3000` (uses `dist/` when `NODE_ENV=production`)
- `npm run lint` — Frontend TypeScript check (`tsc --noEmit`)
- `npm run lint:server` — Backend TypeScript check (`tsc -p tsconfig.server.json --noEmit`)
- `npm run build` — Generate Prisma Client + Vite production bundle
- `npm run db:setup` — Generate Prisma Client + apply SQLite migrations (`prisma migrate deploy`)
- `npm run db:backup` — Create a verified SQLite backup in `./data/backups/`
