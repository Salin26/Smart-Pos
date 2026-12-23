import type {
  ActivityLogRow,
  AdminOverviewResponse,
  AppRole,
  AuthUser,
  BackupHistoryRow,
  BakiOverviewResponse,
  BusinessSetting,
  CashSummaryResponse,
  Category,
  CreditOverrideContext,
  CreditOverrideRequest,
  CreditOverridesListResponse,
  CustomerAccount,
  CustomerLedgerResponse,
  CustomerListResponse,
  DashboardResponse,
  DemoStatusResponse,
  DueCollectionReceipt,
  Expense,
  InventoryBatch,
  OverrideCredentials,
  OwnerOverviewResponse,
  PayMethod,
  PermissionInfo,
  Product,
  Purchase,
  PurchaseReturn,
  ReportsResponse,
  ReturnRecord,
  RoleInfo,
  Sale,
  StockMovement,
  StoreAlert,
  Supplier,
  UserAccount,
  UserSessionInfo,
} from './types'

let cachedCsrfToken = ''

export function setCsrfToken(token: string) {
  if (token) cachedCsrfToken = token
}

function getCsrfToken(): string {
  if (typeof document !== 'undefined') {
    const match = document.cookie
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('smartpos_csrf='))
    if (match) {
      try {
        return decodeURIComponent(match.slice('smartpos_csrf='.length))
      } catch {
        return match.slice('smartpos_csrf='.length)
      }
    }
  }
  return cachedCsrfToken
}

export class ApiError extends Error {
  status: number
  needsOverride?: boolean
  creditOverrideContext?: CreditOverrideContext
  constructor(message: string, status: number, needsOverride?: boolean, creditOverrideContext?: CreditOverrideContext) {
    super(message)
    this.status = status
    this.needsOverride = needsOverride
    this.creditOverrideContext = creditOverrideContext
  }
}

async function req<T>(url: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  }
  if (!(init.body instanceof ArrayBuffer) && !(init.body instanceof Uint8Array) && !(init.body instanceof Blob)) {
    if (init.body !== undefined && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json'
    }
  }
  if (method !== 'GET' && method !== 'HEAD') {
    const csrf = getCsrfToken()
    if (csrf) headers['X-CSRF-Token'] = csrf
  }

  const res = await fetch(url, {
    ...init,
    credentials: 'include',
    headers,
  })

  const ct = res.headers.get('content-type') ?? ''
  const data = ct.includes('application/json') ? await res.json() : await res.text()
  if (!res.ok) {
    const msg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: string }).error)
        : `Request failed (${res.status})`
    const needsOverride =
      typeof data === 'object' && data && 'needsOverride' in data
        ? Boolean((data as { needsOverride?: boolean }).needsOverride)
        : false
    const creditOverrideContext =
      typeof data === 'object' && data && 'creditOverrideContext' in data
        ? ((data as { creditOverrideContext?: CreditOverrideContext }).creditOverrideContext ?? undefined)
        : undefined
    throw new ApiError(msg, res.status, needsOverride, creditOverrideContext)
  }
  return data as T
}

async function downloadAuthenticatedBlob(url: string, fallbackName: string) {
  const res = await fetch(url, { credentials: 'include' })
  if (!res.ok) {
    let errMsg = `Download failed (${res.status})`
    try {
      const data = await res.json()
      if (data?.error) errMsg = String(data.error)
    } catch {
      // ignore
    }
    throw new Error(errMsg)
  }
  const cd = res.headers.get('content-disposition') ?? ''
  const match = /filename="?([^"]+)"?/i.exec(cd)
  const fileName = match?.[1] || fallbackName
  const blob = await res.blob()
  const objUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = objUrl
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(objUrl)
  return fileName
}

