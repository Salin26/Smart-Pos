export type AppRole = 'owner' | 'admin' | 'manager' | 'cashier'
export type PayMethod = 'cash' | 'card' | 'bkash' | 'nagad' | 'bank'

export const ALL_PAY_METHODS: PayMethod[] = ['cash', 'card', 'bkash', 'nagad', 'bank']

export const PAY_METHOD_LABELS: Record<PayMethod, string> = {
  cash: 'Cash',
  card: 'Card',
  bkash: 'bKash',
  nagad: 'Nagad',
  bank: 'Bank Payment',
}

export interface AuthUser {
  id: string
  fullName: string
  username: string
  email: string | null
  phone: string
  role: AppRole
  permissions: string[]
  isActive: boolean
  mustChangePassword: boolean
}

export interface BusinessSetting {
  id: string
  shopName: string
  address: string
  phone: string
  email: string
  logoUrl: string | null
  invoiceFooter: string
  returnPolicy: string
  termsAndConditions: string
  currencySymbol: string
  taxRateBps: number
  defaultCreditDays: number
  expiryWarnDays: number
  cashierMaxDiscountBps: number
  unitsJson: string
  enabledPaymentMethodsJson: string
  invoicePrefix: string
  defaultInvoiceFormat: 'a4' | 'thermal'
  dateFormat: string
  allowNegativeStock: boolean
  sessionTtlMinutes: number
  updatedAt: string
}

export interface Category {
  id: string
  name: string
  isDemo?: boolean
  createdAt: string
}

export interface Product {
  id: string
  name: string
  sku: string
  barcode: string | null
  categoryId: string | null
  categoryName: string | null
  brand: string
  unit: string
  packageSize?: string
  defaultPurchasePricePaisa: number | null
  defaultSellingPricePaisa: number
  discountedPricePaisa: number | null
  effectiveSellingPricePaisa?: number
  reorderLevelMilli: number
  description: string
  supplierName: string
  imageUrl: string | null
  isDemo?: boolean
  isActive: boolean
  totalStockMilli: number
  sellableStockMilli: number
  batchCount: number
  createdAt: string
  updatedAt: string
}

export interface InventoryBatch {
  id: string
  productId: string
  batchNo: string
  initialQtyMilli: number
  remainingQtyMilli: number
  unitCostPaisa: number
  unitPricePaisa: number
  expiryDate: string | null
  receivedAt: string
  product?: {
    id: string
    name: string
    sku: string
    unit: string
    imageUrl?: string | null
    category?: { id: string; name: string } | null
  }
}

export interface StockMovement {
  id: string
  productId: string
  batchId: string
  movementType: string
  deltaQtyMilli: number
  previousBatchQtyMilli: number
  newBatchQtyMilli: number
  referenceType: string
  referenceId: string
  note: string
  createdAt: string
  product: { id: string; name: string; sku: string; unit: string }
  batch: { id: string; batchNo: string }
  createdBy?: { id: string; fullName: string } | null
}

export interface Supplier {
  id: string
  name: string
  phone: string
  email: string
  address: string
  notes: string
  isDemo?: boolean
  isActive: boolean
  purchaseCount?: number
  purchaseTotalPaisa: number
  returnedTotalPaisa?: number
  createdAt: string
}

export interface PurchaseItem {
  id: string
  productId: string
  batchNo: string
  qtyMilli: number
  returnedQtyMilli?: number
  unitCostPaisa: number
  sellingPricePaisa: number
  expiryDate: string | null
  lineTotalPaisa: number
  product: { id: string; name: string; sku: string; unit: string }
  batch?: { id: string; batchNo: string; remainingQtyMilli: number } | null
}

export interface Purchase {
  id: string
  purchaseNo: string
  supplierId: string
  subtotalPaisa: number
  paidPaisa: number
  duePaisa: number
  returnedPaisa?: number
  status: string
  orderStatus: 'ordered' | 'received' | 'cancelled'
  note: string
  isDemo?: boolean
  purchasedAt: string
  supplier: { id: string; name: string; phone: string }
  createdBy: { id: string; fullName: string }
  items: PurchaseItem[]
  purchaseReturns?: { id: string; returnNo: string; totalAmountPaisa: number; createdAt: string }[]
}

export interface PurchaseReturnItem {
  id: string
  purchaseItemId: string
  productId: string
  qtyMilli: number
  lineTotalPaisa: number
  product?: { id: string; name: string; sku: string; unit: string }
}

