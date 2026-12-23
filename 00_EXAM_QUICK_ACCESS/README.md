# Practical Exam Quick Access System — Master Index

This folder gives you direct, organized access to the **actual, original Smart POS source files**. **Zero source code files are duplicated here.**

## Three Ways to Open Original Files (All Save Directly to the Real Project)
1. **VS Code Markdown Preview (Works on Windows, macOS & Linux):** Open any `README.md` here, press **`Ctrl+Shift+V`**, and click any blue file link.
2. **Symlink Shortcuts (`EDIT_*.tsx`, `EDIT_*.ts`, `EDIT_*.css`, `EDIT_*.prisma`):** Click or double-click directly inside your editor Explorer (verified on Linux/macOS; works on Windows with Developer Mode or Git symlinks).
3. **Windows VS Code Launchers (`EDIT_*.cmd`):** Double-click on Windows to run `code -r -g "<original file>"` directly in VS Code (opens the exact real file, never a copy).

> **Honest Note on Windows `.lnk` Shortcuts:** Native binary `.lnk` shortcuts can only be created and verified on Windows itself, so this environment provides verified relative symlinks, cross-platform clickable Markdown links, and Windows `.cmd` launchers instead.

## Live Editing Behavior
- **Frontend files (`src/**`):** Saving triggers Vite Hot Module Replacement (HMR) when running `npm run dev`.
- **Backend files (`server.ts`, `server/**`):** Saving requires restarting `npm run dev` (`Ctrl+C`, then `npm run dev`).
- **Database safety:** Live `data/smart-pos.db` and `data/backups/` are intentionally **NOT** linked here to prevent accidental corruption.

## Category Guides
| Folder | Guide | What You Do Here |
| --- | --- | --- |
| `01_BUTTON_AND_STYLING` | [Open Guide](./01_BUTTON_AND_STYLING/README.md) | Global theme colors, button variants, badges, sidebar & nav styles |
| `02_INPUT_AND_FORMS` | [Open Guide](./02_INPUT_AND_FORMS/README.md) | Login, POS checkout, product, customer, inventory, supplier & admin forms |
| `03_TABLES` | [Open Guide](./03_TABLES/README.md) | Adding, renaming, aligning, or styling table columns |
| `04_CALCULATIONS` | [Open Guide](./04_CALCULATIONS/README.md) | Subtotal, discount, tax, change, Baki due & P&L report math |
| `05_VALIDATION_AND_ERRORS` | [Open Guide](./05_VALIDATION_AND_ERRORS/README.md) | Zod schemas, inline errors, toast alerts & API error messages |
| `06_FRONTEND_COMPONENTS` | [Open Guide](./06_FRONTEND_COMPONENTS/README.md) | Reusable UI kit, motion, `ProductImage`, `InvoiceModal`, dashboards |
| `07_BACKEND_AND_API` | [Open Guide](./07_BACKEND_AND_API/README.md) | Express server, API client, routers, auth & exact math helpers |
| `08_DATABASE_AND_SAFETY` | [Open Guide](./08_DATABASE_AND_SAFETY/README.md) | Prisma schema, read-only migrations, DB helper, backups & safety |

## Fast Exam Checklist
- After **frontend** edits: check the browser (HMR updates automatically).
- After **backend** edits: restart `npm run dev`.
- Before finishing: run `npm run lint` and `npm run lint:server` to verify zero TypeScript errors.
- If you change a calculation or validation rule on the frontend, match it on the backend too.
