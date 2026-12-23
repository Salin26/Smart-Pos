# 06 — Frontend Components

## Shortcuts & Verified Original Paths
| Shortcut (`EDIT_*` symlink / `.cmd`) | Original File (click in Preview) | Scope |
| --- | --- | --- |
| `EDIT_UI_KIT_COMPONENTS.tsx` / `.cmd` | [`src/ui/kit.tsx`](../../src/ui/kit.tsx) | **Entire app** UI primitives |
| `EDIT_MOTION_COMPONENTS.tsx` / `.cmd` | [`src/ui/motion.tsx`](../../src/ui/motion.tsx) | **Entire app** animations & `AccessDenied` |
| `EDIT_PRODUCT_IMAGE_COMPONENT.tsx` / `.cmd` | [`src/components/ProductImage.tsx`](../../src/components/ProductImage.tsx) | Product thumbnails (6 pages) |
| `EDIT_IMAGE_FALLBACK_HELPER.ts` / `.cmd` | [`src/lib/productImageFallback.ts`](../../src/lib/productImageFallback.ts) | Safe image URL normalizer |
| `EDIT_INVOICE_MODAL.tsx` / `.cmd` | [`src/pages/invoice.tsx`](../../src/pages/invoice.tsx) | A4 & thermal receipts (6 pages) |
| `EDIT_APP_CONTEXT.tsx` / `.cmd` | [`src/ctx.tsx`](../../src/ctx.tsx) | Global context (`useApp()`) |
| `EDIT_APP_SHELL_AND_ROUTES.tsx` / `.cmd` | [`src/App.tsx`](../../src/App.tsx) | Layout shell & `NAV_ITEMS` |
| `EDIT_ADMIN_DASHBOARD.tsx` / `.cmd` | [`src/pages/adminDashboard.tsx`](../../src/pages/adminDashboard.tsx) | Admin dashboard KPIs |
| `EDIT_OWNER_DASHBOARD.tsx` / `.cmd` | [`src/pages/ownerDashboard.tsx`](../../src/pages/ownerDashboard.tsx) | Owner dashboard KPIs & chart |
| `EDIT_STAFF_DASHBOARD.tsx` / `.cmd` | [`src/pages/dashboard.tsx`](../../src/pages/dashboard.tsx) | Staff dashboard |

## How Reusable Components Connect to Pages
```text
src/App.tsx (App -> AppRoot -> Shell)
  ├── Logged out: OwnerLoginPage / AdminLoginPage (src/pages/authPortals.tsx)
  └── Logged in:  Provider (src/ctx.tsx)  ── exposes useApp() + Toast + Override Modal
                    └── Shell renders NAV_ITEMS pages (src/pages/*.tsx)
                          ├── @/ui/kit (Button, Modal, Field, Card, Badge, PageHeader, Stat, Tabs, Empty, inputCls)
                          ├── @/ui/motion (PageTransition, AccessDenied, AnimatedNumber, Skeleton)
                          ├── @/components/ProductImage (products, pos, inventory, reports, adminDashboard, ownerDashboard)
                          └── @/pages/invoice (InvoiceModal, DueCollectionReceiptModal)
```

## Example: Reusing Shared UI Primitives in Any Page
```tsx
import { Badge, Button, Card, PageHeader, Stat } from '@/ui/kit'

<PageHeader title="Inventory" sub="Stock summary & batches">
  <Button size="sm" variant="success">Stock In</Button>
</PageHeader>
<Stat label="Low Stock" value={5} tone="amber" />
<Card className="p-4">
  <Badge tone="green">In Stock</Badge>
</Card>
```

## Step-by-Step Common Exam Tasks
1. **Change KPI card layout everywhere:** Edit `Stat` in `EDIT_UI_KIT_COMPONENTS.tsx` (`src/ui/kit.tsx`).
2. **Change product image placeholder icon or rounded corners:** Edit `ProductImage` in `EDIT_PRODUCT_IMAGE_COMPONENT.tsx`.
3. **Change invoice footer or receipt layout:** Edit `InvoiceModal` / `DueCollectionReceiptModal` in `EDIT_INVOICE_MODAL.tsx`.
4. **Add a new dashboard card:** Edit `adminDashboard.tsx`, `ownerDashboard.tsx`, or `dashboard.tsx` using `<Stat>` or `<Card>`.

## Scope: One Page vs. Entire App
- **Entire app:** `kit.tsx`, `motion.tsx`, `ctx.tsx`, `App.tsx`.
- **Multiple pages:** `ProductImage.tsx` (6 pages), `invoice.tsx` (6 pages), `sales.tsx` (reused in `adminSales.tsx` and `App.tsx`).
- **Single page:** Dashboard files.

## Do NOT Modify
- `normalizeProductImageSrc` security rejections in `src/lib/productImageFallback.ts` (blocks `javascript:`, `vbscript:`, SVG data URIs, and traversal paths).
- `Escape` key handler and backdrop close logic in `Modal` (`src/ui/kit.tsx`).
- Context field names returned by `useApp()` in `src/ctx.tsx` (every page destructures them).

## Common Mistakes & How to Avoid Them
- **Passing unsupported props to `<Modal>`:** `Modal` accepts `title`, `onClose`, `children`, `footer`, and `wide` — there is no `size` prop (always run `npm run lint` to catch TS prop errors).
- **Forgetting `onClose` returns `void`:** Write `onClose={() => { if (!busy) setOpen(false) }}` instead of `onClose={() => !busy && setOpen(false)}`.
