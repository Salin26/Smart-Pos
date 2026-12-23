# 02 — Input and Forms

## Shortcuts & Verified Original Paths
| Shortcut (`EDIT_*` symlink / `.cmd`) | Original File (click in Preview) | Scope |
| --- | --- | --- |
| `EDIT_SHARED_INPUT_AND_FIELD.tsx` / `.cmd` | [`src/ui/kit.tsx`](../../src/ui/kit.tsx) | **Entire app** (`inputCls`, `Field`) |
| `EDIT_LOGIN_FORMS.tsx` / `.cmd` | [`src/pages/authPortals.tsx`](../../src/pages/authPortals.tsx) | Owner/Admin login, setup & recovery |
| `EDIT_POS_FORMS.tsx` / `.cmd` | [`src/pages/pos.tsx`](../../src/pages/pos.tsx) | POS checkout, discount, payment & quick customer |
| `EDIT_PRODUCT_FORMS.tsx` / `.cmd` | [`src/pages/products.tsx`](../../src/pages/products.tsx) | Product & category modals |
| `EDIT_CUSTOMER_FORMS.tsx` / `.cmd` | [`src/pages/customers.tsx`](../../src/pages/customers.tsx) | Customer & Baki due collection forms |
| `EDIT_INVENTORY_FORMS.tsx` / `.cmd` | [`src/pages/inventory.tsx`](../../src/pages/inventory.tsx) | Stock-in / stock-out / adjustment modal |
| `EDIT_SUPPLIER_FORMS.tsx` / `.cmd` | [`src/pages/suppliers.tsx`](../../src/pages/suppliers.tsx) | Supplier, PO & purchase return forms |
| `EDIT_ADMIN_SALE_EDIT_FORM.tsx` / `.cmd` | [`src/pages/adminSales.tsx`](../../src/pages/adminSales.tsx) | Admin edit-sale modal |
| `EDIT_CREDIT_FORMS.tsx` / `.cmd` | [`src/pages/adminCredit.tsx`](../../src/pages/adminCredit.tsx) | Credit limit & override approval forms |
| `EDIT_EXPENSE_FORM.tsx` / `.cmd` | [`src/pages/money.tsx`](../../src/pages/money.tsx) | Expense entry form |
| `EDIT_USERS_AND_SETTINGS_FORMS.tsx` / `.cmd` | [`src/pages/admin.tsx`](../../src/pages/admin.tsx) | Users, roles & settings forms |

## What Each File Does & Key Symbols
- **`src/ui/kit.tsx`**: `inputCls` defines shared height/border/focus ring; `Field` wraps `<label>`, uppercase label text, input child, and inline `error` text.
- **`src/pages/authPortals.tsx`**: `OwnerLoginPage`, `AdminLoginPage`, `RecoveryPanel`, `loginSchema`, `bootstrapSchema` (`react-hook-form` + `zod`).
- **`src/pages/products.tsx`**: `ProductsPage` — form state (`name`, `sku`, `barcode`, `brand`, `unit`, `packageSize`, `cost`, `price`, `discountedPrice`, `reorder`, `initialStock`, `supplierName`, `description`), `openCreate`, `openEdit`, `saveProduct`, `addCategory`.
- **`src/pages/pos.tsx`**: `POSPage` — `discountType`, `discountValue`, `payAmounts`, `cashTenderedInput`, `walkinName`, `walkinPhone`, `handleQuickCreateCustomer`, `submitSale`.

## Step-by-Step Common Exam Tasks

### Task A: Change all input heights, borders, or focus rings (entire app)
1. Open `EDIT_SHARED_INPUT_AND_FIELD.tsx` (`src/ui/kit.tsx`).
2. Edit `export const inputCls` (line 7):
```tsx
export const inputCls =
  'h-10 w-full rounded-[8px] bg-white border border-[#CBD5E1] px-3 text-[13px] text-[#0F172A] focus:outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#E0E7FF]'
```

### Task B: Add a new input field to an existing form (e.g., Products)
1. Open `EDIT_PRODUCT_FORMS.tsx` (`src/pages/products.tsx`).
2. Add state near the top of `ProductsPage`:
```tsx
const [brand, setBrand] = useState('')
```
3. Reset it in `openCreate`, populate it in `openEdit`, and include it in `payload` inside `saveProduct`.
4. Render it with `<Field>` and `inputCls`:
```tsx
<Field label="Brand">
  <input
    className={inputCls}
    placeholder="e.g. Pran, Aarong"
    value={brand}
    onChange={(e) => setBrand(e.target.value)}
  />
</Field>
```
5. If adding a brand-new persisted column (not already in Prisma), also update `server/routes/catalog.ts` Zod schema and `prisma/schema.prisma`.

### Task C: Update login form labels, placeholders, or rules
1. Open `EDIT_LOGIN_FORMS.tsx` (`src/pages/authPortals.tsx`).
2. Edit `loginSchema` / `bootstrapSchema` for Zod validation rules, or the JSX inside `OwnerLoginPage` / `AdminLoginPage`.

## Scope: One Page vs. Entire App
- **Entire app:** `inputCls` and `Field` in `src/ui/kit.tsx`.
- **Single module:** Each page file under `src/pages/`.

## Do NOT Modify
- `clientRequestId` generation (`crypto.randomUUID()`) — prevents duplicate sales/returns on double-click.
- `try / catch / finally` loading guards (`setSaving`, `setBusy`).
- Controlled `value` + `onChange` bindings or `onAuthenticated` callbacks in `authPortals.tsx`.

## Common Mistakes & How to Avoid Them
- **Forgetting to reset state in `openCreate`:** Previous edited record values leak into new records.
- **Sending string instead of number to backend:** Always convert with `Number(value)` and verify `Number.isFinite(...)` before sending numeric fields.
- **Adding a field only in JSX:** The API ignores fields not included in `payload` and not allowed by the backend Zod schema.
