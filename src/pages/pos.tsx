import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Banknote,
  BookOpen,
  CheckCircle2,
  CreditCard,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Smartphone,
  Split,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react'
import { ProductImage } from '@/components/ProductImage'
import { useApp } from '@/ctx'
import { ApiError, api } from '@/lib/api'
import {
  calcLineTotalPaisa,
  calcPercentDiscountPaisa,
  calcTaxPaisa,
  safeToMilli,
  safeToPaisa,
} from '@/lib/money'
import {
  fromPaisa,
  getEnabledPayMethods,
  milliNum,
  paisaMoney,
  PAY_METHOD_LABELS,
  type Category,
  type CustomerAccount,
  type OverrideCredentials,
  type PayMethod,
  type Product,
  type Sale,
} from '@/lib/types'
import { addDays, cx, dayKey } from '@/lib/util'
import { Badge, Button, Card, Empty, Field, Modal, PageHeader, inputCls } from '@/ui/kit'
import { InvoiceModal } from './invoice'

interface CartLine {
  product: Product
  qty: number
  unitPrice: number
}

type PaymentMode = 'cash' | 'bkash' | 'split' | 'baki'

const EMPTY_PAY_AMOUNTS: Record<PayMethod, string> = {
  cash: '',
  card: '',
  bkash: '',
  nagad: '',
  bank: '',
}

