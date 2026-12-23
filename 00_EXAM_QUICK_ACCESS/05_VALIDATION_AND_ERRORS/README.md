# 05 — Validation and Errors

## Shortcuts & Verified Original Paths
| Shortcut (`EDIT_*` symlink / `.cmd`) | Original File (click in Preview) | Scope |
| --- | --- | --- |
| `EDIT_INLINE_FIELD_ERRORS.tsx` / `.cmd` | [`src/ui/kit.tsx`](../../src/ui/kit.tsx) | Inline `<Field error="...">` (**entire app**) |
| `EDIT_TOASTS_AND_OVERRIDE_MODAL.tsx` / `.cmd` | [`src/ctx.tsx`](../../src/ctx.tsx) | Global `toast()` & override modal (**entire app**) |
| `EDIT_API_ERROR_HANDLER.ts` / `.cmd` | [`src/lib/api.ts`](../../src/lib/api.ts) | `ApiError` & HTTP error extraction (**entire app**) |
| `EDIT_LOGIN_ZOD_VALIDATION.tsx` / `.cmd` | [`src/pages/authPortals.tsx`](../../src/pages/authPortals.tsx) | Zod schemas (`loginSchema`, `bootstrapSchema`) |
| `EDIT_POS_VALIDATION.tsx` / `.cmd` | [`src/pages/pos.tsx`](../../src/pages/pos.tsx) | Checkout validation (`submitSale`, `addToCart`) |
| `EDIT_PRODUCT_VALIDATION.tsx` / `.cmd` | [`src/pages/products.tsx`](../../src/pages/products.tsx) | Product validation (`saveProduct`) |
| `EDIT_SALES_VALIDATION.tsx` / `.cmd` | [`src/pages/sales.tsx`](../../src/pages/sales.tsx) | Cancel & return validation |
| `OPEN_BACKEND_ROUTES_FOLDER` / `.cmd` | [`server/routes/`](../../server/routes) | Backend Zod `safeParse` validation |

## Real Validation Examples in This Project
**Backend Zod validation (`server/routes/*.ts`):**
```ts
const parsed = productSchema.safeParse(req.body)
if (!parsed.success) {
  return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' })
}
```
**Frontend inline check + toast (`src/pages/products.tsx`, lines 178–185):**
```ts
if (!name.trim() || !sku.trim()) return toast('Product name and SKU are required', 'err')
if (!Number.isFinite(costNum) || costNum < 0) return toast('Purchase price must be 0 or higher', 'err')
if (!Number.isFinite(priceNum) || priceNum < 0) return toast('Selling price must be 0 or higher', 'err')
```
**Frontend `ApiError` handling (`src/pages/pos.tsx` / `src/pages/sales.tsx`):**
```ts
catch (err) {
  if (err instanceof ApiError && err.needsOverride) {
    const creds = await requestOverride(err.message)
    // retry with overrideCredentials
  } else {
    toast((err as Error).message, 'err')
  }
}
```

## Step-by-Step Common Exam Tasks
1. **Change an error message:** Edit the `toast('...', 'err')` string in the page file AND the matching Zod/throw message in `server/routes/*.ts`.
2. **Add an inline error below an input:** Keep an `error` string state and pass it to `<Field label="Name" error={nameError}>` (`kit.tsx`).
3. **Change toast color or duration:** Open `EDIT_TOASTS_AND_OVERRIDE_MODAL.tsx` (`src/ctx.tsx`), find `toast` (line 152, timeout `3800` ms) and the toast JSX near line 318.
4. **Add a Zod rule to login:** Edit `loginSchema` or `bootstrapSchema` in `src/pages/authPortals.tsx` (lines 14–30).

## Scope: One Page vs. Entire App
- **Entire app:** `kit.tsx` (`Field`), `ctx.tsx` (`toast`), `api.ts` (`req` / `ApiError`).
- **Single module:** Each page file and its paired router in `server/routes/`.

## Do NOT Modify
- Backend `safeParse` validation or `400` / `401` / `403` status codes.
- `ApiError.needsOverride` and `creditOverrideContext` forwarding in `src/lib/api.ts` (required for credit-limit and supervisor override prompts).
- `csrfProtection`, `requireAuth`, or `requirePermission` middleware.

## Common Mistakes & How to Avoid Them
- **Validating only on the frontend:** Anyone calling the API directly bypasses client checks; always add the rule in `server/routes/` too.
- **Using `window.alert()`:** Use `toast('...', 'err')` or `<Field error="...">` so messages match the existing UI.
- **Not restarting the server** after changing a Zod schema in `server/routes/`.
