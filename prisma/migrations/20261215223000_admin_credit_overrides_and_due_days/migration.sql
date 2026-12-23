-- AlterTable
ALTER TABLE "Customer" ADD COLUMN "creditDays" INTEGER;

-- CreateTable
CREATE TABLE "CreditOverrideRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "requestNo" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "saleId" TEXT,
    "saleAmountPaisa" INTEGER NOT NULL DEFAULT 0,
    "paidAmountPaisa" INTEGER NOT NULL DEFAULT 0,
    "requestedDuePaisa" INTEGER NOT NULL,
    "currentDuePaisa" INTEGER NOT NULL DEFAULT 0,
    "creditLimitPaisa" INTEGER NOT NULL DEFAULT 0,
    "projectedDuePaisa" INTEGER NOT NULL DEFAULT 0,
    "excessAmountPaisa" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewNote" TEXT NOT NULL DEFAULT '',
    "expiresAt" DATETIME,
    "reviewedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CreditOverrideRequest_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CreditOverrideRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CreditOverrideRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "CreditOverrideRequest_requestNo_key" ON "CreditOverrideRequest"("requestNo");

-- CreateIndex
CREATE INDEX "CreditOverrideRequest_customerId_status_idx" ON "CreditOverrideRequest"("customerId", "status");

-- CreateIndex
CREATE INDEX "CreditOverrideRequest_status_createdAt_idx" ON "CreditOverrideRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CreditOverrideRequest_requestedById_idx" ON "CreditOverrideRequest"("requestedById");