export default function POSPage({ onOpenSalesHistory }: { onOpenSalesHistory?: () => void } = {}) {
  const { user, settings, params, go, toast, requestOverride, refreshAlerts, hasPerm } = useApp()
  const sym = settings.currencySymbol || '৳'
  const enabledMethods = useMemo(() => getEnabledPayMethods(settings), [settings])
  const allowAdminNegativeStock =
    settings.allowNegativeStock && (user.role === 'owner' || user.role === 'admin')
  const canBaki = hasPerm('baki.collect')
  const canManageCustomers = hasPerm('customers.manage')

  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [customers, setCustomers] = useState<CustomerAccount[]>([])
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('all')
  const [cart, setCart] = useState<CartLine[]>([])
  const [mobilePane, setMobilePane] = useState<'catalog' | 'bill'>('catalog')

  const [editingSaleId, setEditingSaleId] = useState<string | null>(null)
  const [editingInvoice, setEditingInvoice] = useState<string | null>(null)

  const [paymentMode, setPaymentMode] = useState<PaymentMode>(() => {
    if (params.mode === 'baki' && canBaki) return 'baki'
    return enabledMethods.includes('cash') ? 'cash' : 'split'
  })

  const [customerSearch, setCustomerSearch] = useState('')
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(() => params.customerId ?? '')
  const [dueDate, setDueDate] = useState<string>(() => addDays(dayKey(), settings.defaultCreditDays ?? 15))
  const [walkinName, setWalkinName] = useState('')
  const [walkinPhone, setWalkinPhone] = useState('')

  const [discountType, setDiscountType] = useState<'fixed' | 'percent'>('fixed')
  const [discountValue, setDiscountValue] = useState('0')

  const [quickCustModal, setQuickCustModal] = useState(false)
  const [qcName, setQcName] = useState('')
  const [qcPhone, setQcPhone] = useState('')
  const [qcAddress, setQcAddress] = useState('')
  const [qcLimit, setQcLimit] = useState('0')
  const [qcBusy, setQcBusy] = useState(false)

  const [payAmounts, setPayAmounts] = useState<Record<PayMethod, string>>(EMPTY_PAY_AMOUNTS)
  const [cashTenderedInput, setCashTenderedInput] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [completedSale, setCompletedSale] = useState<Sale | null>(null)

  const clientReqRef = useRef<string>(crypto.randomUUID())

  const loadAll = useCallback(async () => {
    try {
      const [prods, cats, custRes] = await Promise.all([
        api.getProducts(Boolean(params.editSaleId) && user.role !== 'cashier'),
        api.getCategories(),
        canBaki || canManageCustomers || hasPerm('pos.sell') ? api.getCustomers() : Promise.resolve(null),
      ])
      setProducts(prods)
      setCategories(cats)
      if (custRes) setCustomers(custRes.customers)
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }, [canBaki, canManageCustomers, hasPerm, params.editSaleId, toast, user.role])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  useEffect(() => {
    if (params.mode === 'baki' && canBaki) setPaymentMode('baki')
    if (params.customerId) setSelectedCustomerId(params.customerId)
  }, [params.mode, params.customerId, canBaki])

  // Load sale for editing if editSaleId passed
  useEffect(() => {
    const editId = params.editSaleId
    if (!editId || products.length === 0) return
    api
      .getSale(editId)
      .then((sale) => {
        setEditingSaleId(sale.id)
        setEditingInvoice(sale.invoiceNumber)
        setSelectedCustomerId(sale.customerId ?? '')
        setDueDate(sale.dueDate || addDays(dayKey(), settings.defaultCreditDays ?? 15))
        setWalkinName(sale.customerId ? '' : sale.customerName || '')
        setWalkinPhone(sale.customerId ? '' : sale.customerPhone || '')
        setDiscountType(sale.discountType)
        setDiscountValue(
          sale.discountType === 'percent' ? String(sale.discountRaw / 100) : String(sale.discountPaisa / 100),
        )

        const usedMethods = [
          sale.paidCashPaisa > 0 ? 'cash' : null,
          sale.paidBkashPaisa > 0 ? 'bkash' : null,
          sale.paidCardPaisa > 0 ? 'card' : null,
          sale.paidNagadPaisa > 0 ? 'nagad' : null,
          sale.paidBankPaisa > 0 ? 'bank' : null,
        ].filter(Boolean)

        if (sale.saleType === 'baki' || sale.duePaisa > 0) {
          setPaymentMode('baki')
        } else if (usedMethods.length === 1 && usedMethods[0] === 'cash') {
          setPaymentMode('cash')
        } else if (usedMethods.length === 1 && usedMethods[0] === 'bkash') {
          setPaymentMode('bkash')
        } else {
          setPaymentMode('split')
        }

        setPayAmounts({
          cash: sale.paidCashPaisa > 0 ? String(sale.paidCashPaisa / 100) : '',
          card: sale.paidCardPaisa > 0 ? String(sale.paidCardPaisa / 100) : '',
          bkash: sale.paidBkashPaisa > 0 ? String(sale.paidBkashPaisa / 100) : '',
          nagad: sale.paidNagadPaisa > 0 ? String(sale.paidNagadPaisa / 100) : '',
          bank: sale.paidBankPaisa > 0 ? String(sale.paidBankPaisa / 100) : '',
        })
        setCashTenderedInput(sale.cashTenderedPaisa > 0 ? String(sale.cashTenderedPaisa / 100) : '')
        setNote(sale.note || '')

        const prodMap = new Map(products.map((p) => [p.id, p]))
        const lines: CartLine[] = []
        for (const it of sale.items) {
          const p = prodMap.get(it.productId)
          if (p) {
            lines.push({
              product: p,
              qty: it.qtyMilli / 1000,
              unitPrice: it.unitPricePaisa / 100,
            })
          }
        }
        setCart(lines)
      })
      .catch((err) => toast((err as Error).message, 'err'))
  }, [params.editSaleId, products, settings.defaultCreditDays, toast])

  const saleType: 'pos' | 'baki' = paymentMode === 'baki' ? 'baki' : 'pos'

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const p of products) {
      if (p.categoryId) map.set(p.categoryId, (map.get(p.categoryId) ?? 0) + 1)
    }
    return map
  }, [products])

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false
      if (!q) return true
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.brand ?? '').toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q) ||
        (p.packageSize ?? '').toLowerCase().includes(q)
      )
    })
  }, [products, search, catFilter])

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase()
    if (!q) return customers
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.phone ?? '').toLowerCase().includes(q),
    )
  }, [customers, customerSearch])

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId],
  )

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const line of cart) map.set(line.product.id, line.qty)
    return map
  }, [cart])

  const getMaxSellableQty = useCallback(
    (p: Product) => (p.sellableStockMilli > 0 ? p.sellableStockMilli / 1000 : 0),
    [],
  )

  const addToCart = (p: Product) => {
    const maxQty = getMaxSellableQty(p)
    const currentQty = cartQtyMap.get(p.id) ?? 0

    if (!editingSaleId && !allowAdminNegativeStock) {
      if (maxQty <= 0) {
        toast(`${p.name} is out of stock`, 'err')
        return
      }
      if (currentQty + 1 > maxQty + 1e-6) {
        toast(`Only ${milliNum(p.sellableStockMilli)} ${p.unit} of ${p.name} available in stock`, 'err')
        return
      }
    }

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === p.id)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = { ...next[idx], qty: Number((next[idx].qty + 1).toFixed(3)) }
        return next
      }
      const sellPaisa = p.effectiveSellingPricePaisa ?? p.defaultSellingPricePaisa
      return [...prev, { product: p, qty: 1, unitPrice: fromPaisa(sellPaisa) }]
    })
  }

  const updateLineQty = (idx: number, nextRawQty: number) => {
    const line = cart[idx]
    if (!line) return
    if (nextRawQty <= 0) {
      setCart((prev) => prev.filter((_, i) => i !== idx))
      return
    }
    const maxQty = getMaxSellableQty(line.product)
    let clampedQty = Number(nextRawQty.toFixed(3))
    if (!editingSaleId && !allowAdminNegativeStock && clampedQty > maxQty) {
      clampedQty = maxQty
      toast(
        `Max available stock for ${line.product.name} is ${milliNum(line.product.sellableStockMilli)} ${line.product.unit}`,
        'err',
      )
      if (clampedQty <= 0) return
    }
    setCart((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: clampedQty } : x)))
  }

  const handleBarcodeEnter = () => {
    const q = search.trim().toLowerCase()
    if (!q) return
    const exact = products.find((p) => (p.barcode ?? '').toLowerCase() === q || p.sku.toLowerCase() === q)
    if (exact) {
      addToCart(exact)
      setSearch('')
    } else if (filteredProducts.length === 1) {
      addToCart(filteredProducts[0])
      setSearch('')
    }
  }

  const subtotalPaisa = useMemo(
    () =>
      cart.reduce(
        (s, c) => s + calcLineTotalPaisa(safeToPaisa(c.unitPrice), safeToMilli(c.qty)),
        0,
      ),
    [cart],
  )
  const parsedDiscNum = Number(discountValue)
  const rawDiscNum = Number.isFinite(parsedDiscNum) && parsedDiscNum > 0 ? parsedDiscNum : 0
  const rawDiscountPaisa =
    discountType === 'percent'
      ? calcPercentDiscountPaisa(subtotalPaisa, safeToPaisa(Math.min(100, rawDiscNum)))
      : safeToPaisa(rawDiscNum)
  const discountPaisa = Math.min(subtotalPaisa, Math.max(0, rawDiscountPaisa))
  const taxablePaisa = Math.max(0, subtotalPaisa - discountPaisa)
  const taxRateBps = settings.taxRateBps ?? 0
  const taxPaisa = taxRateBps > 0 ? calcTaxPaisa(taxablePaisa, taxRateBps) : 0
  const totalPaisa = taxablePaisa + taxPaisa

  // Keep single-method Cash / bKash payment amounts synced with Total Payable
  useEffect(() => {
    if (paymentMode === 'cash') {
      const fullStr = totalPaisa > 0 ? (totalPaisa / 100).toFixed(2) : ''
      setPayAmounts({ ...EMPTY_PAY_AMOUNTS, cash: fullStr })
    } else if (paymentMode === 'bkash') {
      const fullStr = totalPaisa > 0 ? (totalPaisa / 100).toFixed(2) : ''
      setPayAmounts({ ...EMPTY_PAY_AMOUNTS, bkash: fullStr })
      setCashTenderedInput('')
    }
  }, [paymentMode, totalPaisa])

  const switchPaymentMode = (mode: PaymentMode) => {
    if (mode === 'baki' && !canBaki) return
    if (mode === 'bkash' && !enabledMethods.includes('bkash')) return
    setPaymentMode(mode)
    if (mode === 'cash') {
      const fullStr = totalPaisa > 0 ? (totalPaisa / 100).toFixed(2) : ''
      setPayAmounts({ ...EMPTY_PAY_AMOUNTS, cash: fullStr })
      setCashTenderedInput('')
    } else if (mode === 'bkash') {
      const fullStr = totalPaisa > 0 ? (totalPaisa / 100).toFixed(2) : ''
      setPayAmounts({ ...EMPTY_PAY_AMOUNTS, bkash: fullStr })
      setCashTenderedInput('')
    } else if (mode === 'baki') {
      setPayAmounts(EMPTY_PAY_AMOUNTS)
      setCashTenderedInput('')
    } else if (mode === 'split') {
      setCashTenderedInput('')
    }
  }

  const cashPaisa = enabledMethods.includes('cash') ? safeToPaisa(payAmounts.cash) : 0
  const cardPaisa = enabledMethods.includes('card') ? safeToPaisa(payAmounts.card) : 0
  const bkashPaisa = enabledMethods.includes('bkash') ? safeToPaisa(payAmounts.bkash) : 0
  const nagadPaisa = enabledMethods.includes('nagad') ? safeToPaisa(payAmounts.nagad) : 0
  const bankPaisa = enabledMethods.includes('bank') ? safeToPaisa(payAmounts.bank) : 0
  const paidPaisa = cashPaisa + cardPaisa + bkashPaisa + nagadPaisa + bankPaisa
  const remainingPaisa = totalPaisa - paidPaisa

  const rawTenderedPaisa = cashTenderedInput.trim() ? safeToPaisa(cashTenderedInput) : cashPaisa
  const cashTenderedPaisa = cashPaisa > 0 ? Math.max(cashPaisa, rawTenderedPaisa) : 0
  const changePaisa = cashPaisa > 0 ? Math.max(0, cashTenderedPaisa - cashPaisa) : 0

  const fillRemainingIntoMethod = (method: PayMethod) => {
    const curMethodPaisa = safeToPaisa(payAmounts[method])
    const otherPaidPaisa = paidPaisa - curMethodPaisa
    const targetPaisa = Math.max(0, totalPaisa - otherPaidPaisa)
    setPayAmounts((prev) => ({
      ...prev,
      [method]: targetPaisa > 0 ? (targetPaisa / 100).toFixed(2) : '',
    }))
  }

  const clearPayments = () => {
    setPayAmounts(EMPTY_PAY_AMOUNTS)
    setCashTenderedInput('')
  }

  const clearCart = () => {
    setCart([])
    setEditingSaleId(null)
    setEditingInvoice(null)
    setPaymentMode(enabledMethods.includes('cash') ? 'cash' : 'split')
    setSelectedCustomerId('')
    setCustomerSearch('')
    setDueDate(addDays(dayKey(), settings.defaultCreditDays ?? 15))
    setWalkinName('')
    setWalkinPhone('')
    setDiscountType('fixed')
    setDiscountValue('0')
    clearPayments()
    setNote('')
    setMobilePane('catalog')
    clientReqRef.current = crypto.randomUUID()
    if (params.editSaleId || params.mode || params.customerId) {
      go(user.role === 'owner' ? '/owner/pos' : '/pos')
    }
  }

  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!qcName.trim()) return toast('Customer name is required', 'err')
    setQcBusy(true)
    try {
      const { customer } = await api.createCustomer({
        name: qcName.trim(),
        phone: qcPhone.trim(),
        address: qcAddress.trim(),
        creditLimit: Math.max(0, Number(qcLimit) || 0),
      })
      setCustomers((prev) => [customer, ...prev])
      setSelectedCustomerId(customer.id)
      setCustomerSearch('')
      setQuickCustModal(false)
      setQcName('')
      setQcPhone('')
      setQcAddress('')
      setQcLimit('0')
      toast(`Added ${customer.name}`)
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setQcBusy(false)
    }
  }

  const submitSale = async (override?: OverrideCredentials) => {
    if (busy) return
    if (cart.length === 0) return toast('Add products to the cart first', 'err')
    if (discountPaisa > subtotalPaisa) return toast('Discount cannot exceed subtotal', 'err')

    if (saleType === 'baki') {
      if (!canBaki) return toast('Your role is not authorized for Baki Khata credit sales', 'err')
      if (!selectedCustomerId) return toast('Select a registered customer for Credit (Baki) sales', 'err')
      if (paidPaisa > totalPaisa) return toast('Paid amount cannot exceed Total Payable', 'err')
    } else if (paidPaisa !== totalPaisa) {
      return toast('Total paid must equal Total Payable for non-credit sales. Use Credit (Baki) for due sales.', 'err')
    }

    if (cashPaisa > 0 && cashTenderedInput.trim() && rawTenderedPaisa < cashPaisa) {
      return toast('Cash tendered cannot be less than cash payment amount', 'err')
    }

    setBusy(true)
    try {
      const sale = await api.createSale({
        clientRequestId: editingSaleId ? undefined : clientReqRef.current,
        replaceSaleId: editingSaleId ?? undefined,
        saleType,
        customerId: selectedCustomerId ? selectedCustomerId : null,
        dueDate: saleType === 'baki' ? dueDate || addDays(dayKey(), settings.defaultCreditDays ?? 15) : null,
        customerName: selectedCustomer ? selectedCustomer.name : walkinName.trim(),
        customerPhone: selectedCustomer ? selectedCustomer.phone : walkinPhone.trim(),
        discountType,
        discountValue: discountType === 'percent' ? Math.min(100, rawDiscNum) : rawDiscNum,
        cash: cashPaisa / 100,
        card: cardPaisa / 100,
        bkash: bkashPaisa / 100,
        nagad: nagadPaisa / 100,
        bank: bankPaisa / 100,
        cashTendered: cashPaisa > 0 ? cashTenderedPaisa / 100 : undefined,
        note,
        overrideCredentials: override,
        lines: cart.map((c) => ({
          productId: c.product.id,
          qty: c.qty,
          unitPrice: c.unitPrice,
        })),
      })

      const doneStatus = sale.duePaisa > 0 ? `Baki Due ${paisaMoney(sale.duePaisa, sym)}` : 'PAID'
      toast(editingSaleId ? `Updated ${sale.invoiceNumber}` : `Sale ${sale.invoiceNumber} completed (${doneStatus})`)
      setCompletedSale(sale)
      clearCart()
      await Promise.all([loadAll(), refreshAlerts()])
    } catch (err) {
      if (err instanceof ApiError && err.needsOverride) {
        const creds = await requestOverride(err.message, err.creditOverrideContext)
        if (creds) {
          setBusy(false)
          return submitSale(creds)
        }
      } else {
        toast((err as Error).message, 'err')
      }
    } finally {
      setBusy(false)
    }
  }

  const bakiDueAmountPaisa = saleType === 'baki' ? Math.max(0, remainingPaisa) : 0
  const projectedBakiBalancePaisa = (selectedCustomer?.totalDuePaisa ?? 0) + bakiDueAmountPaisa
  const exceedsCreditLimit =
    selectedCustomer !== null &&
    selectedCustomer.creditLimitPaisa > 0 &&
    bakiDueAmountPaisa > 0 &&
    projectedBakiBalancePaisa > selectedCustomer.creditLimitPaisa

  const canSubmit =
    !busy &&
    cart.length > 0 &&
    discountPaisa <= subtotalPaisa &&
    (saleType === 'baki' ? Boolean(selectedCustomerId) && remainingPaisa >= 0 : remainingPaisa === 0)

  const totalUnitsInCart = useMemo(
    () => Number(cart.reduce((s, c) => s + c.qty, 0).toFixed(3)),
    [cart],
  )

  return (
    <div className="h-full max-h-full flex flex-col min-h-0 overflow-hidden">
      <PageHeader
        className="mb-2"
        title={editingInvoice ? `Editing ${editingInvoice}` : 'POS Terminal'}
        sub={
          saleType === 'baki'
            ? 'Credit (Baki) Checkout • Automatic customer ledger & due tracking'
            : 'Fast counter billing • FIFO batch inventory & instant invoicing'
        }
      >
        {editingSaleId && (
          <Button size="sm" variant="outline" onClick={clearCart}>
            Cancel Edit
          </Button>
        )}
        {(canBaki || canManageCustomers) && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => go(user.role === 'owner' ? '/owner/baki-khata' : '/customers')}
          >
            <BookOpen size={14} />
            Baki Khata
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => (onOpenSalesHistory ? onOpenSalesHistory() : go('/sales'))}
        >
          Sales History
        </Button>
      </PageHeader>

      {/* Mobile & Tablet Switcher (< lg) */}
      <div className="lg:hidden grid grid-cols-2 gap-1.5 mb-2.5 p-1 rounded-[9px] bg-white dark:bg-[#14161B] border border-[#E2E8F0] dark:border-[#262A34] shrink-0">
        <button
          type="button"
          onClick={() => setMobilePane('catalog')}
          className={cx(
            'h-8 rounded-[7px] text-xs font-semibold transition cursor-pointer',
            mobilePane === 'catalog' ? 'bg-[#4F46E5] text-white' : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6]',
          )}
        >
          Products ({filteredProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('bill')}
          className={cx(
            'h-8 rounded-[7px] text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5',
            mobilePane === 'bill' ? 'bg-[#4F46E5] text-white' : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6]',
          )}
        >
          <ShoppingCart size={13} />
          Bill ({cart.length}) • {paisaMoney(totalPaisa, sym)}
        </button>
      </div>

      {/* Main Split Workspace: Left 66% (65–70%) Catalog / Right 34% (30–35%) Billing */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.95fr)_minmax(345px,1fr)] grid-rows-[minmax(0,1fr)] gap-3 flex-1 min-h-0 overflow-hidden">
        {/* LEFT PANEL: Catalog */}
        <div
          className={cx(
            'flex-col h-full min-h-0 gap-2.5 min-w-0 overflow-hidden',
            mobilePane === 'catalog' ? 'flex' : 'hidden lg:flex',
          )}
        >
          {/* Search + Horizontal Category Filter Strip */}
          <Card className="p-2.5 space-y-2 shrink-0">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-[#64748B] dark:text-[#94A3B8]" />
              <input
                className={inputCls + ' h-9 pl-8 pr-8 text-xs'}
                placeholder="Search product name, brand, SKU, or scan barcode (Enter)..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleBarcodeEnter()}
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear product search"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-2.5 text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setCatFilter('all')}
                className={cx(
                  'shrink-0 h-7 px-2.5 rounded-[7px] text-xs font-medium border transition cursor-pointer whitespace-nowrap',
                  catFilter === 'all'
                    ? 'bg-[#4F46E5] border-[#4F46E5] text-white'
                    : 'bg-[#F8FAFC] dark:bg-[#1A1D24] border-[#E2E8F0] dark:border-[#262A34] text-[#475569] dark:text-[#CBD5E1] hover:border-[#CBD5E1] dark:hover:border-[#3D4454] hover:text-[#0F172A] dark:hover:text-[#F3F4F6]',
                )}
              >
                All ({products.length})
              </button>
              {categories.map((c) => {
                const count = categoryCounts.get(c.id) ?? 0
                if (count === 0) return null
                const active = catFilter === c.id
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCatFilter(c.id)}
                    className={cx(
                      'shrink-0 h-7 px-2.5 rounded-[7px] text-xs font-medium border transition cursor-pointer whitespace-nowrap',
                      active
                        ? 'bg-[#4F46E5] border-[#4F46E5] text-white'
                        : 'bg-[#F8FAFC] dark:bg-[#1A1D24] border-[#E2E8F0] dark:border-[#262A34] text-[#475569] dark:text-[#CBD5E1] hover:border-[#CBD5E1] dark:hover:border-[#3D4454] hover:text-[#0F172A] dark:hover:text-[#F3F4F6]',
                    )}
                  >
                    {c.name} ({count})
                  </button>
                )
              })}
            </div>
          </Card>

          {/* Product Grid */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 pb-2">
            {filteredProducts.length === 0 ? (
              <Card>
                <Empty>No matching products found. Try clearing search or category filters.</Empty>
              </Card>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5">
                {filteredProducts.map((p) => {
                  const outOfStock = p.sellableStockMilli <= 0
                  const lowStock = !outOfStock && p.sellableStockMilli <= p.reorderLevelMilli
                  const inCartQty = cartQtyMap.get(p.id) ?? 0
                  const hasDiscount =
                    p.discountedPricePaisa !== null &&
                    p.discountedPricePaisa > 0 &&
                    p.discountedPricePaisa < p.defaultSellingPricePaisa
                  const sellPricePaisa = p.effectiveSellingPricePaisa ?? p.defaultSellingPricePaisa
                  const disabled = outOfStock && !allowAdminNegativeStock && !editingSaleId

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addToCart(p)}
                      disabled={disabled}
                      className={cx(
                        'relative text-left rounded-[10px] border bg-white dark:bg-[#14161B] p-2.5 transition flex flex-col gap-2',
                        disabled
                          ? 'border-[#E5E9F0] dark:border-[#262B36] opacity-65 cursor-not-allowed'
                          : inCartQty > 0
                            ? 'border-[#4F46E5] dark:border-[#6366F1] ring-1 ring-[#4F46E5]/20 dark:ring-[#6366F1]/35 shadow-[0_2px_10px_rgba(79,70,229,0.12)] cursor-pointer'
                            : 'border-[#E5E9F0] dark:border-[#262B36] hover:border-[#4F46E5] dark:hover:border-[#6366F1] hover:shadow-[var(--pos-card-shadow-hover)] hover:-translate-y-[1px] cursor-pointer',
                      )}
                    >
                      {inCartQty > 0 && (
                        <span
                          className="absolute top-1.5 right-1.5 z-10 inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-[6px] bg-[#4F46E5] text-white text-[10px] font-bold tabular-nums shadow-xs"
                          title="Quantity in current bill"
                        >
                          {inCartQty}
                        </span>
                      )}

                      <ProductImage
                        name={p.name}
                        imageUrl={p.imageUrl}
                        fit="contain"
                        className="w-full h-24 rounded-[8px] bg-white dark:bg-[#14161B]"
                      />

                      <div className="min-w-0 flex-1 flex flex-col">
                        <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F3F4F6] line-clamp-2 leading-snug">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5 truncate">
                          {p.brand ? `${p.brand}` : p.sku}
                          {p.packageSize ? ` • ${p.packageSize}` : p.unit ? ` • ${p.unit}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-[#F1F5F9] dark:border-[#1E222B]">
                        <div className="flex flex-col min-w-0">
                          <span className="text-xs font-bold text-[#4F46E5] dark:text-[#818CF8] tabular-nums leading-tight">
                            {paisaMoney(sellPricePaisa, sym)}
                          </span>
                          {hasDiscount && (
                            <span className="text-[10px] text-[#94A3B8] dark:text-[#6B7280] line-through tabular-nums leading-tight">
                              {paisaMoney(p.defaultSellingPricePaisa, sym)}
                            </span>
                          )}
                        </div>
                        <Badge tone={outOfStock ? 'red' : lowStock ? 'amber' : 'green'}>
                          {outOfStock
                            ? 'Out of Stock'
                            : lowStock
                              ? `Low ${milliNum(p.sellableStockMilli)}`
                              : `${milliNum(p.sellableStockMilli)} ${p.unit}`}
                        </Badge>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Mobile Sticky Cart Bar */}
          {cart.length > 0 && (
            <div className="lg:hidden shrink-0 rounded-[9px] bg-[#0F172A] dark:bg-[#1C2028] text-white px-3 py-2 flex items-center justify-between gap-2">
              <div className="text-xs">
                <span className="font-bold">{cart.length} item(s)</span>
                <span className="text-white/70"> • {totalUnitsInCart} qty • </span>
                <span className="font-bold">{paisaMoney(totalPaisa, sym)}</span>
              </div>
              <Button size="sm" onClick={() => setMobilePane('bill')}>
                Checkout
              </Button>
            </div>
          )}
        </div>

        {/* RIGHT PANEL: Pinned Header + Internal Scroll (Customer, Cart, Discount, Payment) + Sticky Footer */}
        <Card
          className={cx(
            'flex-col h-full max-h-full min-h-0 overflow-hidden min-w-0',
            mobilePane === 'bill' ? 'flex' : 'hidden lg:flex',
          )}
        >
          {/* Header */}
          <div className="px-3.5 py-2 border-b border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-[#0F172A] dark:text-[#F3F4F6]">
              <ShoppingCart size={15} className="text-[#4F46E5] dark:text-[#818CF8]" />
              Current Bill
              <span className="text-xs font-normal text-[#64748B] dark:text-[#94A3B8]">
                ({cart.length} {cart.length === 1 ? 'item' : 'items'})
              </span>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="text-xs font-medium text-[#EF4444] dark:text-[#F87171] hover:underline cursor-pointer"
              >
                Clear Bill
              </button>
            )}
          </div>

          {/* Internal Scrollable Billing Content (Customer, Cart Items, Discount, Payment Mode & Summary) */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-[#F8FAFC] dark:bg-[#1A1D24]">
            {/* Customer Selector (Search by Name or Phone + Walk-in + New Customer + Credit Info) */}
            <div className="px-3.5 py-2.5 border-b border-[#E2E8F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] space-y-2">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search size={12} className="absolute left-2.5 top-2.5 text-[#64748B] dark:text-[#94A3B8]" />
                <input
                  className={inputCls + ' h-8 pl-7 pr-6 text-xs'}
                  placeholder="Search customer by name or phone..."
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                />
                {customerSearch && (
                  <button
                    type="button"
                    aria-label="Clear customer search"
                    onClick={() => setCustomerSearch('')}
                    className="absolute right-2 top-2.5 text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedCustomerId('')
                  setCustomerSearch('')
                }}
                className={cx(
                  'shrink-0 h-8 px-2.5 rounded-[7px] border text-[11px] font-semibold transition cursor-pointer',
                  !selectedCustomerId
                    ? 'bg-[#EEF2FF] dark:bg-[#4F46E5]/16 border-[#C7D2FE] dark:border-[#6366F1]/32 text-[#4338CA] dark:text-[#A5B4FC]'
                    : 'bg-white dark:bg-[#14161B] border-[#E2E8F0] dark:border-[#262A34] text-[#475569] dark:text-[#CBD5E1] hover:text-[#0F172A] dark:hover:text-[#F3F4F6]',
                )}
                title="Switch to Walk-in Customer"
              >
                Walk-in
              </button>
              {canManageCustomers && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-2"
                  title="New Customer"
                  onClick={() => setQuickCustModal(true)}
                >
                  <UserPlus size={13} />
                </Button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <select
                className={inputCls + ' h-8 text-xs flex-1 min-w-0'}
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
              >
                <option value="">
                  {saleType === 'baki'
                    ? 'Select registered customer (Required for Credit)...'
                    : 'Walk-in Customer (No registered account)'}
                </option>
                {filteredCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.phone ? ` • ${c.phone}` : ''}
                    {c.totalDuePaisa > 0 ? ` — Due ${paisaMoney(c.totalDuePaisa, sym)}` : ''}
                  </option>
                ))}
              </select>
              {saleType === 'baki' && (
                <input
                  type="date"
                  title="Credit Due Date"
                  className={inputCls + ' h-8 text-xs w-32 shrink-0'}
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              )}
            </div>

            {/* Selected Customer Credit & Due Info */}
            {selectedCustomer ? (
              <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] px-2.5 py-2 text-[11px] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <UserCheck size={13} className="text-[#4F46E5] dark:text-[#818CF8] shrink-0" />
                    <span className="font-semibold text-[#0F172A] dark:text-[#F3F4F6] truncate">{selectedCustomer.name}</span>
                    {selectedCustomer.phone && (
                      <span className="text-[#64748B] dark:text-[#94A3B8] truncate">{selectedCustomer.phone}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {selectedCustomer.isOverdue && <Badge tone="amber">Overdue</Badge>}
                    {exceedsCreditLimit ? (
                      <Badge tone="red">Exceeds Limit</Badge>
                    ) : (
                      <Badge tone="green">
                        <CheckCircle2 size={10} /> Eligible
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[#475569] dark:text-[#CBD5E1] tabular-nums">
                  <span>
                    Existing Due:{' '}
                    <strong className={selectedCustomer.totalDuePaisa > 0 ? 'text-[#D97706] dark:text-[#FBBF24]' : 'text-[#0F172A] dark:text-[#F3F4F6]'}>
                      {paisaMoney(selectedCustomer.totalDuePaisa, sym)}
                    </strong>
                    {bakiDueAmountPaisa > 0 && (
                      <>
                        {' '}
                        → New Due: <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{paisaMoney(projectedBakiBalancePaisa, sym)}</strong>
                      </>
                    )}
                  </span>
                  <span>
                    Limit:{' '}
                    <strong className="text-[#0F172A] dark:text-[#F3F4F6]">
                      {selectedCustomer.creditLimitPaisa > 0
                        ? paisaMoney(selectedCustomer.creditLimitPaisa, sym)
                        : 'Unlimited'}
                    </strong>
                  </span>
                </div>
                {exceedsCreditLimit && (
                  <div className="flex items-center gap-1 text-[#DC2626] dark:text-[#F87171] font-medium pt-0.5">
                    <AlertTriangle size={12} className="shrink-0" />
                    Credit balance exceeds limit by{' '}
                    {paisaMoney(projectedBakiBalancePaisa - selectedCustomer.creditLimitPaisa, sym)}
                    {user.role === 'cashier' ? ' (supervisor override required)' : ''}.
                  </div>
                )}
              </div>
            ) : saleType === 'baki' ? (
              <div className="rounded-[8px] border border-[#FDE68A] dark:border-[#F59E0B]/30 bg-[#FFFBEB] dark:bg-[#D97706]/12 px-2.5 py-1.5 text-[11px] font-medium text-[#B45309] dark:text-[#FBBF24] flex items-center gap-1.5">
                <AlertTriangle size={13} className="shrink-0" />
                Credit (Baki) sales require selecting or creating a registered customer.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                <div className="relative">
                  <User size={12} className="absolute left-2.5 top-2 text-[#64748B] dark:text-[#94A3B8]" />
                  <input
                    className={inputCls + ' h-7.5 pl-7 text-xs'}
                    placeholder="Walk-in Name (Optional)"
                    value={walkinName}
                    onChange={(e) => setWalkinName(e.target.value)}
                  />
                </div>
                <input
                  className={inputCls + ' h-7.5 text-xs'}
                  placeholder="Phone (Optional)"
                  value={walkinPhone}
                  onChange={(e) => setWalkinPhone(e.target.value)}
                />
              </div>
            )}
          </div>

            {/* Cart Items */}
            <div className="border-b border-[#E2E8F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] divide-y divide-[#F1F5F9] dark:divide-[#1E222B]">
              {cart.length === 0 ? (
                <div className="py-5 px-3">
                  <Empty>Click products or scan a barcode on the left to build the bill.</Empty>
                </div>
              ) : (
              cart.map((line, i) => {
                const lineTotalPaisa = calcLineTotalPaisa(safeToPaisa(line.unitPrice), safeToMilli(line.qty))
                const maxStock = getMaxSellableQty(line.product)
                const atStockCap = !editingSaleId && !allowAdminNegativeStock && line.qty >= maxStock
                return (
                  <div key={line.product.id} className="px-3.5 py-2 flex items-center gap-2.5">
                    <ProductImage
                      name={line.product.name}
                      imageUrl={line.product.imageUrl}
                      fit="contain"
                      className="size-10 rounded-[7px] shrink-0"
                      iconSize={14}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-1">
                        <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F3F4F6] truncate">{line.product.name}</div>
                        {line.product.packageSize && (
                          <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8] shrink-0">{line.product.packageSize}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          aria-label={`${line.product.name} unit price`}
                          className="w-18 h-6.5 rounded-[6px] border border-[#E2E8F0] dark:border-[#262A34] px-1.5 text-xs text-right tabular-nums bg-white dark:bg-[#14161B]"
                          value={line.unitPrice}
                          onChange={(e) => {
                            const v = Math.max(0, Number(e.target.value) || 0)
                            setCart((prev) => prev.map((x, idx) => (idx === i ? { ...x, unitPrice: v } : x)))
                          }}
                        />
                        <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">×</span>
                        <div className="inline-flex items-center border border-[#E2E8F0] dark:border-[#262A34] rounded-[6px] h-6.5 bg-white dark:bg-[#14161B]">
                          <button
                            type="button"
                            aria-label={`Decrease ${line.product.name} quantity`}
                            onClick={() => updateLineQty(i, line.qty - 1)}
                            className="px-1.5 h-full text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] cursor-pointer"
                          >
                            <Minus size={11} />
                          </button>
                          <input
                            type="number"
                            min="0.001"
                            step="0.001"
                            aria-label={`${line.product.name} quantity`}
                            className="w-11 text-center text-xs tabular-nums bg-transparent text-[#0F172A] dark:text-[#F3F4F6] focus:outline-none"
                            value={line.qty}
                            onChange={(e) => {
                              const v = Number(e.target.value)
                              if (Number.isFinite(v) && v > 0) updateLineQty(i, v)
                            }}
                          />
                          <button
                            type="button"
                            aria-label={`Increase ${line.product.name} quantity`}
                            disabled={atStockCap}
                            onClick={() => updateLineQty(i, line.qty + 1)}
                            className={cx(
                              'px-1.5 h-full',
                              atStockCap
                                ? 'text-[#CBD5E1] dark:text-[#4B5563] cursor-not-allowed'
                                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F3F4F6] cursor-pointer',
                            )}
                          >
                            <Plus size={11} />
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold text-[#0F172A] dark:text-[#F3F4F6] tabular-nums">
                        {paisaMoney(lineTotalPaisa, sym)}
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${line.product.name}`}
                        onClick={() => setCart((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-[#64748B] dark:text-[#94A3B8] hover:text-[#EF4444] dark:hover:text-[#FCA5A5] mt-0.5 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                )
              })
              )}
            </div>

            {/* Discount, Payment Mode, Tender & Breakdown */}
            <div className="p-3 bg-[#F8FAFC] dark:bg-[#1A1D24] space-y-2.5">
            {/* Discount Row */}
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#64748B] dark:text-[#94A3B8] font-medium">
                Discount{user.role === 'cashier' ? ` (Max ${settings.cashierMaxDiscountBps / 100}%)` : ''}
              </span>
              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-[6px] border border-[#E2E8F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] p-0.5">
                  <button
                    type="button"
                    onClick={() => setDiscountType('fixed')}
                    className={cx(
                      'px-2 h-5.5 rounded-[4px] text-[11px] font-semibold cursor-pointer',
                      discountType === 'fixed' ? 'bg-[#4F46E5] text-white' : 'text-[#64748B] dark:text-[#94A3B8]',
                    )}
                  >
                    {sym}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountType('percent')}
                    className={cx(
                      'px-2 h-5.5 rounded-[4px] text-[11px] font-semibold cursor-pointer',
                      discountType === 'percent' ? 'bg-[#4F46E5] text-white' : 'text-[#64748B] dark:text-[#94A3B8]',
                    )}
                  >
                    %
                  </button>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  aria-label="Discount value"
                  className="w-20 h-7 rounded-[6px] border border-[#E2E8F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] px-2 text-xs text-right tabular-nums"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                />
              </div>
            </div>

            {/* Payment Mode Selector: Cash | bKash | Split | Credit (Baki) */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                Payment Mode
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  disabled={!enabledMethods.includes('cash')}
                  onClick={() => switchPaymentMode('cash')}
                  className={cx(
                    'h-8 rounded-[7px] border text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
                    paymentMode === 'cash'
                      ? 'bg-[#4F46E5] border-[#4F46E5] text-white'
                      : 'bg-white dark:bg-[#14161B] border-[#E2E8F0] dark:border-[#262A34] text-[#0F172A] dark:text-[#F3F4F6] hover:border-[#CBD5E1] dark:hover:border-[#3D4454]',
                  )}
                >
                  <Banknote size={13} />
                  Cash
                </button>
                <button
                  type="button"
                  disabled={!enabledMethods.includes('bkash')}
                  onClick={() => switchPaymentMode('bkash')}
                  className={cx(
                    'h-8 rounded-[7px] border text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
                    paymentMode === 'bkash'
                      ? 'bg-[#4F46E5] border-[#4F46E5] text-white'
                      : 'bg-white dark:bg-[#14161B] border-[#E2E8F0] dark:border-[#262A34] text-[#0F172A] dark:text-[#F3F4F6] hover:border-[#CBD5E1] dark:hover:border-[#3D4454]',
                  )}
                >
                  <Smartphone size={13} />
                  bKash
                </button>
                <button
                  type="button"
                  onClick={() => switchPaymentMode('split')}
                  className={cx(
                    'h-8 rounded-[7px] border text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer',
                    paymentMode === 'split'
                      ? 'bg-[#4F46E5] border-[#4F46E5] text-white'
                      : 'bg-white dark:bg-[#14161B] border-[#E2E8F0] dark:border-[#262A34] text-[#0F172A] dark:text-[#F3F4F6] hover:border-[#CBD5E1] dark:hover:border-[#3D4454]',
                  )}
                >
                  <Split size={13} />
                  Split
                </button>
                <button
                  type="button"
                  disabled={!canBaki}
                  onClick={() => switchPaymentMode('baki')}
                  className={cx(
                    'h-8 rounded-[7px] border text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
                    paymentMode === 'baki'
                      ? 'bg-[#D97706] border-[#D97706] text-white'
                      : 'bg-white dark:bg-[#14161B] border-[#E2E8F0] dark:border-[#262A34] text-[#0F172A] dark:text-[#F3F4F6] hover:border-[#CBD5E1] dark:hover:border-[#3D4454]',
                  )}
                >
                  <CreditCard size={13} />
                  Baki
                </button>
              </div>
            </div>

            {/* Mode-Specific Payment Controls */}
            {paymentMode === 'cash' && (
              <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">Cash Received ({sym})</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className={inputCls + ' h-7.5 w-32 text-xs text-right tabular-nums font-semibold'}
                    placeholder={(totalPaisa / 100).toFixed(2)}
                    value={cashTenderedInput}
                    onChange={(e) => setCashTenderedInput(e.target.value)}
                  />
                </div>
                {totalPaisa > 0 && (
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setCashTenderedInput((totalPaisa / 100).toFixed(2))}
                      className="px-2 h-6 rounded-[5px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] text-[10px] font-semibold text-[#475569] dark:text-[#CBD5E1] hover:border-[#4F46E5] dark:hover:border-[#6366F1] cursor-pointer"
                    >
                      Exact
                    </button>
                    {[100, 500, 1000].map((noteAmt) => (
                      <button
                        key={noteAmt}
                        type="button"
                        onClick={() => setCashTenderedInput(String(noteAmt))}
                        className="px-2 h-6 rounded-[5px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] text-[10px] font-semibold text-[#475569] dark:text-[#CBD5E1] hover:border-[#4F46E5] dark:hover:border-[#6366F1] cursor-pointer tabular-nums"
                      >
                        {sym}{noteAmt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {paymentMode === 'bkash' && (
              <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] px-2.5 py-2 flex items-center justify-between text-xs">
                <span className="text-[#475569] dark:text-[#CBD5E1] font-medium">bKash Merchant Payment</span>
                <span className="font-bold text-[#4F46E5] dark:text-[#818CF8] tabular-nums">{paisaMoney(bkashPaisa, sym)}</span>
              </div>
            )}

            {(paymentMode === 'split' || paymentMode === 'baki') && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {enabledMethods.map((m) => (
                    <div key={m} className="space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                          {PAY_METHOD_LABELS[m].replace(' Payment', '')}
                        </span>
                        {totalPaisa > 0 && (
                          <button
                            type="button"
                            onClick={() => fillRemainingIntoMethod(m)}
                            className="text-[10px] font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline cursor-pointer"
                          >
                            Fill
                          </button>
                        )}
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        aria-label={`${PAY_METHOD_LABELS[m]} amount`}
                        className={inputCls + ' h-7.5 text-xs text-right tabular-nums bg-white dark:bg-[#14161B]'}
                        placeholder="0.00"
                        value={payAmounts[m]}
                        onChange={(e) => setPayAmounts((prev) => ({ ...prev, [m]: e.target.value }))}
                      />
                    </div>
                  ))}
                </div>

                {cashPaisa > 0 && (
                  <div className="flex items-center justify-between gap-2 rounded-[7px] bg-white dark:bg-[#14161B] border border-[#E2E8F0] dark:border-[#262A34] px-2.5 py-1.5">
                    <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">Cash Note Tendered</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className={inputCls + ' h-6.5 w-28 text-xs text-right tabular-nums'}
                      placeholder={(cashPaisa / 100).toFixed(2)}
                      value={cashTenderedInput}
                      onChange={(e) => setCashTenderedInput(e.target.value)}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Complete Payment Breakdown Summary */}
            <div className="rounded-[9px] border border-[#E2E8F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] p-2.5 space-y-1.5 text-xs tabular-nums">
              <div className="flex items-center justify-between text-[#64748B] dark:text-[#94A3B8]">
                <span>Subtotal</span>
                <span className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{paisaMoney(subtotalPaisa, sym)}</span>
              </div>
              <div className="flex items-center justify-between text-[#64748B] dark:text-[#94A3B8]">
                <span>Discount</span>
                <span className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">-{paisaMoney(discountPaisa, sym)}</span>
              </div>
              {taxPaisa > 0 && (
                <div className="flex items-center justify-between text-[#64748B] dark:text-[#94A3B8]">
                  <span>Tax ({(taxRateBps / 100).toFixed(1)}%)</span>
                  <span className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{paisaMoney(taxPaisa, sym)}</span>
                </div>
              )}
              <div className="flex items-center justify-between pt-1.5 border-t border-[#F1F5F9] dark:border-[#1E222B] text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
                <span>Total Payable</span>
                <span>{paisaMoney(totalPaisa, sym)}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-[#F1F5F9] dark:border-[#1E222B]">
                <div>
                  <div className="text-[10px] font-semibold uppercase text-[#64748B] dark:text-[#94A3B8]">Total Paid</div>
                  <div className="font-bold text-[#4F46E5] dark:text-[#818CF8]">{paisaMoney(paidPaisa, sym)}</div>
                </div>
                <div className="border-l border-[#F1F5F9] dark:border-[#1E222B] pl-2">
                  <div className="text-[10px] font-semibold uppercase text-[#64748B] dark:text-[#94A3B8]">Change</div>
                  <div className="font-bold text-[#16A34A] dark:text-[#4ADE80]">{paisaMoney(changePaisa, sym)}</div>
                </div>
                <div className="border-l border-[#F1F5F9] dark:border-[#1E222B] pl-2">
                  <div className="text-[10px] font-semibold uppercase text-[#64748B] dark:text-[#94A3B8]">Remaining Due</div>
                  <div
                    className={cx(
                      'font-bold',
                      remainingPaisa < 0
                        ? 'text-[#DC2626] dark:text-[#F87171]'
                        : bakiDueAmountPaisa > 0
                          ? 'text-[#D97706] dark:text-[#FBBF24]'
                          : 'text-[#16A34A] dark:text-[#4ADE80]',
                    )}
                  >
                    {remainingPaisa < 0
                      ? `-${paisaMoney(Math.abs(remainingPaisa), sym)}`
                      : paisaMoney(saleType === 'baki' ? bakiDueAmountPaisa : remainingPaisa, sym)}
                  </div>
                </div>
              </div>
            </div>
            </div>
          </div>

          {/* Permanently Visible Sticky Checkout Footer */}
          <div className="sticky bottom-0 z-10 shrink-0 border-t border-[#E2E8F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] px-3.5 py-2.5 space-y-2 shadow-[0_-4px_12px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
              <div className="flex items-baseline gap-1.5">
                <span className="font-semibold text-[#64748B] dark:text-[#94A3B8]">Total Payable</span>
                <span className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">{paisaMoney(totalPaisa, sym)}</span>
              </div>
              {remainingPaisa < 0 ? (
                <span className="text-[11px] font-semibold text-[#DC2626] dark:text-[#F87171]">
                  Overpaid {paisaMoney(Math.abs(remainingPaisa), sym)}
                </span>
              ) : saleType === 'baki' && bakiDueAmountPaisa > 0 ? (
                <span className="text-[11px] font-semibold text-[#D97706] dark:text-[#FBBF24]">
                  Due {paisaMoney(bakiDueAmountPaisa, sym)}
                </span>
              ) : changePaisa > 0 ? (
                <span className="text-[11px] font-semibold text-[#16A34A] dark:text-[#4ADE80]">
                  Change {paisaMoney(changePaisa, sym)}
                </span>
              ) : cart.length > 0 ? (
                <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  {totalUnitsInCart} qty • Paid {paisaMoney(paidPaisa, sym)}
                </span>
              ) : null}
            </div>

            {remainingPaisa < 0 && (
              <div className="rounded-[7px] border border-[#FECACA] dark:border-[#EF4444]/30 bg-[#FEE2E2] dark:bg-[#DC2626]/16 px-2.5 py-1 text-[11px] font-semibold text-[#B91C1C] dark:text-[#F87171]">
                Allocated payment exceeds Total Payable by {paisaMoney(Math.abs(remainingPaisa), sym)}.
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                className={inputCls + ' h-9 text-xs flex-1 min-w-0 bg-white dark:bg-[#14161B]'}
                placeholder="Order note (optional)..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <Button className="h-9 px-4 shrink-0" disabled={!canSubmit} onClick={() => submitSale()}>
                {busy
                  ? 'Processing…'
                  : editingSaleId
                    ? 'Save Edit'
                    : saleType === 'baki'
                      ? bakiDueAmountPaisa > 0
                        ? `Complete (Due ${paisaMoney(bakiDueAmountPaisa, sym)})`
                        : `Complete (${paisaMoney(totalPaisa, sym)})`
                      : `Complete Sale`}
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {quickCustModal && (
        <Modal
          title="Add New Customer"
          onClose={() => setQuickCustModal(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setQuickCustModal(false)}>
                Cancel
              </Button>
              <Button disabled={qcBusy} onClick={handleQuickCreateCustomer}>
                {qcBusy ? 'Saving…' : 'Create & Select'}
              </Button>
            </>
          }
        >
          <form onSubmit={handleQuickCreateCustomer} className="space-y-3">
            <Field label="Customer Name *">
              <input autoFocus className={inputCls} value={qcName} onChange={(e) => setQcName(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone">
                <input
                  className={inputCls}
                  placeholder="017..."
                  value={qcPhone}
                  onChange={(e) => setQcPhone(e.target.value)}
                />
              </Field>
              <Field label={`Credit Limit (${sym}, 0 = Unlimited)`}>
                <input
                  type="number"
                  min="0"
                  className={inputCls}
                  value={qcLimit}
                  onChange={(e) => setQcLimit(e.target.value)}
                />
              </Field>
            </div>
            <Field label="Address (Optional)">
              <input className={inputCls} value={qcAddress} onChange={(e) => setQcAddress(e.target.value)} />
            </Field>
          </form>
        </Modal>
      )}

      {completedSale && <InvoiceModal sale={completedSale} onClose={() => setCompletedSale(null)} />}
    </div>
  )
}
