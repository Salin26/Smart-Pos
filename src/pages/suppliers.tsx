import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Plus, RotateCcw, Trash2, Truck, XCircle } from 'lucide-react'
import { useApp } from '@/ctx'
import { api } from '@/lib/api'
import {
  ALL_PAY_METHODS,
  PAY_METHOD_LABELS,
  fromPaisa,
  milliNum,
  paisaMoney,
  type PayMethod,
  type Product,
  type Purchase,
  type PurchaseReturn,
  type Supplier,
} from '@/lib/types'
import { fmtTime } from '@/lib/util'
import { Badge, Button, Card, Empty, Field, Modal, PageHeader, Tabs, inputCls } from '@/ui/kit'

interface PurchaseDraftLine {
  productId: string
  batchNo: string
  quantity: string
  unitCost: string
  sellingPrice: string
  expiryDate: string
}

export default function SuppliersPage() {
  const { settings, toast, refreshAlerts, hasPerm } = useApp()
  const sym = settings.currencySymbol || '৳'
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'
  const canSuppliers = hasPerm('suppliers.manage')
  const canPurchases = hasPerm('purchases.manage')

  const [tab, setTab] = useState<'purchases' | 'suppliers' | 'returns'>(canPurchases ? 'purchases' : 'suppliers')
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [purchaseReturns, setPurchaseReturns] = useState<PurchaseReturn[]>([])
  const [products, setProducts] = useState<Product[]>([])

  // Supplier modal
  const [supModal, setSupModal] = useState(false)
  const [editingSup, setEditingSup] = useState<Supplier | null>(null)
  const [sName, setSName] = useState('')
  const [sPhone, setSPhone] = useState('')
  const [sEmail, setSEmail] = useState('')
  const [sAddress, setSAddress] = useState('')
  const [sNotes, setSNotes] = useState('')

  // Purchase modal
  const [purModal, setPurModal] = useState(false)
  const [purSupId, setPurSupId] = useState('')
  const [purStatus, setPurStatus] = useState<'received' | 'ordered'>('received')
  const [purMethod, setPurMethod] = useState<PayMethod>('cash')
  const [purNote, setPurNote] = useState('')
  const [purLines, setPurLines] = useState<PurchaseDraftLine[]>([])

  // Receive pending Purchase Order modal
  const [receiveTarget, setReceiveTarget] = useState<Purchase | null>(null)
  const [receiveMethod, setReceiveMethod] = useState<PayMethod>('cash')
  const [receiveNote, setReceiveNote] = useState('')

  // Cancel pending Purchase Order modal
  const [cancelTarget, setCancelTarget] = useState<Purchase | null>(null)

  // Purchase Return modal
  const [retPurchase, setRetPurchase] = useState<Purchase | null>(null)
  const [retQtyMap, setRetQtyMap] = useState<Record<string, string>>({})
  const [retMethod, setRetMethod] = useState<PayMethod>('cash')
  const [retReason, setRetReason] = useState('')

  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const [s, p, pr, rets] = await Promise.all([
        canSuppliers ? api.getSuppliers() : Promise.resolve([]),
        canPurchases ? api.getPurchases() : Promise.resolve([]),
        api.getProducts(false),
        canPurchases ? api.getPurchaseReturns() : Promise.resolve([]),
      ])
      setSuppliers(s)
      setPurchases(p)
      setProducts(pr)
      setPurchaseReturns(rets)
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }, [canPurchases, canSuppliers, toast])

  useEffect(() => {
    load()
  }, [load])

  const openSupCreate = () => {
    setEditingSup(null)
    setSName('')
    setSPhone('')
    setSEmail('')
    setSAddress('')
    setSNotes('')
    setSupModal(true)
  }

  const openSupEdit = (s: Supplier) => {
    setEditingSup(s)
    setSName(s.name)
    setSPhone(s.phone)
    setSEmail(s.email)
    setSAddress(s.address)
    setSNotes(s.notes)
    setSupModal(true)
  }

  const saveSupplier = async () => {
    if (!sName.trim()) return toast('Supplier name is required', 'err')
    setBusy(true)
    try {
      if (editingSup) {
        await api.updateSupplier(editingSup.id, {
          name: sName.trim(),
          phone: sPhone.trim(),
          email: sEmail.trim(),
          address: sAddress.trim(),
          notes: sNotes.trim(),
        })
        toast('Supplier updated')
      } else {
        await api.createSupplier({
          name: sName.trim(),
          phone: sPhone.trim(),
          email: sEmail.trim(),
          address: sAddress.trim(),
          notes: sNotes.trim(),
        })
        toast('Supplier added')
      }
      setSupModal(false)
      load()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const openNewPurchase = () => {
    if (suppliers.length === 0) return toast('Add a supplier first before creating a purchase', 'err')
    if (products.length === 0) return toast('Add products first before creating a purchase', 'err')
    const firstProd = products[0]
    setPurSupId(suppliers[0]?.id ?? '')
    setPurStatus('received')
    setPurMethod('cash')
    setPurNote('')
    setPurLines([
      {
        productId: firstProd.id,
        batchNo: `B-${Date.now().toString().slice(-5)}`,
        quantity: '10',
        unitCost: String(fromPaisa(firstProd.defaultPurchasePricePaisa)),
        sellingPrice: String(fromPaisa(firstProd.defaultSellingPricePaisa)),
        expiryDate: '',
      },
    ])
    setPurModal(true)
  }

  const purchaseTotalTaka = purLines.reduce(
    (s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitCost) || 0),
    0,
  )

  const submitPurchase = async () => {
    if (!purSupId) return toast('Select a supplier', 'err')
    if (purLines.length === 0) return toast('Add at least one item', 'err')
    for (let i = 0; i < purLines.length; i++) {
      const l = purLines[i]
      const qty = Number(l.quantity)
      const cost = Number(l.unitCost)
      const sell = Number(l.sellingPrice)
      if (!l.productId) return toast(`Line ${i + 1}: select a product`, 'err')
      if (!Number.isFinite(qty) || qty <= 0) return toast(`Line ${i + 1}: quantity must be greater than zero`, 'err')
      if (!Number.isFinite(cost) || cost < 0) return toast(`Line ${i + 1}: unit cost cannot be negative`, 'err')
      if (!Number.isFinite(sell) || sell < 0) return toast(`Line ${i + 1}: selling price cannot be negative`, 'err')
    }
    setBusy(true)
    try {
      await api.createPurchase({
        supplierId: purSupId,
        orderStatus: purStatus,
        paymentMethod: purMethod,
        note: purNote.trim(),
        clientRequestId: crypto.randomUUID(),
        items: purLines.map((l) => ({
          productId: l.productId,
          batchNo: l.batchNo.trim() || undefined,
          quantity: Number(l.quantity) || 0,
          unitCost: Number(l.unitCost) || 0,
          sellingPrice: Number(l.sellingPrice) || 0,
          expiryDate: l.expiryDate || null,
        })),
      })
      toast(
        purStatus === 'received'
          ? 'Purchase received & stock batches created'
          : 'Pending purchase order created',
      )
      setPurModal(false)
      await Promise.all([load(), refreshAlerts()])
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const confirmReceivePurchase = async () => {
    if (!receiveTarget) return
    setBusy(true)
    try {
      await api.receivePurchase(receiveTarget.id, {
        paymentMethod: receiveMethod,
        note: receiveNote.trim() || undefined,
      })
      toast(`Purchase ${receiveTarget.purchaseNo} received & stock added`)
      setReceiveTarget(null)
      await Promise.all([load(), refreshAlerts()])
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const confirmCancelPurchase = async () => {
    if (!cancelTarget) return
    setBusy(true)
    try {
      await api.cancelPurchase(cancelTarget.id)
      toast(`Purchase order ${cancelTarget.purchaseNo} cancelled`)
      setCancelTarget(null)
      await load()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const openPurchaseReturn = (p: Purchase) => {
    const initial: Record<string, string> = {}
    p.items.forEach((it) => {
      initial[it.id] = ''
    })
    setRetQtyMap(initial)
    setRetMethod('cash')
    setRetReason('')
    setRetPurchase(p)
  }

  const submitPurchaseReturn = async () => {
    if (!retPurchase) return
    const lines = retPurchase.items
      .map((it) => ({ purchaseItemId: it.id, qty: Number(retQtyMap[it.id] || 0) }))
      .filter((l) => l.qty > 0)
    if (lines.length === 0) return toast('Enter return quantity for at least one item', 'err')
    if (!retReason.trim()) return toast('Enter a return reason', 'err')
    setBusy(true)
    try {
      await api.createPurchaseReturn({
        clientRequestId: crypto.randomUUID(),
        purchaseId: retPurchase.id,
        refundMethod: retMethod,
        reason: retReason.trim(),
        lines,
      })
      toast('Purchase return processed & stock reduced')
      setRetPurchase(null)
      await Promise.all([load(), refreshAlerts()])
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Purchases & Suppliers" sub="Manage supplier directory, purchase orders, FIFO stock receipts, and returns">
        {canSuppliers && (
          <Button variant="outline" onClick={openSupCreate}>
            <Truck size={14} />
            Add Supplier
          </Button>
        )}
        {canPurchases && (
          <Button onClick={openNewPurchase}>
            <Plus size={14} />
            New Purchase Order
          </Button>
        )}
      </PageHeader>

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          ...(canPurchases ? [{ id: 'purchases' as const, label: `Purchase Orders (${purchases.length})` }] : []),
          ...(canSuppliers ? [{ id: 'suppliers' as const, label: `Suppliers (${suppliers.length})` }] : []),
          ...(canPurchases ? [{ id: 'returns' as const, label: `Purchase Returns (${purchaseReturns.length})` }] : []),
        ]}
      />

      {tab === 'suppliers' ? (
        <Card className="overflow-hidden">
          {suppliers.length === 0 ? (
            <Empty>No suppliers added yet. Add a supplier to record purchases.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Supplier</th>
                    <th>Contact</th>
                    <th className="r">Orders</th>
                    <th className="r">Total Purchased</th>
                    <th className="r">Returned</th>
                    <th className="r">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{s.name}</div>
                        {s.address && <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{s.address}</div>}
                      </td>
                      <td className="text-xs">
                        <div>{s.phone || '—'}</div>
                        {s.email && <div className="text-[#64748B] dark:text-[#94A3B8]">{s.email}</div>}
                      </td>
                      <td className="r tabular-nums">{s.purchaseCount ?? 0}</td>
                      <td className="r font-semibold tabular-nums">{paisaMoney(s.purchaseTotalPaisa, sym)}</td>
                      <td className="r text-[#64748B] dark:text-[#94A3B8] tabular-nums">{paisaMoney(s.returnedTotalPaisa ?? 0, sym)}</td>
                      <td className="r">
                        <Button size="sm" variant="outline" onClick={() => openSupEdit(s)}>
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : tab === 'purchases' ? (
        <Card className="overflow-hidden">
          {purchases.length === 0 ? (
            <Empty>No purchases recorded yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Purchase #</th>
                    <th>Supplier</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th>Items</th>
                    <th className="r">Total</th>
                    <th className="r">Paid</th>
                    <th className="r">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {purchases.map((p) => {
                    const isOrdered = p.orderStatus === 'ordered'
                    const isReceived = p.orderStatus === 'received'
                    const hasReturnable =
                      isReceived &&
                      p.items.some((it) => {
                        const unreturned = it.qtyMilli - (it.returnedQtyMilli ?? 0)
                        const batchAvail = it.batch?.remainingQtyMilli ?? 0
                        return Math.min(unreturned, batchAvail) > 0
                      })
                    return (
                      <tr key={p.id}>
                        <td>
                          <span className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{p.purchaseNo}</span>
                        </td>
                        <td className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{p.supplier.name}</td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtTime(p.purchasedAt, dateFmt)}</td>
                        <td>
                          <Badge tone={isReceived ? 'green' : p.orderStatus === 'cancelled' ? 'red' : 'amber'}>
                            {isReceived ? 'Received' : p.orderStatus === 'cancelled' ? 'Cancelled' : 'Ordered'}
                          </Badge>
                        </td>
                        <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">
                          {p.items.map((it) => `${it.product.name} (${milliNum(it.qtyMilli)} ${it.product.unit})`).join(', ')}
                          {(p.returnedPaisa ?? 0) > 0 && (
                            <div className="text-[11px] text-[#D97706] dark:text-[#FBBF24] mt-0.5">
                              Returned: {paisaMoney(p.returnedPaisa ?? 0, sym)}
                            </div>
                          )}
                        </td>
                        <td className="r font-semibold tabular-nums">{paisaMoney(p.subtotalPaisa, sym)}</td>
                        <td className="r text-[#16A34A] dark:text-[#4ADE80] font-medium tabular-nums">{paisaMoney(p.paidPaisa, sym)}</td>
                        <td className="r">
                          <div className="inline-flex gap-1.5">
                            {isOrdered && (
                              <>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => {
                                    setReceiveTarget(p)
                                    setReceiveMethod('cash')
                                    setReceiveNote('')
                                  }}
                                >
                                  <CheckCircle2 size={12} />
                                  Receive Stock
                                </Button>
                                <Button size="sm" variant="danger" onClick={() => setCancelTarget(p)}>
                                  <XCircle size={12} />
                                  Cancel
                                </Button>
                              </>
                            )}
                            {hasReturnable && (
                              <Button size="sm" variant="outline" onClick={() => openPurchaseReturn(p)}>
                                <RotateCcw size={12} />
                                Return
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
          {purchaseReturns.length === 0 ? (
            <Empty>No purchase returns recorded yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Return #</th>
                    <th>Purchase #</th>
                    <th>Supplier</th>
                    <th>Date</th>
                    <th>Returned Items</th>
                    <th className="r">Total Refund</th>
                    <th>Method</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {purchaseReturns.map((pr) => (
                    <tr key={pr.id}>
                      <td>
                        <span className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">{pr.returnNo}</span>
                      </td>
                      <td className="font-mono text-xs">{pr.purchase?.purchaseNo ?? '—'}</td>
                      <td className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{pr.supplier?.name ?? '—'}</td>
                      <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtTime(pr.createdAt, dateFmt)}</td>
                      <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">
                        {pr.items
                          .map((it) => `${it.product?.name ?? 'Item'} (${milliNum(it.qtyMilli)} ${it.product?.unit ?? ''})`)
                          .join(', ')}
                      </td>
                      <td className="r font-semibold text-[#16A34A] dark:text-[#4ADE80] tabular-nums">{paisaMoney(pr.refundedPaisa || pr.totalAmountPaisa, sym)}</td>
                      <td className="text-xs font-medium">{PAY_METHOD_LABELS[pr.refundMethod] ?? pr.refundMethod}</td>
                      <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">{pr.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {supModal && (
        <Modal
          title={editingSup ? `Edit ${editingSup.name}` : 'Add Supplier'}
          onClose={() => setSupModal(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setSupModal(false)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={saveSupplier}>
                {busy ? 'Saving…' : 'Save Supplier'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Supplier Name">
              <input autoFocus className={inputCls} value={sName} onChange={(e) => setSName(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone">
                <input className={inputCls} value={sPhone} onChange={(e) => setSPhone(e.target.value)} />
              </Field>
              <Field label="Email">
                <input className={inputCls} value={sEmail} onChange={(e) => setSEmail(e.target.value)} />
              </Field>
            </div>
            <Field label="Address">
              <input className={inputCls} value={sAddress} onChange={(e) => setSAddress(e.target.value)} />
            </Field>
            <Field label="Notes">
              <input className={inputCls} value={sNotes} onChange={(e) => setSNotes(e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}

      {purModal && (
        <Modal
          title="New Purchase Order"
          onClose={() => setPurModal(false)}
          wide
          footer={
            <>
              <Button variant="ghost" onClick={() => setPurModal(false)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={submitPurchase}>
                {busy
                  ? 'Saving…'
                  : purStatus === 'received'
                    ? `Receive & Pay (${sym}${purchaseTotalTaka.toFixed(2)})`
                    : `Save Pending Order (${sym}${purchaseTotalTaka.toFixed(2)})`}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Supplier">
                <select className={inputCls} value={purSupId} onChange={(e) => setPurSupId(e.target.value)}>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Receiving Action">
                <select
                  className={inputCls}
                  value={purStatus}
                  onChange={(e) => setPurStatus(e.target.value as 'received' | 'ordered')}
                >
                  <option value="received">Receive Stock Immediately (Full Payment)</option>
                  <option value="ordered">Save as Pending Purchase Order</option>
                </select>
              </Field>
              <Field label={purStatus === 'received' ? 'Payment Method' : 'Expected Payment Method'}>
                <select
                  className={inputCls}
                  value={purMethod}
                  disabled={purStatus === 'ordered'}
                  onChange={(e) => setPurMethod(e.target.value as PayMethod)}
                >
                  {ALL_PAY_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {PAY_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F3F4F6]">Purchase Items</span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const p = products[0]
                    if (!p) return
                    setPurLines((prev) => [
                      ...prev,
                      {
                        productId: p.id,
                        batchNo: `B-${Date.now().toString().slice(-5)}-${prev.length + 1}`,
                        quantity: '1',
                        unitCost: String(fromPaisa(p.defaultPurchasePricePaisa)),
                        sellingPrice: String(fromPaisa(p.defaultSellingPricePaisa)),
                        expiryDate: '',
                      },
                    ])
                  }}
                >
                  <Plus size={12} />
                  Add Row
                </Button>
              </div>

              {purLines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-end rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] p-2.5 bg-[#F8FAFC] dark:bg-[#1A1D24]">
                  <Field label="Product" className="col-span-4">
                    <select
                      className={inputCls + ' h-8 text-xs'}
                      value={line.productId}
                      onChange={(e) => {
                        const p = products.find((x) => x.id === e.target.value)
                        setPurLines((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  productId: e.target.value,
                                  unitCost: p ? String(fromPaisa(p.defaultPurchasePricePaisa)) : row.unitCost,
                                  sellingPrice: p ? String(fromPaisa(p.defaultSellingPricePaisa)) : row.sellingPrice,
                                }
                              : row,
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
                  </Field>
                  <Field label="Batch" className="col-span-2">
                    <input
                      className={inputCls + ' h-8 text-xs'}
                      value={line.batchNo}
                      onChange={(e) =>
                        setPurLines((prev) => prev.map((r, i) => (i === idx ? { ...r, batchNo: e.target.value } : r)))
                      }
                    />
                  </Field>
                  <Field label="Qty" className="col-span-1">
                    <input
                      type="number"
                      min="0.001"
                      step="0.001"
                      className={inputCls + ' h-8 text-xs'}
                      value={line.quantity}
                      onChange={(e) =>
                        setPurLines((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)))
                      }
                    />
                  </Field>
                  <Field label="Cost" className="col-span-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className={inputCls + ' h-8 text-xs'}
                      value={line.unitCost}
                      onChange={(e) =>
                        setPurLines((prev) => prev.map((r, i) => (i === idx ? { ...r, unitCost: e.target.value } : r)))
                      }
                    />
                  </Field>
                  <Field label="Sell" className="col-span-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className={inputCls + ' h-8 text-xs'}
                      value={line.sellingPrice}
                      onChange={(e) =>
                        setPurLines((prev) => prev.map((r, i) => (i === idx ? { ...r, sellingPrice: e.target.value } : r)))
                      }
                    />
                  </Field>
                  <div className="col-span-1 flex justify-end pb-1">
                    <button
                      type="button"
                      className="text-[#EF4444] dark:text-[#F87171] hover:bg-[#FEE2E2] dark:hover:bg-[#DC2626]/20 p-1.5 rounded-[6px] cursor-pointer"
                      onClick={() => setPurLines((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <Field label="Note">
              <input className={inputCls} value={purNote} onChange={(e) => setPurNote(e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}

      {receiveTarget && (
        <Modal
          title={`Receive Purchase Order — ${receiveTarget.purchaseNo}`}
          onClose={() => setReceiveTarget(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setReceiveTarget(null)}>
                Cancel
              </Button>
              <Button variant="success" disabled={busy} onClick={confirmReceivePurchase}>
                {busy ? 'Receiving…' : `Confirm Receipt & Pay ${paisaMoney(receiveTarget.subtotalPaisa, sym)}`}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[#64748B] dark:text-[#94A3B8]">Supplier</span>
                <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{receiveTarget.supplier.name}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B] dark:text-[#94A3B8]">Total Order Value</span>
                <strong className="text-[#4F46E5] dark:text-[#818CF8]">{paisaMoney(receiveTarget.subtotalPaisa, sym)}</strong>
              </div>
            </div>
            <Field label="Settlement Payment Method">
              <select
                className={inputCls}
                value={receiveMethod}
                onChange={(e) => setReceiveMethod(e.target.value as PayMethod)}
              >
                {ALL_PAY_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAY_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Receipt Note (Optional)">
              <input className={inputCls} value={receiveNote} onChange={(e) => setReceiveNote(e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}

      {cancelTarget && (
        <Modal
          title={`Cancel Purchase Order — ${cancelTarget.purchaseNo}`}
          onClose={() => setCancelTarget(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setCancelTarget(null)}>
                Keep Order
              </Button>
              <Button variant="danger" disabled={busy} onClick={confirmCancelPurchase}>
                {busy ? 'Cancelling…' : 'Confirm Cancel Order'}
              </Button>
            </>
          }
        >
          <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">
            Are you sure you want to cancel pending purchase order{' '}
            <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{cancelTarget.purchaseNo}</strong> from{' '}
            <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{cancelTarget.supplier.name}</strong>? No stock or payment records were created for this order.
          </p>
        </Modal>
      )}

      {retPurchase && (
        <Modal
          title={`Purchase Return — ${retPurchase.purchaseNo}`}
          onClose={() => setRetPurchase(null)}
          wide
          footer={
            <>
              <Button variant="ghost" onClick={() => setRetPurchase(null)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={submitPurchaseReturn}>
                {busy ? 'Processing…' : 'Confirm Purchase Return'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-3 text-xs flex flex-wrap justify-between gap-2">
              <span>
                Supplier: <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{retPurchase.supplier.name}</strong>
              </span>
              <span>
                Original Paid Amount:{' '}
                <strong className="text-[#16A34A] dark:text-[#4ADE80]">{paisaMoney(retPurchase.paidPaisa, sym)}</strong>
              </span>
            </div>

            <div className="overflow-x-auto border border-[#E2E8F0] dark:border-[#262A34] rounded-[8px]">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Batch</th>
                    <th className="r">Purchased</th>
                    <th className="r">Returned</th>
                    <th className="r">Unsold Batch</th>
                    <th className="r">Cost</th>
                    <th className="r w-28">Return Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {retPurchase.items.map((it) => {
                    const unreturned = it.qtyMilli - (it.returnedQtyMilli ?? 0)
                    const batchAvail = it.batch?.remainingQtyMilli ?? 0
                    const maxMilli = Math.max(0, Math.min(unreturned, batchAvail))
                    return (
                      <tr key={it.id}>
                        <td className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{it.product.name}</td>
                        <td className="font-mono text-xs">{it.batchNo}</td>
                        <td className="r">{milliNum(it.qtyMilli)} {it.product.unit}</td>
                        <td className="r">{milliNum(it.returnedQtyMilli ?? 0)}</td>
                        <td className="r">{milliNum(batchAvail)}</td>
                        <td className="r">{paisaMoney(it.unitCostPaisa, sym)}</td>
                        <td className="r">
                          <input
                            type="number"
                            min="0"
                            max={maxMilli / 1000}
                            step="0.001"
                            disabled={maxMilli <= 0}
                            className={inputCls + ' h-8 text-xs text-right'}
                            value={retQtyMap[it.id] ?? ''}
                            onChange={(e) => setRetQtyMap((prev) => ({ ...prev, [it.id]: e.target.value }))}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Refund Received Via">
                <select className={inputCls} value={retMethod} onChange={(e) => setRetMethod(e.target.value as PayMethod)}>
                  {ALL_PAY_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {PAY_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Return Reason">
                <input
                  className={inputCls}
                  placeholder="e.g. Damaged packaging / near expiry"
                  value={retReason}
                  onChange={(e) => setRetReason(e.target.value)}
                />
              </Field>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
