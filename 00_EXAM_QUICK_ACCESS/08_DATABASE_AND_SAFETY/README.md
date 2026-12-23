# 08 — Database and Safety

> **Live Data Warning:** `data/smart-pos.db` and `data/backups/` are intentionally **NOT** symlinked here so they cannot be accidentally overwritten, moved, or corrupted during a practical exam.

## Shortcuts & Verified Original Paths
| Shortcut (`EDIT_*` / `VIEW_*` symlink / `.cmd`) | Original File (click in Preview) | Access |
| --- | --- | --- |
| `EDIT_PRISMA_SCHEMA.prisma` / `.cmd` | [`prisma/schema.prisma`](../../prisma/schema.prisma) | Models & relations (careful!) |
| `VIEW_MIGRATIONS_READONLY` / `.cmd` | [`prisma/migrations/`](../../prisma/migrations) | **READ-ONLY** migration history |
| `EDIT_DB_HELPER.ts` / `.cmd` | [`server/db.ts`](../../server/db.ts) | Prisma client, DB path & `runWriteTx` |
| `EDIT_CLI_BACKUP_SCRIPT.ts` / `.cmd` | [`server/cli-backup.ts`](../../server/cli-backup.ts) | Safe `VACUUM INTO` CLI backup |
| `VIEW_DEPLOYMENT_GUIDE.md` / `.cmd` | [`DEPLOYMENT.md`](../../DEPLOYMENT.md) | Production, backup & restore guide |

## What Each File Does & Key Symbols
- **`prisma/schema.prisma`**: Defines every SQLite table (`Role`, `Permission`, `RolePermission`, `User`, `LoginAttempt`, `SequenceCounter`, `Category`, `Product`, `InventoryBatch`, `StockMovement`, `Customer`, `CustomerOpening`, `Sale`, `SaleItem`, `SaleBatchAllocation`, `ReturnRecord`, `ReturnItem`, `Supplier`, `Purchase`, `PurchaseItem`, `PurchaseReturn`, `PurchaseReturnItem`, `Payment`, `PaymentAllocation`, `Expense`, `CreditOverrideRequest`, `ActivityLog`, `BusinessSetting`, `BackupHistory`, etc.).
- **`server/db.ts`**:
  - `resolveConfiguredDbFilePath()` / `DB_FILE_PATH` — resolves relative `DATABASE_URL` against `prisma/` to match Prisma CLI 100%.
  - `getPrisma()` — connects with `foreign_keys = ON`, `journal_mode = WAL`, `synchronous = NORMAL`, `busy_timeout = 5000`.
  - `runWriteTx(fn)` — serialized write transaction queue preventing SQLite lock errors.
  - `ensureBootstrapDefaults()` — seeds roles, permissions, and default settings on a fresh empty database.
  - `nextSequence()` — generates sequential invoice/receipt/PO/return numbers.
  - `writeActivity()` — appends audit log entries.
- **`server/cli-backup.ts`**: Creates an integrity-verified SQLite snapshot in `data/backups/`.

## Safe Database Commands (Run in Project Root)
```bash
# Take a verified safe backup BEFORE any schema change
npm run db:backup

# Check migration status
npx prisma migrate status

# Regenerate Prisma Client after inspecting/changing schema.prisma
npm run db:generate
```

## Example: Reading a Model Safely in `server/routes/*.ts`
```ts
const prisma = await getPrisma()
const product = await prisma.product.findUnique({
  where: { id: req.params.id },
  include: { category: true },
})
```

## Do NOT Modify During an Exam
- Existing SQL files inside `prisma/migrations/` (breaks Prisma migration checksums/history).
- `runWriteTx`, `configurePragmas`, or `resolveConfiguredDbFilePath` in `server/db.ts`.
- Live database file `data/smart-pos.db` or backup `data/backups/pre-audit-consistent.db`.
- Never run `prisma migrate reset` on live data (it wipes every table!).

## Common Mistakes & How to Avoid Them
- **Copying `smart-pos.db` directly while the server is running:** Because SQLite runs in WAL mode (`-wal` and `-shm` files), always use `npm run db:backup` (uses `VACUUM INTO`) instead of raw file copy.
- **Editing `schema.prisma` without regenerating Prisma Client or creating a migration:** App queries fail until Prisma Client and SQLite schema match. Always back up first with `npm run db:backup`.
- **Running `DATABASE_URL="file:./data/smart-pos.db"` expecting root-relative resolution:** Prisma always resolves relative `file:` paths relative to `prisma/`, so the project uses `file:../data/smart-pos.db`.