export interface PurchaseReturn {
  id: string
  returnNo: string
  purchaseId: string
  supplierId: string
  totalAmountPaisa: number
  creditAppliedPaisa: number
  refundedPaisa: number
  refundMethod: PayMethod
  reason: string
  isDemo?: boolean
  createdAt: string
  purchase?: { id: string; purchaseNo: string }
  supplier?: { id: string; name: string; phone: string }
  processedBy?: { id: string; fullName: string }
  items: PurchaseReturnItem[]
}

export interface SaleItem {
  id: string
  saleId: string
  productId: string
  productName: string
  unit: string
  qtyMilli: number
  returnedQtyMilli: number
  unitPricePaisa: number
  lineTotalPaisa: number
  cogsPaisa: number | null
  product?: { id: string; sku: string; barcode: string | null; brand: string; isDemo: boolean } | null
}

export interface ReturnItem {
  id: string
  saleItemId: string
  productId: string
  qtyMilli: number
  lineTotalPaisa: number
  cogsPaisa: number
  product?: { id: string; name: string; unit: string }
}

export interface ReturnRecord {
  id: string
  returnNo: string
  saleId: string
  totalAmountPaisa: number
  creditAppliedPaisa?: number
  refundedPaisa: number
  refundMethod: PayMethod
  reason: string
  createdAt: string
  sale?: {
    id: string
    invoiceNumber: string
    customerName?: string
    customerPhone?: string
    customer?: { id: string; name: string; phone: string } | null
  }
  processedBy?: { id: string; fullName: string }
  items: ReturnItem[]
}

export interface Sale {
  id: string
  invoiceNumber: string
  saleType?: 'pos' | 'baki'
  customerId?: string | null
  customerName: string
  customerPhone: string
  cashierId: string
  subtotalPaisa: number
  discountType: 'percent' | 'fixed'
  discountRaw: number
  discountPaisa: number
  taxRateBps: number
  taxPaisa: number
  totalPaisa: number
  paidCashPaisa: number
  paidBkashPaisa: number
  paidCardPaisa: number
  paidNagadPaisa: number
  paidBankPaisa: number
  cashTenderedPaisa: number
  changePaisa: number
  duePaisa: number
  returnedPaisa: number
  dueDate: string | null
  status: 'completed' | 'cancelled'
  cancelReason: string
  note: string
  isDemo?: boolean
  createdAt: string
  editedAt: string | null
  customer?: { id: string; name: string; phone: string; address?: string; creditLimitPaisa?: number } | null
  cashier?: { id: string; fullName: string; username?: string }
  authorizedBy?: { id: string; fullName: string } | null
  items: SaleItem[]
  returns?: ReturnRecord[]
}

export interface CustomerAccount {
  id: string
  name: string
  phone: string
  address: string
  creditLimitPaisa: number
  creditDays?: number | null
  effectiveCreditDays?: number
  isDemo?: boolean
  isActive: boolean
  createdAt: string
  updatedAt: string
  openingDuePaisa: number
  salesDuePaisa: number
  totalDuePaisa: number
  overdueDuePaisa: number
  isOverdue: boolean
  oldestDueDate: string | null
  openReceivableCount: number
  totalSalesCount: number
}

export interface CustomerListResponse {
  customers: CustomerAccount[]
  totals: {
    totalCustomers: number
    customersWithDue: number
    overdueCustomers: number
    totalReceivablePaisa: number
    totalOverduePaisa: number
  }
}

export interface CustomerOpening {
  id: string
  customerId: string
  originalAmountPaisa: number
  remainingAmountPaisa: number
  issuedDate: string
  dueDate: string
  note: string
  createdAt: string
}

export interface CustomerLedgerEntry {
  id: string
  customerId: string
  entryType: string
  referenceType: string
  referenceId: string
  debitPaisa: number
  creditPaisa: number
  balanceAfterPaisa: number
  note: string
  createdAt: string
  createdBy?: { fullName: string } | null
}

export interface CustomerPaymentRow {
  id: string
  receiptNo: string
  method: PayMethod
  amountPaisa: number
  note: string
  createdAt: string
  createdBy?: { fullName: string } | null
  allocations?: {
    id: string
    targetType: string
    amountPaisa: number
    sale?: { invoiceNumber: string } | null
    customerOpening?: { note: string; issuedDate: string } | null
  }[]
}

