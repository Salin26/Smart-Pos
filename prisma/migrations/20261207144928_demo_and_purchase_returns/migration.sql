-- CreateTable
CREATE TABLE "PurchaseReturn" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "returnNo" TEXT NOT NULL,
    "clientRequestId" TEXT,
    "purchaseId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "totalAmountPaisa" INTEGER NOT NULL,
    "creditAppliedPaisa" INTEGER NOT NULL DEFAULT 0,
    "refundedPaisa" INTEGER NOT NULL DEFAULT 0,
    "refundMethod" TEXT NOT NULL DEFAULT 'cash',
    "reason" TEXT NOT NULL,
    "processedById" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PurchaseReturn_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PurchaseReturn_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PurchaseReturn_processedById_fkey" FOREIGN KEY ("processedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PurchaseReturnItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "purchaseReturnId" TEXT NOT NULL,
    "purchaseItemId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "qtyMilli" INTEGER NOT NULL,
    "lineTotalPaisa" INTEGER NOT NULL,
    CONSTRAINT "PurchaseReturnItem_purchaseReturnId_fkey" FOREIGN KEY ("purchaseReturnId") REFERENCES "PurchaseReturn" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PurchaseReturnItem_purchaseItemId_fkey" FOREIGN KEY ("purchaseItemId") REFERENCES "PurchaseItem" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PurchaseReturnItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_BusinessSetting" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "shopName" TEXT NOT NULL DEFAULT 'Smart Baki Khata Store',
    "address" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "logoUrl" TEXT,
    "invoiceFooter" TEXT NOT NULL DEFAULT 'Thank you for shopping with us!',
    "returnPolicy" TEXT NOT NULL DEFAULT 'Items can be returned or exchanged within 7 days with original invoice in intact condition.',
    "termsAndConditions" TEXT NOT NULL DEFAULT 'Goods once sold are subject to store return policy. Please retain this invoice for returns.',
    "currencySymbol" TEXT NOT NULL DEFAULT '৳',
    "taxRateBps" INTEGER NOT NULL DEFAULT 0,
    "defaultCreditDays" INTEGER NOT NULL DEFAULT 15,
    "expiryWarnDays" INTEGER NOT NULL DEFAULT 30,
    "cashierMaxDiscountBps" INTEGER NOT NULL DEFAULT 1000,
    "unitsJson" TEXT NOT NULL DEFAULT '["pcs","kg","ltr","pack","dozen"]',
    "sessionTtlMinutes" INTEGER NOT NULL DEFAULT 720,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_BusinessSetting" ("address", "cashierMaxDiscountBps", "currencySymbol", "defaultCreditDays", "expiryWarnDays", "id", "invoiceFooter", "logoUrl", "phone", "sessionTtlMinutes", "shopName", "unitsJson", "updatedAt") SELECT "address", "cashierMaxDiscountBps", "currencySymbol", "defaultCreditDays", "expiryWarnDays", "id", "invoiceFooter", "logoUrl", "phone", "sessionTtlMinutes", "shopName", "unitsJson", "updatedAt" FROM "BusinessSetting";
DROP TABLE "BusinessSetting";
ALTER TABLE "new_BusinessSetting" RENAME TO "BusinessSetting";
CREATE TABLE "new_Category" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_Category" ("createdAt", "id", "name") SELECT "createdAt", "id", "name" FROM "Category";
DROP TABLE "Category";
ALTER TABLE "new_Category" RENAME TO "Category";
CREATE UNIQUE INDEX "Category_name_key" ON "Category"("name");
CREATE TABLE "new_Customer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "creditLimitPaisa" INTEGER NOT NULL DEFAULT 0,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Customer" ("address", "createdAt", "creditLimitPaisa", "id", "isActive", "name", "phone", "updatedAt") SELECT "address", "createdAt", "creditLimitPaisa", "id", "isActive", "name", "phone", "updatedAt" FROM "Customer";
DROP TABLE "Customer";
ALTER TABLE "new_Customer" RENAME TO "Customer";
CREATE INDEX "Customer_name_idx" ON "Customer"("name");
CREATE INDEX "Customer_phone_idx" ON "Customer"("phone");
CREATE INDEX "Customer_isDemo_idx" ON "Customer"("isDemo");
CREATE TABLE "new_CustomerLedgerEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "customerId" TEXT NOT NULL,
    "entryType" TEXT NOT NULL,
    "referenceType" TEXT NOT NULL DEFAULT '',
    "referenceId" TEXT NOT NULL DEFAULT '',
    "debitPaisa" INTEGER NOT NULL DEFAULT 0,
    "creditPaisa" INTEGER NOT NULL DEFAULT 0,
    "balanceAfterPaisa" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomerLedgerEntry_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CustomerLedgerEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CustomerLedgerEntry" ("balanceAfterPaisa", "createdAt", "createdById", "creditPaisa", "customerId", "debitPaisa", "entryType", "id", "note", "referenceId", "referenceType") SELECT "balanceAfterPaisa", "createdAt", "createdById", "creditPaisa", "customerId", "debitPaisa", "entryType", "id", "note", "referenceId", "referenceType" FROM "CustomerLedgerEntry";
