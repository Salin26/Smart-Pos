import { useCallback, useEffect, useState } from 'react'
import { Download, Receipt } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ProductImage } from '@/components/ProductImage'
import { useApp } from '@/ctx'
import { api } from '@/lib/api'
import { useTheme } from '@/lib/theme'
import {
  fromMilli,
  fromPaisa,
  milliNum,
  paisaMoney,
  PAY_METHOD_LABELS,
  type DueCollectionReceipt,
  type ReportsResponse,
  type Sale,
} from '@/lib/types'
import { addDays, dayKey, exportCSV, exportExcel, exportPDF, fmtDate, fmtTime } from '@/lib/util'
import { DueCollectionReceiptModal, InvoiceModal } from '@/pages/invoice'
import { Badge, Button, Card, Empty, PageHeader, Stat, Tabs, inputCls } from '@/ui/kit'

type ReportTab =
  | 'daily'
  | 'monthly'
  | 'sales'
  | 'products'
  | 'inventory'
  | 'low_stock'
  | 'credit_sales'
  | 'dues'
  | 'aging'
  | 'collections'
  | 'pnl'

export default function ReportsPage() {
  const { settings, toast } = useApp()
  const { isDark } = useTheme()
  const sym = settings.currencySymbol || '৳'
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'

  const [tab, setTab] = useState<ReportTab>('daily')
  const [from, setFrom] = useState(() => addDays(dayKey(), -29))
  const [to, setTo] = useState(() => dayKey())
  const [data, setData] = useState<ReportsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [invoiceSale, setInvoiceSale] = useState<Sale | null>(null)
  const [receiptModal, setReceiptModal] = useState<DueCollectionReceipt | null>(null)

  const load = useCallback(async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return
    if (from > to) {
      toast('From date must not be after To date', 'err')
      return
    }
    setLoading(true)
    try {
      setData(await api.getReports(from, to))
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setLoading(false)
    }
  }, [from, to, toast])

  useEffect(() => {
    load()
  }, [load])

  const applyPreset = (preset: 'today' | '7d' | '30d' | 'month') => {
    const today = dayKey()
    setTo(today)
    if (preset === 'today') setFrom(today)
    else if (preset === '7d') setFrom(addDays(today, -6))
    else if (preset === '30d') setFrom(addDays(today, -29))
    else setFrom(`${today.slice(0, 7)}-01`)
  }

  const openInvoice = async (saleId: string) => {
    try {
      setInvoiceSale(await api.getSale(saleId))
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }

  const getExportRows = (): (string | number)[][] => {
    if (!data) return []
    if (tab === 'monthly') {
      return [
        ['Month', 'Orders', 'Credit Orders', 'Total Sales', 'Credit Sales', 'Returns', 'Due Collected', 'Net Sales'],
        ...(data.monthlySummary ?? []).map((m) => [
          m.month,
          m.saleCount,
          m.creditSaleCount,
          fromPaisa(m.salesPaisa),
          fromPaisa(m.creditSalesPaisa),
          fromPaisa(m.returnsPaisa),
          fromPaisa(m.dueCollectedPaisa),
          fromPaisa(m.netSalesPaisa),
        ]),
      ]
    }
    if (tab === 'sales') {
      return [
        ['Invoice #', 'Date', 'Customer', 'Type', 'Items', 'Total', 'Paid', 'Due'],
        ...(data.salesHistory ?? []).map((s) => [
          s.invoiceNumber,
          fmtTime(s.createdAt, dateFmt),
          s.customerName,
          s.saleType === 'baki' ? 'Baki' : 'POS',
          s.itemCount,
          fromPaisa(s.totalPaisa),
          fromPaisa(s.paidPaisa),
          fromPaisa(s.duePaisa),
        ]),
      ]
    }
    if (tab === 'products') {
      const header = data.canSeeProfit
        ? ['Product', 'SKU', 'Category', 'Qty Sold', 'Sales', 'Profit']
        : ['Product', 'SKU', 'Category', 'Qty Sold', 'Sales']
      return [
        header,
        ...data.topProducts.map((p) =>
          data.canSeeProfit
            ? [p.name, p.sku, p.categoryName, fromMilli(p.qtyMilli), fromPaisa(p.salesPaisa), fromPaisa(p.profitPaisa)]
            : [p.name, p.sku, p.categoryName, fromMilli(p.qtyMilli), fromPaisa(p.salesPaisa)],
        ),
      ]
    }
    if (tab === 'inventory') {
      return [
        ['Product', 'SKU', 'Category', 'Stock', 'Unit', 'Purchase Price', 'Selling Price', 'Retail Value'],
        ...data.inventoryValuation.map((i) => [
          i.name,
          i.sku,
          i.categoryName,
          fromMilli(i.stockMilli),
          i.unit,
          i.purchasePricePaisa !== undefined && i.purchasePricePaisa !== null ? fromPaisa(i.purchasePricePaisa) : '',
          i.sellingPricePaisa !== undefined ? fromPaisa(i.sellingPricePaisa) : '',
          fromPaisa(i.retailValuePaisa),
        ]),
      ]
    }
    if (tab === 'low_stock') {
      return [
        ['Product', 'SKU', 'Category', 'Current Stock', 'Min Stock', 'Unit', 'Status'],
        ...(data.lowStockItems ?? []).map((i) => [
          i.name,
          i.sku,
          i.categoryName,
          fromMilli(i.stockMilli),
          fromMilli(i.reorderLevelMilli ?? 0),
          i.unit,
          i.stockMilli <= 0 ? 'Out of Stock' : 'Low Stock',
        ]),
      ]
    }
    if (tab === 'credit_sales') {
      return [
        ['Invoice #', 'Date', 'Customer', 'Phone', 'Total', 'Paid', 'Remaining Due', 'Due Date'],
        ...(data.creditSales ?? []).map((s) => [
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
    if (tab === 'dues') {
      return [
        ['Customer', 'Phone', 'Opening Due', 'Sales Due', 'Total Baki', 'Overdue Due', 'Status', 'Oldest Due Date'],
        ...(data.customerDues ?? []).map((c) => [
          c.name,
          c.phone || '',
          fromPaisa(c.openingDuePaisa),
          fromPaisa(c.salesDuePaisa),
          fromPaisa(c.totalDuePaisa),
          fromPaisa(c.overdueDuePaisa),
          c.isOverdue ? 'OVERDUE' : c.totalDuePaisa > 0 ? 'DUE' : 'CLEAR',
          c.oldestDueDate || '',
        ]),
      ]
    }
    if (tab === 'aging') {
      return [
        ['Customer', 'Phone', 'Allowed Days', 'Current (Not Overdue)', '1-30 Days', '31-60 Days', '61-90 Days', '90+ Days', 'Total Due'],
        ...(data.customerDues ?? []).map((c) => [
          c.name,
          c.phone || '',
          c.creditDays ?? settings.defaultCreditDays ?? 15,
          fromPaisa(c.currentPaisa ?? 0),
          fromPaisa(c.days1to30Paisa ?? 0),
          fromPaisa(c.days31to60Paisa ?? 0),
          fromPaisa(c.days61to90Paisa ?? 0),
          fromPaisa(c.days90PlusPaisa ?? 0),
          fromPaisa(c.totalDuePaisa),
        ]),
      ]
    }
    if (tab === 'pnl') {
      const s = data.summary
      return [
        ['Line Item', 'Amount'],
        ['Gross Sales', fromPaisa(s.grossSalesPaisa)],
        ['Discounts', -fromPaisa(s.discountsPaisa)],
        ...((s.taxPaisa ?? 0) > 0 ? [['Tax / VAT Collected', fromPaisa(s.taxPaisa ?? 0)]] : []),
        ['Sales Returns', -fromPaisa(s.returnsPaisa)],
        ['Net Sales', fromPaisa(s.netSalesPaisa)],
        ...(data.canSeeProfit
          ? [
              ['Cost of Goods Sold (COGS)', -fromPaisa(s.cogsPaisa ?? 0)],
              ['Gross Profit', fromPaisa(s.grossProfitPaisa ?? 0)],
            ]
          : []),
        ['Operating Expenses', -fromPaisa(s.expensesPaisa)],
        ...(data.canSeeProfit ? [['Net Profit', fromPaisa(s.netProfitPaisa ?? 0)]] : []),
      ]
    }
    if (tab === 'collections') {
      return [
        ['Receipt #', 'Date', 'Customer', 'Method', 'Amount Collected', 'Note'],
        ...(data.dueCollections ?? []).map((c) => [
          c.receiptNo,
          fmtTime(c.createdAt, dateFmt),
          c.customerName,
          PAY_METHOD_LABELS[c.method] ?? c.method,
          fromPaisa(c.amountPaisa),
          c.note,
        ]),
      ]
    }
    return [
      ['Date', 'Net Sales', 'Expenses', ...(data.canSeeProfit ? ['Profit'] : [])],
      ...data.dailyTrend.map((d) => [
        d.date,
        fromPaisa(d.salesPaisa),
        fromPaisa(d.expensesPaisa),
        ...(data.canSeeProfit ? [fromPaisa(d.profitPaisa)] : []),
      ]),
    ]
  }

  const collectionsTotalPaisa = data
    ? data.summary.collectedByMethod.cashPaisa +
      data.summary.collectedByMethod.cardPaisa +
      data.summary.collectedByMethod.bkashPaisa +
      data.summary.collectedByMethod.nagadPaisa +
      data.summary.collectedByMethod.bankPaisa
    : 0

  return (
    <div className="space-y-3">
      <PageHeader title="Grocery Shop Reports" sub={`Sales, inventory, credit sales, and Baki Khata reports (${from} to ${to})`}>
        <div className="inline-flex rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] p-0.5">
          {(
            [
              ['today', 'Today'],
              ['7d', '7 Days'],
              ['30d', '30 Days'],
              ['month', 'This Month'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => applyPreset(id)}
              className="px-2.5 h-7 text-[11px] font-medium text-[#475569] dark:text-[#CBD5E1] hover:text-[#4F46E5] dark:hover:text-[#A5B4FC] rounded-[6px] hover:bg-[#EEF2FF] dark:hover:bg-[#4F46E5]/16 cursor-pointer"
            >
              {label}
            </button>
          ))}
        </div>
        <input type="date" className={inputCls + ' w-36'} value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" className={inputCls + ' w-36'} value={to} onChange={(e) => setTo(e.target.value)} />
        <Button variant="outline" size="sm" onClick={() => exportCSV(`SmartPOS-${tab}-${from}-${to}`, getExportRows())}>
          <Download size={13} />
          CSV
        </Button>
        <Button variant="outline" size="sm" onClick={() => exportExcel(`SmartPOS-${tab}-${from}-${to}`, getExportRows())}>
          Excel
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => exportPDF(`SMART POS — ${tab.toUpperCase()} (${from} to ${to})`, getExportRows(), `${tab}-${from}-${to}`)}
        >
          PDF
        </Button>
      </PageHeader>

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'daily', label: 'Daily Sales' },
          { id: 'monthly', label: 'Monthly Sales' },
          { id: 'sales', label: `Sales History (${data?.salesHistory?.length ?? 0})` },
          { id: 'products', label: 'Product Sales' },
          { id: 'inventory', label: 'Basic Inventory' },
          { id: 'low_stock', label: `Low Stock (${data?.lowStockItems?.length ?? 0})` },
          { id: 'credit_sales', label: `Credit Sales (${data?.creditSales?.length ?? 0})` },
          { id: 'dues', label: `Outstanding Due (${data?.customerDues?.length ?? 0})` },
          { id: 'aging', label: 'Due Aging' },
          { id: 'collections', label: `Due Collection (${data?.dueCollections?.length ?? 0})` },
          ...(data?.canSeeProfit ? [{ id: 'pnl' as const, label: 'Profit & Loss' }] : []),
        ]}
      />

      {loading || !data ? (
        <Card className="p-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">Loading grocery shop reports…</Card>
      ) : (
        <>
          {tab === 'daily' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <Stat
                  label="Net Sales"
                  value={paisaMoney(data.summary.netSalesPaisa, sym)}
                  sub={`${data.summary.saleCount} completed orders`}
                  tone="indigo"
                />
                <Stat
                  label="POS Collections"
                  value={paisaMoney(collectionsTotalPaisa, sym)}
                  sub={`Credit Sales: ${paisaMoney(data.summary.creditSalesTotalPaisa ?? 0, sym)}`}
                  tone="green"
                />
                <Stat
                  label="Returns"
                  value={paisaMoney(data.summary.returnsPaisa, sym)}
                  sub={`${data.summary.returnCount} return(s) • Disc ${paisaMoney(data.summary.discountsPaisa, sym)}`}
                  tone="amber"
                />
                <Stat
                  label={data.canSeeProfit ? 'Estimated Net Profit' : 'Due Collected'}
                  value={paisaMoney(data.canSeeProfit ? (data.summary.netProfitPaisa ?? 0) : (data.summary.dueCollectedPaisa ?? 0), sym)}
                  sub={
                    data.canSeeProfit
                      ? `COGS ${paisaMoney(data.summary.cogsPaisa ?? 0, sym)} • Gross ${paisaMoney(data.summary.grossProfitPaisa ?? 0, sym)}`
                      : `Outstanding: ${paisaMoney(data.summary.totalReceivablePaisa ?? 0, sym)}`
                  }
                  tone="green"
                />
              </div>

              <Card className="p-3.5">
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6] mb-2">Daily Sales Chart</h3>
                <div className="h-[215px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.dailyTrend.map((d) => ({
                        date: d.date.slice(5),
                        sales: fromPaisa(d.salesPaisa),
                        profit: d.profitPaisa !== null ? fromPaisa(d.profitPaisa) : 0,
                      }))}
                    >
                      <CartesianGrid stroke={isDark ? '#262A34' : '#F1F5F9'} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" tick={{ fill: isDark ? '#94A3B8' : '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: isDark ? '#94A3B8' : '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        cursor={{ fill: isDark ? 'rgba(99,102,241,0.10)' : 'rgba(79,70,229,0.06)' }}
                        contentStyle={{
                          backgroundColor: isDark ? '#1A1D24' : '#FFFFFF',
                          border: `1px solid ${isDark ? '#303543' : '#E5E9F0'}`,
                          color: isDark ? '#F3F4F6' : '#0F172A',
                          borderRadius: 10,
                          fontSize: 12,
                          boxShadow: isDark ? '0 10px 28px rgba(0,0,0,0.45)' : '0 8px 24px rgba(15,23,42,0.08)',
                        }}
                      />
                      <Bar dataKey="sales" name="Net Sales" fill="#6366F1" radius={[6, 6, 0, 0]} />
                      {data.canSeeProfit && <Bar dataKey="profit" name="Est. Profit" fill={isDark ? '#22C55E' : '#16A34A'} radius={[6, 6, 0, 0]} />}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card className="overflow-hidden">
                {data.dailyTrend.length === 0 ? (
                  <Empty>No daily sales records in this date range.</Empty>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th className="r">Net Sales</th>
                          <th className="r">Expenses</th>
                          {data.canSeeProfit && <th className="r">Estimated Profit</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {data.dailyTrend.map((d) => (
                          <tr key={d.date}>
                            <td className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{fmtDate(d.date, dateFmt)}</td>
                            <td className="r font-semibold tabular-nums">{paisaMoney(d.salesPaisa, sym)}</td>
                            <td className="r tabular-nums text-[#64748B] dark:text-[#94A3B8]">{paisaMoney(d.expensesPaisa, sym)}</td>
                            {data.canSeeProfit && (
                              <td className="r font-semibold tabular-nums text-[#16A34A] dark:text-[#4ADE80]">{paisaMoney(d.profitPaisa ?? 0, sym)}</td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}

          {tab === 'monthly' && (
            <Card className="overflow-hidden">
              {(data.monthlySummary ?? []).length === 0 ? (
                <Empty>No monthly sales records found in this date range.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Month</th>
                        <th className="r">Orders</th>
                        <th className="r">Credit Orders</th>
                        <th className="r">Gross Sales</th>
                        <th className="r">Credit Sales</th>
                        <th className="r">Returns</th>
                        <th className="r">Due Collected</th>
                        <th className="r">Net Sales</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.monthlySummary ?? []).map((m) => (
                        <tr key={m.month}>
                          <td className="font-semibold text-[#0F172A] dark:text-[#F3F4F6] font-mono">{m.month}</td>
                          <td className="r tabular-nums">{m.saleCount}</td>
                          <td className="r tabular-nums">{m.creditSaleCount}</td>
                          <td className="r tabular-nums">{paisaMoney(m.salesPaisa, sym)}</td>
                          <td className="r tabular-nums text-[#D97706] dark:text-[#FBBF24]">{paisaMoney(m.creditSalesPaisa, sym)}</td>
                          <td className="r tabular-nums text-[#DC2626] dark:text-[#F87171]">{paisaMoney(m.returnsPaisa, sym)}</td>
                          <td className="r tabular-nums text-[#16A34A] dark:text-[#4ADE80]">{paisaMoney(m.dueCollectedPaisa, sym)}</td>
                          <td className="r font-bold tabular-nums text-[#4F46E5] dark:text-[#818CF8]">{paisaMoney(m.netSalesPaisa, sym)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {tab === 'sales' && (
            <Card className="overflow-hidden">
              {(data.salesHistory ?? []).length === 0 ? (
                <Empty>No completed sales in selected date range.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Invoice #</th>
                        <th>Date</th>
                        <th>Customer</th>
                        <th>Type</th>
                        <th className="r">Items</th>
                        <th className="r">Total</th>
                        <th className="r">Paid</th>
                        <th className="r">Due</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.salesHistory ?? []).map((s) => (
                        <tr key={s.id} className="cursor-pointer" title="Open invoice" onClick={() => openInvoice(s.id)}>
                          <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{s.invoiceNumber}</td>
                          <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtTime(s.createdAt, dateFmt)}</td>
                          <td>
                            <div className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{s.customerName}</div>
                            {s.customerPhone && <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{s.customerPhone}</div>}
                          </td>
                          <td>
                            <Badge tone={s.saleType === 'baki' ? 'amber' : 'indigo'}>{s.saleType === 'baki' ? 'Baki' : 'POS'}</Badge>
                          </td>
                          <td className="r tabular-nums text-xs">{s.itemCount}</td>
                          <td className="r font-semibold tabular-nums">{paisaMoney(s.totalPaisa, sym)}</td>
                          <td className="r tabular-nums">
                            <div className="text-[#16A34A] dark:text-[#4ADE80] font-medium">{paisaMoney(s.paidPaisa, sym)}</div>
                            {(s.paidCashPaisa ?? 0) > 0 && (
                              <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">Cash: {paisaMoney(s.paidCashPaisa ?? 0, sym)}</div>
                            )}
                          </td>
                          <td className="r tabular-nums text-[#D97706] dark:text-[#FBBF24]">{s.duePaisa > 0 ? paisaMoney(s.duePaisa, sym) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {tab === 'products' && (
            <Card className="overflow-hidden">
              {data.topProducts.length === 0 ? (
                <Empty>No product sales in selected range.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>SKU</th>
                        <th>Category</th>
                        <th className="r">Qty Sold</th>
                        <th className="r">Sales</th>
                        {data.canSeeProfit && <th className="r">Gross Profit</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {data.topProducts.map((p) => (
                        <tr key={p.productId}>
                          <td className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{p.name}</td>
                          <td className="font-mono text-xs">{p.sku}</td>
                          <td><Badge tone="indigo">{p.categoryName}</Badge></td>
                          <td className="r tabular-nums">{milliNum(p.qtyMilli)}</td>
                          <td className="r font-semibold tabular-nums">{paisaMoney(p.salesPaisa, sym)}</td>
                          {data.canSeeProfit && (
                            <td className="r text-[#16A34A] dark:text-[#4ADE80] font-medium tabular-nums">{paisaMoney(p.profitPaisa ?? 0, sym)}</td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {tab === 'inventory' && (
            <Card className="overflow-hidden">
              {data.inventoryValuation.length === 0 ? (
                <Empty>No inventory items found.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>SKU</th>
                        <th>Category</th>
                        <th className="r">Current Stock</th>
                        <th className="r">Purchase Price</th>
                        <th className="r">Selling Price</th>
                        <th className="r">Retail Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.inventoryValuation.map((i) => (
                        <tr key={i.productId}>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <ProductImage name={i.name} imageUrl={i.imageUrl ?? null} className="w-8 h-8 rounded-[6px] shrink-0" iconSize={14} />
                              <span className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{i.name}</span>
                            </div>
                          </td>
                          <td className="font-mono text-xs">{i.sku}</td>
                          <td><Badge tone="indigo">{i.categoryName}</Badge></td>
                          <td className="r tabular-nums">{milliNum(i.stockMilli)} {i.unit}</td>
                          <td className="r tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                            {i.purchasePricePaisa !== undefined && i.purchasePricePaisa !== null ? paisaMoney(i.purchasePricePaisa, sym) : '—'}
                          </td>
                          <td className="r tabular-nums">
                            {i.sellingPricePaisa !== undefined ? paisaMoney(i.sellingPricePaisa, sym) : '—'}
                          </td>
                          <td className="r font-semibold text-[#4F46E5] dark:text-[#818CF8] tabular-nums">{paisaMoney(i.retailValuePaisa, sym)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {tab === 'low_stock' && (
            <Card className="overflow-hidden">
              {(data.lowStockItems ?? []).length === 0 ? (
                <Empty>All active grocery items are adequately stocked.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>SKU</th>
                        <th>Category</th>
                        <th className="r">Current Stock</th>
                        <th className="r">Minimum Level</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.lowStockItems ?? []).map((i) => (
                        <tr key={i.productId}>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <ProductImage name={i.name} imageUrl={i.imageUrl ?? null} className="w-8 h-8 rounded-[6px] shrink-0" iconSize={14} />
                              <span className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{i.name}</span>
                            </div>
                          </td>
                          <td className="font-mono text-xs">{i.sku}</td>
                          <td>{i.categoryName}</td>
                          <td className="r tabular-nums font-bold">{milliNum(i.stockMilli)} {i.unit}</td>
                          <td className="r tabular-nums text-[#64748B] dark:text-[#94A3B8]">{milliNum(i.reorderLevelMilli ?? 0)} {i.unit}</td>
                          <td>
                            <Badge tone={i.stockMilli <= 0 ? 'red' : 'amber'}>
                              {i.stockMilli <= 0 ? 'Out of Stock' : 'Low Stock'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {tab === 'credit_sales' && (
            <Card className="overflow-hidden">
              {(data.creditSales ?? []).length === 0 ? (
                <Empty>No Baki credit sales in selected date range.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Invoice #</th>
                        <th>Date</th>
                        <th>Customer</th>
                        <th className="r">Bill Total</th>
                        <th className="r">Paid</th>
                        <th className="r">Remaining Due</th>
                        <th>Due Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.creditSales ?? []).map((s) => (
                        <tr key={s.id} className="cursor-pointer" title="Open invoice" onClick={() => openInvoice(s.id)}>
                          <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{s.invoiceNumber}</td>
                          <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtTime(s.createdAt, dateFmt)}</td>
                          <td>
                            <div className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{s.customerName}</div>
                            {s.customerPhone && <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{s.customerPhone}</div>}
                          </td>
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
              )}
            </Card>
          )}

          {tab === 'dues' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Stat
                  label="Total Outstanding Due"
                  value={paisaMoney(data.summary.totalReceivablePaisa ?? 0, sym)}
                  sub="All unpaid customer dues"
                  tone={(data.summary.totalReceivablePaisa ?? 0) > 0 ? 'amber' : 'green'}
                />
                <Stat
                  label="Overdue Baki"
                  value={paisaMoney(data.summary.overdueDuePaisa ?? 0, sym)}
                  sub="Past due date"
                  tone={(data.summary.overdueDuePaisa ?? 0) > 0 ? 'red' : 'green'}
                />
                <Stat
                  label="Due Collected (Range)"
                  value={paisaMoney(data.summary.dueCollectedPaisa ?? 0, sym)}
                  sub={`Collected ${from} to ${to}`}
                  tone="green"
                />
              </div>

              <Card className="overflow-hidden">
                {(data.customerDues ?? []).length === 0 ? (
                  <Empty>No customer accounts found.</Empty>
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
                          <th>Oldest Due</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.customerDues ?? []).map((c) => (
                          <tr key={c.customerId}>
                            <td className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{c.name}</td>
                            <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">{c.phone || '—'}</td>
                            <td className="r tabular-nums">{paisaMoney(c.openingDuePaisa, sym)}</td>
                            <td className="r tabular-nums">{paisaMoney(c.salesDuePaisa, sym)}</td>
                            <td className="r font-bold text-[#0F172A] dark:text-[#F3F4F6] tabular-nums">{paisaMoney(c.totalDuePaisa, sym)}</td>
                            <td className="r font-semibold text-[#EF4444] dark:text-[#F87171] tabular-nums">
                              {c.overdueDuePaisa > 0 ? paisaMoney(c.overdueDuePaisa, sym) : '—'}
                            </td>
                            <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                              {c.oldestDueDate ? fmtDate(c.oldestDueDate, dateFmt) : '—'}
                            </td>
                            <td>
                              <Badge tone={c.isOverdue ? 'red' : c.totalDuePaisa > 0 ? 'amber' : 'green'}>
                                {c.isOverdue ? 'Overdue' : c.totalDuePaisa > 0 ? 'Due' : 'Clear'}
                              </Badge>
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

          {tab === 'collections' && (
            <Card className="overflow-hidden">
              {(data.dueCollections ?? []).length === 0 ? (
                <Empty>No Baki due collections recorded in selected date range.</Empty>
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
                        <th className="r">Amount Collected</th>
                        <th className="r">Receipt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.dueCollections ?? []).map((c) => (
                        <tr
                          key={c.id}
                          className="cursor-pointer"
                          title="View or print receipt"
                          onClick={async () => {
                            try {
                              setReceiptModal(await api.getDueCollectionReceipt(c.id))
                            } catch (err) {
                              toast((err as Error).message, 'err')
                            }
                          }}
                        >
                          <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{c.receiptNo}</td>
                          <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtTime(c.createdAt, dateFmt)}</td>
                          <td>
                            <div className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{c.customerName}</div>
                            {c.customerPhone && <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{c.customerPhone}</div>}
                          </td>
                          <td><Badge tone="indigo">{PAY_METHOD_LABELS[c.method] ?? c.method}</Badge></td>
                          <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">{c.note || '—'}</td>
                          <td className="r font-bold text-[#16A34A] dark:text-[#4ADE80] tabular-nums">{paisaMoney(c.amountPaisa, sym)}</td>
                          <td className="r" onClick={(e) => e.stopPropagation()}>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                try {
                                  setReceiptModal(await api.getDueCollectionReceipt(c.id))
                                } catch (err) {
                                  toast((err as Error).message, 'err')
                                }
                              }}
                            >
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
          )}
          {tab === 'aging' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <Stat
                  label="Current (Not Due)"
                  value={paisaMoney(data.agingSummary?.currentPaisa ?? 0, sym)}
                  sub="Within due date"
                  tone="green"
                />
                <Stat
                  label="1–30 Days Overdue"
                  value={paisaMoney(data.agingSummary?.days1to30Paisa ?? 0, sym)}
                  sub="Follow-up needed"
                  tone={(data.agingSummary?.days1to30Paisa ?? 0) > 0 ? 'amber' : 'green'}
                />
                <Stat
                  label="31–60 Days Overdue"
                  value={paisaMoney(data.agingSummary?.days31to60Paisa ?? 0, sym)}
                  sub="31 to 60 days"
                  tone={(data.agingSummary?.days31to60Paisa ?? 0) > 0 ? 'amber' : 'green'}
                />
                <Stat
                  label="61–90 Days Overdue"
                  value={paisaMoney(data.agingSummary?.days61to90Paisa ?? 0, sym)}
                  sub="61 to 90 days"
                  tone={(data.agingSummary?.days61to90Paisa ?? 0) > 0 ? 'red' : 'green'}
                />
                <Stat
                  label="90+ Days Overdue"
                  value={paisaMoney(data.agingSummary?.days90PlusPaisa ?? 0, sym)}
                  sub="Critical overdue"
                  tone={(data.agingSummary?.days90PlusPaisa ?? 0) > 0 ? 'red' : 'green'}
                />
                <Stat
                  label="Total Receivables"
                  value={paisaMoney(data.agingSummary?.totalDuePaisa ?? 0, sym)}
                  sub={`${(data.customerDues ?? []).length} customer(s)`}
                  tone="indigo"
                />
              </div>

              <Card className="overflow-hidden">
                {(data.customerDues ?? []).length === 0 ? (
                  <Empty>No outstanding customer dues to age.</Empty>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Customer</th>
                          <th className="r">Due Days Rule</th>
                          <th className="r">Current</th>
                          <th className="r">1–30d</th>
                          <th className="r">31–60d</th>
                          <th className="r">61–90d</th>
                          <th className="r">90+d</th>
                          <th className="r">Total Due</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.customerDues ?? []).map((c) => (
                          <tr key={c.customerId}>
                            <td>
                              <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{c.name}</div>
                              <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{c.phone || '—'}</div>
                            </td>
                            <td className="r tabular-nums text-xs text-[#64748B] dark:text-[#94A3B8]">
                              {c.creditDays ?? settings.defaultCreditDays ?? 15}d
                            </td>
                            <td className="r tabular-nums text-[#16A34A] dark:text-[#4ADE80]">{paisaMoney(c.currentPaisa ?? 0, sym)}</td>
                            <td className="r tabular-nums text-[#D97706] dark:text-[#FBBF24]">{paisaMoney(c.days1to30Paisa ?? 0, sym)}</td>
                            <td className="r tabular-nums text-[#D97706] dark:text-[#FBBF24]">{paisaMoney(c.days31to60Paisa ?? 0, sym)}</td>
                            <td className="r tabular-nums text-[#DC2626] dark:text-[#F87171]">{paisaMoney(c.days61to90Paisa ?? 0, sym)}</td>
                            <td className="r tabular-nums font-semibold text-[#B91C1C] dark:text-[#F87171]">
                              {paisaMoney(c.days90PlusPaisa ?? 0, sym)}
                            </td>
                            <td className="r font-bold tabular-nums text-[#0F172A] dark:text-[#F3F4F6]">{paisaMoney(c.totalDuePaisa, sym)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}

          {tab === 'pnl' && data.canSeeProfit && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Stat label="Net Sales" value={paisaMoney(data.summary.netSalesPaisa, sym)} sub={`${data.summary.saleCount} completed orders`} tone="indigo" />
                <Stat label="Cost of Goods Sold" value={paisaMoney(data.summary.cogsPaisa ?? 0, sym)} sub="FIFO batch cost" tone="amber" />
                <Stat label="Gross Profit" value={paisaMoney(data.summary.grossProfitPaisa ?? 0, sym)} sub="Net sales minus COGS" tone="green" />
                <Stat
                  label="Net Profit"
                  value={paisaMoney(data.summary.netProfitPaisa ?? 0, sym)}
                  sub={`Expenses: ${paisaMoney(data.summary.expensesPaisa, sym)}`}
                  tone={(data.summary.netProfitPaisa ?? 0) >= 0 ? 'green' : 'red'}
                />
              </div>

              <div className="grid lg:grid-cols-2 gap-4">
                <Card className="overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] font-bold text-sm text-[#0F172A] dark:text-[#F3F4F6]">
                    Profit &amp; Loss Statement ({from} to {to})
                  </div>
                  <div className="overflow-x-auto">
                    <table className="tbl">
                    <tbody>
                      <tr>
                        <td className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">Gross Sales</td>
                        <td className="r tabular-nums font-semibold">{paisaMoney(data.summary.grossSalesPaisa, sym)}</td>
                      </tr>
                      <tr>
                        <td className="text-[#475569] dark:text-[#CBD5E1]">Less: Discounts Given</td>
                        <td className="r tabular-nums text-[#D97706] dark:text-[#FBBF24]">-{paisaMoney(data.summary.discountsPaisa, sym)}</td>
                      </tr>
                      {(data.summary.taxPaisa ?? 0) > 0 && (
                        <tr>
                          <td className="text-[#475569] dark:text-[#CBD5E1]">Plus: Tax / VAT Collected</td>
                          <td className="r tabular-nums text-[#0F172A] dark:text-[#F3F4F6]">+{paisaMoney(data.summary.taxPaisa ?? 0, sym)}</td>
                        </tr>
                      )}
                      <tr>
                        <td className="text-[#475569] dark:text-[#CBD5E1]">Less: Sales Returns</td>
                        <td className="r tabular-nums text-[#DC2626] dark:text-[#F87171]">-{paisaMoney(data.summary.returnsPaisa, sym)}</td>
                      </tr>
                      <tr className="bg-[#F8FAFC] dark:bg-[#1A1D24]">
                        <td className="font-bold text-[#0F172A] dark:text-[#F3F4F6]">Net Sales Revenue</td>
                        <td className="r tabular-nums font-bold text-[#4F46E5] dark:text-[#818CF8]">{paisaMoney(data.summary.netSalesPaisa, sym)}</td>
                      </tr>
                      <tr>
                        <td className="text-[#475569] dark:text-[#CBD5E1]">Less: Cost of Goods Sold (COGS)</td>
                        <td className="r tabular-nums text-[#DC2626] dark:text-[#F87171]">-{paisaMoney(data.summary.cogsPaisa ?? 0, sym)}</td>
                      </tr>
                      <tr className="bg-[#F8FAFC] dark:bg-[#1A1D24]">
                        <td className="font-bold text-[#0F172A] dark:text-[#F3F4F6]">Gross Profit</td>
                        <td className="r tabular-nums font-bold text-[#16A34A] dark:text-[#4ADE80]">
                          {paisaMoney(data.summary.grossProfitPaisa ?? 0, sym)}
                        </td>
                      </tr>
                      <tr>
                        <td className="text-[#475569] dark:text-[#CBD5E1]">Less: Operating Expenses</td>
                        <td className="r tabular-nums text-[#DC2626] dark:text-[#F87171]">-{paisaMoney(data.summary.expensesPaisa, sym)}</td>
                      </tr>
                      <tr className="bg-[#EEF2FF] dark:bg-[#4F46E5]/16">
                        <td className="font-bold text-[#3730A3] dark:text-[#A5B4FC]">Estimated Net Profit</td>
                        <td
                          className={`r tabular-nums font-bold ${
                            (data.summary.netProfitPaisa ?? 0) >= 0 ? 'text-[#16A34A] dark:text-[#4ADE80]' : 'text-[#DC2626] dark:text-[#F87171]'
                          }`}
                        >
                          {paisaMoney(data.summary.netProfitPaisa ?? 0, sym)}
                        </td>
                      </tr>
                    </tbody>
                    </table>
                  </div>
                </Card>

                <Card className="overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] font-bold text-sm text-[#0F172A] dark:text-[#F3F4F6]">
                    Expense Breakdown by Category
                  </div>
                  {data.expenseBreakdown.length === 0 ? (
                    <Empty>No expenses recorded in this date range.</Empty>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="tbl">
                      <thead>
                        <tr>
                          <th>Category</th>
                          <th className="r">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.expenseBreakdown.map((e) => (
                          <tr key={e.category}>
                            <td className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{e.category}</td>
                            <td className="r tabular-nums font-semibold text-[#DC2626] dark:text-[#F87171]">{paisaMoney(e.amountPaisa, sym)}</td>
                          </tr>
                        ))}
                      </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              </div>
            </div>
          )}
        </>
      )}

      {invoiceSale && <InvoiceModal sale={invoiceSale} onClose={() => setInvoiceSale(null)} />}
      {receiptModal && <DueCollectionReceiptModal receipt={receiptModal} onClose={() => setReceiptModal(null)} />}
    </div>
  )
}