export interface CustomerLedgerResponse {
  customer: {
    id: string
    name: string
    phone: string
    address: string
    creditLimitPaisa: number
    creditDays?: number | null
    effectiveCreditDays?: number
    isDemo?: boolean
    isActive: boolean
    createdAt: string
    openingDuePaisa: number
    salesDuePaisa: number
    totalDuePaisa: number
    overdueDuePaisa: number
    isOverdue: boolean
  }
  openings: CustomerOpening[]
  dueSales: Sale[]
  sales: Sale[]
  payments: CustomerPaymentRow[]
  ledgerEntries: CustomerLedgerEntry[]
}

export interface DueCollectionReceipt {
  idempotent?: boolean
  receiptNo: string
  method: PayMethod
  previousDuePaisa: number
  collectedPaisa: number
  remainingDuePaisa: number
  note?: string
  createdByName?: string
  customer: { id: string; name: string; phone: string; address: string }
  allocations: { targetType: 'opening_balance' | 'sale'; label: string; amountPaisa: number }[]
  payment: Payment
}

export interface CustomerDueReportRow {
  customerId: string
  name: string
  phone: string
  creditLimitPaisa: number
  creditDays?: number | null
  openingDuePaisa: number
  salesDuePaisa: number
  totalDuePaisa: number
  overdueDuePaisa: number
  currentPaisa?: number
  days1to30Paisa?: number
  days31to60Paisa?: number
  days61to90Paisa?: number
  days90PlusPaisa?: number
  isOverdue: boolean
  oldestDueDate: string | null
}

export interface Payment {
  id: string
  receiptNo: string
  direction: 'inflow' | 'outflow'
  category: string
  method: PayMethod
  amountPaisa: number
  note: string
  createdAt: string
  createdBy?: { id: string; fullName: string }
}

export interface Expense {
  id: string
  category: string
  description: string
  amountPaisa: number
  method: PayMethod
  expenseDate: string
  createdBy: { id: string; fullName: string }
}

export interface CashSummaryResponse {
  date: string
  summaryByMethod: Record<
    PayMethod,
    { openingPaisa: number; inflowPaisa: number; outflowPaisa: number; closingPaisa: number }
  >
  entries: {
    id: string
    time: string
    direction: string
    category: string
    method: string
    amountPaisa: number
    party: string
    note: string
    userName: string
  }[]
}

export interface ReportsResponse {
  from: string
  to: string
  canSeeProfit: boolean
  summary: {
    saleCount: number
    returnCount: number
    grossSalesPaisa: number
    discountsPaisa: number
    taxPaisa?: number
    returnsPaisa: number
    netSalesPaisa: number
    cogsPaisa: number | null
    grossProfitPaisa: number | null
    expensesPaisa: number
    netProfitPaisa: number | null
    collectedByMethod: {
      cashPaisa: number
      cardPaisa: number
      bkashPaisa: number
      nagadPaisa: number
      bankPaisa: number
    }
    totalReceivablePaisa?: number
    overdueDuePaisa?: number
    dueCollectedPaisa?: number
    creditSalesTotalPaisa?: number
  }
  agingSummary?: {
    currentPaisa: number
    days1to30Paisa: number
    days31to60Paisa: number
    days61to90Paisa: number
    days90PlusPaisa: number
    totalDuePaisa: number
  }
  dailyTrend: { date: string; salesPaisa: number; expensesPaisa: number; profitPaisa: number | null }[]
  monthlySummary?: {
    month: string
    saleCount: number
    creditSaleCount: number
    salesPaisa: number
    creditSalesPaisa: number
    returnsPaisa: number
    dueCollectedPaisa: number
    netSalesPaisa: number
  }[]
  salesHistory?: {
    id: string
    invoiceNumber: string
    createdAt: string
    customerId: string | null
    customerName: string
    customerPhone: string
    saleType: 'pos' | 'baki'
    itemCount: number
    subtotalPaisa: number
    discountPaisa: number
    taxPaisa: number
    totalPaisa: number
    paidCashPaisa?: number
    paidPaisa: number
    duePaisa: number
    dueDate: string | null
    returnedPaisa: number
  }[]
  creditSales?: {
    id: string
    invoiceNumber: string
    createdAt: string
    customerId: string | null
    customerName: string
    customerPhone: string
    saleType: 'pos' | 'baki'
    itemCount: number
    subtotalPaisa: number
    discountPaisa: number
    taxPaisa: number
    totalPaisa: number
    paidCashPaisa?: number
    paidPaisa: number
    duePaisa: number
    dueDate: string | null
    returnedPaisa: number
  }[]
  dueCollections?: {
    id: string
    receiptNo: string
    createdAt: string
    customerId: string | null
    customerName: string
    customerPhone: string
    method: PayMethod
    amountPaisa: number
    note: string
  }[]
  lowStockItems?: {
    productId: string
    name: string
    sku: string
    unit: string
    imageUrl?: string | null
    categoryName: string
    stockMilli: number
    reorderLevelMilli?: number
    purchasePricePaisa?: number | null
    sellingPricePaisa?: number
    costValuePaisa: number | null
    retailValuePaisa: number
  }[]
  topProducts: {
    productId: string
    name: string
    sku: string
    categoryName: string
    qtyMilli: number
    salesPaisa: number
    profitPaisa: number | null
  }[]
  categorySales: { categoryName: string; salesPaisa: number }[]
  expenseBreakdown: { category: string; amountPaisa: number }[]
  inventoryValuation: {
    productId: string
    name: string
    sku: string
    unit: string
    imageUrl?: string | null
    categoryName: string
    stockMilli: number
    reorderLevelMilli?: number
    purchasePricePaisa?: number | null
    sellingPricePaisa?: number
    costValuePaisa: number | null
    retailValuePaisa: number
  }[]
  customerDues?: CustomerDueReportRow[]
}

