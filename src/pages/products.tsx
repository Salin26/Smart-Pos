import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Edit2, Eye, FolderPlus, ImagePlus, Plus, Search, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { ProductImage } from '@/components/ProductImage'
import { useApp } from '@/ctx'
import { api } from '@/lib/api'
import { optimizeProductImage } from '@/lib/image'
import {
  fromMilli,
  fromPaisa,
  getUnitsList,
  milliNum,
  paisaMoney,
  type Category,
  type Product,
} from '@/lib/types'
import { Badge, Button, Card, Empty, Field, Modal, PageHeader, inputCls } from '@/ui/kit'

const PAGE_SIZE = 15

export default function ProductsPage() {
  const { settings, toast, hasPerm } = useApp()
  const sym = settings.currencySymbol || '৳'
  const canManage = hasPerm('products.manage')
  const canSeeCost = hasPerm('reports.profit')
  const units = getUnitsList(settings)

  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('all')
  const [stockFilter, setStockFilter] = useState<'all' | 'in' | 'low' | 'out'>('all')
  const [showInactive, setShowInactive] = useState(false)
  const [pageIdx, setPageIdx] = useState(1)

  const [detailProduct, setDetailProduct] = useState<Product | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [name, setName] = useState('')
  const [sku, setSku] = useState('')
  const [barcode, setBarcode] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [brand, setBrand] = useState('')
  const [unit, setUnit] = useState(units[0] ?? 'kg')
  const [packageSize, setPackageSize] = useState('')
  const [cost, setCost] = useState('0')
  const [price, setPrice] = useState('0')
  const [discountedPrice, setDiscountedPrice] = useState('')
  const [reorder, setReorder] = useState('5')
  const [initialStock, setInitialStock] = useState('0')
  const [supplierName, setSupplierName] = useState('')
  const [description, setDescription] = useState('')
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [uploadingImg, setUploadingImg] = useState(false)
  const [isActive, setIsActive] = useState(true)
  const [saving, setSaving] = useState(false)

  const [catModalOpen, setCatModalOpen] = useState(false)
  const [newCatName, setNewCatName] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([api.getProducts(showInactive), api.getCategories()])
      setProducts(p)
      setCategories(c)
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }, [showInactive, toast])

  useEffect(() => {
    load()
  }, [load])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false
      if (stockFilter === 'in' && p.sellableStockMilli <= 0) return false
      if (stockFilter === 'low' && (p.sellableStockMilli <= 0 || p.sellableStockMilli > p.reorderLevelMilli)) return false
      if (stockFilter === 'out' && p.sellableStockMilli > 0) return false
      if (!q) return true
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.brand ?? '').toLowerCase().includes(q) ||
        (p.supplierName ?? '').toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q)
      )
    })
  }, [products, search, catFilter, stockFilter])

  useEffect(() => {
    setPageIdx(1)
  }, [search, catFilter, stockFilter, showInactive])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const paginated = useMemo(
    () => filtered.slice((pageIdx - 1) * PAGE_SIZE, pageIdx * PAGE_SIZE),
    [filtered, pageIdx],
  )

  const openCreate = () => {
    setEditing(null)
    setName('')
    setSku(`GRC-${Date.now().toString().slice(-4)}`)
    setBarcode('')
    setCategoryId(categories[0]?.id ?? '')
    setBrand('')
    setUnit(units[0] ?? 'kg')
    setPackageSize('')
    setCost('0')
    setPrice('0')
    setDiscountedPrice('')
    setReorder('5')
    setInitialStock('0')
    setSupplierName('')
    setDescription('')
    setImageUrl(null)
    setIsActive(true)
    setModalOpen(true)
  }

  const openEdit = (p: Product) => {
    setEditing(p)
    setName(p.name)
    setSku(p.sku)
    setBarcode(p.barcode ?? '')
    setCategoryId(p.categoryId ?? '')
    setBrand(p.brand ?? '')
    setUnit(p.unit)
    setPackageSize(p.packageSize ?? '')
    setCost(String(fromPaisa(p.defaultPurchasePricePaisa)))
    setPrice(String(fromPaisa(p.defaultSellingPricePaisa)))
    setDiscountedPrice(p.discountedPricePaisa ? String(fromPaisa(p.discountedPricePaisa)) : '')
    setReorder(String(fromMilli(p.reorderLevelMilli)))
    setInitialStock('0')
    setSupplierName(p.supplierName ?? '')
    setDescription(p.description ?? '')
    setImageUrl(p.imageUrl)
    setIsActive(p.isActive)
    setModalOpen(true)
  }

  const handleImagePick = async (file?: File) => {
    if (!file) return
    setUploadingImg(true)
    try {
      const opt = await optimizeProductImage(file)
      const uploaded = await api.uploadImage(opt.dataUrl, file.name)
      setImageUrl(uploaded.url)
      toast('Product photo uploaded')
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setUploadingImg(false)
    }
  }

  const handleAutoFetchImage = async () => {
    const cleanName = name.trim()
    if (!cleanName) return toast('Enter the product name first to fetch its photo', 'err')
    setUploadingImg(true)
    try {
      const res = await api.resolveProductImage({ name: cleanName, brand: brand.trim(), sku: sku.trim() })
      setImageUrl(res.imageUrl)
      toast(`Matched photo for ${cleanName}`)
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setUploadingImg(false)
    }
  }

  const saveProduct = async () => {
    if (!name.trim() || !sku.trim()) return toast('Product name and SKU are required', 'err')
    const costNum = Number(cost)
    const priceNum = Number(price)
    const reorderNum = Number(reorder)
    const openStockNum = Number(initialStock)
    if (!Number.isFinite(costNum) || costNum < 0) return toast('Purchase price must be 0 or higher', 'err')
    if (!Number.isFinite(priceNum) || priceNum < 0) return toast('Selling price must be 0 or higher', 'err')
    if (!Number.isFinite(reorderNum) || reorderNum < 0) return toast('Minimum stock level cannot be negative', 'err')
    if (!editing && (!Number.isFinite(openStockNum) || openStockNum < 0)) {
      return toast('Opening stock quantity cannot be negative', 'err')
    }

    setSaving(true)
    try {
      const discVal = discountedPrice.trim() ? Math.max(0, Number(discountedPrice) || 0) : null
      const payload = {
        name: name.trim(),
        sku: sku.trim(),
        barcode: barcode.trim() || null,
        categoryId: categoryId || null,
        brand: brand.trim(),
        unit,
        packageSize: packageSize.trim(),
        defaultPurchasePrice: costNum,
        defaultSellingPrice: priceNum,
        discountedPrice: discVal && discVal > 0 ? discVal : null,
        reorderLevel: reorderNum,
        supplierName: supplierName.trim(),
        description: description.trim(),
        imageUrl,
        isActive,
      }
      if (editing) {
        await api.updateProduct(editing.id, payload)
        toast('Product updated')
      } else {
        await api.createProduct({
          ...payload,
          initialStock: openStockNum,
        })
        toast('Product created')
      }
      setModalOpen(false)
      load()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setSaving(false)
    }
  }

  const addCategory = async () => {
    if (!newCatName.trim()) return
    try {
      await api.createCategory(newCatName.trim())
      setNewCatName('')
      toast('Category added')
      load()
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Products" sub={`${filtered.length} grocery item(s) • Click any product to inspect details`}>
        {canManage && (
          <>
            <Button variant="outline" onClick={() => setCatModalOpen(true)}>
              <FolderPlus size={14} />
              Categories
            </Button>
            <Button onClick={openCreate}>
              <Plus size={14} />
              Add Product
            </Button>
          </>
        )}
      </PageHeader>

      <Card className="p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-2.5 text-[#64748B] dark:text-[#94A3B8]" />
          <input
            className={inputCls + ' pl-8'}
            placeholder="Search by product name, SKU, brand, or barcode..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className={inputCls + ' w-auto min-w-[155px]'} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          className={inputCls + ' w-auto min-w-[140px]'}
          value={stockFilter}
          onChange={(e) => setStockFilter(e.target.value as 'all' | 'in' | 'low' | 'out')}
        >
          <option value="all">All Stock Levels</option>
          <option value="in">In Stock</option>
          <option value="low">Low Stock</option>
          <option value="out">Out of Stock</option>
        </select>
        {canManage && (
          <label className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#CBD5E1] cursor-pointer px-2 select-none">
            <input type="checkbox" className="accent-[#4F46E5]" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            Show inactive
          </label>
        )}
      </Card>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <Empty>No matching products found. Add a product or seed the grocery catalog in Settings.</Empty>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>SKU / Barcode</th>
                    <th>Category</th>
                    {canSeeCost && <th className="r">Purchase</th>}
                    <th className="r">Selling</th>
                    <th className="r">Stock</th>
                    <th>Status</th>
                    <th className="r">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((p) => {
                    const low = p.sellableStockMilli <= p.reorderLevelMilli
                    const hasDiscount =
                      p.discountedPricePaisa !== null &&
                      p.discountedPricePaisa > 0 &&
                      p.discountedPricePaisa < p.defaultSellingPricePaisa
                    return (
                      <tr key={p.id}>
                        <td>
                          <button
                            type="button"
                            onClick={() => setDetailProduct(p)}
                            className="flex items-center gap-2.5 text-left group cursor-pointer"
                          >
                            <ProductImage name={p.name} imageUrl={p.imageUrl} className="size-11 rounded-[8px] shrink-0" iconSize={16} />
                            <div className="min-w-0">
                              <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6] group-hover:text-[#4F46E5] transition-colors">
                                {p.name}
                              </div>
                              <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
                                {p.brand ? `${p.brand} • ` : ''}
                                {p.packageSize ? `${p.packageSize} (${p.unit})` : p.unit}
                                {p.supplierName ? ` • ${p.supplierName}` : ''}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="font-mono text-xs">
                          <div className="text-[#0F172A] dark:text-[#F3F4F6]">{p.sku}</div>
                          {p.barcode && <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{p.barcode}</div>}
                        </td>
                        <td>{p.categoryName ? <Badge tone="indigo">{p.categoryName}</Badge> : <span className="text-[#64748B] dark:text-[#94A3B8] text-xs">—</span>}</td>
                        {canSeeCost && <td className="r tabular-nums">{paisaMoney(p.defaultPurchasePricePaisa ?? 0, sym)}</td>}
                        <td className="r tabular-nums">
                          {hasDiscount ? (
                            <div>
                              <div className="font-semibold text-[#4F46E5] dark:text-[#818CF8]">{paisaMoney(p.discountedPricePaisa, sym)}</div>
                              <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] line-through">{paisaMoney(p.defaultSellingPricePaisa, sym)}</div>
                            </div>
                          ) : (
                            <span className="font-semibold">{paisaMoney(p.defaultSellingPricePaisa, sym)}</span>
                          )}
                        </td>
                        <td className="r">
                          <Badge tone={p.sellableStockMilli <= 0 ? 'red' : low ? 'amber' : 'green'}>
                            {milliNum(p.sellableStockMilli)} {p.unit}
                          </Badge>
                        </td>
                        <td>
                          <Badge tone={p.isActive ? 'green' : 'neutral'}>{p.isActive ? 'Active' : 'Inactive'}</Badge>
                        </td>
                        <td className="r">
                          <div className="inline-flex items-center gap-1">
                            <Button size="sm" variant="ghost" title="View Product Details" onClick={() => setDetailProduct(p)}>
                              <Eye size={13} />
                            </Button>
                            {canManage && (
                              <>
                                <Button size="sm" variant="ghost" title="Edit Product" onClick={() => openEdit(p)}>
                                  <Edit2 size={13} />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Delete Product"
                                  onClick={() => setDeleteTarget(p)}
                                >
                                  <Trash2 size={13} className="text-[#EF4444] dark:text-[#F87171]" />
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {totalPages > 1 && (
              <div className="px-4 py-2.5 border-t border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] flex items-center justify-between text-xs text-[#64748B] dark:text-[#94A3B8]">
                <span>
                  Page {pageIdx} of {totalPages} ({filtered.length} products)
                </span>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" disabled={pageIdx <= 1} onClick={() => setPageIdx((p) => p - 1)}>
                    Previous
                  </Button>
                  <Button size="sm" variant="outline" disabled={pageIdx >= totalPages} onClick={() => setPageIdx((p) => p + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      {/* Product Details Modal */}
      {detailProduct && (
        <Modal
          title={detailProduct.name}
          onClose={() => setDetailProduct(null)}
          wide
          footer={
            <>
              {canManage && (
                <Button
                  variant="outline"
                  onClick={() => {
                    const target = detailProduct
                    setDetailProduct(null)
                    openEdit(target)
                  }}
                >
                  <Edit2 size={13} />
                  Edit Product
                </Button>
              )}
              <Button onClick={() => setDetailProduct(null)}>Close</Button>
            </>
          }
        >
          <div className="grid sm:grid-cols-3 gap-5">
            <div className="space-y-2">
              <ProductImage
                name={detailProduct.name}
                imageUrl={detailProduct.imageUrl}
                fit="contain"
                className="w-full h-52 rounded-[10px]"
                iconSize={34}
              />
              <div className="flex items-center justify-between text-xs pt-1">
                <Badge tone={detailProduct.isActive ? 'green' : 'neutral'}>
                  {detailProduct.isActive ? 'Active' : 'Inactive'}
                </Badge>
                <Badge
                  tone={
                    detailProduct.sellableStockMilli <= 0
                      ? 'red'
                      : detailProduct.sellableStockMilli <= detailProduct.reorderLevelMilli
                        ? 'amber'
                        : 'green'
                  }
                >
                  {detailProduct.sellableStockMilli <= 0
                    ? 'Out of Stock'
                    : detailProduct.sellableStockMilli <= detailProduct.reorderLevelMilli
                      ? 'Low Stock'
                      : 'In Stock'}
                </Badge>
              </div>
            </div>

            <div className="sm:col-span-2 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-2.5">
                  <div className="text-[#64748B] dark:text-[#94A3B8]">Category</div>
                  <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6] mt-0.5">{detailProduct.categoryName || 'Uncategorized'}</div>
                </div>
                <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-2.5">
                  <div className="text-[#64748B] dark:text-[#94A3B8]">Brand / Pack Size</div>
                  <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6] mt-0.5">
                    {detailProduct.brand || '—'}
                    {detailProduct.packageSize ? ` • ${detailProduct.packageSize}` : ''}
                  </div>
                </div>
                <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-2.5">
                  <div className="text-[#64748B] dark:text-[#94A3B8]">SKU / Barcode</div>
                  <div className="font-mono font-semibold text-[#0F172A] dark:text-[#F3F4F6] mt-0.5">
                    {detailProduct.sku}
                    {detailProduct.barcode ? ` • ${detailProduct.barcode}` : ''}
                  </div>
                </div>
                <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-2.5">
                  <div className="text-[#64748B] dark:text-[#94A3B8]">Current Stock ({detailProduct.unit})</div>
                  <div className="font-bold text-[#0F172A] dark:text-[#F3F4F6] mt-0.5 tabular-nums">
                    {milliNum(detailProduct.sellableStockMilli)} {detailProduct.unit} (Min {milliNum(detailProduct.reorderLevelMilli)})
                  </div>
                </div>
                {canSeeCost && (
                  <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-2.5">
                    <div className="text-[#64748B] dark:text-[#94A3B8]">Purchase Price</div>
                    <div className="font-semibold text-[#0F172A] dark:text-[#F3F4F6] mt-0.5 tabular-nums">
                      {paisaMoney(detailProduct.defaultPurchasePricePaisa ?? 0, sym)}
                    </div>
                  </div>
                )}
                <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] bg-[#F8FAFC] dark:bg-[#1A1D24] p-2.5">
                  <div className="text-[#64748B] dark:text-[#94A3B8]">Selling Price</div>
                  <div className="font-bold text-[#4F46E5] dark:text-[#818CF8] mt-0.5 tabular-nums">
                    {paisaMoney(detailProduct.effectiveSellingPricePaisa ?? detailProduct.defaultSellingPricePaisa, sym)}
                    {detailProduct.discountedPricePaisa &&
                    detailProduct.discountedPricePaisa < detailProduct.defaultSellingPricePaisa ? (
                      <span className="ml-1.5 text-[10px] font-normal text-[#64748B] dark:text-[#94A3B8] line-through">
                        {paisaMoney(detailProduct.defaultSellingPricePaisa, sym)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {detailProduct.supplierName && (
                <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] p-2.5">
                  <span className="text-[#64748B] dark:text-[#94A3B8]">Supplier:</span>{' '}
                  <strong className="text-[#0F172A] dark:text-[#F3F4F6]">{detailProduct.supplierName}</strong>
                </div>
              )}

              <div className="rounded-[8px] border border-[#E2E8F0] dark:border-[#262A34] p-3">
                <div className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1">Description</div>
                <p className="text-[#0F172A] dark:text-[#F3F4F6] leading-relaxed">
                  {detailProduct.description || 'No description provided for this product.'}
                </p>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <Modal
          title={editing ? `Edit ${editing.name}` : 'Add New Product'}
          onClose={() => setModalOpen(false)}
          wide
          footer={
            <>
              <Button variant="ghost" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button disabled={saving || uploadingImg} onClick={saveProduct}>
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Product'}
              </Button>
            </>
          }
        >
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">Product Photo</div>
              <ProductImage name={name || 'Product'} imageUrl={imageUrl} fit="contain" className="w-full h-40 rounded-[10px]" iconSize={28} />
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                onChange={(e) => {
                  handleImagePick(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploadingImg}
                  className="flex-1"
                  onClick={() => fileRef.current?.click()}
                >
                  {imageUrl ? <Upload size={12} /> : <ImagePlus size={12} />}
                  {uploadingImg ? 'Working…' : imageUrl ? 'Replace' : 'Upload'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={uploadingImg || !name.trim()}
                  title="Automatically fetch product photo by product name"
                  onClick={handleAutoFetchImage}
                >
                  <Sparkles size={12} />
                  Auto Fetch
                </Button>
                {imageUrl && (
                  <Button type="button" size="sm" variant="danger" onClick={() => setImageUrl(null)}>
                    <X size={12} />
                  </Button>
                )}
              </div>
              <input
                className={inputCls + ' h-8 text-[11px]'}
                placeholder="Or paste image URL (https://...)"
                value={imageUrl ?? ''}
                onChange={(e) => setImageUrl(e.target.value || null)}
              />
            </div>

            <div className="sm:col-span-2 grid grid-cols-2 gap-3">
              <Field label="Product Name" className="col-span-2">
                <input autoFocus className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label="Brand">
                <input className={inputCls} placeholder="e.g. Fresh, PRAN, Aarong" value={brand} onChange={(e) => setBrand(e.target.value)} />
              </Field>
              <Field label="Supplier Name">
                <input className={inputCls} placeholder="Primary supplier" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} />
              </Field>
              <Field label="SKU">
                <input className={inputCls} value={sku} onChange={(e) => setSku(e.target.value)} />
              </Field>
              <Field label="Barcode (Optional)">
                <input className={inputCls} value={barcode} onChange={(e) => setBarcode(e.target.value)} />
              </Field>
              <Field label="Category">
                <select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">Uncategorized</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Unit">
                <select className={inputCls} value={unit} onChange={(e) => setUnit(e.target.value)}>
                  {units.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Package Size (e.g. 500 ml, 1 kg)">
                <input className={inputCls} placeholder="e.g. 1 Litre, 200 g" value={packageSize} onChange={(e) => setPackageSize(e.target.value)} />
              </Field>
              <Field label={`Purchase Cost (${sym})`}>
                <input type="number" min="0" step="0.01" className={inputCls} value={cost} onChange={(e) => setCost(e.target.value)} />
              </Field>
              <Field label={`Selling Price (${sym})`}>
                <input type="number" min="0" step="0.01" className={inputCls} value={price} onChange={(e) => setPrice(e.target.value)} />
              </Field>
              <Field label={`Discounted Price (${sym}, Optional)`}>
                <input type="number" min="0" step="0.01" className={inputCls} placeholder="Leave blank if none" value={discountedPrice} onChange={(e) => setDiscountedPrice(e.target.value)} />
              </Field>
              <Field label="Low Stock Min Level">
                <input type="number" min="0" step="0.001" className={inputCls} value={reorder} onChange={(e) => setReorder(e.target.value)} />
              </Field>
              {!editing ? (
                <Field label="Opening Stock Quantity">
                  <input type="number" min="0" step="0.001" className={inputCls} value={initialStock} onChange={(e) => setInitialStock(e.target.value)} />
                </Field>
              ) : (
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs font-medium text-[#0F172A] dark:text-[#F3F4F6] cursor-pointer">
                    <input type="checkbox" className="accent-[#4F46E5]" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                    Product Active for POS
                  </label>
                </div>
              )}
              <Field label="Product Description" className="col-span-2">
                <input className={inputCls} placeholder="Short grocery item details..." value={description} onChange={(e) => setDescription(e.target.value)} />
              </Field>
            </div>
          </div>
        </Modal>
      )}

      {catModalOpen && (
        <Modal title="Product Categories" onClose={() => setCatModalOpen(false)}>
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                className={inputCls}
                placeholder="New category name"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addCategory()}
              />
              <Button onClick={addCategory}>Add</Button>
            </div>
            <div className="divide-y divide-[#F1F5F9] dark:divide-[#1E222B] border border-[#E2E8F0] dark:border-[#262A34] rounded-[8px]">
              {categories.length === 0 ? (
                <Empty>No categories yet.</Empty>
              ) : (
                categories.map((c) => (
                  <div key={c.id} className="px-3 py-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-[#0F172A] dark:text-[#F3F4F6]">{c.name}</span>
                    <button
                      type="button"
                      className="text-[#EF4444] dark:text-[#F87171] hover:underline cursor-pointer"
                      onClick={async () => {
                        try {
                          await api.deleteCategory(c.id)
                          toast('Category removed')
                          load()
                        } catch (err) {
                          toast((err as Error).message, 'err')
                        }
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          title="Delete Product"
          onClose={() => {
            if (!deleting) setDeleteTarget(null)
          }}
          footer={
            <>
              <Button variant="outline" disabled={deleting} onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true)
                  try {
                    await api.deleteProduct(deleteTarget.id)
                    toast('Product deleted')
                    setDeleteTarget(null)
                    load()
                  } catch (err) {
                    toast((err as Error).message, 'err')
                  } finally {
                    setDeleting(false)
                  }
                }}
              >
                {deleting ? 'Deleting...' : 'Delete Product'}
              </Button>
            </>
          }
        >
          <p className="text-sm text-[#475569] dark:text-[#CBD5E1]">
            Are you sure you want to permanently delete <strong>{deleteTarget.name}</strong> ({deleteTarget.sku})?
            Products with existing batches, purchases, or sales cannot be deleted and should be marked inactive instead.
          </p>
        </Modal>
      )}
    </div>
  )
}
