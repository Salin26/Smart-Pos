import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  Download,
  Edit2,
  HandCoins,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  Users,
  Wallet,
} from 'lucide-react'
import { useApp } from '@/ctx'
import { api } from '@/lib/api'
import {
  fromPaisa,
  getEnabledPayMethods,
  paisaMoney,
  PAY_METHOD_LABELS,
  type BakiOverviewResponse,
  type CustomerAccount,
  type CustomerLedgerResponse,
  type CustomerListResponse,
  type DueCollectionReceipt,
  type PayMethod,
  type Sale,
} from '@/lib/types'
import { addDays, dayKey, exportCSV, exportPDF, fmtDate, fmtTime } from '@/lib/util'
import { DueCollectionReceiptModal, InvoiceModal } from '@/pages/invoice'
import { Badge, Button, Card, Empty, Field, Modal, PageHeader, Stat, Tabs, inputCls } from '@/ui/kit'

export default function CustomersPage() {
  const { settings, go, toast, hasPerm, refreshAlerts } = useApp()
  const sym = settings.currencySymbol || '৳'
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'
  const canManage = hasPerm('customers.manage')
  const canCollect = hasPerm('baki.collect')
  const canPos = hasPerm('pos.sell')
  const enabledMethods = useMemo(() => getEnabledPayMethods(settings), [settings])

  const [pageTab, setPageTab] = useState<'accounts' | 'activity' | 'reports'>('accounts')
  const [reportSubTab, setReportSubTab] = useState<'summary' | 'credit_sales' | 'collections' | 'ledger'>('summary')
  const [repFrom, setRepFrom] = useState(() => addDays(dayKey(), -29))
  const [repTo, setRepTo] = useState(() => dayKey())
  const [repCustomerId, setRepCustomerId] = useState('')

  const [loading, setLoading] = useState(true)
  const [customers, setCustomers] = useState<CustomerAccount[]>([])
  const [totals, setTotals] = useState<CustomerListResponse['totals']>({
    totalCustomers: 0,
    customersWithDue: 0,
    overdueCustomers: 0,
    totalReceivablePaisa: 0,
    totalOverduePaisa: 0,
  })
  const [bakiOverview, setBakiOverview] = useState<BakiOverviewResponse | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'due' | 'overdue' | 'clear'>('all')
  const [includeInactive, setIncludeInactive] = useState(false)

  // Add / Edit Customer Modal
  const [formOpen, setFormOpen] = useState(false)
  const [editingCustomer, setEditingCustomer] = useState<CustomerAccount | null>(null)
  const [cName, setCName] = useState('')
  const [cPhone, setCPhone] = useState('')
  const [cAddr, setCAddr] = useState('')
  const [cLimit, setCLimit] = useState('0')
  const [cOpening, setCOpening] = useState('0')
  const [cOpeningDue, setCOpeningDue] = useState(() => addDays(dayKey(), settings.defaultCreditDays ?? 15))
  const [cOpeningNote, setCOpeningNote] = useState('')
  const [cActive, setCActive] = useState(true)

  // Opening Balance Modal (for existing customer)
  const [openingTarget, setOpeningTarget] = useState<CustomerAccount | null>(null)
  const [opAmount, setOpAmount] = useState('')
  const [opDueDate, setOpDueDate] = useState(() => addDays(dayKey(), settings.defaultCreditDays ?? 15))
  const [opNote, setOpNote] = useState('')

  // Collect Due Modal
  const [collectTarget, setCollectTarget] = useState<{
    id: string
    name: string
    phone: string
    totalDuePaisa: number
    overdueDuePaisa: number
    dueSales: Sale[]
  } | null>(null)
  const [colAmount, setColAmount] = useState('')
  const [colMethod, setColMethod] = useState<PayMethod>(enabledMethods[0] ?? 'cash')
  const [colTargetSaleId, setColTargetSaleId] = useState('')
  const [colNote, setColNote] = useState('')
  const collectReqRef = useRef<string>(crypto.randomUUID())

  // Collection Receipt Modal
  const [receipt, setReceipt] = useState<DueCollectionReceipt | null>(null)

  // Ledger Modal
  const [ledgerData, setLedgerData] = useState<CustomerLedgerResponse | null>(null)
  const [ledgerTab, setLedgerTab] = useState<'entries' | 'due_sales' | 'receipts' | 'all_sales'>('entries')
  const [invoiceSale, setInvoiceSale] = useState<Sale | null>(null)

  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const validFrom = /^\d{4}-\d{2}-\d{2}$/.test(repFrom) ? repFrom : ''
    const validTo = /^\d{4}-\d{2}-\d{2}$/.test(repTo) ? repTo : ''
    if (validFrom && validTo && validFrom > validTo) {
      toast('From date must not be after To date', 'err')
      return
    }
    setLoading(true)
    try {
      const [custRes, overviewRes] = await Promise.all([
        api.getCustomers({
          includeInactive,
          q: search.trim() || undefined,
          filter,
        }),
        api.getBakiOverview({
          from: validFrom || undefined,
          to: validTo || undefined,
          customerId: repCustomerId || undefined,
        }),
      ])
      setCustomers(custRes.customers)
      setTotals(custRes.totals)
      setBakiOverview(overviewRes)
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setLoading(false)
    }
  }, [includeInactive, search, filter, repFrom, repTo, repCustomerId, toast])

  useEffect(() => {
    load()
  }, [load])

  const openCreateModal = () => {
    setEditingCustomer(null)
    setCName('')
    setCPhone('')
    setCAddr('')
    setCLimit('0')
    setCOpening('0')
    setCOpeningDue(addDays(dayKey(), settings.defaultCreditDays ?? 15))
    setCOpeningNote('')
    setCActive(true)
    setFormOpen(true)
  }

  const openEditModal = (c: CustomerAccount) => {
    setEditingCustomer(c)
    setCName(c.name)
    setCPhone(c.phone)
    setCAddr(c.address)
    setCLimit(String(fromPaisa(c.creditLimitPaisa)))
    setCOpening('0')
    setCActive(c.isActive)
    setFormOpen(true)
  }

  const submitCustomerForm = async () => {
    if (!cName.trim()) return toast('Customer name is required', 'err')
    const limitNum = Math.max(0, Number(cLimit) || 0)
    const openingNum = Math.max(0, Number(cOpening) || 0)
    setBusy(true)
    try {
      if (editingCustomer) {
        await api.updateCustomer(editingCustomer.id, {
          name: cName.trim(),
          phone: cPhone.trim(),
          address: cAddr.trim(),
          creditLimit: limitNum,
          isActive: cActive,
        })
        toast(`Updated ${cName.trim()}`)
      } else {
        await api.createCustomer({
          name: cName.trim(),
          phone: cPhone.trim(),
          address: cAddr.trim(),
          creditLimit: limitNum,
          openingBalance: openingNum,
          openingDueDate: cOpeningDue || undefined,
          openingNote: cOpeningNote.trim() || undefined,
        })
        toast(`Created customer ${cName.trim()}`)
      }
      setFormOpen(false)
      await Promise.all([load(), refreshAlerts()])
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const submitOpeningBalance = async () => {
    if (!openingTarget) return
    const amt = Number(opAmount)
    if (!Number.isFinite(amt) || amt <= 0) return toast('Enter an opening due amount greater than zero', 'err')
    setBusy(true)
    try {
      await api.addCustomerOpening(openingTarget.id, {
        amount: amt,
        dueDate: opDueDate || undefined,
        note: opNote.trim() || undefined,
      })
      toast(`Added ${paisaMoney(Math.round(amt * 100), sym)} opening Baki to ${openingTarget.name}`)
      const targetId = openingTarget.id
      setOpeningTarget(null)
      setOpAmount('')
      setOpNote('')
      await Promise.all([load(), refreshAlerts()])
      if (ledgerData?.customer.id === targetId) {
        setLedgerData(await api.getCustomerLedger(targetId))
      }
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const openLedger = async (customerId: string) => {
    setBusy(true)
    try {
      const data = await api.getCustomerLedger(customerId)
      setLedgerData(data)
      setLedgerTab('entries')
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const openCollectModal = async (c: {
    id: string
    name: string
    phone: string
    totalDuePaisa: number
    overdueDuePaisa: number
  }) => {
    setBusy(true)
    try {
      const detail = await api.getCustomerLedger(c.id)
      collectReqRef.current = crypto.randomUUID()
      setCollectTarget({
        id: c.id,
        name: c.name,
        phone: c.phone,
        totalDuePaisa: detail.customer.totalDuePaisa,
        overdueDuePaisa: detail.customer.overdueDuePaisa,
        dueSales: detail.dueSales,
      })
      setColAmount(String(fromPaisa(detail.customer.totalDuePaisa)))
      setColMethod(enabledMethods[0] ?? 'cash')
      setColTargetSaleId('')
      setColNote('')
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const submitCollectDue = async () => {
    if (!collectTarget) return
    const amt = Number(colAmount)
    if (!Number.isFinite(amt) || amt <= 0) return toast('Enter a valid collection amount', 'err')
    const amtPaisa = Math.round(amt * 100)
    if (amtPaisa > collectTarget.totalDuePaisa) {
      return toast(`Amount cannot exceed customer due balance (${paisaMoney(collectTarget.totalDuePaisa, sym)})`, 'err')
    }

    setBusy(true)
    try {
      const res = await api.collectCustomerDue(collectTarget.id, {
        clientRequestId: collectReqRef.current,
        amount: amt,
        method: colMethod,
        targetSaleId: colTargetSaleId || undefined,
        note: colNote.trim() || undefined,
      })
      toast(`Collected ${paisaMoney(res.collectedPaisa, sym)} (${res.receiptNo})`)
      const targetId = collectTarget.id
      setCollectTarget(null)
      setReceipt(res)
      await Promise.all([load(), refreshAlerts()])
      if (ledgerData?.customer.id === targetId) {
        setLedgerData(await api.getCustomerLedger(targetId))
      }
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const openSavedReceipt = async (paymentId: string) => {
    try {
      const saved = await api.getDueCollectionReceipt(paymentId)
      setReceipt(saved)
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }

  const exportLedgerCsv = () => {
    if (!ledgerData) return
    const rows: (string | number)[][] = [
      ['Timestamp', 'Type', 'Reference', 'Note', 'Debit (+)', 'Credit (-)', 'Balance After'],
      ...ledgerData.ledgerEntries.map((e) => [
        fmtTime(e.createdAt, dateFmt),
        e.entryType,
        e.referenceId,
        e.note,
        fromPaisa(e.debitPaisa),
        fromPaisa(e.creditPaisa),
        fromPaisa(e.balanceAfterPaisa),
      ]),
    ]
    exportCSV(`Baki-Ledger-${ledgerData.customer.name.replace(/\s+/g, '-')}`, rows)
  }

  const getBakiReportRows = (): (string | number)[][] => {
    if (!bakiOverview) return []
    if (reportSubTab === 'credit_sales') {
      return [
        ['Invoice #', 'Date', 'Customer', 'Phone', 'Bill Total', 'Paid', 'Remaining Due', 'Due Date'],
        ...bakiOverview.reportCreditSales.map((s) => [
          s.invoiceNumber,
          fmtTime(s.createdAt, dateFmt),
          s.customerName,
          s.customerPhone,
          fromPaisa(s.totalPaisa),
          fromPaisa(s.paidPaisa),
          fromPaisa(s.duePaisa),
          s.dueDate ? fmtDate(s.dueDate, dateFmt) : '',
        ]),
      ]
    }
    if (reportSubTab === 'collections') {
      return [
        ['Receipt #', 'Date', 'Customer', 'Phone', 'Method', 'Amount Collected', 'Note'],
        ...bakiOverview.reportCollections.map((p) => [
          p.receiptNo,
          fmtTime(p.createdAt, dateFmt),
          p.customerName,
          p.customerPhone,
          PAY_METHOD_LABELS[p.method] ?? p.method,
          fromPaisa(p.amountPaisa),
          p.note,
        ]),
      ]
    }
    if (reportSubTab === 'ledger') {
      return [
        ['Date', 'Customer', 'Type', 'Reference', 'Note', 'Debit (+)', 'Credit (-)', 'Balance After'],
        ...bakiOverview.reportLedger.map((e) => [
          fmtTime(e.createdAt, dateFmt),
          e.customerName,
          e.entryType,
          e.referenceId,
          e.note,
          fromPaisa(e.debitPaisa),
          fromPaisa(e.creditPaisa),
          fromPaisa(e.balanceAfterPaisa),
        ]),
      ]
    }
    return [
      ['Customer', 'Phone', 'Opening Due', 'Sales Due', 'Total Due', 'Overdue Due'],
      ...bakiOverview.customerDues.map((d) => [
        d.name,
        d.phone,
        fromPaisa(d.openingDuePaisa),
        fromPaisa(d.salesDuePaisa),
        fromPaisa(d.totalDuePaisa),
        fromPaisa(d.overdueDuePaisa),
      ]),
    ]
  }

  const kpis = bakiOverview?.kpis
  const outstandingPaisa = kpis?.totalOutstandingDuePaisa ?? totals.totalReceivablePaisa

  return (
    <div className="space-y-3">
      <PageHeader
        title="Baki Khata"
        sub="Customer credit accounts, due ledger, FIFO partial/full due collection, and credit reports"
      >
        {canPos && canCollect && (
          <Button size="sm" variant="outline" onClick={() => go('/pos', { mode: 'baki' })}>
            <ShoppingCart size={14} />
            New Baki Sale
          </Button>
        )}
        {canManage && (
          <Button size="sm" onClick={openCreateModal}>
            <Plus size={14} />
            New Customer
          </Button>
        )}
      </PageHeader>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Stat
          label="Total Outstanding Due"
          value={paisaMoney(outstandingPaisa, sym)}
          sub={`${totals.overdueCustomers} overdue account(s)`}
          tone={outstandingPaisa > 0 ? 'amber' : 'green'}
          icon={<Wallet size={15} />}
        />
        <Stat
          label="Total Credit Sales"
          value={paisaMoney(kpis?.totalCreditSalesPaisa ?? 0, sym)}
          sub="All completed Baki sales"
          tone="indigo"
          icon={<Receipt size={15} />}
        />
        <Stat
          label="Total Due Collected"
          value={paisaMoney(kpis?.totalDueCollectedPaisa ?? 0, sym)}
          sub={`Today: ${paisaMoney(kpis?.todayDueCollectedPaisa ?? 0, sym)}`}
          tone="green"
          icon={<HandCoins size={15} />}
        />
        <Stat
          label="Customers with Dues"
          value={`${kpis?.customersWithDuesCount ?? totals.customersWithDue} / ${kpis?.totalCustomersCount ?? totals.totalCustomers}`}
          sub={`Default ${settings.defaultCreditDays ?? 15}d credit terms`}
          tone="indigo"
          icon={<Users size={15} />}
        />
      </div>

      <Tabs
        value={pageTab}
        onChange={setPageTab}
        items={[
          { id: 'accounts', label: `Customer Accounts (${customers.length})` },
          { id: 'activity', label: 'Credit Sales & Collections' },
          { id: 'reports', label: 'Baki Reports' },
        ]}
      />

      {pageTab === 'accounts' && (
        <>
          <Card className="p-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-0.5">
                {(
                  [
                    ['all', 'All'],
                    ['due', 'Has Due'],
                    ['overdue', 'Overdue'],
                    ['clear', `Clear (${sym}0)`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilter(id)}
                    className={`px-3 h-7 rounded-[6px] text-xs font-semibold transition cursor-pointer ${
                      filter === id
                        ? 'bg-white dark:bg-[#272D3B] text-[#3730A3] dark:text-[#F3F4F6] border border-[#C7D2FE] dark:border-[#3A4052] shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.45)]'
                        : 'text-[#64748B] dark:text-[#9BA3B4] hover:text-[#0F172A] dark:hover:text-[#F3F4F6]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {canManage && (
                <label className="inline-flex items-center gap-1.5 text-xs text-[#475569] dark:text-[#CBD5E1] cursor-pointer ml-1">
                  <input
                    type="checkbox"
                    className="accent-[#4F46E5]"
                    checked={includeInactive}
                    onChange={(e) => setIncludeInactive(e.target.checked)}
                  />
                  Show inactive
                </label>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative w-64">
                <Search size={14} className="absolute left-3 top-2.5 text-[#64748B] dark:text-[#94A3B8]" />
                <input
                  className={inputCls + ' pl-8'}
                  placeholder="Search name, phone, address..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Button size="sm" variant="outline" onClick={load} disabled={loading}>
                <RefreshCw size={13} />
              </Button>
            </div>
          </Card>

          <Card className="overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">Loading Baki Khata accounts…</div>
            ) : customers.length === 0 ? (
              <Empty>No matching customers found. Add a customer to start tracking Baki Khata dues.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Phone</th>
                      <th className="r">Credit Limit</th>
                      <th className="r">Opening Due</th>
                      <th className="r">Sales Due</th>
                      <th className="r">Total Baki</th>
                      <th>Status</th>
                      <th className="r">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{c.name}</div>
                          {c.address && <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{c.address}</div>}
                        </td>
                        <td className="font-mono text-xs text-[#475569] dark:text-[#CBD5E1]">{c.phone || '—'}</td>
                        <td className="r text-xs tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                          {c.creditLimitPaisa > 0 ? paisaMoney(c.creditLimitPaisa, sym) : 'Unlimited'}
                        </td>
                        <td className="r text-xs tabular-nums">{paisaMoney(c.openingDuePaisa, sym)}</td>
                        <td className="r text-xs tabular-nums">{paisaMoney(c.salesDuePaisa, sym)}</td>
                        <td className="r">
                          <div
                            className={`font-bold tabular-nums ${
                              c.isOverdue ? 'text-[#DC2626] dark:text-[#F87171]' : c.totalDuePaisa > 0 ? 'text-[#D97706] dark:text-[#FBBF24]' : 'text-[#16A34A] dark:text-[#4ADE80]'
                            }`}
                          >
                            {paisaMoney(c.totalDuePaisa, sym)}
                          </div>
                          {c.oldestDueDate && c.totalDuePaisa > 0 && (
                            <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">Due {fmtDate(c.oldestDueDate, dateFmt)}</div>
                          )}
                        </td>
                        <td>
                          {!c.isActive ? (
                            <Badge tone="neutral">Inactive</Badge>
                          ) : c.isOverdue ? (
                            <Badge tone="red">Overdue</Badge>
                          ) : c.totalDuePaisa > 0 ? (
                            <Badge tone="amber">Due</Badge>
                          ) : (
                            <Badge tone="green">Clear</Badge>
                          )}
                        </td>
                        <td className="r">
                          <div className="inline-flex items-center gap-1">
                            <Button size="sm" variant="outline" onClick={() => openLedger(c.id)}>
                              <BookOpen size={13} />
                              Ledger
                            </Button>
                            {canCollect && c.totalDuePaisa > 0 && (
                              <Button size="sm" variant="success" onClick={() => openCollectModal(c)}>
                                <HandCoins size={13} />
                                Collect
                              </Button>
                            )}
                            {canManage && (
                              <>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Add Opening Baki Balance"
                                  onClick={() => {
                                    setOpeningTarget(c)
                                    setOpAmount('')
                                    setOpDueDate(addDays(dayKey(), settings.defaultCreditDays ?? 15))
                                    setOpNote('')
                                  }}
                                >
                                  <Plus size={13} />
                                </Button>
                                <Button size="sm" variant="ghost" title="Edit Customer" onClick={() => openEditModal(c)}>
                                  <Edit2 size={13} />
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {pageTab === 'activity' && (
        <div className="grid lg:grid-cols-2 gap-3 items-stretch">
          <Card className="overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Recent Credit Sales</h2>
              <Badge tone="amber">{bakiOverview?.recentCreditSales.length ?? 0}</Badge>
            </div>
            {(bakiOverview?.recentCreditSales.length ?? 0) === 0 ? (
              <Empty>No Baki credit sales recorded yet.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Customer</th>
                      <th className="r">Total</th>
                      <th className="r">Paid / Cash</th>
                      <th className="r">Remaining Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(bakiOverview?.recentCreditSales ?? []).map((s) => (
                      <tr
                        key={s.id}
                        className="cursor-pointer"
                        title="Open invoice"
                        onClick={async () => {
                          try {
                            setInvoiceSale(await api.getSale(s.id))
                          } catch (err) {
                            toast((err as Error).message, 'err')
                          }
                        }}
                      >
                        <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{s.invoiceNumber}</td>
                        <td>
                          <div className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{s.customerName}</div>
                          <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{fmtTime(s.createdAt, dateFmt)}</div>
                        </td>
                        <td className="r tabular-nums">{paisaMoney(s.totalPaisa, sym)}</td>
                        <td className="r tabular-nums">
                          <div className="text-[#16A34A] dark:text-[#4ADE80] font-medium">{paisaMoney(s.paidPaisa, sym)}</div>
                          {(s.paidCashPaisa ?? 0) > 0 && (
                            <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">Cash: {paisaMoney(s.paidCashPaisa ?? 0, sym)}</div>
                          )}
                        </td>
                        <td className="r font-bold tabular-nums">
                          {s.duePaisa > 0 ? (
                            <span className="text-[#D97706] dark:text-[#FBBF24]">{paisaMoney(s.duePaisa, sym)}</span>
                          ) : (
                            <Badge tone="green">Settled</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Recent Due Collections</h2>
              <Badge tone="green">{bakiOverview?.recentCollections.length ?? 0}</Badge>
            </div>
            {(bakiOverview?.recentCollections.length ?? 0) === 0 ? (
              <Empty>No Baki collections recorded yet.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Receipt #</th>
                      <th>Customer</th>
                      <th>Method</th>
                      <th>Date</th>
                      <th className="r">Collected</th>
                      <th className="r">Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(bakiOverview?.recentCollections ?? []).map((c) => (
                      <tr key={c.id} className="cursor-pointer" title="View or print receipt" onClick={() => openSavedReceipt(c.id)}>
                        <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{c.receiptNo}</td>
                        <td>
                          <div className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{c.customerName}</div>
                          {c.note && <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate max-w-[160px]">{c.note}</div>}
                        </td>
                        <td><Badge tone="indigo">{PAY_METHOD_LABELS[c.method] ?? c.method}</Badge></td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtTime(c.createdAt, dateFmt)}</td>
                        <td className="r font-bold text-[#16A34A] dark:text-[#4ADE80] tabular-nums">{paisaMoney(c.amountPaisa, sym)}</td>
                        <td className="r" onClick={(e) => e.stopPropagation()}>
                          <Button size="sm" variant="outline" onClick={() => openSavedReceipt(c.id)}>
                            <Receipt size={13} />
                            Receipt
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {pageTab === 'reports' && (
        <div className="space-y-4">
          <Card className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <input type="date" className={inputCls + ' w-36'} value={repFrom} onChange={(e) => setRepFrom(e.target.value)} />
              <input type="date" className={inputCls + ' w-36'} value={repTo} onChange={(e) => setRepTo(e.target.value)} />
              <select className={inputCls + ' w-48'} value={repCustomerId} onChange={(e) => setRepCustomerId(e.target.value)}>
                <option value="">All Customers</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <Button size="sm" variant="outline" onClick={load} disabled={loading}>
                <RefreshCw size={13} />
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => exportCSV(`Baki-${reportSubTab}-${repFrom}-${repTo}`, getBakiReportRows())}>
                <Download size={13} />
                CSV
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => exportPDF(`BAKI KHATA — ${reportSubTab.toUpperCase()} (${repFrom} to ${repTo})`, getBakiReportRows(), `baki-${reportSubTab}`)}
              >
                PDF
              </Button>
            </div>
          </Card>

          <Tabs
            value={reportSubTab}
            onChange={setReportSubTab}
            items={[
              { id: 'summary', label: `Customer Dues (${bakiOverview?.customerDues.length ?? 0})` },
              { id: 'credit_sales', label: `Credit Sales (${bakiOverview?.reportCreditSales.length ?? 0})` },
              { id: 'collections', label: `Due Collections (${bakiOverview?.reportCollections.length ?? 0})` },
              { id: 'ledger', label: `Ledger Entries (${bakiOverview?.reportLedger.length ?? 0})` },
            ]}
          />

          <Card className="overflow-hidden">
            {reportSubTab === 'summary' && (
              (bakiOverview?.customerDues.length ?? 0) === 0 ? (
                <Empty>No customer due records found.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>Phone</th>
                        <th className="r">Opening Due</th>
                        <th className="r">Sales Due</th>
                        <th className="r">Total Baki</th>
                        <th className="r">Overdue</th>
                        <th className="r">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(bakiOverview?.customerDues ?? []).map((d) => (
                        <tr key={d.customerId}>
                          <td className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{d.name}</td>
                          <td className="font-mono text-xs text-[#475569] dark:text-[#CBD5E1]">{d.phone || '—'}</td>
                          <td className="r tabular-nums">{paisaMoney(d.openingDuePaisa, sym)}</td>
                          <td className="r tabular-nums">{paisaMoney(d.salesDuePaisa, sym)}</td>
                          <td className="r font-bold tabular-nums text-[#0F172A] dark:text-[#F3F4F6]">{paisaMoney(d.totalDuePaisa, sym)}</td>
                          <td className="r tabular-nums text-[#DC2626] dark:text-[#F87171]">
                            {d.overdueDuePaisa > 0 ? paisaMoney(d.overdueDuePaisa, sym) : '—'}
                          </td>
                          <td className="r">
                            <Button size="sm" variant="outline" onClick={() => openLedger(d.customerId)}>
                              Ledger
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {reportSubTab === 'credit_sales' && (
              (bakiOverview?.reportCreditSales.length ?? 0) === 0 ? (
                <Empty>No credit sales found in this range.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Invoice #</th>
                        <th>Date</th>
                        <th>Customer</th>
                        <th className="r">Bill Total</th>
                        <th className="r">Paid / Cash</th>
                        <th className="r">Remaining Due</th>
                        <th>Due Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(bakiOverview?.reportCreditSales ?? []).map((s) => (
                        <tr
                          key={s.id}
                          className="cursor-pointer"
                          onClick={async () => {
                            try {
                              setInvoiceSale(await api.getSale(s.id))
                            } catch (err) {
                              toast((err as Error).message, 'err')
                            }
                          }}
                        >
                          <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{s.invoiceNumber}</td>
                          <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtTime(s.createdAt, dateFmt)}</td>
                          <td className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{s.customerName}</td>
                          <td className="r tabular-nums">{paisaMoney(s.totalPaisa, sym)}</td>
                          <td className="r tabular-nums">
                            <div className="text-[#16A34A] dark:text-[#4ADE80] font-medium">{paisaMoney(s.paidPaisa, sym)}</div>
                            {(s.paidCashPaisa ?? 0) > 0 && (
                              <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">Cash: {paisaMoney(s.paidCashPaisa ?? 0, sym)}</div>
                            )}
                          </td>
                          <td className="r font-bold tabular-nums text-[#D97706] dark:text-[#FBBF24]">{paisaMoney(s.duePaisa, sym)}</td>
                          <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{s.dueDate ? fmtDate(s.dueDate, dateFmt) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {reportSubTab === 'collections' && (
              (bakiOverview?.reportCollections.length ?? 0) === 0 ? (
                <Empty>No due collections found in this range.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Receipt #</th>
                        <th>Date</th>
                        <th>Customer</th>
                        <th>Method</th>
                        <th>Note</th>
                        <th className="r">Collected</th>
                        <th className="r">Receipt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(bakiOverview?.reportCollections ?? []).map((c) => (
                        <tr key={c.id} className="cursor-pointer" title="View or print receipt" onClick={() => openSavedReceipt(c.id)}>
                          <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{c.receiptNo}</td>
                          <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtTime(c.createdAt, dateFmt)}</td>
                          <td className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{c.customerName}</td>
                          <td><Badge tone="indigo">{PAY_METHOD_LABELS[c.method] ?? c.method}</Badge></td>
                          <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">{c.note || '—'}</td>
                          <td className="r font-bold tabular-nums text-[#16A34A] dark:text-[#4ADE80]">{paisaMoney(c.amountPaisa, sym)}</td>
                          <td className="r" onClick={(e) => e.stopPropagation()}>
                            <Button size="sm" variant="outline" onClick={() => openSavedReceipt(c.id)}>
                              <Receipt size={13} />
                              Receipt
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {reportSubTab === 'ledger' && (
              (bakiOverview?.reportLedger.length ?? 0) === 0 ? (
                <Empty>No Baki ledger transactions found in this range.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Customer</th>
                        <th>Type</th>
                        <th>Reference</th>
                        <th>Note</th>
                        <th className="r">Debit (+)</th>
                        <th className="r">Credit (-)</th>
                        <th className="r">Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(bakiOverview?.reportLedger ?? []).map((e) => (
                        <tr key={e.id}>
                          <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtTime(e.createdAt, dateFmt)}</td>
                          <td className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{e.customerName}</td>
                          <td><Badge tone={e.creditPaisa > 0 ? 'green' : 'amber'}>{e.entryType}</Badge></td>
                          <td className="font-mono text-xs">{e.referenceId}</td>
                          <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">{e.note}</td>
                          <td className="r tabular-nums text-[#D97706] dark:text-[#FBBF24]">{e.debitPaisa > 0 ? paisaMoney(e.debitPaisa, sym) : '—'}</td>
                          <td className="r tabular-nums text-[#16A34A] dark:text-[#4ADE80]">{e.creditPaisa > 0 ? paisaMoney(e.creditPaisa, sym) : '—'}</td>
                          <td className="r font-bold tabular-nums text-[#0F172A] dark:text-[#F3F4F6]">{paisaMoney(e.balanceAfterPaisa, sym)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </Card>
        </div>
      )}

      {/* Add / Edit Customer Modal */}
      {formOpen && (
        <Modal
          title={editingCustomer ? `Edit Customer — ${editingCustomer.name}` : 'New Baki Customer'}
          onClose={() => setFormOpen(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={submitCustomerForm}>
                {busy ? 'Saving…' : editingCustomer ? 'Save Changes' : 'Create Customer'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Customer Name">
              <input autoFocus className={inputCls} placeholder="e.g. Rahim Store" value={cName} onChange={(e) => setCName(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone Number">
                <input className={inputCls} placeholder="017..." value={cPhone} onChange={(e) => setCPhone(e.target.value)} />
              </Field>
              <Field label={`Credit Limit (${sym}, 0 = Unlimited)`}>
                <input
                  type="number"
                  min="0"
                  step="1"
                  className={inputCls + ' text-right tabular-nums'}
                  value={cLimit}
                  onChange={(e) => setCLimit(e.target.value)}
                />
              </Field>
            </div>
            <Field label="Address">
              <input className={inputCls} placeholder="Market / Area / Shop address" value={cAddr} onChange={(e) => setCAddr(e.target.value)} />
            </Field>

            {!editingCustomer ? (
              <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-3 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">Optional Opening Baki Balance</div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={`Opening Balance (${sym})`}>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className={inputCls + ' text-right tabular-nums'}
                      value={cOpening}
                      onChange={(e) => setCOpening(e.target.value)}
                    />
                  </Field>
                  <Field label="Opening Due Date">
                    <input type="date" className={inputCls} value={cOpeningDue} onChange={(e) => setCOpeningDue(e.target.value)} />
                  </Field>
                </div>
                <Field label="Opening Note">
                  <input className={inputCls} placeholder="Brought forward from previous register" value={cOpeningNote} onChange={(e) => setCOpeningNote(e.target.value)} />
                </Field>
              </div>
            ) : (
              <label className="flex items-center gap-2 text-xs font-medium text-[#0F172A] dark:text-[#F3F4F6] cursor-pointer pt-1">
                <input type="checkbox" className="accent-[#4F46E5]" checked={cActive} onChange={(e) => setCActive(e.target.checked)} />
                Customer account is active
              </label>
            )}
          </div>
        </Modal>
      )}

      {/* Add Opening Balance Modal */}
      {openingTarget && (
        <Modal
          title={`Add Opening Due — ${openingTarget.name}`}
          onClose={() => setOpeningTarget(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpeningTarget(null)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={submitOpeningBalance}>
                {busy ? 'Saving…' : 'Record Opening Baki'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Opening Amount (${sym})`}>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  autoFocus
                  className={inputCls + ' text-right tabular-nums'}
                  placeholder="0.00"
                  value={opAmount}
                  onChange={(e) => setOpAmount(e.target.value)}
                />
              </Field>
              <Field label="Due Date">
                <input type="date" className={inputCls} value={opDueDate} onChange={(e) => setOpDueDate(e.target.value)} />
              </Field>
            </div>
            <Field label="Note">
              <input className={inputCls} placeholder="Previous register balance..." value={opNote} onChange={(e) => setOpNote(e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}

      {/* Collect Due FIFO Modal */}
      {collectTarget && (
        <Modal
          title={`Collect Baki Due — ${collectTarget.name}`}
          onClose={() => setCollectTarget(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setCollectTarget(null)}>
                Cancel
              </Button>
              <Button variant="success" disabled={busy} onClick={submitCollectDue}>
                <HandCoins size={14} />
                {busy ? 'Collecting…' : 'Confirm Collection'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-3 flex items-center justify-between text-xs">
              <div>
                <div className="text-[#64748B] dark:text-[#94A3B8]">Outstanding Baki Balance</div>
                <div className="text-lg font-bold text-[#D97706] dark:text-[#FBBF24] tabular-nums">{paisaMoney(collectTarget.totalDuePaisa, sym)}</div>
              </div>
              <Button size="sm" variant="outline" onClick={() => setColAmount(String(fromPaisa(collectTarget.totalDuePaisa)))}>
                Fill Full Due
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={`Collection Amount (${sym})`}>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  autoFocus
                  className={inputCls + ' text-right tabular-nums font-bold'}
                  value={colAmount}
                  onChange={(e) => setColAmount(e.target.value)}
                />
              </Field>
              <Field label="Payment Method">
                <select className={inputCls} value={colMethod} onChange={(e) => setColMethod(e.target.value as PayMethod)}>
                  {enabledMethods.map((m) => (
                    <option key={m} value={m}>
                      {PAY_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {collectTarget.dueSales.length > 0 && (
              <Field label="Allocation Strategy">
                <select className={inputCls} value={colTargetSaleId} onChange={(e) => setColTargetSaleId(e.target.value)}>
                  <option value="">Auto FIFO (Opening Balance → Oldest Credit Invoice)</option>
                  {collectTarget.dueSales.map((s) => (
                    <option key={s.id} value={s.id}>
                      Prioritize {s.invoiceNumber} (Due {paisaMoney(s.duePaisa, sym)})
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <Field label="Note (Optional)">
              <input className={inputCls} placeholder="Cash received from customer..." value={colNote} onChange={(e) => setColNote(e.target.value)} />
            </Field>

            <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] px-3 py-2 flex items-center justify-between text-xs">
              <span className="text-[#64748B] dark:text-[#94A3B8]">Remaining Due After Payment</span>
              <strong className="text-[#0F172A] dark:text-[#F3F4F6] tabular-nums">
                {paisaMoney(Math.max(0, collectTarget.totalDuePaisa - Math.round((Number(colAmount) || 0) * 100)), sym)}
              </strong>
            </div>
          </div>
        </Modal>
      )}

      {/* Collection Receipt Modal */}
      {receipt && <DueCollectionReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}

      {/* Customer Ledger Drawer/Modal */}
      {ledgerData && (
        <Modal
          title={`Baki Ledger — ${ledgerData.customer.name}`}
          onClose={() => setLedgerData(null)}
          wide
          footer={
            <div className="flex flex-wrap items-center justify-between w-full gap-2">
              <Button variant="outline" size="sm" onClick={exportLedgerCsv}>
                <Download size={13} />
                Export Ledger CSV
              </Button>
              <div className="flex items-center gap-2">
                {canCollect && ledgerData.customer.totalDuePaisa > 0 && (
                  <Button
                    variant="success"
                    size="sm"
                    onClick={() =>
                      openCollectModal({
                        id: ledgerData.customer.id,
                        name: ledgerData.customer.name,
                        phone: ledgerData.customer.phone,
                        totalDuePaisa: ledgerData.customer.totalDuePaisa,
                        overdueDuePaisa: ledgerData.customer.overdueDuePaisa,
                      })
                    }
                  >
                    <HandCoins size={13} />
                    Collect Due ({paisaMoney(ledgerData.customer.totalDuePaisa, sym)})
                  </Button>
                )}
                <Button variant="outline" onClick={() => setLedgerData(null)}>
                  Close
                </Button>
              </div>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-2.5">
                <div className="text-[#64748B] dark:text-[#94A3B8]">Total Baki Due</div>
                <div className={`text-base font-bold tabular-nums ${ledgerData.customer.isOverdue ? 'text-[#DC2626] dark:text-[#F87171]' : 'text-[#D97706] dark:text-[#FBBF24]'}`}>
                  {paisaMoney(ledgerData.customer.totalDuePaisa, sym)}
                </div>
              </div>
              <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-2.5">
                <div className="text-[#64748B] dark:text-[#94A3B8]">Opening Due</div>
                <div className="text-base font-bold text-[#0F172A] dark:text-[#F3F4F6] tabular-nums">{paisaMoney(ledgerData.customer.openingDuePaisa, sym)}</div>
              </div>
              <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-2.5">
                <div className="text-[#64748B] dark:text-[#94A3B8]">Credit Sales Due</div>
                <div className="text-base font-bold text-[#0F172A] dark:text-[#F3F4F6] tabular-nums">{paisaMoney(ledgerData.customer.salesDuePaisa, sym)}</div>
              </div>
              <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-2.5">
                <div className="text-[#64748B] dark:text-[#94A3B8]">Credit Limit</div>
                <div className="text-base font-bold text-[#4F46E5] dark:text-[#818CF8] tabular-nums">
                  {ledgerData.customer.creditLimitPaisa > 0 ? paisaMoney(ledgerData.customer.creditLimitPaisa, sym) : 'Unlimited'}
                </div>
              </div>
            </div>

            <Tabs
              value={ledgerTab}
              onChange={setLedgerTab}
              items={[
                { id: 'entries', label: `Ledger (${ledgerData.ledgerEntries.length})` },
                { id: 'due_sales', label: `Unpaid Bills (${ledgerData.dueSales.length})` },
                { id: 'receipts', label: `Collections (${ledgerData.payments.length})` },
                { id: 'all_sales', label: `All Sales (${ledgerData.sales.length})` },
              ]}
            />

            {ledgerTab === 'entries' && (
              <div className="border border-[#E2E8F0] dark:border-[#262A34] rounded-[8px] overflow-x-auto max-h-[380px]">
                {ledgerData.ledgerEntries.length === 0 ? (
                  <Empty>No ledger entries yet for this customer.</Empty>
                ) : (
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Type</th>
                        <th>Ref</th>
                        <th>Note</th>
                        <th className="r">Debit (+)</th>
                        <th className="r">Credit (-)</th>
                        <th className="r">Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ledgerData.ledgerEntries.map((e) => (
                        <tr key={e.id}>
                          <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtTime(e.createdAt, dateFmt)}</td>
                          <td><Badge tone={e.creditPaisa > 0 ? 'green' : 'amber'}>{e.entryType}</Badge></td>
                          <td className="font-mono text-xs">{e.referenceId}</td>
                          <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">{e.note}</td>
                          <td className="r tabular-nums text-[#D97706] dark:text-[#FBBF24] font-medium">
                            {e.debitPaisa > 0 ? paisaMoney(e.debitPaisa, sym) : '—'}
                          </td>
                          <td className="r tabular-nums text-[#16A34A] dark:text-[#4ADE80] font-medium">
                            {e.creditPaisa > 0 ? paisaMoney(e.creditPaisa, sym) : '—'}
                          </td>
                          <td className="r tabular-nums font-bold text-[#0F172A] dark:text-[#F3F4F6]">{paisaMoney(e.balanceAfterPaisa, sym)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {ledgerTab === 'due_sales' && (
              <div className="border border-[#E2E8F0] dark:border-[#262A34] rounded-[8px] overflow-x-auto max-h-[380px]">
                {ledgerData.dueSales.length === 0 ? (
                  <Empty>No unpaid credit invoices.</Empty>
                ) : (
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Invoice</th>
                        <th>Date</th>
                        <th>Due Date</th>
                        <th className="r">Bill Total</th>
                        <th className="r">Paid</th>
                        <th className="r">Due Remaining</th>
                        <th className="r">Invoice</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ledgerData.dueSales.map((s) => {
                        const paid = s.totalPaisa - s.duePaisa
                        return (
                          <tr key={s.id}>
                            <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{s.invoiceNumber}</td>
                            <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtDate(s.createdAt, dateFmt)}</td>
                            <td className="text-xs">{s.dueDate ? fmtDate(s.dueDate, dateFmt) : '—'}</td>
                            <td className="r tabular-nums">{paisaMoney(s.totalPaisa, sym)}</td>
                            <td className="r tabular-nums text-[#16A34A] dark:text-[#4ADE80]">{paisaMoney(paid, sym)}</td>
                            <td className="r tabular-nums font-bold text-[#D97706] dark:text-[#FBBF24]">{paisaMoney(s.duePaisa, sym)}</td>
                            <td className="r">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={async () => {
                                  setInvoiceSale(await api.getSale(s.id))
                                }}
                              >
                                View
                              </Button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {ledgerTab === 'receipts' && (
              <div className="border border-[#E2E8F0] dark:border-[#262A34] rounded-[8px] overflow-x-auto max-h-[380px]">
                {ledgerData.payments.length === 0 ? (
                  <Empty>No Baki collections recorded yet.</Empty>
                ) : (
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Receipt #</th>
                        <th>Date</th>
                        <th>Method</th>
                        <th>Settled Items</th>
                        <th className="r">Amount</th>
                        <th className="r">Receipt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ledgerData.payments.map((p) => (
                        <tr key={p.id} className="cursor-pointer" title="View or print receipt" onClick={() => openSavedReceipt(p.id)}>
                          <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{p.receiptNo}</td>
                          <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtTime(p.createdAt, dateFmt)}</td>
                          <td><Badge tone="indigo">{PAY_METHOD_LABELS[p.method] ?? p.method}</Badge></td>
                          <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">
                            {(p.allocations ?? [])
                              .map((a) => `${a.sale?.invoiceNumber || a.customerOpening?.note || 'Opening'} (${paisaMoney(a.amountPaisa, sym)})`)
                              .join(', ') || p.note}
                          </td>
                          <td className="r tabular-nums font-bold text-[#16A34A] dark:text-[#4ADE80]">{paisaMoney(p.amountPaisa, sym)}</td>
                          <td className="r" onClick={(e) => e.stopPropagation()}>
                            <Button size="sm" variant="outline" onClick={() => openSavedReceipt(p.id)}>
                              <Receipt size={13} />
                              Receipt
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {ledgerTab === 'all_sales' && (
              <div className="border border-[#E2E8F0] dark:border-[#262A34] rounded-[8px] overflow-x-auto max-h-[380px]">
                {ledgerData.sales.length === 0 ? (
                  <Empty>No sales linked to this customer.</Empty>
                ) : (
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Invoice</th>
                        <th>Date</th>
                        <th>Type</th>
                        <th className="r">Total</th>
                        <th className="r">Due</th>
                        <th className="r">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ledgerData.sales.map((s) => (
                        <tr key={s.id}>
                          <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{s.invoiceNumber}</td>
                          <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtTime(s.createdAt, dateFmt)}</td>
                          <td>
                            <Badge tone={s.duePaisa > 0 ? 'amber' : 'green'}>
                              {s.saleType === 'baki' || s.duePaisa > 0 ? 'Baki' : 'Paid'}
                            </Badge>
                          </td>
                          <td className="r tabular-nums font-semibold">{paisaMoney(s.totalPaisa, sym)}</td>
                          <td className="r tabular-nums text-[#D97706] dark:text-[#FBBF24]">{paisaMoney(s.duePaisa, sym)}</td>
                          <td className="r">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={async () => {
                                setInvoiceSale(await api.getSale(s.id))
                              }}
                            >
                              Invoice
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}

      {invoiceSale && <InvoiceModal sale={invoiceSale} onClose={() => setInvoiceSale(null)} />}
    </div>
  )
}
