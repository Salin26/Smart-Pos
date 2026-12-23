import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  Package,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react'
import { ProductImage } from '@/components/ProductImage'
import { useApp } from '@/ctx'
import { api } from '@/lib/api'
import { milliNum, paisaMoney, type AdminOverviewResponse, type Sale } from '@/lib/types'
import { fmtTime } from '@/lib/util'
import { InvoiceModal } from '@/pages/invoice'
import { Badge, Button, Card, Empty, PageHeader, Stat } from '@/ui/kit'

export default function AdminDashboard() {
  const { settings, go, toast } = useApp()
  const sym = settings.currencySymbol || '৳'
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'

  const [data, setData] = useState<AdminOverviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [viewSale, setViewSale] = useState<Sale | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setData(await api.getAdminOverview())
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const quickApprove = async (id: string) => {
    setBusyId(id)
    try {
      const res = await api.approveCreditOverride(id, { validHours: 24, reviewNote: 'Approved from Admin Dashboard' })
      toast(`Approved ${res.request.requestNo}`)
      await load()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusyId(null)
    }
  }

  const quickReject = async (id: string) => {
    setBusyId(id)
    try {
      const res = await api.rejectCreditOverride(id, { reviewNote: 'Rejected from Admin Dashboard' })
      toast(`Rejected ${res.request.requestNo}`)
      await load()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusyId(null)
    }
  }

  const openInvoice = async (saleId: string) => {
    try {
      setViewSale(await api.getSale(saleId))
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Admin Dashboard" sub="Loading store operations overview…" />
        <Card className="p-8 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">Loading Admin Portal metrics…</Card>
      </div>
    )
  }

  const kpis = data?.kpis

  return (
    <div className="space-y-4">
      <PageHeader
        title="Admin Dashboard"
        sub="Store operations overview • Products, stock alerts, credit overrides, sales, and activity monitoring"
      >
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Refresh
        </Button>
        <Button size="sm" variant="outline" onClick={() => go('/admin/credit-overrides')}>
          <ShieldAlert size={13} />
          Credit Overrides ({kpis?.pendingOverrideCount ?? 0})
        </Button>
        <Button size="sm" onClick={() => go('/admin/reports')}>
          View Reports
        </Button>
      </PageHeader>

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <Stat
          label="Total Products"
          value={String(kpis?.totalProducts ?? 0)}
          sub="Active store SKUs"
          tone="indigo"
          icon={<Package size={15} />}
        />
        <Stat
          label="Total Customers"
          value={String(kpis?.totalCustomers ?? 0)}
          sub="Active Baki accounts"
          tone="indigo"
          icon={<Users size={15} />}
        />
        <Stat
          label="Today's Sales"
          value={paisaMoney(kpis?.todaySalesPaisa ?? 0, sym)}
          sub={`${kpis?.todayOrders ?? 0} completed order(s)`}
          tone="green"
          icon={<TrendingUp size={15} />}
        />
        <Stat
          label="Total Outstanding Due"
          value={paisaMoney(kpis?.totalOutstandingDuePaisa ?? 0, sym)}
          sub={
            (kpis?.overdueCustomersCount ?? 0) > 0
              ? `Overdue: ${paisaMoney(kpis?.overdueDuePaisa ?? 0, sym)} (${kpis?.overdueCustomersCount})`
              : 'All dues within schedule'
          }
          tone={(kpis?.overdueDuePaisa ?? 0) > 0 ? 'red' : (kpis?.totalOutstandingDuePaisa ?? 0) > 0 ? 'amber' : 'green'}
          icon={<Wallet size={15} />}
        />
        <Stat
          label="Low Stock Products"
          value={String(kpis?.lowStockCount ?? 0)}
          sub={`${kpis?.outOfStockCount ?? 0} out of stock`}
          tone={(kpis?.lowStockCount ?? 0) > 0 ? 'amber' : 'green'}
          icon={<AlertTriangle size={15} />}
        />
        <Stat
          label="Pending Overrides"
          value={String(kpis?.pendingOverrideCount ?? 0)}
          sub="Credit limit requests"
          tone={(kpis?.pendingOverrideCount ?? 0) > 0 ? 'amber' : 'green'}
          icon={<ShieldAlert size={15} />}
        />
      </div>

      {/* Pending Credit Override Requests + Low Stock Products */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert size={15} className="text-[#D97706] dark:text-[#FBBF24]" />
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Pending Credit Override Requests</h2>
              {(data?.pendingOverrides.length ?? 0) > 0 && (
                <Badge tone="amber">{data?.pendingOverrides.length}</Badge>
              )}
            </div>
            <button
              type="button"
              onClick={() => go('/admin/credit-overrides')}
              className="text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Manage All <ArrowRight size={12} />
            </button>
          </div>
          {!data || data.pendingOverrides.length === 0 ? (
            <Empty>No pending credit limit override requests.</Empty>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#262A34]">
              {data.pendingOverrides.map((req) => (
                <div key={req.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#4F46E5] dark:text-[#818CF8]">{req.requestNo}</span>
                      <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F3F4F6] truncate">{req.customer.name}</span>
                      <Badge tone="amber">Pending</Badge>
                    </div>
                    <div className="text-[11px] text-[#475569] dark:text-[#CBD5E1]">
                      Req. Due: <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{paisaMoney(req.requestedDuePaisa, sym)}</strong> • Projected:{' '}
                      <strong className="text-[#DC2626] dark:text-[#F87171]">{paisaMoney(req.projectedDuePaisa, sym)}</strong> / Limit{' '}
                      {paisaMoney(req.creditLimitPaisa, sym)}
                    </div>
                    <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
                      By {req.requestedBy.fullName} • {req.reason}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === req.id}
                      onClick={() => quickReject(req.id)}
                      className="text-[#DC2626] dark:text-[#F87171] border-[#FECACA] dark:border-[#EF4444]/30 hover:bg-[#FEE2E2] dark:hover:bg-[#DC2626]/20"
                    >
                      <XCircle size={13} />
                      Reject
                    </Button>
                    <Button size="sm" disabled={busyId === req.id} onClick={() => quickApprove(req.id)}>
                      <CheckCircle2 size={13} />
                      Approve
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-[#D97706] dark:text-[#FBBF24]" />
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Low Stock Products</h2>
              {(data?.lowStockProducts.length ?? 0) > 0 && (
                <Badge tone="amber">{data?.lowStockProducts.length}</Badge>
              )}
            </div>
            <button
              type="button"
              onClick={() => go('/admin/inventory')}
              className="text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Open Inventory <ArrowRight size={12} />
            </button>
          </div>
          {!data || data.lowStockProducts.length === 0 ? (
            <Empty>All active products are above reorder threshold.</Empty>
          ) : (
            <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="r">Stock</th>
                    <th className="r">Min Level</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.lowStockProducts.slice(0, 8).map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          <ProductImage name={p.name} imageUrl={p.imageUrl} className="w-7 h-7 rounded-[6px] shrink-0" iconSize={13} />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F3F4F6] truncate">{p.name}</div>
                            <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] font-mono">{p.sku}</div>
                          </div>
                        </div>
                      </td>
                      <td className="r tabular-nums font-bold text-xs">
                        {milliNum(p.stockMilli)} {p.unit}
                      </td>
                      <td className="r tabular-nums text-xs text-[#64748B] dark:text-[#94A3B8]">
                        {milliNum(p.reorderLevelMilli)} {p.unit}
                      </td>
                      <td>
                        <Badge tone={p.stockMilli <= 0 ? 'red' : 'amber'}>
                          {p.stockMilli <= 0 ? 'Out of Stock' : 'Low Stock'}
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

      {/* Recent Sales + Recent Activities */}
      <div className="grid lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-7 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Recent Sales</h2>
            <button
              type="button"
              onClick={() => go('/admin/sales')}
              className="text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Manage Sales <ArrowRight size={12} />
            </button>
          </div>
          {!data || data.recentSales.length === 0 ? (
            <Empty>No sales recorded yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Customer</th>
                    <th>Cashier</th>
                    <th className="r">Total</th>
                    <th className="r">Due</th>
                    <th>Status</th>
                    <th className="r">View</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentSales.map((s) => (
                    <tr key={s.id}>
                      <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{s.invoiceNumber}</td>
                      <td>
                        <div className="text-xs font-medium text-[#0F172A] dark:text-[#F3F4F6]">{s.customerName}</div>
                        <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{fmtTime(s.createdAt, dateFmt)}</div>
                      </td>
                      <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">{s.cashierName}</td>
                      <td className="r tabular-nums font-semibold">{paisaMoney(s.totalPaisa, sym)}</td>
                      <td className={`r tabular-nums text-xs ${s.duePaisa > 0 ? 'font-bold text-[#D97706] dark:text-[#FBBF24]' : 'text-[#94A3B8] dark:text-[#6B7280]'}`}>
                        {s.duePaisa > 0 ? paisaMoney(s.duePaisa, sym) : '—'}
                      </td>
                      <td>
                        <Badge tone={s.status === 'cancelled' ? 'red' : s.duePaisa > 0 ? 'amber' : 'green'}>
                          {s.status === 'cancelled' ? 'Cancelled' : s.duePaisa > 0 ? 'Due' : 'Paid'}
                        </Badge>
                      </td>
                      <td className="r">
                        <Button size="sm" variant="ghost" title="View Invoice" onClick={() => openInvoice(s.id)}>
                          <Eye size={13} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity size={15} className="text-[#4F46E5] dark:text-[#818CF8]" />
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F3F4F6]">Recent Activities</h2>
            </div>
            <button
              type="button"
              onClick={() => go('/admin/audit-log')}
              className="text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Audit Log <ArrowRight size={12} />
            </button>
          </div>
          {!data || data.recentActivities.length === 0 ? (
            <Empty>No recent operational activities logged.</Empty>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#262A34] max-h-[380px] overflow-y-auto">
              {data.recentActivities.map((a) => (
                <div key={a.id} className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{a.action}</div>
                    {a.detail && <div className="text-[#475569] dark:text-[#CBD5E1] truncate">{a.detail}</div>}
                    <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                      {a.userName} • <span className="uppercase">{a.entityType}</span>
                    </div>
                  </div>
                  <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap shrink-0">{fmtTime(a.createdAt, dateFmt)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {viewSale && <InvoiceModal sale={viewSale} onClose={() => setViewSale(null)} />}
    </div>
  )
}