DROP TABLE "CustomerLedgerEntry";
ALTER TABLE "new_CustomerLedgerEntry" RENAME TO "CustomerLedgerEntry";
CREATE INDEX "CustomerLedgerEntry_customerId_createdAt_idx" ON "CustomerLedgerEntry"("customerId", "createdAt");
CREATE TABLE "new_CustomerOpening" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "customerId" TEXT NOT NULL,
    "originalAmountPaisa" INTEGER NOT NULL,
    "remainingAmountPaisa" INTEGER NOT NULL,
    "issuedDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueDate" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT 'Opening balance',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomerOpening_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CustomerOpening_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CustomerOpening" ("createdAt", "createdById", "customerId", "dueDate", "id", "issuedDate", "note", "originalAmountPaisa", "remainingAmountPaisa") SELECT "createdAt", "createdById", "customerId", "dueDate", "id", "issuedDate", "note", "originalAmountPaisa", "remainingAmountPaisa" FROM "CustomerOpening";
DROP TABLE "CustomerOpening";
ALTER TABLE "new_CustomerOpening" RENAME TO "CustomerOpening";
CREATE INDEX "CustomerOpening_customerId_remainingAmountPaisa_idx" ON "CustomerOpening"("customerId", "remainingAmountPaisa");
CREATE TABLE "new_Expense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountPaisa" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "expenseDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Expense_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Expense" ("amountPaisa", "category", "createdAt", "createdById", "description", "expenseDate", "id", "method") SELECT "amountPaisa", "category", "createdAt", "createdById", "description", "expenseDate", "id", "method" FROM "Expense";
DROP TABLE "Expense";
ALTER TABLE "new_Expense" RENAME TO "Expense";
CREATE INDEX "Expense_expenseDate_idx" ON "Expense"("expenseDate");
CREATE INDEX "Expense_category_idx" ON "Expense"("category");
CREATE INDEX "Expense_isDemo_idx" ON "Expense"("isDemo");
CREATE TABLE "new_InventoryBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "productId" TEXT NOT NULL,
    "purchaseItemId" TEXT,
    "batchNo" TEXT NOT NULL,
    "initialQtyMilli" INTEGER NOT NULL,
    "remainingQtyMilli" INTEGER NOT NULL,
    "unitCostPaisa" INTEGER NOT NULL,
    "unitPricePaisa" INTEGER NOT NULL,
    "expiryDate" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InventoryBatch_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InventoryBatch_purchaseItemId_fkey" FOREIGN KEY ("purchaseItemId") REFERENCES "PurchaseItem" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_InventoryBatch" ("batchNo", "createdAt", "expiryDate", "id", "initialQtyMilli", "productId", "purchaseItemId", "receivedAt", "remainingQtyMilli", "unitCostPaisa", "unitPricePaisa") SELECT "batchNo", "createdAt", "expiryDate", "id", "initialQtyMilli", "productId", "purchaseItemId", "receivedAt", "remainingQtyMilli", "unitCostPaisa", "unitPricePaisa" FROM "InventoryBatch";
