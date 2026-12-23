-- SMART POS Transformation Migration (Non-Destructive Additive Evolution)

-- 1. Normalize legacy 'shop_owner' role name to 'manager'
UPDATE "Role"
SET "name" = 'manager',
    "description" = 'Store manager with full retail operational control'
WHERE "name" = 'shop_owner'
  AND NOT EXISTS (SELECT 1 FROM "Role" WHERE "name" = 'manager');

-- 2. Extend User table with email, phone, mandatory password change & reset token fields
ALTER TABLE "User" ADD COLUMN "email" TEXT;
ALTER TABLE "User" ADD COLUMN "phone" TEXT NOT NULL DEFAULT '';
ALTER TABLE "User" ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "resetTokenHash" TEXT;
ALTER TABLE "User" ADD COLUMN "resetTokenExpiresAt" DATETIME;
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- 3. Extend Sale table with Nagad, Bank Payment, and optional walk-in receipt customer contact fields
ALTER TABLE "Sale" ADD COLUMN "paidNagadPaisa" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Sale" ADD COLUMN "paidBankPaisa" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Sale" ADD COLUMN "customerName" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Sale" ADD COLUMN "customerPhone" TEXT NOT NULL DEFAULT '';

-- 4. Extend Purchase table with orderStatus ('ordered' | 'received' | 'cancelled')
ALTER TABLE "Purchase" ADD COLUMN "orderStatus" TEXT NOT NULL DEFAULT 'received';

-- 5. Extend ActivityLog table with ipAddress
ALTER TABLE "ActivityLog" ADD COLUMN "ipAddress" TEXT NOT NULL DEFAULT '';

-- 6. Extend BusinessSetting table & rebrand default shopName
ALTER TABLE "BusinessSetting" ADD COLUMN "enabledPaymentMethodsJson" TEXT NOT NULL DEFAULT '["cash","card","bkash","nagad","bank"]';
ALTER TABLE "BusinessSetting" ADD COLUMN "invoicePrefix" TEXT NOT NULL DEFAULT 'INV';
ALTER TABLE "BusinessSetting" ADD COLUMN "defaultInvoiceFormat" TEXT NOT NULL DEFAULT 'a4';
ALTER TABLE "BusinessSetting" ADD COLUMN "dateFormat" TEXT NOT NULL DEFAULT 'dd MMM yyyy';
ALTER TABLE "BusinessSetting" ADD COLUMN "allowNegativeStock" BOOLEAN NOT NULL DEFAULT false;

UPDATE "BusinessSetting"
SET "shopName" = 'SMART POS'
WHERE "shopName" IN ('Smart Baki Khata Store', 'Smart Baki Khata', 'Smart POS');

-- 7. Create BackupHistory table for verified backup/restore audit tracking
CREATE TABLE "BackupHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fileName" TEXT NOT NULL,
    "backupType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'verified',
    "note" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL DEFAULT 'System',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BackupHistory_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "BackupHistory_createdAt_idx" ON "BackupHistory"("createdAt");

-- 8. Update SQLite Payment insert trigger to support all 5 retail methods: cash, card, bkash, nagad, bank
DROP TRIGGER IF EXISTS "trg_payment_validate_insert";
CREATE TRIGGER "trg_payment_validate_insert"
BEFORE INSERT ON "Payment"
FOR EACH ROW
WHEN NOT (
  NEW."amountPaisa" > 0
  AND NEW."method" IN ('cash', 'bkash', 'card', 'nagad', 'bank')
  AND (
    (NEW."category" = 'sale_payment' AND NEW."direction" = 'inflow' AND NEW."saleId" IS NOT NULL AND NEW."supplierId" IS NULL AND NEW."purchaseId" IS NULL AND NEW."purchaseReturnId" IS NULL)
    OR (NEW."category" = 'due_collection' AND NEW."direction" = 'inflow' AND NEW."customerId" IS NOT NULL AND NEW."supplierId" IS NULL AND NEW."purchaseId" IS NULL AND NEW."saleId" IS NULL AND NEW."purchaseReturnId" IS NULL)
    OR (NEW."category" = 'sale_refund' AND NEW."direction" = 'outflow' AND NEW."saleId" IS NOT NULL AND NEW."supplierId" IS NULL AND NEW."purchaseId" IS NULL AND NEW."purchaseReturnId" IS NULL)
    OR (NEW."category" = 'supplier_payment' AND NEW."direction" = 'outflow' AND NEW."supplierId" IS NOT NULL AND NEW."customerId" IS NULL AND NEW."saleId" IS NULL AND NEW."returnId" IS NULL AND NEW."purchaseReturnId" IS NULL)
    OR (NEW."category" = 'purchase_return_refund' AND NEW."direction" = 'inflow' AND NEW."supplierId" IS NOT NULL AND NEW."purchaseReturnId" IS NOT NULL AND NEW."customerId" IS NULL AND NEW."saleId" IS NULL AND NEW."returnId" IS NULL)
  )
)
BEGIN
  SELECT RAISE(ABORT, 'Invalid Payment direction, category, or party reference');
END;

-- 9. Update InventoryBatch triggers to block negative stock by default unless Admin enables allowNegativeStock
DROP TRIGGER IF EXISTS "trg_batch_non_negative_insert";
CREATE TRIGGER "trg_batch_non_negative_insert"
BEFORE INSERT ON "InventoryBatch"
FOR EACH ROW
WHEN NEW."initialQtyMilli" < 0
  OR NEW."unitCostPaisa" < 0
  OR NEW."unitPricePaisa" < 0
  OR (
    NEW."remainingQtyMilli" < 0
    AND COALESCE((SELECT "allowNegativeStock" FROM "BusinessSetting" WHERE "id" = 'default'), 0) = 0
  )
BEGIN
  SELECT RAISE(ABORT, 'InventoryBatch quantities and prices cannot be negative');
END;

DROP TRIGGER IF EXISTS "trg_batch_non_negative_update";
CREATE TRIGGER "trg_batch_non_negative_update"
BEFORE UPDATE ON "InventoryBatch"
FOR EACH ROW
WHEN NEW."initialQtyMilli" < 0
  OR NEW."unitCostPaisa" < 0
  OR NEW."unitPricePaisa" < 0
  OR (
    NEW."remainingQtyMilli" < 0
    AND COALESCE((SELECT "allowNegativeStock" FROM "BusinessSetting" WHERE "id" = 'default'), 0) = 0
  )
BEGIN
  SELECT RAISE(ABORT, 'InventoryBatch quantities and prices cannot be negative');
END;
