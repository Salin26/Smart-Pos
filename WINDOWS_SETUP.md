# SMART POS — Local Windows Setup & Backup Guide

SMART POS runs locally on your PC using **Node.js + Express + Prisma ORM + SQLite**, storing all shop records and uploaded product/logo images permanently on disk:

```
./data/smart-pos.db
./data/uploads/
./data/backups/
```

> **Note:** Running inside an online browser preview only uses the preview container's workspace. To keep your shop database permanently on your Windows PC, extract/copy the project to a permanent folder on your drive (outside `Temp`, `Downloads`, or `dist/`).

---

## 1. Prerequisites on Windows
- **Node.js 20 LTS or Node.js 22 LTS** (`https://nodejs.org/`)
- Recommended permanent install folder:
  ```
  C:\Apps\smart-pos\
  ```

---

## 2. First-Time Installation

Open PowerShell inside `C:\Apps\smart-pos\`:

```powershell
# 1. Install dependencies
npm install

# 2. Create .env from .env.example (if .env does not exist)
copy .env.example .env

# 3. Generate Prisma client and initialize/migrate ./data/smart-pos.db
npm run db:setup

# 4. Build the production React frontend
npm run build
```

---

## 3. Running Locally on `localhost:3000`

```powershell
# Production mode (recommended for daily retail operations)
npm start
```

Or for development mode with Vite middleware:

```powershell
npm run dev
```

Open your browser at:
```
http://localhost:3000
```

### Default First-Launch Admin Account
When no users exist in `./data/smart-pos.db`, SMART POS automatically provisions a bootstrap administrator:
- **Username:** `admin`
- **Temporary Password:** `admin123`

You will be required to set a strong personal password immediately on your first sign-in.

---

## 4. Roles & Permissions Summary
- **Admin** — Full access to the 13-module Admin Portal (Dashboard, User Management, Role & Permissions, Product & Inventory Management, Sales & Purchases, Reports & Analytics, Business/Payment/Invoice Settings, Activity Logs, Backup & Restore).
- **Manager** — Store operations (POS, Products, Inventory, Purchases & Suppliers, Expenses & Cashbook, Sales & Returns, Profit Reports).
- **Cashier** — POS checkout (Paid-Only across enabled methods), Invoice printing/PDF downloads, and permitted sales/returns history.

---

## 5. Backups, Restores & Legacy Data Migration

- **In-App `.db` Backup:** Admin Portal → **Backup & Restore → Download .db** (runs `VACUUM INTO` + `PRAGMA integrity_check` and logs the verified snapshot to Backup History).
- **Command-Line `.db` Backup:**
  ```powershell
  npm run db:backup
  ```
- **Safe `.db` Restore:** Upload a `.db` backup inside **Backup & Restore → Choose .db Backup…**. The server verifies SQLite headers, schema tables, and integrity, creates a pre-restore safety snapshot automatically, and rolls back cleanly if any post-restore check fails.
- **Legacy IndexedDB / JSON Import:** Use **Preview IndexedDB** or **Preview JSON File…** inside **Backup & Restore** to inspect record counts before importing cleanly.