DROP TABLE "InventoryBatch";
ALTER TABLE "new_InventoryBatch" RENAME TO "InventoryBatch";
CREATE UNIQUE INDEX "InventoryBatch_purchaseItemId_key" ON "InventoryBatch"("purchaseItemId");
CREATE INDEX "InventoryBatch_productId_receivedAt_idx" ON "InventoryBatch"("productId", "receivedAt");
CREATE INDEX "InventoryBatch_expiryDate_idx" ON "InventoryBatch"("expiryDate");
CREATE INDEX "InventoryBatch_isDemo_idx" ON "InventoryBatch"("isDemo");
CREATE TABLE "new_Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "receiptNo" TEXT NOT NULL,
    "clientRequestId" TEXT,
    "direction" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "amountPaisa" INTEGER NOT NULL,
    "customerId" TEXT,
    "supplierId" TEXT,
    "saleId" TEXT,
    "purchaseId" TEXT,
    "returnId" TEXT,
    "purchaseReturnId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "ReturnRecord" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_purchaseReturnId_fkey" FOREIGN KEY ("purchaseReturnId") REFERENCES "PurchaseReturn" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Payment" ("amountPaisa", "category", "clientRequestId", "createdAt", "createdById", "customerId", "direction", "id", "method", "note", "purchaseId", "receiptNo", "returnId", "saleId", "supplierId") SELECT "amountPaisa", "category", "clientRequestId", "createdAt", "createdById", "customerId", "direction", "id", "method", "note", "purchaseId", "receiptNo", "returnId", "saleId", "supplierId" FROM "Payment";
DROP TABLE "Payment";
ALTER TABLE "new_Payment" RENAME TO "Payment";
CREATE UNIQUE INDEX "Payment_receiptNo_key" ON "Payment"("receiptNo");
CREATE UNIQUE INDEX "Payment_clientRequestId_key" ON "Payment"("clientRequestId");
CREATE INDEX "Payment_createdAt_direction_method_idx" ON "Payment"("createdAt", "direction", "method");
CREATE INDEX "Payment_customerId_createdAt_idx" ON "Payment"("customerId", "createdAt");
CREATE INDEX "Payment_supplierId_createdAt_idx" ON "Payment"("supplierId", "createdAt");
CREATE INDEX "Payment_saleId_idx" ON "Payment"("saleId");
CREATE INDEX "Payment_purchaseId_idx" ON "Payment"("purchaseId");
CREATE INDEX "Payment_isDemo_idx" ON "Payment"("isDemo");
CREATE TABLE "new_Product" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "barcode" TEXT,
    "categoryId" TEXT,
    "brand" TEXT NOT NULL DEFAULT '',
    "unit" TEXT NOT NULL DEFAULT 'pcs',
    "defaultPurchasePricePaisa" INTEGER NOT NULL DEFAULT 0,
    "defaultSellingPricePaisa" INTEGER NOT NULL DEFAULT 0,
    "discountedPricePaisa" INTEGER,
    "reorderLevelMilli" INTEGER NOT NULL DEFAULT 5000,
    "description" TEXT NOT NULL DEFAULT '',
    "supplierName" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Product" ("barcode", "categoryId", "createdAt", "defaultPurchasePricePaisa", "defaultSellingPricePaisa", "id", "imageUrl", "isActive", "name", "reorderLevelMilli", "sku", "unit", "updatedAt") SELECT "barcode", "categoryId", "createdAt", "defaultPurchasePricePaisa", "defaultSellingPricePaisa", "id", "imageUrl", "isActive", "name", "reorderLevelMilli", "sku", "unit", "updatedAt" FROM "Product";
DROP TABLE "Product";
ALTER TABLE "new_Product" RENAME TO "Product";
CREATE UNIQUE INDEX "Product_sku_key" ON "Product"("sku");
CREATE INDEX "Product_name_idx" ON "Product"("name");
CREATE INDEX "Product_categoryId_idx" ON "Product"("categoryId");
CREATE INDEX "Product_isActive_idx" ON "Product"("isActive");
CREATE INDEX "Product_isDemo_idx" ON "Product"("isDemo");
CREATE TABLE "new_Purchase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "purchaseNo" TEXT NOT NULL,
    "clientRequestId" TEXT,
    "supplierId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "subtotalPaisa" INTEGER NOT NULL,
    "paidPaisa" INTEGER NOT NULL DEFAULT 0,
    "duePaisa" INTEGER NOT NULL DEFAULT 0,
    "returnedPaisa" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'completed',
    "note" TEXT NOT NULL DEFAULT '',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "purchasedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Purchase_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Purchase_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Purchase" ("clientRequestId", "createdAt", "createdById", "duePaisa", "id", "note", "paidPaisa", "purchaseNo", "purchasedAt", "status", "subtotalPaisa", "supplierId") SELECT "clientRequestId", "createdAt", "createdById", "duePaisa", "id", "note", "paidPaisa", "purchaseNo", "purchasedAt", "status", "subtotalPaisa", "supplierId" FROM "Purchase";