export const api = {
  // Auth
  me: async () => {
    const res = await req<{
      user: AuthUser | null
      needsSetup: boolean
      needsOwnerSetup: boolean
      settings: BusinessSetting
      csrfToken: string
    }>('/api/auth/me')
    setCsrfToken(res.csrfToken)
    return res
  },
  bootstrap: async (body: { fullName: string; username: string; email?: string; phone?: string; password: string }) => {
    const res = await req<{ user: AuthUser; csrfToken: string }>('/api/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    setCsrfToken(res.csrfToken)
    return res
  },
  bootstrapOwner: async (body: { fullName: string; username: string; email?: string; phone?: string; password: string }) => {
    const res = await req<{ user: AuthUser; csrfToken: string }>('/api/auth/bootstrap-owner', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    setCsrfToken(res.csrfToken)
    return res
  },
  ownerLogin: async (body: { username: string; password: string; rememberMe?: boolean }) => {
    const res = await req<{ user: AuthUser; csrfToken: string }>('/api/auth/owner/login', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    setCsrfToken(res.csrfToken)
    return res
  },
  adminLogin: async (body: { username: string; password: string; rememberMe?: boolean }) => {
    const res = await req<{ user: AuthUser; csrfToken: string }>('/api/auth/admin/login', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    setCsrfToken(res.csrfToken)
    return res
  },
  getSessions: () => req<{ sessions: UserSessionInfo[] }>('/api/auth/sessions').then((r) => r.sessions),
  revokeOtherSessions: () => req<{ ok: boolean }>('/api/auth/sessions/revoke-others', { method: 'POST' }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    req<{ ok: boolean; message: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  forgotPassword: (identifier: string) =>
    req<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }),
  resetPassword: (body: { identifier: string; resetCode: string; newPassword: string }) =>
    req<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  logout: () => req<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  // File Upload & Product Image Resolution
  uploadImage: (dataUrl: string, filename?: string) =>
    req<{ url: string; sizeBytes: number; mimeType: string }>('/api/uploads/image', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, filename }),
    }),
  resolveProductImage: (body: { name?: string; brand?: string; sku?: string; remoteUrl?: string }) =>
    req<{ imageUrl: string; sourceUrl?: string }>('/api/products/resolve-image', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // Categories, Products & Inventory
  getCategories: () => req<{ categories: Category[] }>('/api/categories').then((r) => r.categories),
  createCategory: (name: string) =>
    req<{ category: Category }>('/api/categories', { method: 'POST', body: JSON.stringify({ name }) }).then((r) => r.category),
  deleteCategory: (id: string) => req<{ ok: boolean }>(`/api/categories/${id}`, { method: 'DELETE' }),

  getProducts: (includeInactive = false) =>
    req<{ products: Product[] }>(`/api/products?includeInactive=${includeInactive}`).then((r) => r.products),
  createProduct: (body: {
    name: string
    sku: string
    barcode?: string | null
    categoryId?: string | null
    brand?: string
    unit: string
    packageSize?: string
    defaultPurchasePrice: number
    defaultSellingPrice: number
    discountedPrice?: number | null
    reorderLevel: number
    description?: string
    supplierName?: string
    imageUrl?: string | null
    isActive: boolean
    initialStock?: number
    initialBatchNo?: string
    initialExpiryDate?: string | null
  }) => req<{ product: Product }>('/api/products', { method: 'POST', body: JSON.stringify(body) }).then((r) => r.product),
  updateProduct: (id: string, body: Record<string, unknown>) =>
    req<{ product: Product }>(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify(body) }).then((r) => r.product),
  deleteProduct: (id: string) => req<{ ok: boolean }>(`/api/products/${id}`, { method: 'DELETE' }),

  getBatches: () => req<{ batches: InventoryBatch[] }>('/api/inventory/batches').then((r) => r.batches),
  getMovements: (limit = 200) =>
    req<{ movements: StockMovement[] }>(`/api/inventory/movements?limit=${limit}`).then((r) => r.movements),
  adjustInventory: (body: {
    productId: string
    movementType: 'stock_in' | 'stock_out' | 'adjustment'
    batchId?: string
    quantity: number
    batchNo?: string
    unitCost?: number
    unitPrice?: number
    expiryDate?: string | null
    note?: string
  }) => req<unknown>('/api/inventory/adjust', { method: 'POST', body: JSON.stringify(body) }),

  // Suppliers & Purchases
  getSuppliers: () => req<{ suppliers: Supplier[] }>('/api/suppliers').then((r) => r.suppliers),
  createSupplier: (body: {
    name: string
    phone?: string
    email?: string
    address?: string
    notes?: string
  }) => req<{ supplier: Supplier }>('/api/suppliers', { method: 'POST', body: JSON.stringify(body) }),
  updateSupplier: (id: string, body: Record<string, unknown>) =>
    req<{ supplier: Supplier }>(`/api/suppliers/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),

  getPurchases: () => req<{ purchases: Purchase[] }>('/api/purchases').then((r) => r.purchases),
  createPurchase: (body: {
    supplierId: string
    orderStatus?: 'ordered' | 'received'
    paymentMethod: PayMethod
    note?: string
    purchasedAt?: string
    clientRequestId?: string
    items: {
      productId: string
      batchNo?: string
      quantity: number
      unitCost: number
      sellingPrice: number
      expiryDate?: string | null
    }[]
  }) => req<{ purchase: Purchase }>('/api/purchases', { method: 'POST', body: JSON.stringify(body) }),
  receivePurchase: (id: string, body: { paymentMethod: PayMethod; note?: string }) =>
    req<{ purchase: Purchase }>(`/api/purchases/${id}/receive`, { method: 'POST', body: JSON.stringify(body) }),
  cancelPurchase: (id: string) =>
    req<{ purchase: Purchase }>(`/api/purchases/${id}/cancel`, { method: 'POST' }),
  getPurchaseReturns: () => req<{ purchaseReturns: PurchaseReturn[] }>('/api/purchase-returns').then((r) => r.purchaseReturns),
  createPurchaseReturn: (body: {
    clientRequestId?: string
    purchaseId: string
    refundMethod: PayMethod
    reason: string
    lines: { purchaseItemId: string; qty: number }[]
  }) => req<{ purchaseReturn: PurchaseReturn }>('/api/purchase-returns', { method: 'POST', body: JSON.stringify(body) }),

  // Customers & Baki Khata
  getCustomers: (params?: { includeInactive?: boolean; q?: string; filter?: 'all' | 'due' | 'overdue' | 'clear' }) => {
    const qs = new URLSearchParams()
    if (params?.includeInactive) qs.set('includeInactive', 'true')
    if (params?.q) qs.set('q', params.q)
    if (params?.filter && params.filter !== 'all') qs.set('filter', params.filter)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return req<CustomerListResponse>(`/api/customers${suffix}`)
  },
  getBakiOverview: (params?: { from?: string; to?: string; customerId?: string }) => {
    const qs = new URLSearchParams()
    if (params?.from) qs.set('from', params.from)
    if (params?.to) qs.set('to', params.to)
    if (params?.customerId) qs.set('customerId', params.customerId)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return req<BakiOverviewResponse>(`/api/baki/overview${suffix}`)
  },
  getCustomerLedger: (id: string) => req<CustomerLedgerResponse>(`/api/customers/${id}/ledger`),
  createCustomer: (body: {
    name: string
    phone?: string
    address?: string
    creditLimit?: number
    creditDays?: number | null
    openingBalance?: number
    openingDueDate?: string
    openingNote?: string
  }) => req<{ customer: CustomerAccount }>('/api/customers', { method: 'POST', body: JSON.stringify(body) }),
  updateCustomer: (
    id: string,
    body: { name?: string; phone?: string; address?: string; creditLimit?: number; creditDays?: number | null; isActive?: boolean },
  ) => req<{ customer: CustomerAccount }>(`/api/customers/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  addCustomerOpening: (id: string, body: { amount: number; dueDate?: string; note?: string }) =>
    req<{ opening: unknown; balanceAfterPaisa: number }>(`/api/customers/${id}/opening`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  collectCustomerDue: (
    id: string,
    body: { clientRequestId?: string; amount: number; method: PayMethod; note?: string; targetSaleId?: string },
  ) => req<DueCollectionReceipt>(`/api/customers/${id}/collect`, { method: 'POST', body: JSON.stringify(body) }),
  getDueCollectionReceipt: (paymentId: string) =>
    req<DueCollectionReceipt>(`/api/baki/collections/${encodeURIComponent(paymentId)}/receipt`),

  // Credit Override Requests
  getCreditOverrides: (params?: { status?: string; q?: string }) => {
    const qs = new URLSearchParams()
    if (params?.status && params.status !== 'all') qs.set('status', params.status)
    if (params?.q) qs.set('q', params.q)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return req<CreditOverridesListResponse>(`/api/credit-overrides${suffix}`)
  },
  createCreditOverride: (body: {
    customerId: string
    saleAmount: number
    paidAmount: number
    requestedDue: number
    reason?: string
  }) => req<{ request: CreditOverrideRequest }>('/api/credit-overrides', { method: 'POST', body: JSON.stringify(body) }),
  approveCreditOverride: (id: string, body?: { reviewNote?: string; validHours?: number }) =>
    req<{ request: CreditOverrideRequest }>(`/api/credit-overrides/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
  rejectCreditOverride: (id: string, body?: { reviewNote?: string }) =>
    req<{ request: CreditOverrideRequest }>(`/api/credit-overrides/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),

  // Sales & Returns (Regular Paid POS + Baki Khata Credit)
  getSales: (
    params?:
      | number
      | { limit?: number; from?: string; to?: string; status?: string; method?: string; q?: string; dueOnly?: boolean; saleType?: 'pos' | 'baki' },
  ) => {
    const opts = typeof params === 'number' ? { limit: params } : params ?? {}
    const qs = new URLSearchParams()
    if (opts.limit) qs.set('limit', String(opts.limit))
    if (opts.from) qs.set('from', opts.from)
    if (opts.to) qs.set('to', opts.to)
    if (opts.status) qs.set('status', opts.status)
    if (opts.method) qs.set('method', opts.method)
    if (opts.q) qs.set('q', opts.q)
    if (opts.dueOnly) qs.set('dueOnly', 'true')
    if (opts.saleType) qs.set('saleType', opts.saleType)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return req<{ sales: Sale[] }>(`/api/sales${suffix}`).then((r) => r.sales)
  },
  getSale: (id: string) => req<{ sale: Sale }>(`/api/sales/${id}`).then((r) => r.sale),
  createSale: (body: {
    clientRequestId?: string
    replaceSaleId?: string
    saleType?: 'pos' | 'baki'
    customerId?: string | null
    dueDate?: string | null
    customerName?: string
    customerPhone?: string
    discountType: 'percent' | 'fixed'
    discountValue: number
    cash: number
    bkash: number
    card: number
    nagad: number
    bank: number
    cashTendered?: number
    note?: string
    overrideCredentials?: OverrideCredentials
    lines: { productId: string; qty: number; unitPrice?: number }[]
  }) => req<{ sale: Sale }>('/api/sales', { method: 'POST', body: JSON.stringify(body) }).then((r) => r.sale),
  cancelSale: (id: string, body: { reason: string; overrideCredentials?: OverrideCredentials }) =>
    req<{ sale: Sale }>(`/api/sales/${id}/cancel`, { method: 'POST', body: JSON.stringify(body) }),
  deleteSale: (id: string) => req<{ ok: boolean; invoiceNumber: string }>(`/api/sales/${id}`, { method: 'DELETE' }),

  getReturns: () => req<{ returns: ReturnRecord[] }>('/api/returns').then((r) => r.returns),
  createReturn: (body: {
    clientRequestId?: string
    saleId: string
    refundMethod: PayMethod
    reason: string
    overrideCredentials?: OverrideCredentials
    lines: { saleItemId: string; qty: number }[]
  }) => req<{ returnRecord: ReturnRecord }>('/api/returns', { method: 'POST', body: JSON.stringify(body) }),

  // Expenses, Cash, Reports, Alerts, Activity
  getExpenses: (from?: string, to?: string) => {
    const qs = from && to ? `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}` : ''
    return req<{ expenses: Expense[] }>(`/api/expenses${qs}`).then((r) => r.expenses)
  },
  createExpense: (body: { category: string; description: string; amount: number; method: PayMethod; expenseDate?: string }) =>
    req<{ expense: Expense }>('/api/expenses', { method: 'POST', body: JSON.stringify(body) }),
  deleteExpense: (id: string, overrideCredentials?: OverrideCredentials) =>
    req<{ ok: boolean }>(`/api/expenses/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ overrideCredentials }),
    }),

  getCashSummary: (date: string) => req<CashSummaryResponse>(`/api/cash-summary?date=${encodeURIComponent(date)}`),
  getDashboard: () => req<DashboardResponse>('/api/dashboard'),
  getOwnerOverview: (period: 'daily' | 'weekly' | 'monthly' = 'daily') =>
    req<OwnerOverviewResponse>(`/api/owner/overview?period=${period}`),
  getAdminOverview: () => req<AdminOverviewResponse>('/api/admin/overview'),
  getReports: (from: string, to: string) =>
    req<ReportsResponse>(`/api/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  getAlerts: () => req<{ alerts: StoreAlert[] }>('/api/alerts').then((r) => r.alerts),
  getActivityLogs: (
    params?: number | { limit?: number; userId?: string; action?: string; entityType?: string; from?: string; to?: string; q?: string },
  ) => {
    const opts = typeof params === 'number' ? { limit: params } : params ?? {}
    const qs = new URLSearchParams()
    if (opts.limit) qs.set('limit', String(opts.limit))
    if (opts.userId) qs.set('userId', opts.userId)
    if (opts.action) qs.set('action', opts.action)
    if (opts.entityType) qs.set('entityType', opts.entityType)
    if (opts.from) qs.set('from', opts.from)
    if (opts.to) qs.set('to', opts.to)
    if (opts.q) qs.set('q', opts.q)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return req<{ logs: ActivityLogRow[] }>(`/api/activity-logs${suffix}`).then((r) => r.logs)
  },

  // Starter Catalog Management
  getDemoStatus: () => req<DemoStatusResponse>('/api/demo/status'),
  seedDemoData: () => req<{ alreadySeeded: boolean; message: string; status: DemoStatusResponse }>('/api/demo/seed', { method: 'POST' }),
  clearDemoData: () => req<{ ok: boolean; message: string; status: DemoStatusResponse }>('/api/demo/clear', { method: 'POST' }),

  // Admin: Users, Roles, Permissions, Settings, Backup, Restore, Migration
  getPermissions: () => req<{ permissions: PermissionInfo[] }>('/api/permissions').then((r) => r.permissions),
  getRoles: () => req<{ roles: RoleInfo[] }>('/api/roles').then((r) => r.roles),
  updateRolePermissions: (id: string, permissions: string[]) =>
    req<{ role: { id: string; name: AppRole; permissions: string[] } }>(`/api/roles/${id}/permissions`, {
      method: 'PATCH',
      body: JSON.stringify({ permissions }),
    }),

  getUsers: (roleFilter?: AppRole) =>
    req<{ users: UserAccount[] }>(roleFilter ? `/api/users?role=${encodeURIComponent(roleFilter)}` : '/api/users').then(
      (r) => r.users,
    ),
  getUserActivity: (id: string) => req<{ logs: ActivityLogRow[] }>(`/api/users/${id}/activity`).then((r) => r.logs),
  createUser: (body: {
    fullName: string
    username: string
    email?: string
    phone?: string
    password: string
    role: AppRole
    isActive: boolean
    mustChangePassword?: boolean
  }) => req<{ user: UserAccount }>('/api/users', { method: 'POST', body: JSON.stringify(body) }),
  updateUser: (
    id: string,
    body: {
      fullName?: string
      email?: string | null
      phone?: string
      role?: AppRole
      password?: string
      isActive?: boolean
      mustChangePassword?: boolean
    },
  ) => req<{ user: UserAccount }>(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteUser: (id: string) => req<{ ok: boolean }>(`/api/users/${id}`, { method: 'DELETE' }),
  issueUserResetToken: (id: string) =>
    req<{ username: string; resetCode: string; expiresAt: string }>(`/api/users/${id}/reset-token`, { method: 'POST' }),
  revokeUserSessions: (id: string) => req<{ ok: boolean }>(`/api/users/${id}/revoke-sessions`, { method: 'POST' }),

  updateOwnerProfile: (body: { fullName: string; username: string; email?: string | null; phone?: string }) =>
    req<{ user: AuthUser }>('/api/owner/profile', { method: 'PATCH', body: JSON.stringify(body) }),
  getSettings: () => req<{ settings: BusinessSetting }>('/api/settings').then((r) => r.settings),
  updateSettings: (body: Record<string, unknown>) =>
    req<{ settings: BusinessSetting }>('/api/settings', { method: 'PATCH', body: JSON.stringify(body) }).then((r) => r.settings),

  getBackupHistory: () => req<{ history: BackupHistoryRow[] }>('/api/backup/history').then((r) => r.history),
  downloadBackupDb: () => downloadAuthenticatedBlob('/api/backup/download-db', `smart-pos-${new Date().toISOString().slice(0, 10)}.db`),
  downloadBackupJson: () => downloadAuthenticatedBlob('/api/backup/download-json', `smart-pos-export-${new Date().toISOString().slice(0, 10)}.json`),
  restoreDatabaseBinary: async (file: File) => {
    const buf = await file.arrayBuffer()
    return req<{ ok: boolean; safetyBackupFile: string; message: string }>('/api/backup/restore-db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: buf,
    })
  },
  previewMigration: (payload: unknown) =>
    req<{
      counts: Record<string, { total: number; new?: number }>
      warnings: string[]
    }>('/api/migration/preview', { method: 'POST', body: JSON.stringify(payload) }),
  executeMigration: (payload: unknown) =>
    req<{
      ok: boolean
      safetyBackupFile: string
      summary: Record<string, number>
    }>('/api/migration/execute', { method: 'POST', body: JSON.stringify(payload) }),
}