export interface BakiOverviewResponse {
  kpis: {
    totalOutstandingDuePaisa: number
    totalCreditSalesPaisa: number
    totalDueCollectedPaisa: number
    todayDueCollectedPaisa: number
    customersWithDuesCount: number
    totalCustomersCount: number
  }
  recentCreditSales: {
    id: string
    invoiceNumber: string
    customerId: string | null
    customerName: string
    customerPhone: string
    totalPaisa: number
    paidCashPaisa?: number
    paidPaisa: number
    duePaisa: number
    dueDate: string | null
    createdAt: string
  }[]
  recentCollections: {
    id: string
    receiptNo: string
    customerId: string | null
    customerName: string
    customerPhone: string
    method: PayMethod
    amountPaisa: number
    note: string
    createdAt: string
  }[]
  customerDues: {
    customerId: string
    name: string
    phone: string
    openingDuePaisa: number
    salesDuePaisa: number
    totalDuePaisa: number
    overdueDuePaisa: number
  }[]
  reportCreditSales: {
    id: string
    invoiceNumber: string
    customerId: string | null
    customerName: string
    customerPhone: string
    totalPaisa: number
    paidCashPaisa?: number
    paidPaisa: number
    duePaisa: number
    dueDate: string | null
    createdAt: string
  }[]
  reportCollections: {
    id: string
    receiptNo: string
    customerId: string | null
    customerName: string
    customerPhone: string
    method: PayMethod
    amountPaisa: number
    note: string
    createdAt: string
  }[]
  reportLedger: {
    id: string
    customerId: string
    customerName: string
    customerPhone: string
    entryType: string
    referenceId: string
    debitPaisa: number
    creditPaisa: number
    balanceAfterPaisa: number
    note: string
    createdByName: string
    createdAt: string
  }[]
}

export interface DashboardResponse {
  canSeeProfit: boolean
  hasDemoData: boolean
  kpis: {
    todaySalesPaisa: number
    todayOrders: number
    totalSalesPaisa: number
    totalOrders: number
    totalProducts: number
    lowStockCount: number
    totalPurchasesPaisa: number
    estimatedProfitPaisa: number | null
    grossProfitPaisa: number | null
    totalReceivablePaisa?: number
    overdueDuePaisa?: number
    overdueCustomersCount?: number
    todayDueCollectedPaisa?: number
  }
  weeklySales: {
    date: string
    salesPaisa: number
    orders: number
    profitPaisa: number | null
  }[]
  recentTransactions: {
    id: string
    invoiceNumber: string
    customerName: string
    totalPaisa: number
    paidPaisa: number
    duePaisa?: number
    saleType?: 'pos' | 'baki'
    returnedPaisa: number
    itemCount: number
    isDemo: boolean
    createdAt: string
  }[]
  topSellingProducts: {
    productId: string
    name: string
    sku: string
    imageUrl: string | null
    qtyMilli: number
    salesPaisa: number
  }[]
  lowStockAlerts: {
    id: string
    name: string
    sku: string
    unit: string
    imageUrl: string | null
    categoryName: string
    stockMilli: number
    reorderLevelMilli: number
    isDemo: boolean
  }[]
  recentPurchases: {
    id: string
    purchaseNo: string
    supplierName: string
    subtotalPaisa: number
    orderStatus: string
    returnedPaisa: number
    itemCount: number
    isDemo: boolean
    purchasedAt: string
  }[]
}

