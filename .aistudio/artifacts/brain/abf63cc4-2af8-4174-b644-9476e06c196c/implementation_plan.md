# SMART POS — Owner/Admin Separation & Baki Khata Recovery Plan

This recovery plan restores the four-tier role architecture (**Owner**, **Admin**, **Manager**, **Cashier**) with strict Owner-vs-Admin boundaries and brings back the full **Customers & Baki Khata** ledger module alongside the separated **Regular Paid POS** workflow, preserving every existing database record and password intact.

---

## Audit Summary: What Was Preserved vs. What Was Removed

A read-only audit of the live database, historical archive snapshot, and active codebase revealed the following state:

| Area | Preserved Intact | Removed or Altered | Recovery Strategy |
| :--- | :--- | :--- | :--- |
| **Customer & Baki Database Tables** | `Customer`, `CustomerOpening`, `CustomerLedgerEntry`, `Sale` credit/due columns, `Payment` due-collection category, and SQLite integrity triggers remain intact in the live database (`4` existing customers, `6` unpaid credit sales totaling `৳3,353.00`, `6` ledger entries). | No tables or historical rows were dropped during the prior transformation. | Reconnect application logic directly to the intact schema without resetting, overwriting, or duplicating balances. |
| **Customer & Baki Code Modules** | Core money math, receipt sequence generators, and return/FIFO structures remain intact. | No `.git` history exists in the workspace; the Customers/Baki API router, Customers & Baki Khata page, `customers.manage`/`baki.collect` permissions, and Customer Dues reporting tab were removed. | Reconstruct the Customer & Baki Khata backend and frontend modules cleanly against the preserved database schema and triggers. |
| **POS Checkout, Sales & Invoices** | Multi-method payment support (`Cash`, `Card`, `bKash`, `Nagad`, `Bank`) and dual A4 / 80mm thermal PDF generation are working. | POS checkout currently forces full paid totals and blocks credit/due sales; Sales API masks stored `duePaisa`/`customerId` as zero; Invoices always show `PAID`. | Separate checkout into **Regular POS (Paid-Only)** and **Baki Khata Credit Sale (Registered Customer)**; unmask real dues on Sales & Baki invoices while keeping Regular POS invoices strictly `PAID`. |
| **Role Hierarchy & Portals** | Scrypt password hashing, session cookies, CSRF guards, rate limiting, and the Admin Portal are working. | `owner` and `admin` were merged into `admin`, and the legacy store-owner role was mapped to `manager`. Existing account `owner` currently holds `admin` role. | Introduce `owner` as a distinct role with `/owner` Owner Dashboard and full ownership powers; scope `admin` to `/admin` with hard server + UI guards blocking any access or changes to Owner accounts or ownership settings. |

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Please confirm these key recovery decisions before execution begins:
>
> - **Owner Bootstrap vs. Existing Admin Account**: Because the single existing account (`owner`, currently assigned role `admin`) will **not** be automatically promoted to Owner and no existing password will be overwritten, the recovery adds a dedicated **Initialize Owner Account** step whenever zero Owner accounts exist. Once created, that Owner can optionally adjust or manage Admin accounts, while existing Admins retain operational admin access without Owner privileges.
> - **Non-Destructive Backup Before Any Change**: Immediately upon approval and before running any migration or code change, a verified SQLite safety snapshot will be created in the backups folder and checked with `PRAGMA integrity_check`.
> - **Dual Payment Discipline**: **Regular POS** remains strictly fully paid across enabled methods (`Cash`, `Card`, `bKash`, `Nagad`, `Bank`). **Baki Khata Credit Sales** operate as a distinct mode requiring a registered customer, supporting zero-paid or partial-paid bills, credit limit enforcement, due dates, and customer ledger entries.

---

## 1. Overview & Core Concept

- **What It Does**: Restores a clear ownership and operational chain across four roles (**Owner**, **Admin**, **Manager**, **Cashier**) and brings back complete customer due management (**Baki Khata**) alongside fast paid-only retail billing (**Regular POS**).
- **Target Personas & Redirects**:
  - **Owner** (`/owner`): Business proprietor with full visibility over multi-role staff (including Admins), P&L, system configuration, backups, activity logs, and Baki Khata.
  - **Admin** (`/admin`): Daily operations administrator managing products, inventory, purchases, sales, Managers/Cashiers, customers, and Baki Khata — strictly unable to view, create, edit, deactivate, delete, or reset Owner accounts or modify ownership-level controls.
  - **Manager** (`/dashboard`): Store operations manager overseeing catalog, stock, suppliers, purchases, sales, and customer dues per assigned permissions.
  - **Cashier** (`/pos`): Counter billing operator processing paid POS sales, own sales history, and invoices; Customer & Baki Khata billing/collection is disabled by default unless explicitly enabled for Cashiers by Owner/Admin.