DROP TABLE "Purchase";
ALTER TABLE "new_Purchase" RENAME TO "Purchase";
CREATE UNIQUE INDEX "Purchase_purchaseNo_key" ON "Purchase"("purchaseNo");
CREATE UNIQUE INDEX "Purchase_clientRequestId_key" ON "Purchase"("clientRequestId");
CREATE INDEX "Purchase_supplierId_purchasedAt_idx" ON "Purchase"("supplierId", "purchasedAt");
CREATE INDEX "Purchase_purchasedAt_idx" ON "Purchase"("purchasedAt");
CREATE INDEX "Purchase_isDemo_idx" ON "Purchase"("isDemo");
CREATE TABLE "new_PurchaseItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "purchaseId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "batchNo" TEXT NOT NULL,
    "qtyMilli" INTEGER NOT NULL,
    "returnedQtyMilli" INTEGER NOT NULL DEFAULT 0,
    "unitCostPaisa" INTEGER NOT NULL,
    "sellingPricePaisa" INTEGER NOT NULL,
    "expiryDate" TEXT,
    "lineTotalPaisa" INTEGER NOT NULL,
    CONSTRAINT "PurchaseItem_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PurchaseItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_PurchaseItem" ("batchNo", "expiryDate", "id", "lineTotalPaisa", "productId", "purchaseId", "qtyMilli", "sellingPricePaisa", "unitCostPaisa") SELECT "batchNo", "expiryDate", "id", "lineTotalPaisa", "productId", "purchaseId", "qtyMilli", "sellingPricePaisa", "unitCostPaisa" FROM "PurchaseItem";
DROP TABLE "PurchaseItem";
ALTER TABLE "new_PurchaseItem" RENAME TO "PurchaseItem";
CREATE INDEX "PurchaseItem_purchaseId_idx" ON "PurchaseItem"("purchaseId");
CREATE INDEX "PurchaseItem_productId_idx" ON "PurchaseItem"("productId");
CREATE TABLE "new_ReturnRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "returnNo" TEXT NOT NULL,
    "clientRequestId" TEXT,
    "saleId" TEXT NOT NULL,
    "customerId" TEXT,
    "totalAmountPaisa" INTEGER NOT NULL,
    "creditAppliedPaisa" INTEGER NOT NULL DEFAULT 0,
    "refundedPaisa" INTEGER NOT NULL DEFAULT 0,
    "refundMethod" TEXT NOT NULL DEFAULT 'cash',
    "reason" TEXT NOT NULL,
    "processedById" TEXT NOT NULL,
    "authorizedById" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReturnRecord_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ReturnRecord_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ReturnRecord_processedById_fkey" FOREIGN KEY ("processedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ReturnRecord_authorizedById_fkey" FOREIGN KEY ("authorizedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_ReturnRecord" ("authorizedById", "clientRequestId", "createdAt", "creditAppliedPaisa", "customerId", "id", "processedById", "reason", "refundMethod", "refundedPaisa", "returnNo", "saleId", "totalAmountPaisa") SELECT "authorizedById", "clientRequestId", "createdAt", "creditAppliedPaisa", "customerId", "id", "processedById", "reason", "refundMethod", "refundedPaisa", "returnNo", "saleId", "totalAmountPaisa" FROM "ReturnRecord";
