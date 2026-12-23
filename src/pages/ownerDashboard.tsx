import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Boxes,
  Calendar,
  Package,
  Receipt,
  RefreshCw,
  ShoppingCart,
  Wallet,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ProductImage } from '@/components/ProductImage'
import { useApp } from '@/ctx'
import { api } from '@/lib/api'
import { useTheme } from '@/lib/theme'
import {
  fromPaisa,
  milliNum,
  paisaMoney,
  type OwnerOverviewResponse,
  type Sale,
} from '@/lib/types'
import { fmtTime } from '@/lib/util'
import { InvoiceModal } from '@/pages/invoice'
import { Badge, Button, Card, Empty, PageHeader, Stat } from '@/ui/kit'

export default function OwnerDashboard() {
  const { settings, go, toast } = useApp()
  const { isDark } = useTheme()
  const sym = settings.currencySymbol || '৳'
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'

  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily')
  const [data, setData] = useState<OwnerOverviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [invoiceSale, setInvoiceSale] = useState<Sale | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setData(await api.getOwnerOverview(period))
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setLoading(false)
    }
  }, [period, toast])

  useEffect(() => {
    load()
  }, [load])

  const openInvoice = async (saleId: string) => {
    try {
      setInvoiceSale(await api.getSale(saleId))
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }

  const kpis = data?.kpis
  const inv = data?.inventoryOverview
  const perf = data?.businessPerformance

  return (
    <div className="space-y-3.5">
      <PageHeader
        title="Dashboard"
        sub={`${settings.shopName || 'SMART POS'} • Live grocery sales, stock levels, and Baki due summary`}
      >
        <Button size="sm" onClick={() => go('/owner/pos')}>
          <ShoppingCart size={14} />
          New Sale (POS)
        </Button>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw size={13} />
          Refresh
        </Button>
      </PageHeader>

      {/* Essential 6 Grocery Shop KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
        <Stat
          label="Today's Sales"
          value={paisaMoney(kpis?.todayRevenuePaisa ?? 0, sym)}
          sub={`${kpis?.todayOrders ?? 0} order(s) today`}
          tone="green"
          icon={<ShoppingCart size={15} />}
        />
        <Stat
          label="Monthly Sales"
          value={paisaMoney(kpis?.monthlyRevenuePaisa ?? 0, sym)}
          sub={`${kpis?.monthlyOrders ?? 0} order(s) this month`}
          tone="indigo"
          icon={<Calendar size={15} />}
        />
        <Stat
          label="Total Products"
          value={String(kpis?.totalProducts ?? 0)}
          sub="Active grocery SKUs"
          tone="indigo"
          icon={<Package size={15} />}
        />
        <Stat
          label="Total Stock"
          value={milliNum(kpis?.totalStockQtyMilli ?? inv?.totalStockQtyMilli ?? 0)}
          sub={`Retail value ${paisaMoney(inv?.stockRetailValuePaisa ?? 0, sym)}`}
          tone="indigo"
          icon={<Boxes size={15} />}
        />
        <div className="cursor-pointer" onClick={() => go('/owner/inventory')}>
          <Stat
            label="Low Stock Products"
            value={String(kpis?.lowStockCount ?? 0)}
            sub={`${inv?.outOfStockCount ?? 0} out of stock`}
            tone={(kpis?.lowStockCount ?? 0) > 0 ? 'amber' : 'green'}
            icon={<AlertTriangle size={15} />}
          />
        </div>
        <div className="cursor-pointer" onClick={() => go('/owner/baki-khata')}>
          <Stat
            label="Total Outstanding Due"
            value={paisaMoney(kpis?.totalReceivablePaisa ?? 0, sym)}
            sub={
              kpis?.overdueCustomersCount
                ? `${kpis.overdueCustomersCount} overdue customer(s)`
                : `Collected today ${paisaMoney(kpis?.todayDueCollectedPaisa ?? 0, sym)}`
            }
            tone={(kpis?.totalReceivablePaisa ?? 0) > 0 ? 'amber' : 'green'}
            icon={<Wallet size={15} />}
          />
        </div>
      </div>

      {/* Basic Sales Overview Chart + Low Stock Products */}
      <div className="grid lg:grid-cols-3 gap-3 items-stretch">
        <Card className="lg:col-span-2 p-3.5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Sales Overview</h2>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">Real sales trend across your grocery store</p>
            </div>
            <div className="inline-flex rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-0.5">
              {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-2.5 h-7 rounded-[6px] text-xs font-semibold capitalize transition cursor-pointer ${
                    period === p
                      ? 'bg-white dark:bg-[#272D3B] text-[#4F46E5] dark:text-[#F3F4F6] border border-[#C7D2FE] dark:border-[#3A4052] shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.45)]'
                      : 'text-[#64748B] dark:text-[#9BA3B4] hover:text-[#0F172A] dark:hover:text-[#F3F4F6]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="h-[215px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={(data?.salesAnalytics ?? []).map((a) => ({
                  label: a.label.length === 10 ? a.label.slice(5) : a.label,
                  sales: fromPaisa(a.salesPaisa),
                }))}
              >
                <defs>
                  <linearGradient id="grocerySalesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#4F46E5" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={isDark ? '#262A34' : '#F1F5F9'} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: isDark ? '#94A3B8' : '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: isDark ? '#94A3B8' : '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} width={58} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#1A1D24' : '#FFFFFF',
                    border: `1px solid ${isDark ? '#303543' : '#E5E9F0'}`,
                    color: isDark ? '#F3F4F6' : '#0F172A',
                    borderRadius: 10,
                    fontSize: 12,
                    boxShadow: isDark ? '0 10px 28px rgba(0,0,0,0.45)' : '0 8px 24px rgba(15,23,42,0.08)',
                  }}
                />
                <Area type="monotone" dataKey="sales" name={`Sales (${sym})`} stroke="#6366F1" strokeWidth={2.2} fill="url(#grocerySalesGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="overflow-hidden flex flex-col h-full">
          <div className="px-4 py-2.5 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
              <AlertTriangle size={15} className="text-[#D97706] dark:text-[#FBBF24]" />
              Low Stock Alerts ({kpis?.lowStockCount ?? 0})
            </div>
            <Button variant="ghost" size="sm" onClick={() => go('/owner/inventory')}>
              Restock
            </Button>
          </div>
          {(data?.lowStockAlerts ?? []).length === 0 ? (
            <div className="flex-1 grid place-items-center">
              <Empty>All active grocery items are adequately stocked.</Empty>
            </div>
          ) : (
            <div className="divide-y divide-[#F1F5F9] dark:divide-[#1E222B] max-h-[235px] overflow-auto">
              {(data?.lowStockAlerts ?? []).slice(0, 8).map((item) => (
                <div key={item.id} className="px-4 py-2 flex items-center justify-between gap-2.5 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProductImage name={item.name} imageUrl={item.imageUrl} className="size-8 rounded-[6px] shrink-0" iconSize={13} />
                    <div className="min-w-0">
                      <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6] truncate">{item.name}</div>
                      <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
                        {item.categoryName} • Min {milliNum(item.reorderLevelMilli)} {item.unit}
                      </div>
                    </div>
                  </div>
                  <Badge tone={item.stockMilli <= 0 ? 'red' : 'amber'}>
                    {milliNum(item.stockMilli)} {item.unit}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Recent Sales */}
      <Card className="overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">
            <Receipt size={15} className="text-[#4F46E5] dark:text-[#818CF8]" />
            Recent Sales
          </div>
          <Button variant="ghost" size="sm" onClick={() => go('/owner/pos', { tab: 'sales' })}>
            View All Sales
          </Button>
        </div>
        {(perf?.recentTransactions ?? []).length === 0 ? (
          <Empty>No sales recorded yet. Start a bill from POS / Sales.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Customer</th>
                  <th>Time</th>
                  <th className="r">Paid</th>
                  <th className="r">Due</th>
                  <th className="r">Total</th>
                </tr>
              </thead>
              <tbody>
                {(perf?.recentTransactions ?? []).map((tx) => (
                  <tr key={tx.id} className="cursor-pointer" onClick={() => openInvoice(tx.id)}>
                    <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{tx.invoiceNumber}</td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{tx.customerName}</span>
                        {(tx.duePaisa ?? 0) > 0 && <Badge tone="amber">Baki</Badge>}
                      </div>
                      <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{tx.itemCount} item(s)</div>
                    </td>
                    <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtTime(tx.createdAt, dateFmt)}</td>
                    <td className="r text-xs text-[#16A34A] dark:text-[#4ADE80] font-medium tabular-nums">{paisaMoney(tx.paidPaisa, sym)}</td>
                    <td className="r text-xs text-[#B45309] dark:text-[#FBBF24] font-medium tabular-nums">
                      {(tx.duePaisa ?? 0) > 0 ? paisaMoney(tx.duePaisa, sym) : '—'}
                    </td>
                    <td className="r font-semibold tabular-nums">{paisaMoney(tx.totalPaisa, sym)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {invoiceSale && <InvoiceModal sale={invoiceSale} onClose={() => setInvoiceSale(null)} />}
    </div>
  )
}