- **Key Value**: Protects business ownership and sensitive financial controls while preserving seamless daily store operations and real-world retail credit tracking.

---

## 2. User Experience & Visual Design

### Visual Identity & Design System

- **Aesthetic Direction**: High-clarity retail operations console built on clean neutral slate surfaces (`#F8FAFC` canvas, `#FFFFFF` cards, `#E2E8F0` hairline borders) and crisp indigo primary actions (`#4F46E5`), following single-elevation card discipline with zero nested-card clutter.
- **Typography & Numeric Precision**: `Plus Jakarta Sans` for headings and dense table scannability paired with `JetBrains Mono` (`tabular-nums`) for all BDT currency amounts, stock quantities, invoices, and ledger running balances.
- **Semantic State Signaling**: Consistent text-paired semantic badges (`PAID` green `#16A34A`, `Partial` / `Approaching Due` amber `#D97706`, `Due` / `Overdue` crimson `#DC2626`) — never color-only indicators.

### Key User Flows

1. **Authentication & Role-Based Redirect**:
   - Standard login authenticates credentials and redirects immediately based on role: Owner -> `/owner`, Admin -> `/admin`, Manager -> `/dashboard`, Cashier -> `/pos`.
   - If zero Owner accounts exist after migration, a clean one-time **Initialize Store Owner** panel appears on the sign-in flow (and in an Owner-required notice) so an Owner account is created cleanly without modifying existing Admins or passwords.
2. **Owner Portal (`/owner` + Full Modules)**:
   - Dedicated **Owner Dashboard** featuring KPIs (Total Sales, Today's Revenue, Total Receivable Baki Due, Today's Due Collection, Estimated Net Profit, Total Users & Admins, Low Stock, Suppliers), Sales & Profit trends, Receivable Due summary, Recent Transactions, Recent User Activities, and System Health.
   - Dedicated Owner navigation sections: Owner Dashboard, Admin & User Management (full CRUD across Admins, Managers, Cashiers), Role & Permission Matrix (assign permissions to Admin, Manager, Cashier), Business Settings, Payment Settings, Invoice Settings, Customers & Baki Khata, Store Operations, Activity Logs, and Backup & Restore.
3. **Admin Portal (`/admin` + Restricted Scope)**:
   - Admin retains operational control across `/admin` (Admin Dashboard, Staff Management for Managers & Cashiers only, Products, Inventory, Sales, Purchases, Customers & Baki Khata, Reports).
   - Owner accounts are hidden/protected from Admin modification, Owner credentials and ownership transfer/settings remain locked unless explicitly permitted, and attempts via UI or direct API receive clear authorization protection (`403 Forbidden`).
4. **Customers & Baki Khata Module (`/customers`)**:
   - **Customer Directory**: Live search by name or phone, filter by All / Has Due / Overdue / Clear, summary totals (Total Customers, Total Receivable Due, Overdue Balance, Collected Today), and quick `Collect Due` / `Ledger` / `Edit` actions.
   - **Add / Edit Customer & Opening Balance**: Set name, phone, address, credit limit, and optional opening due balance with due date (writes immutable `CustomerOpening` + `CustomerLedgerEntry`).
   - **Customer Ledger Drawer/View**: Chronological ledger showing `Opening`, `Sale Due`, `Due Collection`, `Return Credit`, and `Sale Cancel` entries with debit, credit, running balance, and collector details.
   - **Due Collection (FIFO Settlement)**: Select payment method (`Cash`, `Card`, `bKash`, `Nagad`, `Bank Payment`), enter amount and note; allocates oldest-first across `CustomerOpening` and due `Sale` rows, updates `Customer` due balances, records `Payment` + `PaymentAllocation` + `CustomerLedgerEntry`, and generates a printable collection receipt.