DROP TABLE "ReturnRecord";
ALTER TABLE "new_ReturnRecord" RENAME TO "ReturnRecord";
CREATE UNIQUE INDEX "ReturnRecord_returnNo_key" ON "ReturnRecord"("returnNo");
CREATE UNIQUE INDEX "ReturnRecord_clientRequestId_key" ON "ReturnRecord"("clientRequestId");
CREATE INDEX "ReturnRecord_saleId_idx" ON "ReturnRecord"("saleId");
CREATE INDEX "ReturnRecord_createdAt_idx" ON "ReturnRecord"("createdAt");
CREATE INDEX "ReturnRecord_isDemo_idx" ON "ReturnRecord"("isDemo");
CREATE TABLE "new_Sale" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceNumber" TEXT NOT NULL,
    "clientRequestId" TEXT,
    "customerId" TEXT,
    "cashierId" TEXT NOT NULL,
    "authorizedById" TEXT,
    "subtotalPaisa" INTEGER NOT NULL,
    "discountType" TEXT NOT NULL DEFAULT 'fixed',
    "discountRaw" INTEGER NOT NULL DEFAULT 0,
    "discountPaisa" INTEGER NOT NULL DEFAULT 0,
    "taxRateBps" INTEGER NOT NULL DEFAULT 0,
    "taxPaisa" INTEGER NOT NULL DEFAULT 0,
    "totalPaisa" INTEGER NOT NULL,
    "paidCashPaisa" INTEGER NOT NULL DEFAULT 0,
    "paidBkashPaisa" INTEGER NOT NULL DEFAULT 0,
    "paidCardPaisa" INTEGER NOT NULL DEFAULT 0,
    "cashTenderedPaisa" INTEGER NOT NULL DEFAULT 0,
    "changePaisa" INTEGER NOT NULL DEFAULT 0,
    "duePaisa" INTEGER NOT NULL DEFAULT 0,
    "returnedPaisa" INTEGER NOT NULL DEFAULT 0,
    "dueDate" TEXT,
    "status" TEXT NOT NULL DEFAULT 'completed',
    "cancelReason" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editedAt" DATETIME,
    CONSTRAINT "Sale_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Sale_cashierId_fkey" FOREIGN KEY ("cashierId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Sale_authorizedById_fkey" FOREIGN KEY ("authorizedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Sale" ("authorizedById", "cancelReason", "cashierId", "clientRequestId", "createdAt", "customerId", "discountPaisa", "discountRaw", "discountType", "dueDate", "duePaisa", "editedAt", "id", "invoiceNumber", "note", "paidBkashPaisa", "paidCardPaisa", "paidCashPaisa", "returnedPaisa", "status", "subtotalPaisa", "totalPaisa") SELECT "authorizedById", "cancelReason", "cashierId", "clientRequestId", "createdAt", "customerId", "discountPaisa", "discountRaw", "discountType", "dueDate", "duePaisa", "editedAt", "id", "invoiceNumber", "note", "paidBkashPaisa", "paidCardPaisa", "paidCashPaisa", "returnedPaisa", "status", "subtotalPaisa", "totalPaisa" FROM "Sale";
DROP TABLE "Sale";
ALTER TABLE "new_Sale" RENAME TO "Sale";
CREATE UNIQUE INDEX "Sale_invoiceNumber_key" ON "Sale"("invoiceNumber");
CREATE UNIQUE INDEX "Sale_clientRequestId_key" ON "Sale"("clientRequestId");
CREATE INDEX "Sale_customerId_createdAt_idx" ON "Sale"("customerId", "createdAt");
CREATE INDEX "Sale_cashierId_createdAt_idx" ON "Sale"("cashierId", "createdAt");
CREATE INDEX "Sale_createdAt_idx" ON "Sale"("createdAt");
CREATE INDEX "Sale_status_idx" ON "Sale"("status");
CREATE INDEX "Sale_isDemo_idx" ON "Sale"("isDemo");
CREATE TABLE "new_StockMovement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "productId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "movementType" TEXT NOT NULL,
    "deltaQtyMilli" INTEGER NOT NULL,
    "previousBatchQtyMilli" INTEGER NOT NULL,
    "newBatchQtyMilli" INTEGER NOT NULL,
    "referenceType" TEXT NOT NULL DEFAULT '',
    "referenceId" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StockMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "StockMovement_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "InventoryBatch" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "StockMovement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_StockMovement" ("batchId", "createdAt", "createdById", "deltaQtyMilli", "id", "movementType", "newBatchQtyMilli", "note", "previousBatchQtyMilli", "productId", "referenceId", "referenceType") SELECT "batchId", "createdAt", "createdById", "deltaQtyMilli", "id", "movementType", "newBatchQtyMilli", "note", "previousBatchQtyMilli", "productId", "referenceId", "referenceType" FROM "StockMovement";
DROP TABLE "StockMovement";
ALTER TABLE "new_StockMovement" RENAME TO "StockMovement";
CREATE INDEX "StockMovement_productId_createdAt_idx" ON "StockMovement"("productId", "createdAt");
CREATE INDEX "StockMovement_batchId_createdAt_idx" ON "StockMovement"("batchId", "createdAt");
CREATE INDEX "StockMovement_createdAt_idx" ON "StockMovement"("createdAt");
CREATE INDEX "StockMovement_isDemo_idx" ON "StockMovement"("isDemo");
CREATE TABLE "new_Supplier" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "openingPayablePaisa" INTEGER NOT NULL DEFAULT 0,
    "openingRemainingPaisa" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT NOT NULL DEFAULT '',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Supplier" ("address", "createdAt", "email", "id", "isActive", "name", "notes", "openingPayablePaisa", "openingRemainingPaisa", "phone", "updatedAt") SELECT "address", "createdAt", "email", "id", "isActive", "name", "notes", "openingPayablePaisa", "openingRemainingPaisa", "phone", "updatedAt" FROM "Supplier";
DROP TABLE "Supplier";
ALTER TABLE "new_Supplier" RENAME TO "Supplier";
CREATE INDEX "Supplier_name_idx" ON "Supplier"("name");
CREATE INDEX "Supplier_phone_idx" ON "Supplier"("phone");
CREATE INDEX "Supplier_isDemo_idx" ON "Supplier"("isDemo");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_returnNo_key" ON "PurchaseReturn"("returnNo");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_clientRequestId_key" ON "PurchaseReturn"("clientRequestId");

-- CreateIndex
CREATE INDEX "PurchaseReturn_purchaseId_idx" ON "PurchaseReturn"("purchaseId");

-- CreateIndex
CREATE INDEX "PurchaseReturn_supplierId_idx" ON "PurchaseReturn"("supplierId");

-- CreateIndex
CREATE INDEX "PurchaseReturn_createdAt_idx" ON "PurchaseReturn"("createdAt");

-- CreateIndex
CREATE INDEX "PurchaseReturn_isDemo_idx" ON "PurchaseReturn"("isDemo");

-- CreateIndex
CREATE INDEX "PurchaseReturnItem_purchaseReturnId_idx" ON "PurchaseReturnItem"("purchaseReturnId");

-- CreateIndex
CREATE INDEX "PurchaseReturnItem_purchaseItemId_idx" ON "PurchaseReturnItem"("purchaseItemId");

-- Partial unique indexes (recreated after table redefinition)
CREATE UNIQUE INDEX "Product_barcode_unique_idx" ON "Product"("barcode") WHERE "barcode" IS NOT NULL AND trim("barcode") <> '';
CREATE UNIQUE INDEX "Customer_phone_unique_idx" ON "Customer"("phone") WHERE trim("phone") <> '';

-- Integrity Triggers (recreated after table redefinition)
CREATE TRIGGER "trg_batch_non_negative_insert"
BEFORE INSERT ON "InventoryBatch"
FOR EACH ROW
WHEN NEW."remainingQtyMilli" < 0 OR NEW."initialQtyMilli" < 0 OR NEW."unitCostPaisa" < 0 OR NEW."unitPricePaisa" < 0
BEGIN
  SELECT RAISE(ABORT, 'InventoryBatch quantities and prices cannot be negative');
END;

CREATE TRIGGER "trg_batch_non_negative_update"
BEFORE UPDATE ON "InventoryBatch"
FOR EACH ROW
WHEN NEW."remainingQtyMilli" < 0 OR NEW."initialQtyMilli" < 0 OR NEW."unitCostPaisa" < 0 OR NEW."unitPricePaisa" < 0
BEGIN
  SELECT RAISE(ABORT, 'InventoryBatch quantities and prices cannot be negative');
END;

CREATE TRIGGER "trg_opening_bounds_insert"
BEFORE INSERT ON "CustomerOpening"
FOR EACH ROW
WHEN NEW."originalAmountPaisa" <= 0 OR NEW."remainingAmountPaisa" < 0 OR NEW."remainingAmountPaisa" > NEW."originalAmountPaisa"
BEGIN
  SELECT RAISE(ABORT, 'CustomerOpening amounts out of valid bounds');
END;

CREATE TRIGGER "trg_opening_bounds_update"
BEFORE UPDATE ON "CustomerOpening"
FOR EACH ROW
WHEN NEW."originalAmountPaisa" <= 0 OR NEW."remainingAmountPaisa" < 0 OR NEW."remainingAmountPaisa" > NEW."originalAmountPaisa"
BEGIN
  SELECT RAISE(ABORT, 'CustomerOpening amounts out of valid bounds');
END;

CREATE TRIGGER "trg_expense_positive_insert"
BEFORE INSERT ON "Expense"
FOR EACH ROW
WHEN NEW."amountPaisa" <= 0
BEGIN
  SELECT RAISE(ABORT, 'Expense amount must be positive');
END;

CREATE TRIGGER "trg_payment_validate_insert"
BEFORE INSERT ON "Payment"
FOR EACH ROW
WHEN NOT (
  NEW."amountPaisa" > 0
  AND NEW."method" IN ('cash', 'bkash', 'card')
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

