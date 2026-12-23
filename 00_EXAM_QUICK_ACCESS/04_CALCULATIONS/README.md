# 04 — Calculations

> **Core Rule:** Smart POS stores money as **integer paisa** (`100 paisa = ৳1.00`) and quantities as **integer milli-units** (`1000 milli = 1.000 unit`). Backend calculations are authoritative — always keep frontend preview math and backend saved math identical.

## Shortcuts & Verified Original Paths
| Shortcut (`EDIT_*` symlink / `.cmd`) | Original File (click in Preview) | Scope |
| --- | --- | --- |
| `EDIT_POS_CALCULATIONS.tsx` / `.cmd` | [`src/pages/pos.tsx`](../../src/pages/pos.tsx) | Live POS checkout totals (preview) |
| `EDIT_FORMAT_AND_ROUND_HELPERS.ts` / `.cmd` | [`src/lib/util.ts`](../../src/lib/util.ts) | Rounding & formatting (**entire app**) |
| `EDIT_TYPES_AND_MONEY_DISPLAY.ts` / `.cmd` | [`src/lib/types.ts`](../../src/lib/types.ts) | `paisaMoney`, `fromPaisa`, `milliNum`, `fromMilli` |
| `EDIT_MONEY_HELPERS.ts` / `.cmd` | [`server/money.ts`](../../server/money.ts) | Exact BigInt arithmetic (**all backend routes**) |
| `EDIT_BACKEND_SALES_MATH.ts` / `.cmd` | [`server/routes/salesReturns.ts`](../../server/routes/salesReturns.ts) | Authoritative sale, discount, tax, due & return totals |
| `EDIT_BACKEND_REPORT_MATH.ts` / `.cmd` | [`server/routes/financeReports.ts`](../../server/routes/financeReports.ts) | Net sales, COGS, profit & P&L reports |
| `EDIT_BACKEND_BAKI_MATH.ts` / `.cmd` | [`server/routes/customersBaki.ts`](../../server/routes/customersBaki.ts) | Customer due, aging & credit limit checks |
| `EDIT_BACKEND_PURCHASE_MATH.ts` / `.cmd` | [`server/routes/suppliersPurchases.ts`](../../server/routes/suppliersPurchases.ts) | Purchase order & return totals |

## Key Formulas in the Actual Code
From `src/pages/pos.tsx` (lines 301–318):
```ts
const subtotalPaisa = useMemo(
  () =>
    Math.round(
      cart.reduce((s, c) => s + (Math.round(c.unitPrice * 100) * Math.round(c.qty * 1000)) / 1000, 0),
    ),
  [cart],
)
const rawDiscountPaisa =
  discountType === 'percent'
    ? Math.round((subtotalPaisa * Math.round(Math.min(100, rawDiscNum) * 100)) / 10000)
    : Math.round(rawDiscNum * 100)
const discountPaisa = Math.min(subtotalPaisa, Math.max(0, rawDiscountPaisa))
const taxablePaisa = Math.max(0, subtotalPaisa - discountPaisa)
const taxPaisa = taxRateBps > 0 ? Math.round((taxablePaisa * taxRateBps) / 10000) : 0
const totalPaisa = taxablePaisa + taxPaisa
```

From `server/money.ts`:
```ts
export function calcLineTotalPaisa(unitPricePaisa: number, qtyMilli: number): number {
  const res = roundHalfUpBigInt(BigInt(unitPricePaisa) * BigInt(qtyMilli), 1000n)
  return Number(res)
}
```

## Step-by-Step Common Exam Tasks

### Task A: Change tax / discount / change display formula
1. Edit the preview calculation in `EDIT_POS_CALCULATIONS.tsx` (`src/pages/pos.tsx`, lines 301–363).
2. Update the matching authoritative calculation in `EDIT_BACKEND_SALES_MATH.ts` (`server/routes/salesReturns.ts`).
3. **Restart `npm run dev`** so the backend reloads, then test a checkout sale and verify the saved invoice matches the POS preview to the exact paisa.

### Task B: Change currency formatting or decimal places
1. Open `EDIT_FORMAT_AND_ROUND_HELPERS.ts` (`src/lib/util.ts`).
2. Edit `money(n, sym = '৳')` (line 12):
```ts
export const money = (n: number, sym = '৳') =>
  (n < 0 ? '-' : '') + sym + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
```

### Task C: Inspect or adjust P&L / Net Sales report math
1. Open `EDIT_BACKEND_REPORT_MATH.ts` (`server/routes/financeReports.ts`).
2. Remember: `netSalesPaisa = grossSalesPaisa - discountsPaisa + taxPaisa - returnsPaisa`. Restart `npm run dev` after saving.

## Scope: One Page vs. Entire App
- **Entire app:** `server/money.ts`, `src/lib/util.ts`, `src/lib/types.ts`.
- **Single workflow:** `pos.tsx` + `salesReturns.ts` (POS checkout & returns), `financeReports.ts` (reports & dashboards).

## Do NOT Modify
- `roundHalfUpBigInt`, `toPaisa`, `toMilli` in `server/money.ts` to use floating-point math (causes 1-paisa drift and return reconciliation errors).
- Return reconciliation checks (`returnedPaisa <= totalPaisa`) — enforced by business logic and SQLite invariants.

## Common Mistakes & How to Avoid Them
- **Mixing Taka floats with paisa integers:** If a value ends in `Paisa`, it is 100× Taka. If it ends in `Milli`, it is 1000× quantity. If it ends in `Bps`, it is 100× percent (`5% = 500 bps`).
- **Editing only the frontend:** Checkout will reject the sale with a mismatch error or save a different total from what the cashier saw.
- **Forgetting to restart `npm run dev`** after editing `server/money.ts` or `server/routes/*.ts`.