5. **Separated POS Checkout & Dual Invoice Behavior**:
   - **Mode Toggle on POS**:
     - **Regular POS (Paid-Only)** *(Default)*: Optional walk-in name/phone, full settlement across enabled payment methods, cash tendered & change calculation, invoice stamped **`PAID`** with zero Baki/Due clutter.
     - **Baki Khata Credit Sale** *(Available when authorized via `baki.collect` / Owner / Admin / Manager)*: Requires selecting a registered customer, displays customer's current due & remaining credit limit, allows `৳0` or partial payment across enabled methods, sets due date (defaulting from `defaultCreditDays`), enforces credit limit (with Manager/Admin/Owner supervisor override prompt if exceeded), and updates the Customer Ledger automatically.
   - **Dual-Format A4 & 80mm Thermal Invoices**:
     - Regular POS invoices always show **`PAID`** and zero Baki/Due wording.
     - Baki Khata invoices show clear **`CREDIT DUE`** or **`PARTIAL PAID`** status, Paid Amount, Remaining Due Amount, Due Date, and Customer account details cleanly in both A4 preview/PDF and 80mm thermal receipt/PDF.
6. **Reports & Store Dashboard Enhancements**:
   - Add **Customer Dues & Baki Aging** tab to Reports (with CSV, Excel, PDF export) alongside Summary & P&L, Products, Inventory Valuation, and Expenses.
   - Restore Baki Receivable KPI, Today's Due Collection, and Overdue Baki Alerts on Owner and Store Dashboards with direct navigation to Customer Ledger & Due Collection.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Strict Separation of Regular POS and Baki Khata Sales**:
  - *Chosen Approach*: Explicit `saleType` (`pos` vs. `baki`) enforced on both client UI and backend validation. Regular POS rejects underpayment; Baki Khata requires a registered customer and writes due + ledger entries atomically.
  - *Why*: Eliminates accidental unpaid walk-in bills while restoring full retail credit functionality for trusted regular customers.
  - *Alternatives Considered*: Allowing arbitrary underpayment on walk-in bills; rejected because walk-in credit cannot be tracked in a customer ledger.
- **Decision 2 — Hard Owner Boundary Enforced at API Middleware + Transaction Layer**:
  - *Chosen Approach*: Remove implicit `role === 'admin'` bypasses from `requirePermission` and ownership checks; reserve `owner` as the sole unrestricted root role, give `admin` an explicit configurable permission set, and enforce server-side checks rejecting any Admin mutation targeting `owner` role users, `owner` role permissions, or ownership/security-critical actions unless granted.
  - *Why*: Guarantees an Admin cannot escalate privileges, alter the Owner's password, or disable the Owner account even via crafted API requests.
- **Decision 3 — Non-Destructive Additive Migration & Verified Snapshot**:
  - *Chosen Approach*: Back up the live database before any migration, add any needed role/permission seeds idempotently (`roles_v3_owner_separation`), and leave all existing users, password hashes, sales, purchases, and customer ledger rows untouched.
  - *Why*: Zero data loss and safe rollback capability if anything unexpected occurs.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### System Architecture & Role Routing

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                         Client SPA (React + TypeScript)                   │
│                                                                           │
│  /login & /setup-owner ──► Role Redirect Router:                          │
│     ├─ owner   ──► /owner (Owner Portal + All Modules)                    │
│     ├─ admin   ──► /admin (Admin Portal: Staff/Ops, No Owner Control)     │
│     ├─ manager ──► /dashboard (Store Dashboard + Permitted Ops)           │
│     └─ cashier ──► /pos (POS Terminal + Own Sales, Baki only if enabled)  │
│                                                                           │
│  Core Workspaces:                                                         │
│   ├─ POS Terminal: [Regular POS (Paid)] | [Baki Khata (Customer Credit)]  │
│   ├─ Customers & Baki Khata: Directory · Ledger · Opening · Collect Due   │
│   ├─ Sales & Invoices: Paid + Baki Filters · A4/80mm Print & PDF Export   │
│   └─ Reports & Cashbook: P&L · Inventory · Customer Dues · Due Inflows    │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    │ Cookie Session + CSRF Token
                                    ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                    Express REST API + RBAC Enforcement                    │
│                                                                           │
│  Auth & RBAC Guard ──► owner (unrestricted) vs. admin (scoped, no owner)  │
│                    ──► manager / cashier (permission-checked per route)   │
│                                                                           │
│  Transactional Engines (Serialized SQLite Write Transactions):            │
│   ├─ POS / Baki Sale Engine: FIFO batches + Customer credit/ledger write  │
│   ├─ Baki Collection Engine: FIFO allocation to openings & due sales      │
│   ├─ Return & Cancel Engine: Offset unpaid Baki due before cash refund    │
│   └─ Backup & Restore Engine: VACUUM INTO snapshot + integrity checks     │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    │
                                    ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                  SQLite Database (WAL + Integrity Triggers)               │
