import { useEffect, useMemo, useState } from 'react'
import { Plus, Save, Trash2 } from 'lucide-react'
import { useApp } from '@/ctx'
import { api } from '@/lib/api'
import {
  calcLineTotalPaisa,
  calcPercentDiscountPaisa,
  calcTaxPaisa,
  safeToMilli,
  safeToPaisa,
} from '@/lib/money'
import {
  ALL_PAY_METHODS,
  PAY_METHOD_LABELS,
  fromMilli,
  fromPaisa,
  paisaMoney,
  type CustomerAccount,
  type PayMethod,
  type Product,
  type Sale,
} from '@/lib/types'
import { addDays, dayKey } from '@/lib/util'
import SalesPage from '@/pages/sales'
import { Button, Field, Modal, inputCls } from '@/ui/kit'

interface EditLineDraft {
  rowId: string
  productId: string
  qty: string
  unitPrice: string
}

export default function AdminSalesPage() {
  const { settings, toast, refreshAlerts } = useApp()
  const sym = settings.currencySymbol || '৳'

  const [refreshKey, setRefreshKey] = useState(0)
  const [editSale, setEditSale] = useState<Sale | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [customers, setCustomers] = useState<CustomerAccount[]>([])

  const [lines, setLines] = useState<EditLineDraft[]>([])
  const [saleType, setSaleType] = useState<'pos' | 'baki'>('pos')
  const [customerId, setCustomerId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [discountType, setDiscountType] = useState<'fixed' | 'percent'>('fixed')
  const [discountVal, setDiscountVal] = useState('0')
  const [payAmounts, setPayAmounts] = useState<Record<PayMethod, string>>({
    cash: '0',
    card: '0',
    bkash: '0',
    nagad: '0',
    bank: '0',
  })
  const [note, setNote] = useState('')

  const [deleteTarget, setDeleteTarget] = useState<Sale | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    Promise.all([api.getProducts(true), api.getCustomers()])
      .then(([p, c]) => {
        setProducts(p)
        setCustomers(c.customers)
      })
      .catch(() => undefined)
  }, [])

  const openEditModal = async (saleId: string) => {
    setBusy(true)
    try {
      const s = await api.getSale(saleId)
      setEditSale(s)
      setSaleType(s.saleType ?? (s.duePaisa > 0 ? 'baki' : 'pos'))
      setCustomerId(s.customerId ?? '')
      setCustomerName(s.customerName || '')
      setCustomerPhone(s.customerPhone || '')
      setDueDate(s.dueDate || addDays(dayKey(), settings.defaultCreditDays ?? 15))
      setDiscountType(s.discountType)
      setDiscountVal(
        s.discountType === 'percent'
          ? String((s.discountRaw ?? 0) / 100)
          : String((s.discountPaisa ?? 0) / 100),
      )
      setPayAmounts({
        cash: String((s.paidCashPaisa ?? 0) / 100),
        card: String((s.paidCardPaisa ?? 0) / 100),
        bkash: String((s.paidBkashPaisa ?? 0) / 100),
        nagad: String((s.paidNagadPaisa ?? 0) / 100),
        bank: String((s.paidBankPaisa ?? 0) / 100),
      })
      setNote(s.note || '')
      setLines(
        s.items.map((it) => ({
          rowId: crypto.randomUUID(),
          productId: it.productId,
          qty: String(fromMilli(it.qtyMilli)),
          unitPrice: String(fromPaisa(it.unitPricePaisa)),
        })),
      )
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])

  const subtotalPaisa = lines.reduce(
    (sum, l) => sum + calcLineTotalPaisa(safeToPaisa(l.unitPrice), safeToMilli(l.qty)),
    0,
  )

  const parsedDisc = Number(discountVal)
  const rawDisc = Number.isFinite(parsedDisc) && parsedDisc > 0 ? parsedDisc : 0
  const discountPaisa = Math.min(
    subtotalPaisa,
    discountType === 'percent'
      ? calcPercentDiscountPaisa(subtotalPaisa, safeToPaisa(Math.min(100, rawDisc)))
      : safeToPaisa(rawDisc),
  )
  const taxablePaisa = Math.max(0, subtotalPaisa - discountPaisa)
  const taxPaisa = (settings.taxRateBps ?? 0) > 0 ? calcTaxPaisa(taxablePaisa, settings.taxRateBps ?? 0) : 0
  const grandTotalPaisa = taxablePaisa + taxPaisa
  const totalPaidPaisa = ALL_PAY_METHODS.reduce((sum, m) => sum + safeToPaisa(payAmounts[m]), 0)
  const duePreviewPaisa = Math.max(0, grandTotalPaisa - totalPaidPaisa)

  const saveEditSale = async () => {
    if (!editSale) return
    const validLines = lines
      .map((l) => ({
        productId: l.productId,
        qty: Number(l.qty) || 0,
        unitPrice: Number(l.unitPrice) || 0,
      }))
      .filter((l) => l.productId && l.qty > 0)

    if (validLines.length === 0) return toast('Keep at least one product line with quantity > 0', 'err')
    if (saleType === 'baki' && !customerId) return toast('Select a customer account for Baki credit sale', 'err')
    if (saleType === 'pos' && totalPaidPaisa < grandTotalPaisa) {
      return toast('Paid POS sale requires full payment. Switch Sale Type to Baki for due.', 'err')
    }
    if (totalPaidPaisa > grandTotalPaisa) {
      return toast('Payment amounts exceed total bill', 'err')
    }

    const selCust = customers.find((c) => c.id === customerId)
    setBusy(true)
    try {
      const updated = await api.createSale({
        clientRequestId: crypto.randomUUID(),
        replaceSaleId: editSale.id,
        saleType,
        customerId: customerId || null,
        dueDate: saleType === 'baki' ? dueDate : null,
        customerName: selCust ? selCust.name : customerName.trim(),
        customerPhone: selCust ? selCust.phone : customerPhone.trim(),
        discountType,
        discountValue: discountType === 'percent' ? Math.min(100, rawDisc) : rawDisc,
        cash: Number(payAmounts.cash) || 0,
        card: Number(payAmounts.card) || 0,
        bkash: Number(payAmounts.bkash) || 0,
        nagad: Number(payAmounts.nagad) || 0,
        bank: Number(payAmounts.bank) || 0,
        note: note.trim(),
        lines: validLines,
      })
      toast(`Updated invoice ${updated.invoiceNumber}`)
      setEditSale(null)
      setRefreshKey((k) => k + 1)
      await refreshAlerts()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const confirmDeleteSale = async () => {
    if (!deleteTarget) return
    setBusy(true)
    try {
      const res = await api.deleteSale(deleteTarget.id)
      toast(`Deleted invoice ${res.invoiceNumber} and restored stock/ledger`)
      setDeleteTarget(null)
      setRefreshKey((k) => k + 1)
      await refreshAlerts()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SalesPage
        key={refreshKey}
        showNewSale={false}
        onEditSale={openEditModal}
        onDeleteSale={(sale) => setDeleteTarget(sale)}
      />

      {editSale && (
        <Modal
          title={`Edit Sale — ${editSale.invoiceNumber}`}
          wide
          onClose={() => setEditSale(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setEditSale(null)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={saveEditSale}>
                <Save size={14} />
                {busy ? 'Saving…' : 'Save Sale Changes'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Sale Type">
                <select
                  className={inputCls}
                  value={saleType}
                  onChange={(e) => setSaleType(e.target.value as 'pos' | 'baki')}
                >
                  <option value="pos">Paid POS Sale</option>
                  <option value="baki">Baki (Credit Sale)</option>
                </select>
              </Field>
              <Field label="Customer Account">
                <select
                  className={inputCls}
                  value={customerId}
                  onChange={(e) => {
                    const id = e.target.value
                    setCustomerId(id)
                    const cust = customers.find((c) => c.id === id)
                    if (cust) {
                      setCustomerName(cust.name)
                      setCustomerPhone(cust.phone)
                    }
                  }}
                >
                  <option value="">Walk-in Customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone || 'No phone'})
                    </option>
                  ))}
                </select>
              </Field>
              {saleType === 'baki' ? (
                <Field label="Due Date">
                  <input type="date" className={inputCls} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </Field>
              ) : (
                <Field label="Walk-in Customer Name">
                  <input
                    className={inputCls}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    disabled={Boolean(customerId)}
                  />
                </Field>
              )}
            </div>

            <div className="border border-[#E2E8F0] dark:border-[#262A34] rounded-[10px] overflow-hidden">
              <div className="px-3 py-2 bg-[#F8FAFC] dark:bg-[#1A1D24] border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between">
                <span className="text-xs font-bold text-[#0F172A] dark:text-[#F3F4F6]">Line Items</span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const first = products[0]
                    if (!first) return
                    setLines((prev) => [
                      ...prev,
                      {
                        rowId: crypto.randomUUID(),
                        productId: first.id,
                        qty: '1',
                        unitPrice: String((first.effectiveSellingPricePaisa ?? first.defaultSellingPricePaisa) / 100),
                      },
                    ])
                  }}
                >
                  <Plus size={12} />
                  Add Item
                </Button>
              </div>
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262A34] max-h-60 overflow-y-auto">
                {lines.map((line, idx) => (
                  <div key={line.rowId} className="p-2.5 grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-5">
                      <select
                        className={inputCls}
                        value={line.productId}
                        onChange={(e) => {
                          const pid = e.target.value
                          const p = productMap.get(pid)
                          setLines((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    productId: pid,
                                    unitPrice: p
                                      ? String((p.effectiveSellingPricePaisa ?? p.defaultSellingPricePaisa) / 100)
                                      : x.unitPrice,
                                  }
                                : x,
                            ),
                          )
                        }}
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.unit})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2">
                      <input
                        type="number"
                        min="0.001"
                        step="any"
                        className={inputCls}
                        placeholder="Qty"
                        value={line.qty}
                        onChange={(e) =>
                          setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: e.target.value } : x)))
                        }
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        className={inputCls}
                        placeholder="Price"
                        value={line.unitPrice}
                        onChange={(e) =>
                          setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, unitPrice: e.target.value } : x)))
                        }
                      />
                    </div>
                    <div className="col-span-2 flex items-center justify-end gap-1">
                      <span className="text-xs font-semibold tabular-nums text-[#0F172A] dark:text-[#F3F4F6]">
                        {paisaMoney(calcLineTotalPaisa(safeToPaisa(line.unitPrice), safeToMilli(line.qty)), sym)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-[#EF4444] dark:text-[#F87171] hover:bg-[#FEE2E2] dark:hover:bg-[#DC2626]/20 rounded cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Discount Type">
                <select
                  className={inputCls}
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as 'fixed' | 'percent')}
                >
                  <option value="fixed">Fixed ({sym})</option>
                  <option value="percent">Percentage (%)</option>
                </select>
              </Field>
              <Field label={discountType === 'percent' ? 'Discount (%)' : `Discount (${sym})`}>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className={inputCls}
                  value={discountVal}
                  onChange={(e) => setDiscountVal(e.target.value)}
                />
              </Field>
              <Field label="Sale Note">
                <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {ALL_PAY_METHODS.map((m) => (
                <Field key={m} label={PAY_METHOD_LABELS[m]}>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className={inputCls}
                    value={payAmounts[m]}
                    onChange={(e) => setPayAmounts((prev) => ({ ...prev, [m]: e.target.value }))}
                  />
                </Field>
              ))}
            </div>

            <div className="rounded-[8px] bg-[#F8FAFC] dark:bg-[#1A1D24] border border-[#E2E8F0] dark:border-[#262A34] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                Subtotal: <strong>{paisaMoney(subtotalPaisa, sym)}</strong> • Discount:{' '}
                <strong>{paisaMoney(discountPaisa, sym)}</strong> • Total:{' '}
                <strong className="text-[#4F46E5] dark:text-[#818CF8]">{paisaMoney(grandTotalPaisa, sym)}</strong>
              </div>
              <div>
                Paid: <strong className="text-[#16A34A] dark:text-[#4ADE80]">{paisaMoney(totalPaidPaisa, sym)}</strong> • Remaining Due:{' '}
                <strong className={duePreviewPaisa > 0 ? 'text-[#D97706] dark:text-[#FBBF24]' : 'text-[#64748B] dark:text-[#94A3B8]'}>
                  {paisaMoney(duePreviewPaisa, sym)}
                </strong>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          title={`Delete Sale — ${deleteTarget.invoiceNumber}`}
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button variant="danger" disabled={busy} onClick={confirmDeleteSale}>
                <Trash2 size={13} />
                {busy ? 'Deleting…' : 'Delete Sale Permanently'}
              </Button>
            </>
          }
        >
          <p className="text-xs text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
            Deleting <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{deleteTarget.invoiceNumber}</strong> will restore all sold item
            quantities back to inventory batches, reverse any customer Baki balance, and record a refund cashbook entry if
            payments were collected. This action is logged in the Audit Log.
          </p>
        </Modal>
      )}
    </>
  )
}
