import { useCallback, useEffect, useState } from 'react'
import { Edit2, Eye, RotateCcw, Search, Trash2, Wallet, XCircle } from 'lucide-react'
import { useApp } from '@/ctx'
import { ApiError, api } from '@/lib/api'
import {
  ALL_PAY_METHODS,
  milliNum,
  paisaMoney,
  PAY_METHOD_LABELS,
  type OverrideCredentials,
  type PayMethod,
  type ReturnRecord,
  type Sale,
} from '@/lib/types'
import { fmtTime } from '@/lib/util'
import { Badge, Button, Card, Empty, Field, Modal, PageHeader, Tabs, inputCls } from '@/ui/kit'
import { InvoiceModal } from './invoice'

function saleMethodsLabel(s: Sale): string {
  const parts: string[] = []
  if (s.paidCashPaisa > 0) parts.push('Cash')
  if (s.paidCardPaisa > 0) parts.push('Card')
  if (s.paidBkashPaisa > 0) parts.push('bKash')
  if ((s.paidNagadPaisa ?? 0) > 0) parts.push('Nagad')
  if ((s.paidBankPaisa ?? 0) > 0) parts.push('Bank')
  if (parts.length === 0 && (s.saleType === 'baki' || (s.duePaisa ?? 0) > 0)) return 'Credit (Baki)'
  return parts.join(' + ') || '—'
}