export interface UserSessionInfo {
  id: string
  ipAddress: string
  userAgent: string
  expiresAt: string
  createdAt: string
  isCurrent: boolean
}

export interface OwnerOverviewResponse {
  portal: 'owner'
  kpis: {
    totalRevenuePaisa: number
    todayRevenuePaisa: number
    monthlyRevenuePaisa: number
    todayOrders: number
    monthlyOrders: number
    totalOrders: number
    totalProducts: number
    totalStockQtyMilli: number
    totalUsers: number
    activeUsers: number
    totalOwners: number
    totalManagers: number
    totalCashiers: number
    lowStockCount: number
    totalSuppliers: number
    totalCustomers: number
    totalReceivablePaisa: number
    overdueDuePaisa: number
    overdueCustomersCount: number
    todayDueCollectedPaisa: number
  }
  inventoryOverview: {
    totalProducts: number
    totalStockQtyMilli: number
    stockCostValuePaisa: number
    stockRetailValuePaisa: number
    lowStockCount: number
    outOfStockCount: number
    expiringSoonCount: number
  }
  lowStockAlerts: {
    id: string
    name: string
    sku: string
    unit: string
    imageUrl: string | null
    categoryName: string
    stockMilli: number
    reorderLevelMilli: number
  }[]
  profitLoss: {
    grossSubtotalPaisa: number
    discountsPaisa: number
    returnsPaisa: number
    netSalesPaisa: number
    cogsPaisa: number
    grossProfitPaisa: number
    expensesPaisa: number
    netProfitPaisa: number
    profitMarginPct: number
  }
  period: 'daily' | 'weekly' | 'monthly'
  salesAnalytics: {
    label: string
    salesPaisa: number
    orders: number
    profitPaisa: number | null
  }[]
  purchaseAnalytics: {
    totalPurchasesCount: number
    receivedCount: number
    orderedCount: number
    totalPurchasesPaisa: number
    purchaseReturnsPaisa: number
    recentPurchases: {
      id: string
      purchaseNo: string
      supplierName: string
      subtotalPaisa: number
      orderStatus: string
      itemCount: number
      purchasedAt: string
    }[]
  }
  businessPerformance: {
    avgOrderValuePaisa: number
    collectionRatePct: number
    paymentBreakdown: {
      cashPaisa: number
      cardPaisa: number
      bkashPaisa: number
      nagadPaisa: number
      bankPaisa: number
    }
    bestSellingProducts: {
      productId: string
      name: string
      sku: string
      imageUrl: string | null
      qtyMilli: number
      salesPaisa: number
    }[]
    recentTransactions: {
      id: string
      invoiceNumber: string
      customerName: string
      cashierName: string
      totalPaisa: number
      paidPaisa: number
      duePaisa?: number
      saleType?: 'pos' | 'baki'
      itemCount: number
      createdAt: string
    }[]
  }
  recentActivities: ActivityLogRow[]
  systemOverview: {
    dbSizeBytes: number
    uploadedImagesCount: number
    activeSessions: number
    enabledPaymentMethods: PayMethod[]
    allowNegativeStock: boolean
    defaultInvoiceFormat: 'a4' | 'thermal'
    lastBackupAt: string | null
    lastBackupFile: string | null
  }
}

export interface DemoStatusResponse {
  hasDemoData: boolean
  counts: {
    products: number
    customers: number
    suppliers: number
    purchases: number
    sales: number
  }
}

export interface StoreAlert {
  key: string
  kind: 'low' | 'expiring' | 'expired' | 'overdue'
  title: string
  detail: string
}

export interface ActivityLogRow {
  id: string
  userId: string | null
  userName: string
  action: string
  entityType: string
  entityId: string
  detail: string
  ipAddress?: string
  createdAt: string
}

export interface UserAccount {
  id: string
  fullName: string
  username: string
  email: string | null
  phone: string
  role: AppRole
  isActive: boolean
  mustChangePassword?: boolean
  isProtectedOwner?: boolean
  activeSessions: number
  lastLoginAt: string | null
  createdAt: string
}