│                                                                           │
│  Role (owner, admin, manager, cashier) ── Permission / RolePermission     │
│  Customer ── CustomerOpening ── CustomerLedgerEntry ── PaymentAllocation  │
│  Sale (paid + credit/due fields) ── ReturnRecord ── Payment ── BackupLog  │
└───────────────────────────────────────────────────────────────────────────┘
```

### Role & Permission Matrix

| Capability / Module | Owner | Admin | Manager | Cashier |
| :--- | :---: | :---: | :---: | :---: |
| Owner Dashboard & Ownership Controls (`/owner`) | Full | Blocked | Blocked | Blocked |
| Create / Edit / Deactivate Admin Accounts | Full | Blocked | Blocked | Blocked |
| Configure Role Permissions (`roles.manage`) | Full (Admin/Mgr/Cashier) | Only if granted (Never Owner) | Blocked | Blocked |
| Create / Edit / Deactivate Managers & Cashiers | Full | Full | Blocked | Blocked |
| Business, Payment, Invoice Settings & Backups | Full | Permitted Settings (No Ownership Transfer) | Blocked | Blocked |
| Activity Logs & Profit / Loss Reports | Full | Permitted | Permitted (`reports.profit`) | Blocked |
| Products, Inventory, Purchases, Suppliers | Full | Full | Permitted | Blocked |
| Regular POS Sales & Own Sales History | Full | Full | Full | Full |
| Customers & Baki Khata (Credit Sales & Due Collection) | Full | Full | Permitted (`customers.manage` / `baki.collect`) | **Off by default** (Only if Owner/Admin grants permission) |

### Interactive Component & State Mapping

- **Customer & Baki Khata Flow**: Selecting a customer in POS or opening `/customers` fetches live calculated `duePaisa` (sum of remaining `CustomerOpening` + unpaid completed `Sale.duePaisa`), enforces `creditLimitPaisa` during Baki checkout (triggering the Supervisor Override modal for Manager/Admin/Owner credentials when exceeded), and updates Customer Ledger balances atomically inside serialized transactions.
- **Return & Cancellation Accounting**: Cancelling a Baki sale or returning items from a credit sale first reverses unpaid `duePaisa` via `CustomerLedgerEntry` (`sale_cancel` or `return_credit`) and only issues a cash/digital `sale_refund` Payment for any excess paid beyond remaining due.
- **Cashbook & Reports Sync**: `due_collection` inflows appear in daily Cash Summary by exact method (`Cash`, `Card`, `bKash`, `Nagad`, `Bank`) and reconcile with Customer Ledger credits and Reports -> Customer Dues aging.

### Verification Plan

After implementation, we will verify all 14 criteria against the live port `3000` server and TypeScript/build checks:
1. Separate `owner` and `admin` roles verified in database and RBAC endpoints.
2. Owner login redirects to `/owner`; Admin login redirects to `/admin`; Manager to `/dashboard`; Cashier to `/pos`.
3. Owner Portal renders Owner Dashboard, manages Admins/Managers/Cashiers, configures permissions, accesses P&L, settings, logs, and backup/restore.
4. Admin cannot create, view/edit credentials of, deactivate, delete, reset password for, or revoke permissions of any Owner account (`403` enforced on API + locked in UI).
5. Customers & Baki Khata module works end-to-end (list, create/edit customer, opening balance, credit limit, due balance, chronological ledger).
6. Existing customer records and `৳3,353.00` Baki balances/ledger entries remain intact with zero duplicates.
7. Regular POS checkout enforces full payment across `Cash`, `Card`, `bKash`, `Nagad`, `Bank` and rejects underpayment.
8. Baki Khata Credit Sale creates unpaid/partial sales, updates customer due and ledger, and enforces credit limits with override.
9. Due collection allocates FIFO across openings and due sales and writes ledger + payment receipt accurately.
10. Reports show accurate Customer Dues aging alongside P&L, Products, Inventory, and Expenses.
11. Cashier is blocked from Baki Khata until Owner/Admin enables Cashier Baki permission, then immediately gains access without code changes.
12. Regular POS invoices display `PAID` with zero Baki text; Baki Khata invoices display Paid, Due, Due Date, and Customer balance in both A4 and 80mm PDF downloads.
13. No existing passwords are overwritten and no Admin is auto-promoted to Owner.
14. Full TypeScript check, Vite/production compile check, and `npm run lint` pass cleanly with zero runtime errors.