export default function SalesPage({
  showNewSale = true,
  onOpenNewSale,
  onEditSale,
  onDeleteSale,
}: {
  showNewSale?: boolean
  onOpenNewSale?: () => void
  onEditSale?: (saleId: string) => void
  onDeleteSale?: (sale: Sale) => void
} = {}) {
  const { user, settings, go, toast, requestOverride, refreshAlerts, hasPerm } = useApp()
  const sym = settings.currencySymbol || '৳'
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'

  const [tab, setTab] = useState<'sales' | 'returns'>('sales')
  const [sales, setSales] = useState<Sale[]>([])
  const [returns, setReturns] = useState<ReturnRecord[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'due' | 'cancelled'>('all')
  const [methodFilter, setMethodFilter] = useState<'all' | PayMethod>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  const [viewSale, setViewSale] = useState<Sale | null>(null)
  const [cancelTarget, setCancelTarget] = useState<Sale | null>(null)
  const [cancelReason, setCancelReason] = useState('')

  const [returnTarget, setReturnTarget] = useState<Sale | null>(null)
  const [returnQty, setReturnQty] = useState<Record<string, string>>({})
  const [returnMethod, setReturnMethod] = useState<PayMethod>('cash')
  const [returnReason, setReturnReason] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const validFrom = /^\d{4}-\d{2}-\d{2}$/.test(fromDate) ? fromDate : ''
    const validTo = /^\d{4}-\d{2}-\d{2}$/.test(toDate) ? toDate : ''
    if (validFrom && validTo && validFrom > validTo) {
      toast('From date must not be after To date', 'err')
      return
    }
    try {
      const [s, r] = await Promise.all([
        api.getSales({
          limit: 200,
          status: statusFilter === 'due' ? 'completed' : statusFilter !== 'all' ? statusFilter : undefined,
          dueOnly: statusFilter === 'due' ? true : undefined,
          method: methodFilter !== 'all' ? methodFilter : undefined,
          from: validFrom || undefined,
          to: validTo || undefined,
          q: search.trim() || undefined,
        }),
        api.getReturns(),
      ])
      setSales(s)
      setReturns(r)
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }, [statusFilter, methodFilter, fromDate, toDate, search, toast])

  useEffect(() => {
    load()
  }, [load])

  const executeCancel = async (override?: OverrideCredentials) => {
    if (!cancelTarget) return
    if (!cancelReason.trim()) return toast('Enter a cancellation reason', 'err')
    setBusy(true)
    try {
      await api.cancelSale(cancelTarget.id, {
        reason: cancelReason.trim(),
        overrideCredentials: override,
      })
      toast(`Cancelled ${cancelTarget.invoiceNumber}`)
      setCancelTarget(null)
      setCancelReason('')
      await Promise.all([load(), refreshAlerts()])
    } catch (err) {
      if (err instanceof ApiError && err.needsOverride) {
        const creds = await requestOverride(err.message)
        if (creds) {
          setBusy(false)
          return executeCancel(creds)
        }
      } else {
        toast((err as Error).message, 'err')
      }
    } finally {
      setBusy(false)
    }
  }

  const executeReturn = async (override?: OverrideCredentials) => {
    if (!returnTarget) return
    if (!returnReason.trim()) return toast('Enter a return reason', 'err')
    const lines = returnTarget.items
      .map((it) => ({ saleItemId: it.id, qty: Number(returnQty[it.id]) || 0 }))
      .filter((l) => l.qty > 0)
    if (lines.length === 0) return toast('Enter return quantity for at least one item', 'err')

    setBusy(true)
    try {
      await api.createReturn({
        clientRequestId: crypto.randomUUID(),
        saleId: returnTarget.id,
        refundMethod: returnMethod,
        reason: returnReason.trim(),
        overrideCredentials: override,
        lines,
      })
      toast(`Return processed for ${returnTarget.invoiceNumber}`)
      setReturnTarget(null)
      setReturnQty({})
      setReturnReason('')
      await Promise.all([load(), refreshAlerts()])
    } catch (err) {
      if (err instanceof ApiError && err.needsOverride) {
        const creds = await requestOverride(err.message)
        if (creds) {
          setBusy(false)
          return executeReturn(creds)
        }
      } else {
        toast((err as Error).message, 'err')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <PageHeader
        title="Sales & Returns"
        sub={
          user.role === 'cashier'
            ? 'Your cashier sales & invoices • Standard PDF & 88mm thermal receipts or permitted returns'
            : 'All completed invoices, partial/Baki settlements, returns, cancellations, and POS edits'
        }
      >
        {showNewSale && (
          <Button size="sm" onClick={() => (onOpenNewSale ? onOpenNewSale() : go('/pos'))}>New POS Sale</Button>
        )}
      </PageHeader>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'sales', label: `Sales (${sales.length})` },
            { id: 'returns', label: `Returns & Refunds (${returns.length})` },
          ]}
        />
        {tab === 'sales' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search size={14} className="absolute left-3 top-2.5 text-[#64748B] dark:text-[#94A3B8]" />
              <input
                className={inputCls + ' pl-8'}
                placeholder="Invoice #, name, or phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className={inputCls + ' w-34'}
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'all' | PayMethod)}
            >
              <option value="all">All Methods</option>
              {ALL_PAY_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAY_METHOD_LABELS[m]}
                </option>
              ))}
            </select>
            <select
              className={inputCls + ' w-36'}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'completed' | 'due' | 'cancelled')}
            >
              <option value="all">All Status</option>
              <option value="completed">Completed</option>
              <option value="due">Has Baki Due</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <input type="date" className={inputCls + ' w-36'} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            <input type="date" className={inputCls + ' w-36'} value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        )}
      </div>

      {tab === 'sales' ? (
        <Card className="overflow-hidden">
          {sales.length === 0 ? (
            <Empty>No sales found matching the selected filters.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Customer</th>
                    <th>Cashier</th>
                    <th>Date</th>
                    <th>Method</th>
                    <th className="r">Total</th>
                    <th className="r">Paid</th>
                    <th className="r">Due</th>
                    <th>Status</th>
                    <th className="r">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((s) => {
                    const paid =
                      s.paidCashPaisa +
                      s.paidCardPaisa +
                      s.paidBkashPaisa +
                      (s.paidNagadPaisa ?? 0) +
                      (s.paidBankPaisa ?? 0)
                    const due = Math.max(0, s.duePaisa ?? 0)
                    return (
                      <tr key={s.id}>
                        <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{s.invoiceNumber}</td>
                        <td>
                          <div className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{s.customerName || s.customer?.name || 'Walk-in'}</div>
                          {(s.customerPhone || s.customer?.phone) && (
                            <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{s.customerPhone || s.customer?.phone}</div>
                          )}
                        </td>
                        <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">{s.cashier?.fullName ?? 'Staff'}</td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtTime(s.createdAt, dateFmt)}</td>
                        <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">{saleMethodsLabel(s)}</td>
                        <td className="r font-semibold tabular-nums">{paisaMoney(s.totalPaisa, sym)}</td>
                        <td className="r tabular-nums">
                          <div className="text-[#16A34A] dark:text-[#4ADE80] font-medium">{paisaMoney(paid, sym)}</div>
                          {s.paidCashPaisa > 0 && (
                            <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">Cash: {paisaMoney(s.paidCashPaisa, sym)}</div>
                          )}
                        </td>
                        <td className={`r font-semibold tabular-nums ${due > 0 ? 'text-[#B45309] dark:text-[#FBBF24]' : 'text-[#94A3B8] dark:text-[#6B7280]'}`}>
                          {due > 0 ? paisaMoney(due, sym) : '—'}
                        </td>
                        <td>
                          <Badge tone={s.status === 'cancelled' ? 'red' : due > 0 ? 'amber' : 'green'}>
                            {s.status === 'cancelled'
                              ? 'Cancelled'
                              : due > 0
                                ? paid > 0
                                  ? 'PARTIAL PAID'
                                  : 'CREDIT DUE'
                                : 'PAID'}
                          </Badge>
                        </td>
                        <td className="r">
                          <div className="inline-flex gap-1">
                            <Button size="sm" variant="ghost" title="View / Download Invoice" onClick={() => setViewSale(s)}>
                              <Eye size={13} />
                            </Button>
                            {s.status === 'completed' && due > 0 && s.customerId && hasPerm('baki.collect') && (
                              <Button
                                size="sm"
                                variant="ghost"
                                title="Collect Baki Due in Baki Khata"
                                onClick={() =>
                                  go(
                                    user.role === 'owner'
                                      ? '/owner/baki-khata'
                                      : user.role === 'admin'
                                        ? '/admin/customers'
                                        : '/customers',
                                  )
                                }
                              >
                                <Wallet size={13} className="text-[#16A34A] dark:text-[#4ADE80]" />
                              </Button>
                            )}
                            {s.status === 'completed' && (
                              <>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Edit Sale"
                                  onClick={() => (onEditSale ? onEditSale(s.id) : go('/pos', { editSaleId: s.id }))}
                                >
                                  <Edit2 size={13} />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Return Items"
                                  onClick={() => {
                                    setReturnTarget(s)
                                    setReturnQty({})
                                    setReturnReason('')
                                    setReturnMethod('cash')
                                  }}
                                >
                                  <RotateCcw size={13} className="text-[#D97706] dark:text-[#FBBF24]" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Cancel Sale"
                                  onClick={() => {
                                    setCancelTarget(s)
                                    setCancelReason('')
                                  }}
                                >
                                  <XCircle size={13} className="text-[#EF4444] dark:text-[#F87171]" />
                                </Button>
                              </>
                            )}
                            {onDeleteSale && (
                              <Button size="sm" variant="ghost" title="Delete Sale" onClick={() => onDeleteSale(s)}>
                                <Trash2 size={13} className="text-[#DC2626] dark:text-[#F87171]" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {returns.length === 0 ? (
            <Empty>No returns processed yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Return #</th>
                    <th>Invoice</th>
                    <th>Customer</th>
                    <th>Date</th>
                    <th>Items</th>
                    <th className="r">Settlement / Refund</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {returns.map((r) => {
                    const creditPaisa = r.creditAppliedPaisa ?? 0
                    return (
                      <tr key={r.id}>
                        <td className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{r.returnNo}</td>
                        <td className="font-mono text-xs">{r.sale?.invoiceNumber ?? '—'}</td>
                        <td>{r.sale?.customerName || 'Walk-in'}</td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtTime(r.createdAt, dateFmt)}</td>
                        <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">
                          {r.items.map((it) => `${it.product?.name ?? 'Item'} (${milliNum(it.qtyMilli)})`).join(', ')}
                        </td>
                        <td className="r text-xs tabular-nums">
                          {creditPaisa > 0 && (
                            <div className="text-[#4F46E5] dark:text-[#818CF8] font-semibold">Baki Credit {paisaMoney(creditPaisa, sym)}</div>
                          )}
                          {r.refundedPaisa > 0 && (
                            <div className="text-[#EF4444] dark:text-[#F87171] font-semibold">
                              {paisaMoney(r.refundedPaisa, sym)} ({PAY_METHOD_LABELS[r.refundMethod] ?? r.refundMethod})
                            </div>
                          )}
                          {creditPaisa === 0 && r.refundedPaisa === 0 && <span className="text-[#64748B] dark:text-[#94A3B8]">—</span>}
                        </td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{r.reason}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {viewSale && <InvoiceModal sale={viewSale} onClose={() => setViewSale(null)} />}

      {cancelTarget && (
        <Modal
          title={`Cancel ${cancelTarget.invoiceNumber}?`}
          onClose={() => setCancelTarget(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setCancelTarget(null)}>
                Keep Sale
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => executeCancel()}>
                {busy ? 'Cancelling…' : 'Confirm Cancel'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">
              All unreturned quantities will be restored to their original inventory batches and the paid total will be refunded.
            </p>
            <Field label="Cancellation Reason">
              <input
                autoFocus
                className={inputCls}
                placeholder="Reason for cancelling this bill..."
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </Field>
          </div>
        </Modal>
      )}

      {returnTarget && (
        <Modal
          title={`Return Items — ${returnTarget.invoiceNumber}`}
          onClose={() => setReturnTarget(null)}
          wide
          footer={
            <>
              <Button variant="ghost" onClick={() => setReturnTarget(null)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={() => executeReturn()}>
                {busy ? 'Processing…' : 'Process Return'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {(returnTarget.duePaisa ?? 0) > 0 && (
              <div className="rounded-[8px] border border-[#FDE68A] dark:border-[#F59E0B]/30 bg-[#FEF3C7] dark:bg-[#D97706]/16 px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]">
                This Baki invoice has <strong>{paisaMoney(returnTarget.duePaisa, sym)}</strong> unpaid balance. The return credit is applied to reduce that Baki due first before any cash/wallet refund is issued.
              </div>
            )}
            <div className="overflow-x-auto border border-[#E2E8F0] dark:border-[#262A34] rounded-[8px]">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="r">Sold</th>
                    <th className="r">Already Returned</th>
                    <th className="r">Returnable</th>
                    <th className="r">Return Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {returnTarget.items.map((it) => {
                    const avail = it.qtyMilli - it.returnedQtyMilli
                    return (
                      <tr key={it.id}>
                        <td className="font-medium">{it.productName}</td>
                        <td className="r">{milliNum(it.qtyMilli)} {it.unit}</td>
                        <td className="r">{milliNum(it.returnedQtyMilli)}</td>
                        <td className="r font-semibold">{milliNum(avail)}</td>
                        <td className="r">
                          <input
                            type="number"
                            min="0"
                            max={avail / 1000}
                            step="0.001"
                            disabled={avail <= 0}
                            className="w-24 h-7 rounded-[6px] border border-[#E5E9F0] dark:border-[#262B36] bg-white dark:bg-[#0E1015] text-[#0F172A] dark:text-[#F3F4F6] placeholder:text-[#94A3B8] dark:placeholder:text-[#6B7280] px-2 text-xs text-right tabular-nums focus:outline-none focus:border-[#4F46E5] dark:focus:border-[#6366F1] focus:ring-2 focus:ring-[#4F46E5]/15"
                            placeholder="0"
                            value={returnQty[it.id] ?? ''}
                            onChange={(e) => setReturnQty((prev) => ({ ...prev, [it.id]: e.target.value }))}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Refund Method">
                <select className={inputCls} value={returnMethod} onChange={(e) => setReturnMethod(e.target.value as PayMethod)}>
                  {ALL_PAY_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {PAY_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Return Reason">
                <input className={inputCls} placeholder="Damaged, expired, customer exchange..." value={returnReason} onChange={(e) => setReturnReason(e.target.value)} />
              </Field>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