export interface PermissionInfo {
  id: string
  code: string
  description: string
}

export interface RoleInfo {
  id: string
  name: AppRole
  description: string
  userCount: number
  permissions: string[]
}

export interface BackupHistoryRow {
  id: string
  fileName: string
  backupType: string
  sizeBytes: number
  status: string
  note: string
  createdById: string | null
  createdByName: string
  createdAt: string
}

export interface OverrideCredentials {
  username: string
  password: string
}

export interface CreditOverrideContext {
  customerId: string
  customerName: string
  saleAmountPaisa: number
  paidAmountPaisa: number
  requestedDuePaisa: number
  currentDuePaisa: number
  creditLimitPaisa: number
  projectedDuePaisa: number
  excessAmountPaisa: number
}

export interface CreditOverrideRequest {
  id: string
  requestNo: string
  customerId: string
  requestedById: string
  reviewedById: string | null
  saleId: string | null
  saleAmountPaisa: number
  paidAmountPaisa: number
  requestedDuePaisa: number
  currentDuePaisa: number
  creditLimitPaisa: number
  projectedDuePaisa: number
  excessAmountPaisa: number
  reason: string
  status: 'pending' | 'approved' | 'rejected' | 'used'
  reviewNote: string
  expiresAt: string | null
  reviewedAt: string | null
  createdAt: string
  updatedAt: string
  customer: {
    id: string
    name: string
    phone: string
    creditLimitPaisa: number
    creditDays?: number | null
  }
  requestedBy: {
    id: string
    fullName: string
    username: string
  }
  reviewedBy?: {
    id: string
    fullName: string
    username: string
  } | null
  sale?: {
    id: string
    invoiceNumber: string
  } | null
}

export interface CreditOverridesListResponse {
  requests: CreditOverrideRequest[]
  counts: {
    pending: number
    approved: number
    rejected: number
    used: number
    total: number
  }
}

export interface AdminOverviewResponse {
  kpis: {
    totalProducts: number
    totalCustomers: number
    todaySalesPaisa: number
    todayOrders: number
    totalOutstandingDuePaisa: number
    overdueDuePaisa: number
    overdueCustomersCount: number
    lowStockCount: number
    outOfStockCount: number
    pendingOverrideCount: number
    activeUsersCount: number
    totalSuppliers: number
  }
  lowStockProducts: {
    id: string
    name: string
    sku: string
    unit: string
    imageUrl: string | null
    categoryName: string
    stockMilli: number
    reorderLevelMilli: number
  }[]
  pendingOverrides: CreditOverrideRequest[]
  recentSales: {
    id: string
    invoiceNumber: string
    customerName: string
    cashierName: string
    totalPaisa: number
    paidPaisa: number
    duePaisa: number
    saleType: 'pos' | 'baki'
    status: 'completed' | 'cancelled'
    itemCount: number
    createdAt: string
  }[]
  recentActivities: ActivityLogRow[]
}

export const fromPaisa = (paisa: number | null | undefined): number => (paisa ?? 0) / 100
export const fromMilli = (milli: number | null | undefined): number => (milli ?? 0) / 1000

export function paisaMoney(paisa: number | null | undefined, symbol = '৳'): string {
  const n = (paisa ?? 0) / 100
  return (n < 0 ? '-' : '') + symbol + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function milliNum(milli: number | null | undefined): string {
  return ((milli ?? 0) / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 })
}

export function getUnitsList(settings?: BusinessSetting | null): string[] {
  try {
    const parsed = JSON.parse(settings?.unitsJson ?? '[]')
    if (Array.isArray(parsed) && parsed.length > 0) return parsed.map(String)
  } catch {
    // ignore
  }
  return ['kg', 'gram', 'litre', 'ml', 'packet', 'piece', 'dozen', 'bottle', 'box']
}

export function getEnabledPayMethods(settings?: BusinessSetting | null): PayMethod[] {
  try {
    const parsed = JSON.parse(settings?.enabledPaymentMethodsJson ?? '[]')
    if (Array.isArray(parsed) && parsed.length > 0) {
      const valid = parsed.filter((m): m is PayMethod => ALL_PAY_METHODS.includes(m as PayMethod))
      if (valid.length > 0) return valid
    }
  } catch {
    // ignore
  }
  return ['cash', 'card', 'bkash', 'nagad', 'bank']
}
