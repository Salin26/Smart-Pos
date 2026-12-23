import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, Package, SlidersHorizontal } from 'lucide-react'
import { ProductImage } from '@/components/ProductImage'
import { useApp } from '@/ctx'
import { api } from '@/lib/api'
import {
  fromPaisa,
  milliNum,
  paisaMoney,
  type InventoryBatch,
  type Product,
  type StockMovement,
} from '@/lib/types'
import { dayKey, fmtDate, fmtTime } from '@/lib/util'
import { Badge, Button, Card, Empty, Field, Modal, PageHeader, Stat, Tabs, inputCls } from '@/ui/kit'

export default function InventoryPage() {
  const { user, settings, toast, refreshAlerts } = useApp()
  const sym = settings.currencySymbol || '৳'
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'
  const today = dayKey()

  const [tab, setTab] = useState<'summary' | 'batches' | 'movements'>('summary')
  const [products, setProducts] = useState<Product[]>([])
  const [batches, setBatches] = useState<InventoryBatch[]>([])
  const [movements, setMovements] = useState<StockMovement[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'in' | 'low' | 'out'>('all')

  const [modalType, setModalType] = useState<'stock_in' | 'stock_out' | 'adjustment' | null>(null)
  const [selectedProdId, setSelectedProdId] = useState('')
  const [selectedBatchId, setSelectedBatchId] = useState('')
  const [qty, setQty] = useState('')
  const [batchNo, setBatchNo] = useState('')
  const [unitCost, setUnitCost] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const [p, b, m] = await Promise.all([api.getProducts(false), api.getBatches(), api.getMovements(200)])
      setProducts(p)
      setBatches(b)
      setMovements(m)
      setSelectedProdId((prev) => prev || p[0]?.id || '')
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const openModalForProduct = (type: 'stock_in' | 'stock_out', prod?: Product) => {
    setModalType(type)
    const target = prod ?? products[0]
    setSelectedProdId(target?.id ?? '')
    setSelectedBatchId('')
    setQty('')
    setBatchNo(`IN-${Date.now().toString().slice(-5)}`)
    setUnitCost(target ? String(fromPaisa(target.defaultPurchasePricePaisa)) : '0')
    setUnitPrice(target ? String(fromPaisa(target.defaultSellingPricePaisa)) : '0')
    setExpiryDate('')
    setNote('')
  }

  const openModalForBatch = (type: 'stock_in' | 'stock_out' | 'adjustment', batch?: InventoryBatch) => {
    setModalType(type)
    const pId = batch?.productId ?? products[0]?.id ?? ''
    setSelectedProdId(pId)
    setSelectedBatchId(batch?.id ?? '')
    const prod = products.find((p) => p.id === pId)
    setQty(type === 'adjustment' && batch ? String(batch.remainingQtyMilli / 1000) : '')
    setBatchNo(`IN-${Date.now().toString().slice(-5)}`)
    setUnitCost(prod ? String(fromPaisa(prod.defaultPurchasePricePaisa)) : '0')
    setUnitPrice(prod ? String(fromPaisa(prod.defaultSellingPricePaisa)) : '0')
    setExpiryDate('')
    setNote('')
  }

  const submitAdjustment = async () => {
    if (!modalType || !selectedProdId) return
    const q = Number(qty)
    if (!Number.isFinite(q)) return toast('Enter a valid quantity', 'err')
    if (modalType !== 'adjustment' && q <= 0) return toast('Quantity must be greater than zero', 'err')
    if (modalType === 'adjustment' && q < 0) return toast('Adjusted stock quantity cannot be negative', 'err')
    setBusy(true)
    try {
      await api.adjustInventory({
        productId: selectedProdId,
        movementType: modalType,
        batchId: selectedBatchId || undefined,
        quantity: q,
        batchNo: batchNo.trim() || undefined,
        unitCost: unitCost ? Math.max(0, Number(unitCost)) : undefined,
        unitPrice: unitPrice ? Math.max(0, Number(unitPrice)) : undefined,
        expiryDate: expiryDate || null,
        note: note.trim() || undefined,
      })
      toast('Inventory updated')
      setModalType(null)
      await Promise.all([load(), refreshAlerts()])
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const qLower = search.trim().toLowerCase()

  const summaryStats = useMemo(() => {
    let inCount = 0
    let lowCount = 0
    let outCount = 0
    let totalStockMilli = 0
    for (const p of products) {
      totalStockMilli += p.sellableStockMilli
      if (p.sellableStockMilli <= 0) outCount++
      else if (p.sellableStockMilli <= p.reorderLevelMilli) lowCount++
      else inCount++
    }
    return { total: products.length, inCount, lowCount, outCount, totalStockMilli }
  }, [products])

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const stock = p.sellableStockMilli
      if (statusFilter === 'in' && (stock <= 0 || stock <= p.reorderLevelMilli)) return false
      if (statusFilter === 'low' && (stock <= 0 || stock > p.reorderLevelMilli)) return false
      if (statusFilter === 'out' && stock > 0) return false
      if (!qLower) return true
      return (
        p.name.toLowerCase().includes(qLower) ||
        p.sku.toLowerCase().includes(qLower) ||
        (p.categoryName ?? '').toLowerCase().includes(qLower)
      )
    })
  }, [products, statusFilter, qLower])

  const filteredBatches = batches.filter(
    (b) =>
      !qLower ||
      (b.product?.name ?? '').toLowerCase().includes(qLower) ||
      (b.product?.sku ?? '').toLowerCase().includes(qLower) ||
      b.batchNo.toLowerCase().includes(qLower),
  )

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inventory"
        sub={
          settings.allowNegativeStock && (user.role === 'owner' || user.role === 'admin')
            ? 'Live grocery stock levels & FIFO batches • Negative stock override enabled'
            : 'Live grocery stock levels & FIFO batch tracking • Negative stock blocked'
        }
      >
        <Button variant="outline" onClick={() => openModalForProduct('stock_out')}>
          <ArrowUpFromLine size={14} />
          Stock Out
        </Button>
        <Button onClick={() => openModalForProduct('stock_in')}>
          <ArrowDownToLine size={14} />
          Stock In
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Total Products" value={String(summaryStats.total)} sub="Active grocery SKUs" tone="indigo" icon={<Package size={15} />} />
        <Stat label="In Stock" value={String(summaryStats.inCount)} sub="Above minimum threshold" tone="green" />
        <Stat
          label="Low Stock"
          value={String(summaryStats.lowCount)}
          sub="Needs restock soon"
          tone={summaryStats.lowCount > 0 ? 'amber' : 'green'}
        />
        <Stat
          label="Out of Stock"
          value={String(summaryStats.outCount)}
          sub="Zero sellable stock"
          tone={summaryStats.outCount > 0 ? 'red' : 'green'}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'summary', label: `Stock Summary (${products.length})` },
            { id: 'batches', label: `Batches (${batches.length})` },
            { id: 'movements', label: `Stock History (${movements.length})` },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          {tab === 'summary' && (
            <select
              className={inputCls + ' w-36'}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'in' | 'low' | 'out')}
            >
              <option value="all">All Status</option>
              <option value="in">In Stock</option>
              <option value="low">Low Stock</option>
              <option value="out">Out of Stock</option>
            </select>
          )}
          <input
            className={inputCls + ' w-60'}
            placeholder="Filter product, SKU, category..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {tab === 'summary' ? (
        <Card className="overflow-hidden">
          {filteredProducts.length === 0 ? (
            <Empty>No inventory products match the current filter.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Product Image</th>
                    <th>Product Name</th>
                    <th>SKU</th>
                    <th>Category</th>
                    <th className="r">Current Stock</th>
                    <th>Unit</th>
                    <th className="r">Purchase Price</th>
                    <th className="r">Selling Price</th>
                    <th>Stock Status</th>
                    <th className="r">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((p) => {
                    const stock = p.sellableStockMilli
                    const statusLabel = stock <= 0 ? 'Out of Stock' : stock <= p.reorderLevelMilli ? 'Low Stock' : 'In Stock'
                    const statusTone = stock <= 0 ? 'red' : stock <= p.reorderLevelMilli ? 'amber' : 'green'
                    return (
                      <tr key={p.id}>
                        <td>
                          <ProductImage name={p.name} imageUrl={p.imageUrl} className="size-10 rounded-[8px]" iconSize={16} />
                        </td>
                        <td>
                          <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{p.name}</div>
                          {p.brand && <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{p.brand}</div>}
                        </td>
                        <td className="font-mono text-xs text-[#475569] dark:text-[#CBD5E1]">{p.sku}</td>
                        <td>{p.categoryName ? <Badge tone="indigo">{p.categoryName}</Badge> : '—'}</td>
                        <td className="r font-bold tabular-nums text-[#0F172A] dark:text-[#F3F4F6]">{milliNum(stock)}</td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{p.unit}</td>
                        <td className="r tabular-nums">{paisaMoney(p.defaultPurchasePricePaisa ?? 0, sym)}</td>
                        <td className="r font-semibold tabular-nums">
                          {paisaMoney(p.effectiveSellingPricePaisa ?? p.defaultSellingPricePaisa, sym)}
                        </td>
                        <td>
                          <Badge tone={statusTone}>{statusLabel}</Badge>
                        </td>
                        <td className="r">
                          <Button size="sm" variant="outline" onClick={() => openModalForProduct('stock_in', p)}>
                            <ArrowDownToLine size={12} />
                            Restock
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
      ) : tab === 'batches' ? (
        <Card className="overflow-hidden">
          {filteredBatches.length === 0 ? (
            <Empty>No inventory batches yet. Use Stock In to add stock.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Batch No</th>
                    <th>Received</th>
                    <th>Expiry</th>
                    <th className="r">Cost</th>
                    <th className="r">Sell Price</th>
                    <th className="r">Remaining</th>
                    <th className="r">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBatches.map((b) => {
                    const expired = Boolean(b.expiryDate && b.expiryDate < today && b.remainingQtyMilli > 0)
                    return (
                      <tr key={b.id}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <ProductImage name={b.product?.name ?? 'Product'} imageUrl={b.product?.imageUrl} className="size-9 rounded-[7px] shrink-0" iconSize={14} />
                            <div className="min-w-0">
                              <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{b.product?.name ?? 'Product'}</div>
                              <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] font-mono">{b.product?.sku}</div>
                            </div>
                          </div>
                        </td>
                        <td className="font-mono text-xs">{b.batchNo}</td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtDate(b.receivedAt, dateFmt)}</td>
                        <td>
                          {b.expiryDate ? (
                            <Badge tone={expired ? 'red' : 'amber'}>{fmtDate(b.expiryDate, dateFmt)}</Badge>
                          ) : (
                            <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">—</span>
                          )}
                        </td>
                        <td className="r">{paisaMoney(b.unitCostPaisa, sym)}</td>
                        <td className="r font-medium">{paisaMoney(b.unitPricePaisa, sym)}</td>
                        <td className="r">
                          <Badge tone={b.remainingQtyMilli < 0 ? 'red' : b.remainingQtyMilli === 0 ? 'neutral' : expired ? 'red' : 'green'}>
                            {milliNum(b.remainingQtyMilli)} / {milliNum(b.initialQtyMilli)} {b.product?.unit}
                          </Badge>
                        </td>
                        <td className="r">
                          <Button size="sm" variant="ghost" onClick={() => openModalForBatch('adjustment', b)}>
                            <SlidersHorizontal size={13} />
                            Adjust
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
      ) : (
        <Card className="overflow-hidden">
          {movements.length === 0 ? (
            <Empty>No stock movements recorded yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Product</th>
                    <th>Batch</th>
                    <th>Type</th>
                    <th className="r">Delta</th>
                    <th className="r">New Batch Qty</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{fmtTime(m.createdAt, dateFmt)}</td>
                      <td className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{m.product.name}</td>
                      <td className="font-mono text-xs">{m.batch.batchNo}</td>
                      <td>
                        <Badge tone={m.deltaQtyMilli >= 0 ? 'green' : 'amber'}>{m.movementType}</Badge>
                      </td>
                      <td className={`r font-semibold ${m.deltaQtyMilli >= 0 ? 'text-[#16A34A] dark:text-[#4ADE80]' : 'text-[#EF4444] dark:text-[#F87171]'}`}>
                        {m.deltaQtyMilli >= 0 ? '+' : ''}
                        {milliNum(m.deltaQtyMilli)} {m.product.unit}
                      </td>
                      <td className="r">{milliNum(m.newBatchQtyMilli)}</td>
                      <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{m.note || m.referenceId}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {modalType && (
        <Modal
          title={modalType === 'stock_in' ? 'Stock In (New Batch)' : modalType === 'stock_out' ? 'Stock Out' : 'Adjust Batch Quantity'}
          onClose={() => setModalType(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setModalType(null)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={submitAdjustment}>
                {busy ? 'Saving…' : 'Confirm'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Product">
              <select
                className={inputCls}
                disabled={modalType === 'adjustment'}
                value={selectedProdId}
                onChange={(e) => {
                  const p = products.find((x) => x.id === e.target.value)
                  setSelectedProdId(e.target.value)
                  if (p) {
                    setUnitCost(String(fromPaisa(p.defaultPurchasePricePaisa)))
                    setUnitPrice(String(fromPaisa(p.defaultSellingPricePaisa)))
                  }
                }}
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({milliNum(p.totalStockMilli)} {p.unit})
                  </option>
                ))}
              </select>
            </Field>

            {modalType === 'stock_in' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Batch Number">
                  <input className={inputCls} value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
                </Field>
                <Field label="Expiry Date (Optional)">
                  <input type="date" className={inputCls} value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
                </Field>
                <Field label={`Unit Cost (${sym})`}>
                  <input type="number" min="0" step="0.01" className={inputCls} value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
                </Field>
                <Field label={`Selling Price (${sym})`}>
                  <input type="number" min="0" step="0.01" className={inputCls} value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
                </Field>
              </div>
            )}

            <Field label={modalType === 'adjustment' ? 'New Exact Batch Quantity' : 'Quantity'}>
              <input type="number" min="0" step="0.001" className={inputCls} value={qty} onChange={(e) => setQty(e.target.value)} />
            </Field>

            <Field label={modalType === 'adjustment' ? 'Reason (Required)' : 'Note'}>
              <input className={inputCls} placeholder="e.g. Damaged pack, supplier delivery..." value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  )
}
