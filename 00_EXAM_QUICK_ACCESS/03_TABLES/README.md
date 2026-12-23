# 03 — Tables

## Shortcuts & Verified Original Paths
| Shortcut (`EDIT_*` symlink / `.cmd`) | Original File (click in Preview) | Scope |
| --- | --- | --- |
| `EDIT_GLOBAL_TABLE_STYLES.css` / `.cmd` | [`src/index.css`](../../src/index.css) | **Entire app** (`.tbl` CSS) |
| `EDIT_PRODUCTS_TABLE.tsx` / `.cmd` | [`src/pages/products.tsx`](../../src/pages/products.tsx) | Products table |
| `EDIT_SALES_TABLE.tsx` / `.cmd` | [`src/pages/sales.tsx`](../../src/pages/sales.tsx) | Sales & Returns tables (also reused in Owner/Admin) |
| `EDIT_INVENTORY_TABLE.tsx` / `.cmd` | [`src/pages/inventory.tsx`](../../src/pages/inventory.tsx) | Summary, Batches & Movements tables |
| `EDIT_CUSTOMERS_TABLE.tsx` / `.cmd` | [`src/pages/customers.tsx`](../../src/pages/customers.tsx) | Customer accounts & Baki ledger tables |
| `EDIT_SUPPLIERS_TABLE.tsx` / `.cmd` | [`src/pages/suppliers.tsx`](../../src/pages/suppliers.tsx) | Suppliers, POs & purchase returns |
| `EDIT_REPORTS_TABLE.tsx` / `.cmd` | [`src/pages/reports.tsx`](../../src/pages/reports.tsx) | Report tables & CSV/Excel/PDF exports |
| `EDIT_CREDIT_TABLES.tsx` / `.cmd` | [`src/pages/adminCredit.tsx`](../../src/pages/adminCredit.tsx) | Credit limits & override tables |
| `EDIT_EXPENSES_TABLE.tsx` / `.cmd` | [`src/pages/money.tsx`](../../src/pages/money.tsx) | Expenses & cash summary tables |
| `EDIT_AUDIT_LOG_TABLE.tsx` / `.cmd` | [`src/pages/adminAuditLog.tsx`](../../src/pages/adminAuditLog.tsx) | Audit log table |
| `EDIT_USERS_AND_BACKUPS_TABLES.tsx` / `.cmd` | [`src/pages/admin.tsx`](../../src/pages/admin.tsx) | Users, roles & backup history tables |

## What Each File Does & Key Symbols
- **`src/index.css`**: Defines `.tbl`, `.tbl th` (sticky uppercase header), `.tbl td` (row cells), `.tbl tbody tr:hover`, and `.tbl .r` (right-aligned numeric cells with `tabular-nums`).
- **`src/pages/products.tsx`**: `<table className="tbl">` renders Name + `ProductImage`, SKU/Barcode, Category `Badge`, conditional Purchase Price (`canSeeCost`), Selling Price, Stock `Badge`, Status `Badge`, Actions.
- **`src/pages/sales.tsx`**: `<table className="tbl">` renders Invoice, Customer, Cashier, Date, Method (`saleMethodsLabel`), Total, Paid, Due, Status, Actions.

## Step-by-Step Common Exam Tasks

### Task A: Add a new column to the Sales table (or any table)
1. Open `EDIT_SALES_TABLE.tsx` (`src/pages/sales.tsx`).
2. Add a `<th>` inside `<thead><tr>...</tr></thead>` (lines 225–238):
```tsx
<th>Invoice</th>
<th>Customer</th>
<th className="r">Discount</th> {/* New header */}
```
3. Add the matching `<td>` in the **exact same position** inside `<tbody>{sales.map((s) => ...)}</tbody>`:
```tsx
<td className="r tabular-nums">
  {s.discountPaisa > 0 ? paisaMoney(s.discountPaisa, sym) : '—'}
</td>
```
4. Save — Vite HMR updates immediately.

### Task B: Rename or restyle a column header across ALL tables
1. Open `EDIT_GLOBAL_TABLE_STYLES.css` (`src/index.css`).
2. Edit `.tbl th`, `.tbl td`, or `.tbl tbody tr:hover`:
```css
.tbl th {
  background: #f1f5f9;
  color: #334155;
  padding: 10px 12px;
}
```

### Task C: Add a missing data field to a table
1. Verify the field exists in [`src/lib/types.ts`](../../src/lib/types.ts) (e.g., `Product`, `Sale`).
2. Verify the backend route in `server/routes/` returns it (restart backend if changed).

## Scope: One Page vs. Entire App
- **Entire app:** `.tbl` rules in `src/index.css`.
- **Single page:** Table markup in the specific page file (note: `sales.tsx` is reused inside both `adminSales.tsx` and `POSAndSalesWorkspace` in `src/App.tsx`).

## Do NOT Modify
- `key={p.id}` / `key={s.id}` on `<tr>` rows (prevents React rendering bugs).
- `overflow-x-auto` wrappers around tables (needed for small screens/zoom levels).
- Conditional permission guards like `{canSeeCost && ...}` (prevents exposing cost/profit to Cashiers).

## Common Mistakes & How to Avoid Them
- **Header/body column mismatch:** Adding a `<th>` without the matching `<td>` (or forgetting the same `canSeeCost` condition on both!) shifts every subsequent column.
- **Formatting paisa as Taka without dividing:** Always format integer paisa fields (`*Paisa`) using `paisaMoney(value, sym)` and milli-units (`*Milli`) using `milliNum(value)`.
