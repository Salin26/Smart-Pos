import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Database,
  Plus,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useApp } from '@/ctx'
import { api } from '@/lib/api'
import { useTheme } from '@/lib/theme'
import {
  fromPaisa,
  milliNum,
  paisaMoney,
  type DashboardResponse,
  type Sale,
} from '@/lib/types'
import { fmtTime } from '@/lib/util'
import { ProductImage } from '@/components/ProductImage'
import { InvoiceModal } from '@/pages/invoice'
import { Badge, Button, Card, Empty, PageHeader, Stat } from '@/ui/kit'
import { AnimatedNumber, Skeleton, StaggerGrid, StaggerItem } from '@/ui/motion'

export default function Dashboard() {
  const { settings, alerts, go, toast, hasPerm, refreshAlerts } = useApp()
  const { isDark } = useTheme()
  const sym = settings.currencySymbol || '৳'
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'
  const canProfit = hasPerm('reports.profit')
  const canDemoManage = hasPerm('backup.manage')

  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<DashboardResponse | null>(null)
  const [invoiceSale, setInvoiceSale] = useState<Sale | null>(null)
  const [demoBusy, setDemoBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const dash = await api.getDashboard()
      setData(dash)
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const openInvoice = async (saleId: string) => {
    try {
      const fullSale = await api.getSale(saleId)
      setInvoiceSale(fullSale)
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }

  const handleSeedDemo = async () => {
    setDemoBusy(true)
    try {
      const res = await api.seedDemoData()
      toast(res.message)
      await Promise.all([load(), refreshAlerts()])
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setDemoBusy(false)
    }
  }

  const kpis = data?.kpis
  const chartData = (data?.weeklySales ?? []).map((d) => ({
    label: d.date.slice(5),
    sales: fromPaisa(d.salesPaisa),
    orders: d.orders,
    profit: d.profitPaisa !== null ? fromPaisa(d.profitPaisa) : undefined,
  }))

  return (
    <div className="space-y-5">
      <PageHeader title="Store Dashboard" sub="Daily retail sales, stock health, and store operations overview">
        {hasPerm('inventory.adjust') && (
          <Button variant="outline" onClick={() => go('/inventory')}>
            <Boxes size={14} />
            Inventory
          </Button>
        )}
        {hasPerm('pos.sell') && (
          <Button onClick={() => go('/pos')}>
            <Plus size={14} />
            New Sale
          </Button>
        )}
      </PageHeader>

      {!loading && data && !data.hasDemoData && data.kpis.totalProducts === 0 && canDemoManage && (
        <div className="rounded-[10px] border border-[#E2E8F0] dark:border-[#262A34] bg-white dark:bg-[#14161B] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[#475569] dark:text-[#CBD5E1]">
            <Database size={16} className="text-[#4F46E5] dark:text-[#818CF8] shrink-0" />
            <span>Your catalog is currently empty. You can load the 30-product starter retail catalog anytime.</span>
          </div>
          <Button size="sm" disabled={demoBusy} onClick={handleSeedDemo}>
            {demoBusy ? 'Loading Starter Catalog…' : 'Load 30 Starter Products'}
          </Button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <StaggerGrid className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
          <StaggerItem>
            <Stat
              label="Today's Sales"
              value={
                <AnimatedNumber
                  value={fromPaisa(kpis?.todaySalesPaisa ?? 0)}
                  format={(n) => `${sym}${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                />
              }
              sub={`${kpis?.todayOrders ?? 0} orders today`}
              tone="indigo"
              icon={<ShoppingCart size={15} />}
            />
          </StaggerItem>

          <StaggerItem>
            <Stat
              label="Total Sales"
              value={paisaMoney(kpis?.totalSalesPaisa ?? 0, sym)}
              sub={`${kpis?.totalOrders ?? 0} completed orders`}
              tone="indigo"
              icon={<Receipt size={15} />}
            />
          </StaggerItem>

          <StaggerItem>
            <Stat
              label="Total Orders"
              value={String(kpis?.totalOrders ?? 0)}
              sub={`${kpis?.todayOrders ?? 0} billed today`}
              tone="green"
              icon={<ShoppingBag size={15} />}
            />
          </StaggerItem>

          <StaggerItem>
            <Stat
              label="Total Products"
              value={String(kpis?.totalProducts ?? 0)}
              sub={`${kpis?.lowStockCount ?? 0} low stock`}
              tone="indigo"
              icon={<Boxes size={15} />}
            />
          </StaggerItem>

          <StaggerItem>
            <Stat
              label="Low Stock Products"
              value={String(kpis?.lowStockCount ?? 0)}
              sub="At or below minimum stock"
              tone={(kpis?.lowStockCount ?? 0) > 0 ? 'amber' : 'green'}
              icon={<AlertTriangle size={15} />}
            />
          </StaggerItem>

          <StaggerItem>
            <Stat
              label="Total Purchases"
              value={paisaMoney(kpis?.totalPurchasesPaisa ?? 0, sym)}
              sub="Net of purchase returns"
              tone="indigo"
              icon={<Truck size={15} />}
            />
          </StaggerItem>

          <StaggerItem>
            <Stat
              label="Receivable Baki"
              value={paisaMoney(kpis?.totalReceivablePaisa ?? 0, sym)}
              sub={`${kpis?.overdueCustomersCount ?? 0} overdue • ${paisaMoney(kpis?.todayDueCollectedPaisa ?? 0, sym)} today`}
              tone={(kpis?.overdueCustomersCount ?? 0) > 0 ? 'red' : (kpis?.totalReceivablePaisa ?? 0) > 0 ? 'amber' : 'green'}
              icon={<Wallet size={15} />}
            />
          </StaggerItem>

          {canProfit && data?.canSeeProfit && (
            <StaggerItem>
              <Stat
                label="Estimated Profit"
                value={paisaMoney(kpis?.estimatedProfitPaisa ?? 0, sym)}
                sub={`Gross: ${paisaMoney(kpis?.grossProfitPaisa ?? 0, sym)}`}
                tone={(kpis?.estimatedProfitPaisa ?? 0) >= 0 ? 'green' : 'red'}
                icon={<TrendingUp size={15} />}
              />
            </StaggerItem>
          )}
        </StaggerGrid>
      )}

      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Weekly Sales Chart (Last 7 Days)</h2>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">Daily completed net sales revenue ({sym})</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => go('/reports')}>
              Full Reports
              <ArrowRight size={13} />
            </Button>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="indigoArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.28} />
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
                <Area type="monotone" dataKey="sales" name={`Sales (${sym})`} stroke="#6366F1" strokeWidth={2.25} fill="url(#indigoArea)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Store Alerts</h2>
            <Badge tone={alerts.length > 0 ? 'amber' : 'green'}>{alerts.length}</Badge>
          </div>
          <div className="flex-1 overflow-auto max-h-[240px] space-y-2">
            {alerts.length === 0 ? (
              <Empty>All stock levels and batch expiries look healthy.</Empty>
            ) : (
              alerts.slice(0, 12).map((a) => (
                <div
                  key={a.key}
                  onClick={a.kind === 'overdue' && (hasPerm('customers.manage') || hasPerm('baki.collect')) ? () => go('/customers') : undefined}
                  className={`rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] px-3 py-2 flex items-start gap-2.5 ${
                    a.kind === 'overdue' ? 'cursor-pointer hover:border-[#FECACA] dark:hover:border-[#EF4444]/40 hover:bg-[#FEF2F2]/60 dark:hover:bg-[#DC2626]/12' : ''
                  }`}
                >
                  <AlertTriangle
                    size={14}
                    className={
                      a.kind === 'expired' || a.kind === 'overdue'
                        ? 'text-[#EF4444] dark:text-[#F87171] shrink-0 mt-0.5'
                        : 'text-[#D97706] dark:text-[#FBBF24] shrink-0 mt-0.5'
                    }
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F3F4F6] truncate">{a.title}</div>
                    <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{a.detail}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Recent Transactions</h2>
            <Button variant="ghost" size="sm" onClick={() => go('/sales')}>
              View All
            </Button>
          </div>
          {(data?.recentTransactions ?? []).length === 0 ? (
            <Empty>No sales recorded yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Customer</th>
                    <th>Time</th>
                    <th className="r">Total</th>
                    <th className="r">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.recentTransactions ?? []).map((tx) => (
                    <tr
                      key={tx.id}
                      className="cursor-pointer"
                      title="Click to open invoice"
                      onClick={() => openInvoice(tx.id)}
                    >
                      <td>
                        <span className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{tx.invoiceNumber}</span>
                      </td>
                      <td>
                        <div className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{tx.customerName}</div>
                        <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{tx.itemCount} items</div>
                      </td>
                      <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtTime(tx.createdAt, dateFmt)}</td>
                      <td className="r font-semibold tabular-nums">{paisaMoney(tx.totalPaisa, sym)}</td>
                      <td className="r">
                        {(tx.duePaisa ?? 0) > 0 ? (
                          <Badge tone="amber">Due {paisaMoney(tx.duePaisa, sym)}</Badge>
                        ) : (
                          <Badge tone="green">PAID</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Top Selling Products</h2>
            <Button variant="ghost" size="sm" onClick={() => go('/products')}>
              Catalog
            </Button>
          </div>
          {(data?.topSellingProducts ?? []).length === 0 ? (
            <Empty>No completed product sales yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="r">Qty Sold</th>
                    <th className="r">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.topSellingProducts ?? []).map((p) => (
                    <tr key={p.productId}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <ProductImage name={p.name} imageUrl={p.imageUrl} className="w-8 h-8 rounded-[6px] shrink-0" iconSize={14} />
                          <div className="min-w-0">
                            <div className="font-medium text-[#0F172A] dark:text-[#F3F4F6] truncate">{p.name}</div>
                            <div className="text-[10px] font-mono text-[#64748B] dark:text-[#94A3B8]">{p.sku}</div>
                          </div>
                        </div>
                      </td>
                      <td className="r tabular-nums">{milliNum(p.qtyMilli)}</td>
                      <td className="r font-semibold tabular-nums">{paisaMoney(p.salesPaisa, sym)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Low Stock Alerts</h2>
            <Button variant="ghost" size="sm" onClick={() => go('/inventory')}>
              Inventory
            </Button>
          </div>
          {(data?.lowStockAlerts ?? []).length === 0 ? (
            <Empty>No products are currently below minimum stock.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="r">Current</th>
                    <th className="r">Minimum</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.lowStockAlerts ?? []).map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <ProductImage name={p.name} imageUrl={p.imageUrl} className="w-8 h-8 rounded-[6px] shrink-0" iconSize={14} />
                          <div className="min-w-0">
                            <div className="font-medium text-[#0F172A] dark:text-[#F3F4F6] truncate">{p.name}</div>
                            <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{p.categoryName}</div>
                          </div>
                        </div>
                      </td>
                      <td className="r">
                        <Badge tone={p.stockMilli <= 0 ? 'red' : 'amber'}>
                          {milliNum(p.stockMilli)} {p.unit}
                        </Badge>
                      </td>
                      <td className="r text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        {milliNum(p.reorderLevelMilli)} {p.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Recent Purchases</h2>
            <Button variant="ghost" size="sm" onClick={() => go('/purchases')}>
              Purchases
            </Button>
          </div>
          {(data?.recentPurchases ?? []).length === 0 ? (
            <Empty>No purchases recorded yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Purchase #</th>
                    <th>Supplier</th>
                    <th>Date</th>
                    <th className="r">Total</th>
                    <th className="r">Order Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.recentPurchases ?? []).map((p) => (
                    <tr key={p.id} className="cursor-pointer" onClick={() => go('/purchases')}>
                      <td>
                        <span className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{p.purchaseNo}</span>
                      </td>
                      <td>
                        <div className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{p.supplierName}</div>
                        <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{p.itemCount} items</div>
                      </td>
                      <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtTime(p.purchasedAt, dateFmt)}</td>
                      <td className="r font-semibold tabular-nums">{paisaMoney(p.subtotalPaisa, sym)}</td>
                      <td className="r">
                        <Badge tone={p.orderStatus === 'received' ? 'green' : p.orderStatus === 'cancelled' ? 'red' : 'amber'}>
                          {p.orderStatus === 'received' ? 'Received' : p.orderStatus === 'cancelled' ? 'Cancelled' : 'Ordered'}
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

      {invoiceSale && <InvoiceModal sale={invoiceSale} onClose={() => setInvoiceSale(null)} />}
    </div>
  )
}
