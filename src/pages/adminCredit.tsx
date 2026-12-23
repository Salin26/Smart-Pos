import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  Edit2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react'
import { useApp } from '@/ctx'
import { api } from '@/lib/api'
import {
  paisaMoney,
  type CreditOverrideRequest,
  type CustomerAccount,
} from '@/lib/types'
import { fmtTime } from '@/lib/util'
import { Badge, Button, Card, Empty, Field, Modal, PageHeader, Stat, Tabs, inputCls } from '@/ui/kit'

export function CreditLimitsPage() {
  const { settings, toast } = useApp()
  const sym = settings.currencySymbol || '৳'
  const storeDefaultDays = settings.defaultCreditDays ?? 15

  const [customers, setCustomers] = useState<CustomerAccount[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'limited' | 'unlimited' | 'overdue' | 'near_limit'>('all')
  const [loading, setLoading] = useState(true)

  const [editTarget, setEditTarget] = useState<CustomerAccount | null>(null)
  const [limitInput, setLimitInput] = useState('')
  const [useDefaultDays, setUseDefaultDays] = useState(true)
  const [daysInput, setDaysInput] = useState('15')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.getCustomers()
      setCustomers(res.customers)
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const openConfigure = (c: CustomerAccount) => {
    setEditTarget(c)
    setLimitInput(c.creditLimitPaisa > 0 ? String(c.creditLimitPaisa / 100) : '0')
    if (c.creditDays === null || c.creditDays === undefined) {
      setUseDefaultDays(true)
      setDaysInput(String(storeDefaultDays))
    } else {
      setUseDefaultDays(false)
      setDaysInput(String(c.creditDays))
    }
  }

  const saveConfig = async () => {
    if (!editTarget) return
    const limitVal = Math.max(0, Number(limitInput) || 0)
    const daysVal = useDefaultDays ? null : Math.max(0, Math.min(365, Math.round(Number(daysInput) || 0)))
    setBusy(true)
    try {
      await api.updateCustomer(editTarget.id, {
        creditLimit: limitVal,
        creditDays: daysVal,
      })
      toast(`Updated credit limit & due days for ${editTarget.name}`)
      setEditTarget(null)
      await load()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return customers.filter((c) => {
      if (filter === 'limited' && c.creditLimitPaisa <= 0) return false
      if (filter === 'unlimited' && c.creditLimitPaisa > 0) return false
      if (filter === 'overdue' && !c.isOverdue) return false
      if (filter === 'near_limit') {
        if (c.creditLimitPaisa <= 0) return false
        if (c.totalDuePaisa < c.creditLimitPaisa * 0.8) return false
      }
      if (!q) return true
      return c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
    })
  }, [customers, filter, search])

  const withLimitCount = customers.filter((c) => c.creditLimitPaisa > 0).length
  const customDaysCount = customers.filter((c) => c.creditDays !== null && c.creditDays !== undefined).length
  const overLimitCount = customers.filter((c) => c.creditLimitPaisa > 0 && c.totalDuePaisa > c.creditLimitPaisa).length

  return (
    <div className="space-y-4">
      <PageHeader
        title="Customer Credit Limit & Due Days"
        sub={`Configure per-customer Baki credit ceilings and allowed due days (Store default: ${storeDefaultDays} days)`}
      >
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Refresh
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Active Customers" value={String(customers.length)} sub="Baki Khata accounts" tone="indigo" />
        <Stat label="Custom Credit Limits" value={String(withLimitCount)} sub="Customers with capped credit" tone="indigo" />
        <Stat label="Custom Due Days" value={String(customDaysCount)} sub={`Default: ${storeDefaultDays} days`} tone="green" />
        <Stat
          label="Over Credit Limit"
          value={String(overLimitCount)}
          sub="Balance exceeds configured limit"
          tone={overLimitCount > 0 ? 'red' : 'green'}
        />
      </div>

      <Card className="p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-64">
          <Search size={14} className="absolute left-3 top-2.5 text-[#64748B] dark:text-[#94A3B8]" />
          <input
            className={inputCls + ' pl-8'}
            placeholder="Search customer name or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', 'All Customers'],
              ['limited', 'Has Limit'],
              ['unlimited', 'Unlimited'],
              ['near_limit', 'Near / Over Limit'],
              ['overdue', 'Overdue'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 h-8 rounded-[8px] text-xs font-medium border transition cursor-pointer ${
                filter === id
                  ? 'bg-[#EEF2FF] dark:bg-[#4F46E5]/16 text-[#3730A3] dark:text-[#A5B4FC] border-[#C7D2FE] dark:border-[#6366F1]/32'
                  : 'bg-white dark:bg-[#14161B] text-[#475569] dark:text-[#CBD5E1] border-[#E2E8F0] dark:border-[#262A34] hover:bg-[#F8FAFC] dark:hover:bg-[#1E222B]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </Card>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <Empty>No matching customer accounts found.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Phone</th>
                  <th className="r">Current Due</th>
                  <th className="r">Credit Limit</th>
                  <th>Utilization</th>
                  <th className="r">Allowed Due Days</th>
                  <th>Status</th>
                  <th className="r">Configure</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => {
                  const pct = c.creditLimitPaisa > 0 ? Math.round((c.totalDuePaisa / c.creditLimitPaisa) * 100) : 0
                  const overLimit = c.creditLimitPaisa > 0 && c.totalDuePaisa > c.creditLimitPaisa
                  const effDays = c.effectiveCreditDays ?? c.creditDays ?? storeDefaultDays
                  return (
                    <tr key={c.id}>
                      <td className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{c.name}</td>
                      <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">{c.phone || '—'}</td>
                      <td className="r font-bold tabular-nums">{paisaMoney(c.totalDuePaisa, sym)}</td>
                      <td className="r tabular-nums">
                        {c.creditLimitPaisa > 0 ? paisaMoney(c.creditLimitPaisa, sym) : <span className="text-[#64748B] dark:text-[#94A3B8]">Unlimited</span>}
                      </td>
                      <td className="w-36">
                        {c.creditLimitPaisa > 0 ? (
                          <div className="space-y-1">
                            <div className="h-1.5 rounded-full bg-[#E2E8F0] dark:bg-[#2A2F3B] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  pct > 100 ? 'bg-[#EF4444]' : pct >= 80 ? 'bg-[#D97706]' : 'bg-[#16A34A]'
                                }`}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                            <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">{pct}% used</div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#94A3B8] dark:text-[#6B7280]">No cap</span>
                        )}
                      </td>
                      <td className="r tabular-nums text-xs">
                        <span className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{effDays} days</span>
                        <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                          {c.creditDays !== null && c.creditDays !== undefined ? 'Custom' : 'Store Default'}
                        </div>
                      </td>
                      <td>
                        <Badge tone={overLimit || c.isOverdue ? 'red' : pct >= 80 ? 'amber' : 'green'}>
                          {overLimit ? 'Over Limit' : c.isOverdue ? 'Overdue' : pct >= 80 ? 'Near Limit' : 'Good'}
                        </Badge>
                      </td>
                      <td className="r">
                        <Button size="sm" variant="outline" onClick={() => openConfigure(c)}>
                          <Edit2 size={12} />
                          Set Limit &amp; Days
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editTarget && (
        <Modal
          title={`Credit Rules — ${editTarget.name}`}
          onClose={() => setEditTarget(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={saveConfig}>
                <SlidersHorizontal size={13} />
                {busy ? 'Saving…' : 'Save Credit Rules'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="rounded-[8px] bg-[#F8FAFC] dark:bg-[#1A1D24] border border-[#E2E8F0] dark:border-[#262A34] p-3 text-xs flex items-center justify-between">
              <span className="text-[#475569] dark:text-[#CBD5E1]">Current Outstanding Baki</span>
              <span className="font-bold text-[#0F172A] dark:text-[#F3F4F6] tabular-nums">{paisaMoney(editTarget.totalDuePaisa, sym)}</span>
            </div>

            <Field label={`Credit Limit (${sym}) — Enter 0 for Unlimited`}>
              <input
                type="number"
                min="0"
                step="100"
                autoFocus
                className={inputCls}
                value={limitInput}
                onChange={(e) => setLimitInput(e.target.value)}
              />
            </Field>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-xs font-medium text-[#0F172A] dark:text-[#F3F4F6] cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-[#4F46E5]"
                  checked={useDefaultDays}
                  onChange={(e) => setUseDefaultDays(e.target.checked)}
                />
                Use Store Default Due Days ({storeDefaultDays} days)
              </label>
              {!useDefaultDays && (
                <Field label="Custom Allowed Due Days (0–365)">
                  <input
                    type="number"
                    min="0"
                    max="365"
                    className={inputCls}
                    value={daysInput}
                    onChange={(e) => setDaysInput(e.target.value)}
                  />
                </Field>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

export function CreditOverridesPage() {
  const { settings, toast } = useApp()
  const sym = settings.currencySymbol || '৳'
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'

  const [tab, setTab] = useState<'pending' | 'approved' | 'rejected' | 'used' | 'all'>('pending')
  const [search, setSearch] = useState('')
  const [requests, setRequests] = useState<CreditOverrideRequest[]>([])
  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0, used: 0, total: 0 })
  const [loading, setLoading] = useState(true)

  const [customers, setCustomers] = useState<CustomerAccount[]>([])
  const [newModal, setNewModal] = useState(false)
  const [nCustId, setNCustId] = useState('')
  const [nSaleAmt, setNSaleAmt] = useState('')
  const [nPaidAmt, setNPaidAmt] = useState('0')
  const [nReason, setNReason] = useState('')

  const [reviewTarget, setReviewTarget] = useState<{ row: CreditOverrideRequest; action: 'approve' | 'reject' } | null>(null)
  const [reviewNote, setReviewNote] = useState('')
  const [validHours, setValidHours] = useState('24')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [res, custRes] = await Promise.all([
        api.getCreditOverrides({ status: tab === 'all' ? undefined : tab, q: search.trim() || undefined }),
        api.getCustomers(),
      ])
      setRequests(res.requests)
      setCounts(res.counts)
      setCustomers(custRes.customers)
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setLoading(false)
    }
  }, [tab, search, toast])

  useEffect(() => {
    load()
  }, [load])

  const submitNewRequest = async () => {
    if (!nCustId) return toast('Select a customer', 'err')
    const saleAmount = Math.max(0, Number(nSaleAmt) || 0)
    const paidAmount = Math.max(0, Number(nPaidAmt) || 0)
    const requestedDue = Math.max(0, saleAmount - paidAmount)
    if (requestedDue <= 0) return toast('Requested due amount must be greater than zero', 'err')
    setBusy(true)
    try {
      const res = await api.createCreditOverride({
        customerId: nCustId,
        saleAmount,
        paidAmount,
        requestedDue,
        reason: nReason.trim() || 'Admin credit limit override request',
      })
      toast(`Created request ${res.request.requestNo}`)
      setNewModal(false)
      setNCustId('')
      setNSaleAmt('')
      setNPaidAmt('0')
      setNReason('')
      await load()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const submitReview = async () => {
    if (!reviewTarget) return
    setBusy(true)
    try {
      if (reviewTarget.action === 'approve') {
        const res = await api.approveCreditOverride(reviewTarget.row.id, {
          reviewNote: reviewNote.trim() || 'Approved by Admin',
          validHours: Math.max(1, Math.min(168, Number(validHours) || 24)),
        })
        toast(`Approved ${res.request.requestNo}`)
      } else {
        const res = await api.rejectCreditOverride(reviewTarget.row.id, {
          reviewNote: reviewNote.trim() || 'Rejected by Admin',
        })
        toast(`Rejected ${res.request.requestNo}`)
      }
      setReviewTarget(null)
      setReviewNote('')
      await load()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Credit Limit Override Approval"
        sub="Review, approve, or reject credit override requests when customer Baki purchases exceed their limit"
      >
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Refresh
        </Button>
        <Button
          size="sm"
          onClick={() => {
            setNCustId(customers[0]?.id ?? '')
            setNSaleAmt('')
            setNPaidAmt('0')
            setNReason('')
            setNewModal(true)
          }}
        >
          <Plus size={14} />
          New Override Request
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Pending Review" value={String(counts.pending)} sub="Awaiting Admin action" tone={counts.pending > 0 ? 'amber' : 'green'} icon={<Clock size={15} />} />
        <Stat label="Approved (Active)" value={String(counts.approved)} sub="Ready for checkout" tone="indigo" icon={<ShieldCheck size={15} />} />
        <Stat label="Used in Sales" value={String(counts.used)} sub="Completed with override" tone="green" icon={<CheckCircle2 size={15} />} />
        <Stat label="Rejected" value={String(counts.rejected)} sub="Declined requests" tone="red" icon={<ShieldAlert size={15} />} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'pending', label: `Pending (${counts.pending})` },
            { id: 'approved', label: `Approved (${counts.approved})` },
            { id: 'used', label: `Used (${counts.used})` },
            { id: 'rejected', label: `Rejected (${counts.rejected})` },
            { id: 'all', label: `All (${counts.total})` },
          ]}
        />
        <div className="relative w-64">
          <Search size={14} className="absolute left-3 top-2.5 text-[#64748B] dark:text-[#94A3B8]" />
          <input
            className={inputCls + ' pl-8'}
            placeholder="Request #, customer, staff..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <Card className="overflow-hidden">
        {requests.length === 0 ? (
          <Empty>No credit override requests in this view.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Request #</th>
                  <th>Customer</th>
                  <th>Requested By</th>
                  <th className="r">Sale / Paid / Due</th>
                  <th className="r">Projected vs Limit</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Review / Expiry</th>
                  <th className="r">Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="font-mono text-xs font-bold text-[#4F46E5] dark:text-[#818CF8]">{r.requestNo}</div>
                      <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{fmtTime(r.createdAt, dateFmt)}</div>
                    </td>
                    <td>
                      <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{r.customer.name}</div>
                      <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{r.customer.phone || '—'}</div>
                    </td>
                    <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">
                      <div>{r.requestedBy.fullName}</div>
                      <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">@{r.requestedBy.username}</div>
                    </td>
                    <td className="r tabular-nums text-xs">
                      <div>Sale: {paisaMoney(r.saleAmountPaisa, sym)}</div>
                      <div className="text-[#16A34A] dark:text-[#4ADE80]">Paid: {paisaMoney(r.paidAmountPaisa, sym)}</div>
                      <div className="font-bold text-[#D97706] dark:text-[#FBBF24]">Due: {paisaMoney(r.requestedDuePaisa, sym)}</div>
                    </td>
                    <td className="r tabular-nums text-xs">
                      <div className="font-bold text-[#DC2626] dark:text-[#F87171]">{paisaMoney(r.projectedDuePaisa, sym)}</div>
                      <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                        Limit: {r.creditLimitPaisa > 0 ? paisaMoney(r.creditLimitPaisa, sym) : 'Unlimited'}
                      </div>
                      {r.excessAmountPaisa > 0 && (
                        <div className="text-[10px] font-semibold text-[#B91C1C] dark:text-[#F87171]">
                          +{paisaMoney(r.excessAmountPaisa, sym)} over
                        </div>
                      )}
                    </td>
                    <td className="text-xs text-[#475569] dark:text-[#CBD5E1] max-w-[200px]">{r.reason || '—'}</td>
                    <td>
                      <Badge
                        tone={
                          r.status === 'pending'
                            ? 'amber'
                            : r.status === 'approved'
                              ? 'indigo'
                              : r.status === 'used'
                                ? 'green'
                                : 'red'
                        }
                      >
                        {r.status.toUpperCase()}
                      </Badge>
                    </td>
                    <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      {r.reviewedBy ? (
                        <div>
                          <div className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{r.reviewedBy.fullName}</div>
                          {r.reviewNote && <div className="text-[10px]">{r.reviewNote}</div>}
                          {r.sale && <div className="text-[10px] font-mono text-[#16A34A] dark:text-[#4ADE80]">{r.sale.invoiceNumber}</div>}
                          {r.status === 'approved' && r.expiresAt && (
                            <div className="text-[10px] text-[#4F46E5] dark:text-[#818CF8]">Exp: {fmtTime(r.expiresAt, dateFmt)}</div>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="r">
                      {r.status === 'pending' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-[#DC2626] dark:text-[#F87171] border-[#FECACA] dark:border-[#EF4444]/30 hover:bg-[#FEE2E2] dark:hover:bg-[#DC2626]/20"
                            onClick={() => {
                              setReviewTarget({ row: r, action: 'reject' })
                              setReviewNote('')
                            }}
                          >
                            <XCircle size={13} />
                            Reject
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => {
                              setReviewTarget({ row: r, action: 'approve' })
                              setReviewNote('')
                              setValidHours('24')
                            }}
                          >
                            <CheckCircle2 size={13} />
                            Approve
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#94A3B8] dark:text-[#6B7280]">Completed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {reviewTarget && (
        <Modal
          title={`${reviewTarget.action === 'approve' ? 'Approve' : 'Reject'} Credit Override — ${reviewTarget.row.requestNo}`}
          onClose={() => setReviewTarget(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setReviewTarget(null)}>
                Cancel
              </Button>
              <Button
                variant={reviewTarget.action === 'reject' ? 'danger' : 'primary'}
                disabled={busy}
                onClick={submitReview}
              >
                {busy
                  ? 'Saving…'
                  : reviewTarget.action === 'approve'
                    ? 'Confirm Approval'
                    : 'Confirm Rejection'}
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="rounded-[8px] bg-[#F8FAFC] dark:bg-[#1A1D24] border border-[#E2E8F0] dark:border-[#262A34] p-3 space-y-1">
              <div>
                Customer: <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{reviewTarget.row.customer.name}</strong>
              </div>
              <div>
                Requested Due: <strong className="text-[#D97706] dark:text-[#FBBF24]">{paisaMoney(reviewTarget.row.requestedDuePaisa, sym)}</strong> •
                Projected Total Due: <strong className="text-[#DC2626] dark:text-[#F87171]">{paisaMoney(reviewTarget.row.projectedDuePaisa, sym)}</strong>
              </div>
            </div>
            {reviewTarget.action === 'approve' && (
              <Field label="Approval Validity (Hours)">
                <select className={inputCls} value={validHours} onChange={(e) => setValidHours(e.target.value)}>
                  <option value="4">4 Hours</option>
                  <option value="12">12 Hours</option>
                  <option value="24">24 Hours</option>
                  <option value="48">48 Hours</option>
                  <option value="72">72 Hours</option>
                </select>
              </Field>
            )}
            <Field label={reviewTarget.action === 'approve' ? 'Approval Note (Optional)' : 'Rejection Reason'}>
              <input
                autoFocus
                className={inputCls}
                placeholder={reviewTarget.action === 'approve' ? 'Approved for trusted customer' : 'Reason for rejecting credit override'}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
              />
            </Field>
          </div>
        </Modal>
      )}

      {newModal && (
        <Modal
          title="New Credit Limit Override Request"
          onClose={() => setNewModal(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setNewModal(false)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={submitNewRequest}>
                {busy ? 'Creating…' : 'Create Override Request'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Customer">
              <select className={inputCls} value={nCustId} onChange={(e) => setNCustId(e.target.value)}>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone || 'No phone'}) — Due {paisaMoney(c.totalDuePaisa, sym)} / Limit{' '}
                    {c.creditLimitPaisa > 0 ? paisaMoney(c.creditLimitPaisa, sym) : 'Unlimited'}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Sale Total (${sym})`}>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className={inputCls}
                  value={nSaleAmt}
                  onChange={(e) => setNSaleAmt(e.target.value)}
                />
              </Field>
              <Field label={`Paid Amount (${sym})`}>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className={inputCls}
                  value={nPaidAmt}
                  onChange={(e) => setNPaidAmt(e.target.value)}
                />
              </Field>
            </div>
            <Field label="Reason">
              <input
                className={inputCls}
                placeholder="Reason for exceeding customer credit limit"
                value={nReason}
                onChange={(e) => setNReason(e.target.value)}
              />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  )
}
