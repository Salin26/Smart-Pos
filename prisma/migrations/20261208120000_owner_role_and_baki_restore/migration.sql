-- Non-destructive additive migration for Owner/Admin role separation and Baki Khata saleType distinction

ALTER TABLE "Sale" ADD COLUMN "saleType" TEXT NOT NULL DEFAULT 'pos';

-- Preserve historical Baki Khata sales unambiguously even after due settlement
UPDATE "Sale"
SET "saleType" = 'baki'
WHERE "customerId" IS NOT NULL OR "duePaisa" > 0;
