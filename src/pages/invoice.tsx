import { useRef, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import html2canvas from 'html2canvas-pro'
import { jsPDF } from 'jspdf'
import { Download, FileText, Loader2, Printer, Receipt } from 'lucide-react'
import { useApp } from '@/ctx'
import { milliNum, paisaMoney, PAY_METHOD_LABELS, type BusinessSetting, type DueCollectionReceipt, type Sale } from '@/lib/types'
import { escapeHtml, fmtDate, fmtTime, printHTML } from '@/lib/util'
import { Button, Modal } from '@/ui/kit'

export type InvoiceMode = 'a4' | 'thermal'

function resolveStoreName(shopName: string | null | undefined): string {
  const clean = (shopName ?? '').trim()
  if (!clean || /baki\s*khata/i.test(clean)) {
    return 'SMART POS'
  }
  return clean
}

function getPaymentMethodSummary(sale: Sale, isBakiSale: boolean): string {
  const methods: string[] = []
  if (sale.paidCashPaisa > 0) methods.push('Cash')
  if (sale.paidCardPaisa > 0) methods.push('Card')
  if (sale.paidBkashPaisa > 0) methods.push('bKash')
  if (sale.paidNagadPaisa > 0) methods.push('Nagad')
  if (sale.paidBankPaisa > 0) methods.push('Bank')
  if (methods.length > 0) return methods.join(' + ')
  return isBakiSale ? 'Credit (Baki Khata)' : 'Cash'
}

async function waitForImages(container: HTMLElement): Promise<void> {
  const imgs = Array.from(container.querySelectorAll('img'))
  await Promise.all(
    imgs.map((img) => {
      if (img.complete) return Promise.resolve()
      return new Promise<void>((resolve) => {
        const done = () => resolve()
        img.addEventListener('load', done, { once: true })
        img.addEventListener('error', done, { once: true })
        setTimeout(done, 2500)
      })
    }),
  )
}

export function InvoiceDocument({
  sale,
  settings,
  mode = 'a4',
}: {
  sale: Sale
  settings: BusinessSetting
  mode?: InvoiceMode
}) {
  const sym = settings.currencySymbol || '৳'
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'
  const storeName = resolveStoreName(settings.shopName)
  const paidTotal =
    sale.paidCashPaisa +
    sale.paidCardPaisa +
    sale.paidBkashPaisa +
    (sale.paidNagadPaisa ?? 0) +
    (sale.paidBankPaisa ?? 0)
  const duePaisa = Math.max(0, sale.duePaisa ?? 0)
  const isBakiSale = sale.saleType === 'baki' || duePaisa > 0
  const effectivePaidPaisa = isBakiSale
    ? paidTotal
    : paidTotal > 0
      ? paidTotal
      : sale.status === 'cancelled'
        ? 0
        : sale.totalPaisa
  const custName = sale.customerName?.trim() || sale.customer?.name || 'Walk-in Customer'
  const custPhone = sale.customerPhone?.trim() || sale.customer?.phone?.trim() || ''
  const custAddress = sale.customer?.address?.trim() || ''
  const payMethodText = getPaymentMethodSummary(sale, isBakiSale)
  const isCancelled = sale.status === 'cancelled'
  const statusLabel = isCancelled
    ? 'CANCELLED'
    : isBakiSale
      ? duePaisa > 0
        ? effectivePaidPaisa > 0
          ? 'PARTIAL PAID'
          : 'CREDIT DUE'
        : 'PAID (BAKI SETTLED)'
      : 'PAID'
  const badgeBg = isCancelled ? '#FEE2E2' : isBakiSale && duePaisa > 0 ? '#FEF3C7' : '#DCFCE7'
  const badgeColor = isCancelled ? '#B91C1C' : isBakiSale && duePaisa > 0 ? '#B45309' : '#15803D'
  const badgeBorder = isCancelled ? '1px solid #FECACA' : isBakiSale && duePaisa > 0 ? '1px solid #FDE68A' : '1px solid #BBF7D0'
  const hasTax = (sale.taxPaisa ?? 0) > 0
  const hasDiscount = (sale.discountPaisa ?? 0) > 0

  if (mode === 'thermal') {
    return (
      <div
        style={{
          width: '332px',
          margin: '0 auto',
          backgroundColor: '#FFFFFF',
          color: '#0F172A',
          fontFamily: "'JetBrains Mono', 'Courier New', Courier, monospace",
          fontSize: '11px',
          lineHeight: 1.42,
          padding: '12px 12px',
          boxSizing: 'border-box',
          border: '1px solid #E2E8F0',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '10px' }}>
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={storeName}
              style={{
                width: '40px',
                height: '40px',
                objectFit: 'contain',
                margin: '0 auto 6px',
                display: 'block',
                borderRadius: '6px',
                border: '1px solid #E2E8F0',
              }}
            />
          ) : (
            <div
              style={{
                display: 'inline-block',
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.14em',
                color: '#4F46E5',
                backgroundColor: '#EEF2FF',
                padding: '2px 8px',
                borderRadius: '4px',
                marginBottom: '4px',
              }}
            >
              SMART POS
            </div>
          )}
          <div style={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', letterSpacing: '-0.01em' }}>
            {storeName}
          </div>
          {settings.address && (
            <div style={{ fontSize: '10px', color: '#475569', marginTop: '2px' }}>{settings.address}</div>
          )}
          {settings.phone && (
            <div style={{ fontSize: '10px', color: '#475569' }}>Tel: {settings.phone}</div>
          )}
          {settings.email && (
            <div style={{ fontSize: '10px', color: '#475569' }}>{settings.email}</div>
          )}
        </div>

        <div style={{ borderTop: '1px dashed #94A3B8', margin: '8px 0' }} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '10.5px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: '#64748B' }}>Invoice</span>
            <strong style={{ color: '#0F172A' }}>{sale.invoiceNumber}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: '#64748B' }}>Date</span>
            <span>{fmtTime(sale.createdAt, dateFmt)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: '#64748B' }}>Customer</span>
            <span style={{ textAlign: 'right' }}>{custName}</span>
          </div>
          {custPhone && (
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span style={{ color: '#64748B' }}>Phone</span>
              <span>{custPhone}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: '#64748B' }}>Cashier</span>
            <span>{sale.cashier?.fullName ?? 'Staff'}</span>
          </div>
          {isBakiSale && sale.dueDate && (
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span style={{ color: '#64748B' }}>Due Date</span>
              <span style={{ fontWeight: 700, color: '#B45309' }}>{fmtDate(sale.dueDate, dateFmt)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
            <span style={{ color: '#64748B' }}>Status</span>
            <span
              style={{
                fontWeight: 700,
                fontSize: '10px',
                padding: '1px 6px',
                borderRadius: '4px',
                backgroundColor: badgeBg,
                color: badgeColor,
              }}
            >
              {statusLabel}
            </span>
          </div>
        </div>

        <div style={{ borderTop: '1px dashed #94A3B8', margin: '8px 0 6px' }} />

        <table style={{ width: '100%', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }}>
          <thead>
            <tr style={{ borderBottom: '1px dashed #94A3B8' }}>
              <th style={{ textAlign: 'left', fontSize: '9.5px', color: '#475569', padding: '0 0 4px', fontWeight: 700 }}>
                ITEM / QTY × RATE
              </th>
              <th style={{ textAlign: 'right', fontSize: '9.5px', color: '#475569', padding: '0 0 4px', fontWeight: 700 }}>
                TOTAL
              </th>
            </tr>
          </thead>
          <tbody>
            {sale.items.map((it, idx) => (
              <tr key={it.id} style={{ borderBottom: '1px dashed #E2E8F0' }}>
                <td style={{ padding: '5px 4px 5px 0', verticalAlign: 'top' }}>
                  <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '10.5px' }}>
                    {idx + 1}. {it.productName}
                  </div>
                  <div style={{ fontSize: '9.5px', color: '#64748B' }}>
                    {it.product?.sku ? `${it.product.sku} • ` : ''}
                    {milliNum(it.qtyMilli)} {it.unit} × {paisaMoney(it.unitPricePaisa, sym)}
                  </div>
                </td>
                <td
                  style={{
                    padding: '5px 0',
                    textAlign: 'right',
                    verticalAlign: 'top',
                    fontWeight: 700,
                    color: '#0F172A',
                    fontSize: '10.5px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {paisaMoney(it.lineTotalPaisa, sym)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '3px', fontVariantNumeric: 'tabular-nums' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#475569' }}>Subtotal</span>
            <span>{paisaMoney(sale.subtotalPaisa, sym)}</span>
          </div>
          {hasDiscount && (
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#15803D' }}>
              <span>Discount</span>
              <span>-{paisaMoney(sale.discountPaisa, sym)}</span>
            </div>
          )}
          {hasTax && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#475569' }}>Tax / VAT ({(sale.taxRateBps / 100).toFixed(1)}%)</span>
              <span>{paisaMoney(sale.taxPaisa, sym)}</span>
            </div>
          )}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontWeight: 700,
              fontSize: '13px',
              color: '#0F172A',
              borderTop: '1px solid #0F172A',
              borderBottom: '1px solid #0F172A',
              padding: '5px 0',
              margin: '4px 0',
            }}
          >
            <span>TOTAL AMOUNT</span>
            <span>{paisaMoney(sale.totalPaisa, sym)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px' }}>
            <span style={{ color: '#475569' }}>Payment Method</span>
            <strong>{payMethodText}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', fontWeight: 700 }}>
            <span>Paid Amount</span>
            <span>{paisaMoney(effectivePaidPaisa, sym)}</span>
          </div>
          {sale.paidCashPaisa > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px' }}>
              <span style={{ color: '#475569' }}>Cash Received</span>
              <span style={{ fontWeight: 700, color: '#15803D' }}>{paisaMoney(sale.paidCashPaisa, sym)}</span>
            </div>
          )}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '11px',
              fontWeight: 700,
              color: duePaisa > 0 ? '#B45309' : '#15803D',
            }}
          >
            <span>Remaining Due</span>
            <span>{paisaMoney(duePaisa, sym)}</span>
          </div>
          {sale.cashTenderedPaisa > 0 && sale.cashTenderedPaisa !== sale.paidCashPaisa && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px' }}>
              <span style={{ color: '#475569' }}>Cash Tendered</span>
              <span>{paisaMoney(sale.cashTenderedPaisa, sym)}</span>
            </div>
          )}
          {sale.changePaisa > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', fontWeight: 700, color: '#15803D' }}>
              <span>Change Amount</span>
              <span>{paisaMoney(sale.changePaisa, sym)}</span>
            </div>
          )}
        </div>

        <div style={{ borderTop: '1px dashed #94A3B8', marginTop: '10px', paddingTop: '8px', textAlign: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: '11px', color: '#0F172A' }}>
            {settings.invoiceFooter || 'Thank you for shopping with us!'}
          </div>
          {settings.returnPolicy && (
            <div style={{ fontSize: '9.5px', color: '#475569', marginTop: '4px' }}>{settings.returnPolicy}</div>
          )}
          {settings.termsAndConditions && (
            <div style={{ fontSize: '9.5px', color: '#64748B', marginTop: '2px' }}>{settings.termsAndConditions}</div>
          )}
          <div style={{ fontSize: '9.5px', fontWeight: 700, color: '#4F46E5', marginTop: '7px', letterSpacing: '0.02em' }}>
            Invoice generated by SMART POS
          </div>
        </div>
      </div>
    )
  }

  const contactParts = [
    settings.phone ? `Phone: ${settings.phone}` : '',
    settings.email ? `Email: ${settings.email}` : '',
  ].filter(Boolean)

  return (
    <div
      style={{
        width: '794px',
        margin: '0 auto',
        backgroundColor: '#FFFFFF',
        color: '#0F172A',
        fontFamily: "'Plus Jakarta Sans', 'Inter', Arial, sans-serif",
        fontSize: '12.5px',
        lineHeight: 1.5,
        border: '1px solid #E2E8F0',
        borderRadius: '12px',
        overflow: 'hidden',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ height: '5px', background: 'linear-gradient(90deg, #4F46E5 0%, #6366F1 100%)' }} />

      <div
        style={{
          padding: '18px 24px 16px',
          backgroundColor: '#F8FAFC',
          borderBottom: '1px solid #E2E8F0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '20px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', minWidth: 0 }}>
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={storeName}
              style={{
                width: '54px',
                height: '54px',
                borderRadius: '10px',
                objectFit: 'cover',
                border: '1px solid #E2E8F0',
                backgroundColor: '#FFFFFF',
                flexShrink: 0,
              }}
            />
          ) : (
            <div
              style={{
                width: '54px',
                height: '54px',
                borderRadius: '10px',
                background: '#4F46E5',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '16px',
                letterSpacing: '0.04em',
                flexShrink: 0,
              }}
            >
              SP
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: '10px',
                fontWeight: 800,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: '#4F46E5',
                marginBottom: '2px',
              }}
            >
              {isBakiSale ? 'SMART POS • BAKI KHATA INVOICE' : 'SMART POS • SALES INVOICE'}
            </div>
            <h1
              style={{
                fontSize: '21px',
                fontWeight: 800,
                color: '#0F172A',
                margin: 0,
                lineHeight: 1.2,
                letterSpacing: '-0.02em',
              }}
            >
              {storeName}
            </h1>
            {settings.address && (
              <div style={{ fontSize: '12px', color: '#475569', marginTop: '4px' }}>{settings.address}</div>
            )}
            {contactParts.length > 0 && (
              <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>{contactParts.join('  •  ')}</div>
            )}
          </div>
        </div>

        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div
            style={{
              fontSize: '10px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.1em',
              color: '#64748B',
            }}
          >
            Invoice Number
          </div>
          <div
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '18px',
              fontWeight: 700,
              color: '#4F46E5',
              marginTop: '2px',
            }}
          >
            {sale.invoiceNumber}
          </div>
          <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '2px' }}>{fmtTime(sale.createdAt, dateFmt)}</div>
          <div style={{ marginTop: '7px' }}>
            <span
              style={{
                display: 'inline-block',
                padding: '3px 10px',
                borderRadius: '6px',
                fontSize: '10.5px',
                fontWeight: 800,
                letterSpacing: '0.06em',
                backgroundColor: badgeBg,
                color: badgeColor,
                border: badgeBorder,
              }}
            >
              {statusLabel}
            </span>
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '16px',
          padding: '12px 24px',
          backgroundColor: '#FFFFFF',
          borderBottom: '1px solid #E2E8F0',
        }}
      >
        <div>
          <div
            style={{
              fontSize: '10px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#64748B',
              marginBottom: '4px',
            }}
          >
            Billed To
          </div>
          <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#0F172A' }}>{custName}</div>
          {custPhone && <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '1px' }}>{custPhone}</div>}
          {custAddress && <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '1px' }}>{custAddress}</div>}
        </div>

        <div style={{ textAlign: 'right' }}>
          <div
            style={{
              fontSize: '10px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#64748B',
              marginBottom: '4px',
            }}
          >
            Transaction Details
          </div>
          <div style={{ fontSize: '12.5px', color: '#0F172A' }}>
            Cashier: <strong>{sale.cashier?.fullName ?? 'Staff'}</strong>
          </div>
          <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
            Payment Method: <strong style={{ color: '#0F172A' }}>{payMethodText}</strong>
          </div>
          <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
            Status:{' '}
            <strong style={{ color: badgeColor }}>{statusLabel}</strong>
          </div>
          {isBakiSale && sale.dueDate && (
            <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
              Due Date: <strong style={{ color: '#B45309' }}>{fmtDate(sale.dueDate, dateFmt)}</strong>
            </div>
          )}
        </div>
      </div>

      <div style={{ padding: '0 24px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }}>
          <thead>
            <tr>
              <th style={{ width: '36px', textAlign: 'center', padding: '9px 6px', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748B', borderBottom: '1.5px solid #E2E8F0' }}>
                SL
              </th>
              <th style={{ textAlign: 'left', padding: '9px 6px', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748B', borderBottom: '1.5px solid #E2E8F0' }}>
                Product Name
              </th>
              <th style={{ textAlign: 'left', padding: '9px 6px', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748B', borderBottom: '1.5px solid #E2E8F0' }}>
                SKU
              </th>
              <th style={{ textAlign: 'right', padding: '9px 6px', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748B', borderBottom: '1.5px solid #E2E8F0' }}>
                Qty
              </th>
              <th style={{ textAlign: 'right', padding: '9px 6px', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748B', borderBottom: '1.5px solid #E2E8F0' }}>
                Unit Price
              </th>
              <th style={{ textAlign: 'right', padding: '9px 6px', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748B', borderBottom: '1.5px solid #E2E8F0' }}>
                Subtotal
              </th>
            </tr>
          </thead>
          <tbody>
            {sale.items.map((it, idx) => (
              <tr key={it.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                <td style={{ padding: '8px 6px', textAlign: 'center', color: '#64748B', fontSize: '12px' }}>
                  {idx + 1}
                </td>
                <td style={{ padding: '8px 6px' }}>
                  <div style={{ fontWeight: 600, color: '#0F172A', fontSize: '12.5px' }}>{it.productName}</div>
                  {it.returnedQtyMilli > 0 && (
                    <div style={{ fontSize: '11px', color: '#DC2626', marginTop: '1px' }}>
                      Returned: {milliNum(it.returnedQtyMilli)} {it.unit}
                    </div>
                  )}
                </td>
                <td style={{ padding: '8px 6px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B', whiteSpace: 'nowrap' }}>
                  {it.product?.sku ?? '—'}
                </td>
                <td style={{ padding: '8px 6px', textAlign: 'right', color: '#334155', whiteSpace: 'nowrap' }}>
                  {milliNum(it.qtyMilli)} {it.unit}
                </td>
                <td style={{ padding: '8px 6px', textAlign: 'right', color: '#475569', whiteSpace: 'nowrap' }}>
                  {paisaMoney(it.unitPricePaisa, sym)}
                </td>
                <td style={{ padding: '8px 6px', textAlign: 'right', fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap' }}>
                  {paisaMoney(it.lineTotalPaisa, sym)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 290px',
          gap: '20px',
          padding: '16px 24px',
          backgroundColor: '#FFFFFF',
          borderTop: '1px solid #E2E8F0',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <div
          style={{
            backgroundColor: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '10px',
            padding: '12px 14px',
            alignSelf: 'start',
          }}
        >
          <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748B', marginBottom: '8px' }}>
            Payment Details
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: '#475569' }}>Payment Status</span>
              <span
                style={{
                  fontWeight: 800,
                  fontSize: '10.5px',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  backgroundColor: badgeBg,
                  color: badgeColor,
                }}
              >
                {statusLabel}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#475569' }}>Payment Method</span>
              <strong style={{ color: '#0F172A' }}>{payMethodText}</strong>
            </div>
            {sale.paidCashPaisa > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#475569' }}>Cash Received</span>
                <strong style={{ color: '#15803D' }}>{paisaMoney(sale.paidCashPaisa, sym)}</strong>
              </div>
            )}
            {sale.paidCardPaisa > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#475569' }}>Card</span>
                <strong>{paisaMoney(sale.paidCardPaisa, sym)}</strong>
              </div>
            )}
            {sale.paidBkashPaisa > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#475569' }}>bKash</span>
                <strong>{paisaMoney(sale.paidBkashPaisa, sym)}</strong>
              </div>
            )}
            {(sale.paidNagadPaisa ?? 0) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#475569' }}>Nagad</span>
                <strong>{paisaMoney(sale.paidNagadPaisa, sym)}</strong>
              </div>
            )}
            {(sale.paidBankPaisa ?? 0) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#475569' }}>Bank Payment</span>
                <strong>{paisaMoney(sale.paidBankPaisa, sym)}</strong>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '5px', marginTop: '3px', borderTop: '1px solid #E2E8F0' }}>
              <span style={{ fontWeight: 700, color: '#0F172A' }}>Paid Amount</span>
              <strong style={{ color: '#0F172A' }}>{paisaMoney(effectivePaidPaisa, sym)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: duePaisa > 0 ? '#B45309' : '#15803D', fontWeight: 700 }}>
              <span>Remaining Due</span>
              <span>{paisaMoney(duePaisa, sym)}</span>
            </div>
            {sale.cashTenderedPaisa > 0 && sale.cashTenderedPaisa !== sale.paidCashPaisa && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#475569' }}>Cash Tendered</span>
                <span>{paisaMoney(sale.cashTenderedPaisa, sym)}</span>
              </div>
            )}
            {sale.changePaisa > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#15803D', fontWeight: 700 }}>
                <span>Change Amount</span>
                <span>{paisaMoney(sale.changePaisa, sym)}</span>
              </div>
            )}
            {sale.note && <div style={{ fontSize: '11px', color: '#475569', paddingTop: '3px' }}>Note: {sale.note}</div>}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12.5px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#475569' }}>Subtotal</span>
            <span style={{ fontWeight: 600, color: '#0F172A' }}>{paisaMoney(sale.subtotalPaisa, sym)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: hasDiscount ? '#15803D' : '#64748B' }}>
            <span>Discount</span>
            <span>{hasDiscount ? `-${paisaMoney(sale.discountPaisa, sym)}` : paisaMoney(0, sym)}</span>
          </div>
          {hasTax && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#475569' }}>Tax / VAT ({(sale.taxRateBps / 100).toFixed(1)}%)</span>
              <span style={{ fontWeight: 600 }}>{paisaMoney(sale.taxPaisa, sym)}</span>
            </div>
          )}
          {sale.returnedPaisa > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#DC2626' }}>
              <span>Returned</span>
              <span>-{paisaMoney(sale.returnedPaisa, sym)}</span>
            </div>
          )}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              paddingTop: '8px',
              marginTop: '4px',
              borderTop: '2px solid #E2E8F0',
              fontSize: '15.5px',
              fontWeight: 800,
              color: '#4F46E5',
            }}
          >
            <span>Total Amount</span>
            <span>{paisaMoney(sale.totalPaisa, sym)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '2px' }}>
            <span style={{ color: '#475569' }}>Paid Amount</span>
            <strong style={{ color: '#0F172A' }}>{paisaMoney(effectivePaidPaisa, sym)}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#475569' }}>Payment Method</span>
            <strong style={{ color: '#0F172A' }}>{payMethodText}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: duePaisa > 0 ? '#B45309' : '#15803D', fontWeight: 700 }}>
            <span>Remaining Due</span>
            <strong>{paisaMoney(duePaisa, sym)}</strong>
          </div>
          {sale.changePaisa > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#15803D' }}>
              <span>Change Amount</span>
              <strong>{paisaMoney(sale.changePaisa, sym)}</strong>
            </div>
          )}
        </div>
      </div>

      <div style={{ backgroundColor: '#F8FAFC', borderTop: '1px solid #E2E8F0', padding: '14px 24px' }}>
        <div style={{ textAlign: 'center', fontWeight: 700, fontSize: '12.5px', color: '#0F172A' }}>
          {settings.invoiceFooter || 'Thank you for shopping with us!'}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '10px' }}>
          <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '8px 10px', fontSize: '11px', color: '#475569' }}>
            <div style={{ fontSize: '9.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748B', marginBottom: '2px' }}>
              Return Policy
            </div>
            <div>{settings.returnPolicy || 'Items can be returned or exchanged within 7 days with original invoice.'}</div>
          </div>
          <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '8px 10px', fontSize: '11px', color: '#475569' }}>
            <div style={{ fontSize: '9.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748B', marginBottom: '2px' }}>
              Terms &amp; Conditions
            </div>
            <div>{settings.termsAndConditions || 'Goods once sold are subject to store return policy.'}</div>
          </div>
        </div>
        <div style={{ textAlign: 'center', marginTop: '10px', fontSize: '11px', fontWeight: 700, color: '#4F46E5' }}>
          Invoice generated by SMART POS
        </div>
      </div>
    </div>
  )
}

export function InvoiceModal({ sale, onClose }: { sale: Sale; onClose: () => void }) {
  const { settings, toast } = useApp()
  const [mode, setMode] = useState<InvoiceMode>(settings.defaultInvoiceFormat === 'thermal' ? 'thermal' : 'a4')
  const [downloading, setDownloading] = useState(false)
  const captureRef = useRef<HTMLDivElement>(null)

  const handlePrint = () => {
    printHTML(sale.invoiceNumber, buildInvoiceHTML(sale, settings, mode), { raw: true })
  }

  const handleDownloadPDF = async () => {
    if (!captureRef.current || downloading) return
    setDownloading(true)
    try {
      const { blob } = await generateInvoicePDFBlob(captureRef.current, mode)
      const filename = `SmartPOS-${sale.invoiceNumber}-${mode === 'thermal' ? '88mm-Thermal' : 'Standard-PDF'}.pdf`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast(`Downloaded ${filename}`)
    } catch (err) {
      toast((err as Error).message || 'Failed to generate PDF', 'err')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <Modal
      title={`Invoice ${sale.invoiceNumber}`}
      onClose={onClose}
      wide
      footer={
        <div className="flex flex-wrap items-center justify-between w-full gap-2">
          <div className="inline-flex rounded-[9px] border border-[#E5E9F0] dark:border-[#262A34] bg-[#F1F5F9] dark:bg-[#101216] p-0.5">
            <button
              type="button"
              onClick={() => setMode('a4')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] text-xs font-semibold transition cursor-pointer ${
                mode === 'a4'
                  ? 'bg-white dark:bg-[#272B36] text-[#4F46E5] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E5E7EB]'
              }`}
            >
              <FileText size={13} />
              Standard PDF
            </button>
            <button
              type="button"
              onClick={() => setMode('thermal')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] text-xs font-semibold transition cursor-pointer ${
                mode === 'thermal'
                  ? 'bg-white dark:bg-[#272B36] text-[#4F46E5] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E5E7EB]'
              }`}
            >
              <Receipt size={13} />
              88mm Thermal
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            <Button variant="secondary" disabled={downloading} onClick={handleDownloadPDF}>
              {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              {downloading ? 'Generating PDF…' : 'Download PDF'}
            </Button>
            <Button onClick={handlePrint}>
              <Printer size={14} />
              Print Invoice
            </Button>
          </div>
        </div>
      }
    >
      <div className="overflow-x-auto py-1">
        <InvoiceDocument sale={sale} settings={settings} mode={mode} />
      </div>

      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-10000px',
          top: 0,
          pointerEvents: 'none',
          opacity: 1,
          zIndex: -1,
          backgroundColor: '#FFFFFF',
        }}
      >
        <div ref={captureRef} style={{ width: mode === 'thermal' ? '332px' : '794px', backgroundColor: '#FFFFFF' }}>
          <InvoiceDocument sale={sale} settings={settings} mode={mode} />
        </div>
      </div>
    </Modal>
  )
}

export function buildInvoiceHTML(sale: Sale, settings: BusinessSetting, mode: InvoiceMode = 'a4'): string {
  const storeName = resolveStoreName(settings.shopName)
  const markup = renderToStaticMarkup(<InvoiceDocument sale={sale} settings={settings} mode={mode} />)
  const pageCss =
    mode === 'thermal'
      ? '@page { size: 88mm auto; margin: 3mm; } body { margin: 0; padding: 0; background: #fff; }'
      : '@page { size: A4; margin: 10mm; } body { margin: 0; padding: 12px; background: #fff; }'

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(sale.invoiceNumber)} — ${escapeHtml(storeName)}</title>
  <style>
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    ${pageCss}
  </style>
</head>
<body>${markup}</body>
</html>`
}

export async function generateInvoicePDFBlob(
  element: HTMLElement,
  mode: InvoiceMode,
): Promise<{ blob: Blob; pageWidthMm: number; pageHeightMm: number }> {
  if (document.fonts?.ready) {
    await document.fonts.ready
  }
  await waitForImages(element)

  const canvas = await html2canvas(element, {
    scale: mode === 'thermal' ? 2.5 : 2,
    backgroundColor: '#FFFFFF',
    useCORS: true,
    logging: false,
  })

  if (mode === 'thermal') {
    const pageW = 88
    const margin = 3
    const contentW = pageW - margin * 2
    const imgH = (canvas.height * contentW) / canvas.width
    const pageH = Math.max(88, Math.ceil(imgH + margin * 2))

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [pageW, pageH],
      compress: true,
    })

    const imgData = canvas.toDataURL('image/png')
    pdf.addImage(imgData, 'PNG', margin, margin, contentW, imgH, undefined, 'FAST')
    return {
      blob: pdf.output('blob'),
      pageWidthMm: pageW,
      pageHeightMm: pageH,
    }
  }

  const pageW = 210
  const pageH = 297
  const margin = 10
  const contentW = pageW - margin * 2
  const contentH = pageH - margin * 2
  const totalImgH = (canvas.height * contentW) / canvas.width

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  })

  if (totalImgH <= contentH) {
    const imgData = canvas.toDataURL('image/png')
    pdf.addImage(imgData, 'PNG', margin, margin, contentW, totalImgH, undefined, 'FAST')
  } else {
    const pxPerMm = canvas.width / contentW
    const sliceHeightPx = Math.floor(contentH * pxPerMm)
    let offsetY = 0
    let pageIdx = 0

    while (offsetY < canvas.height) {
      const currentSlicePx = Math.min(sliceHeightPx, canvas.height - offsetY)
      const sliceCanvas = document.createElement('canvas')
      sliceCanvas.width = canvas.width
      sliceCanvas.height = currentSlicePx
      const ctx = sliceCanvas.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#FFFFFF'
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height)
        ctx.drawImage(canvas, 0, offsetY, canvas.width, currentSlicePx, 0, 0, canvas.width, currentSlicePx)
        const sliceH = currentSlicePx / pxPerMm
        if (pageIdx > 0) pdf.addPage()
        pdf.addImage(sliceCanvas.toDataURL('image/png'), 'PNG', margin, margin, contentW, sliceH, undefined, 'FAST')
      }
      offsetY += currentSlicePx
      pageIdx++
    }
  }

  return {
    blob: pdf.output('blob'),
    pageWidthMm: pageW,
    pageHeightMm: pageH,
  }
}

export function DueCollectionReceiptDocument({
  receipt,
  settings,
  mode = 'a4',
}: {
  receipt: DueCollectionReceipt
  settings: BusinessSetting
  mode?: InvoiceMode
}) {
  const sym = settings.currencySymbol || '৳'
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'
  const storeName = resolveStoreName(settings.shopName)
  const methodLabel = PAY_METHOD_LABELS[receipt.method] ?? receipt.method
  const custName = receipt.customer?.name || 'Customer'
  const custPhone = receipt.customer?.phone?.trim() || ''
  const custAddress = receipt.customer?.address?.trim() || ''
  const receivedBy = receipt.createdByName || receipt.payment.createdBy?.fullName || 'Owner'
  const noteText = (receipt.note ?? receipt.payment.note ?? '').trim()
  const isSettled = receipt.remainingDuePaisa <= 0
  const statusLabel = isSettled ? 'DUE SETTLED' : 'PARTIAL COLLECTION'
  const badgeBg = isSettled ? '#DCFCE7' : '#EEF2FF'
  const badgeColor = isSettled ? '#15803D' : '#4338CA'
  const badgeBorder = isSettled ? '1px solid #BBF7D0' : '1px solid #C7D2FE'

  if (mode === 'thermal') {
    return (
      <div
        style={{
          width: '332px',
          margin: '0 auto',
          backgroundColor: '#FFFFFF',
          color: '#0F172A',
          fontFamily: "'JetBrains Mono', 'Courier New', Courier, monospace",
          fontSize: '11px',
          lineHeight: 1.42,
          padding: '12px 12px',
          boxSizing: 'border-box',
          border: '1px solid #E2E8F0',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '10px' }}>
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={storeName}
              style={{
                width: '40px',
                height: '40px',
                objectFit: 'contain',
                margin: '0 auto 6px',
                display: 'block',
                borderRadius: '6px',
                border: '1px solid #E2E8F0',
              }}
            />
          ) : (
            <div
              style={{
                display: 'inline-block',
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.14em',
                color: '#4F46E5',
                backgroundColor: '#EEF2FF',
                padding: '2px 8px',
                borderRadius: '4px',
                marginBottom: '4px',
              }}
            >
              SMART POS
            </div>
          )}
          <div style={{ fontSize: '15px', fontWeight: 700, color: '#0F172A' }}>{storeName}</div>
          {settings.address && <div style={{ fontSize: '10px', color: '#475569', marginTop: '2px' }}>{settings.address}</div>}
          {settings.phone && <div style={{ fontSize: '10px', color: '#475569' }}>Tel: {settings.phone}</div>}
          <div
            style={{
              marginTop: '7px',
              padding: '3px 6px',
              borderTop: '1px dashed #94A3B8',
              borderBottom: '1px dashed #94A3B8',
              fontSize: '10.5px',
              fontWeight: 700,
              letterSpacing: '0.06em',
              color: '#0F172A',
            }}
          >
            BAKI DUE COLLECTION RECEIPT
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '10.5px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: '#64748B' }}>Receipt #</span>
            <strong style={{ color: '#0F172A' }}>{receipt.receiptNo}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: '#64748B' }}>Date</span>
            <span>{fmtTime(receipt.payment.createdAt, dateFmt)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: '#64748B' }}>Customer</span>
            <strong style={{ textAlign: 'right' }}>{custName}</strong>
          </div>
          {custPhone && (
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span style={{ color: '#64748B' }}>Phone</span>
              <span>{custPhone}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: '#64748B' }}>Payment Method</span>
            <strong>{methodLabel}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: '#64748B' }}>Received By</span>
            <span>{receivedBy}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
            <span style={{ color: '#64748B' }}>Status</span>
            <span
              style={{
                fontWeight: 700,
                fontSize: '9.5px',
                padding: '1px 6px',
                borderRadius: '4px',
                backgroundColor: badgeBg,
                color: badgeColor,
              }}
            >
              {statusLabel}
            </span>
          </div>
        </div>

        {receipt.allocations.length > 0 && (
          <>
            <div style={{ borderTop: '1px dashed #94A3B8', margin: '8px 0 6px' }} />
            <table style={{ width: '100%', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }}>
              <thead>
                <tr style={{ borderBottom: '1px dashed #94A3B8' }}>
                  <th style={{ textAlign: 'left', fontSize: '9.5px', color: '#475569', padding: '0 0 4px', fontWeight: 700 }}>
                    SETTLED AGAINST
                  </th>
                  <th style={{ textAlign: 'right', fontSize: '9.5px', color: '#475569', padding: '0 0 4px', fontWeight: 700 }}>
                    AMOUNT
                  </th>
                </tr>
              </thead>
              <tbody>
                {receipt.allocations.map((a, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px dashed #E2E8F0' }}>
                    <td style={{ padding: '4px 4px 4px 0', fontSize: '10px', color: '#0F172A' }}>{a.label}</td>
                    <td style={{ padding: '4px 0', textAlign: 'right', fontSize: '10px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {paisaMoney(a.amountPaisa, sym)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        <div style={{ borderTop: '1px dashed #94A3B8', margin: '8px 0' }} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontVariantNumeric: 'tabular-nums' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px' }}>
            <span style={{ color: '#475569' }}>Previous Due</span>
            <strong>{paisaMoney(receipt.previousDuePaisa, sym)}</strong>
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '12.5px',
              fontWeight: 700,
              color: '#15803D',
              borderTop: '1px solid #0F172A',
              borderBottom: '1px solid #0F172A',
              padding: '5px 0',
              margin: '2px 0',
            }}
          >
            <span>AMOUNT RECEIVED</span>
            <span>{paisaMoney(receipt.collectedPaisa, sym)}</span>
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '11.5px',
              fontWeight: 700,
              color: receipt.remainingDuePaisa > 0 ? '#B45309' : '#15803D',
            }}
          >
            <span>Remaining Due</span>
            <span>{paisaMoney(receipt.remainingDuePaisa, sym)}</span>
          </div>
          {noteText && (
            <div style={{ fontSize: '9.5px', color: '#475569', marginTop: '3px' }}>
              Note: {noteText}
            </div>
          )}
        </div>

        <div style={{ borderTop: '1px dashed #94A3B8', marginTop: '10px', paddingTop: '8px', textAlign: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: '10.5px', color: '#0F172A' }}>
            {settings.invoiceFooter || 'Thank you for your payment!'}
          </div>
          <div style={{ fontSize: '9.5px', fontWeight: 700, color: '#4F46E5', marginTop: '5px' }}>
            Payment receipt generated by SMART POS
          </div>
        </div>
      </div>
    )
  }

  const contactParts = [
    settings.phone ? `Phone: ${settings.phone}` : '',
    settings.email ? `Email: ${settings.email}` : '',
  ].filter(Boolean)

  return (
    <div
      style={{
        width: '794px',
        margin: '0 auto',
        backgroundColor: '#FFFFFF',
        color: '#0F172A',
        fontFamily: "'Plus Jakarta Sans', 'Inter', Arial, sans-serif",
        fontSize: '12.5px',
        lineHeight: 1.5,
        border: '1px solid #E2E8F0',
        borderRadius: '12px',
        overflow: 'hidden',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ height: '5px', background: 'linear-gradient(90deg, #16A34A 0%, #4F46E5 100%)' }} />

      <div
        style={{
          padding: '18px 24px 16px',
          backgroundColor: '#F8FAFC',
          borderBottom: '1px solid #E2E8F0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '20px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', minWidth: 0 }}>
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={storeName}
              style={{
                width: '54px',
                height: '54px',
                borderRadius: '10px',
                objectFit: 'cover',
                border: '1px solid #E2E8F0',
                backgroundColor: '#FFFFFF',
                flexShrink: 0,
              }}
            />
          ) : (
            <div
              style={{
                width: '54px',
                height: '54px',
                borderRadius: '10px',
                background: '#16A34A',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '16px',
                letterSpacing: '0.04em',
                flexShrink: 0,
              }}
            >
              SP
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: '10px',
                fontWeight: 800,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: '#15803D',
                marginBottom: '2px',
              }}
            >
              SMART POS • BAKI DUE COLLECTION RECEIPT
            </div>
            <h1
              style={{
                fontSize: '21px',
                fontWeight: 800,
                color: '#0F172A',
                margin: 0,
                lineHeight: 1.2,
                letterSpacing: '-0.02em',
              }}
            >
              {storeName}
            </h1>
            {settings.address && <div style={{ fontSize: '12px', color: '#475569', marginTop: '4px' }}>{settings.address}</div>}
            {contactParts.length > 0 && (
              <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>{contactParts.join('  •  ')}</div>
            )}
          </div>
        </div>

        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#64748B' }}>
            Receipt Number
          </div>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '18px', fontWeight: 700, color: '#4F46E5', marginTop: '2px' }}>
            {receipt.receiptNo}
          </div>
          <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '2px' }}>{fmtTime(receipt.payment.createdAt, dateFmt)}</div>
          <div style={{ marginTop: '7px' }}>
            <span
              style={{
                display: 'inline-block',
                padding: '3px 10px',
                borderRadius: '6px',
                fontSize: '10.5px',
                fontWeight: 800,
                letterSpacing: '0.06em',
                backgroundColor: badgeBg,
                color: badgeColor,
                border: badgeBorder,
              }}
            >
              {statusLabel}
            </span>
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '16px',
          padding: '14px 24px',
          backgroundColor: '#FFFFFF',
          borderBottom: '1px solid #E2E8F0',
        }}
      >
        <div>
          <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748B', marginBottom: '4px' }}>
            Received From (Customer)
          </div>
          <div style={{ fontSize: '14px', fontWeight: 700, color: '#0F172A' }}>{custName}</div>
          {custPhone && <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>Phone: {custPhone}</div>}
          {custAddress && <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>{custAddress}</div>}
        </div>

        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748B', marginBottom: '4px' }}>
            Payment Information
          </div>
          <div style={{ fontSize: '12.5px', color: '#0F172A' }}>
            Payment Method: <strong>{methodLabel}</strong>
          </div>
          <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
            Received By: <strong style={{ color: '#0F172A' }}>{receivedBy}</strong>
          </div>
          <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
            Collection Date: <strong style={{ color: '#0F172A' }}>{fmtDate(receipt.payment.createdAt, dateFmt)}</strong>
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '12px',
          padding: '16px 24px',
          backgroundColor: '#F8FAFC',
          borderBottom: '1px solid #E2E8F0',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '12px 14px' }}>
          <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748B' }}>
            Previous Due
          </div>
          <div style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', marginTop: '4px' }}>
            {paisaMoney(receipt.previousDuePaisa, sym)}
          </div>
        </div>
        <div style={{ backgroundColor: '#DCFCE7', border: '1px solid #BBF7D0', borderRadius: '10px', padding: '12px 14px' }}>
          <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#15803D' }}>
            Amount Received ({methodLabel})
          </div>
          <div style={{ fontSize: '19px', fontWeight: 800, color: '#15803D', marginTop: '4px' }}>
            {paisaMoney(receipt.collectedPaisa, sym)}
          </div>
        </div>
        <div
          style={{
            backgroundColor: receipt.remainingDuePaisa > 0 ? '#FEF3C7' : '#FFFFFF',
            border: receipt.remainingDuePaisa > 0 ? '1px solid #FDE68A' : '1px solid #E2E8F0',
            borderRadius: '10px',
            padding: '12px 14px',
          }}
        >
          <div
            style={{
              fontSize: '10px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: receipt.remainingDuePaisa > 0 ? '#B45309' : '#15803D',
            }}
          >
            Remaining Due
          </div>
          <div
            style={{
              fontSize: '18px',
              fontWeight: 800,
              color: receipt.remainingDuePaisa > 0 ? '#B45309' : '#15803D',
              marginTop: '4px',
            }}
          >
            {paisaMoney(receipt.remainingDuePaisa, sym)}
          </div>
        </div>
      </div>

      <div style={{ padding: '14px 24px 18px' }}>
        <div style={{ fontSize: '10.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748B', marginBottom: '8px' }}>
          Payment Allocation Breakdown
        </div>
        {receipt.allocations.length > 0 ? (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }}>
            <thead>
              <tr>
                <th style={{ width: '44px', textAlign: 'center', padding: '8px 6px', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748B', borderBottom: '1.5px solid #E2E8F0' }}>
                  SL
                </th>
                <th style={{ textAlign: 'left', padding: '8px 6px', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748B', borderBottom: '1.5px solid #E2E8F0' }}>
                  Settled Reference
                </th>
                <th style={{ textAlign: 'left', padding: '8px 6px', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748B', borderBottom: '1.5px solid #E2E8F0' }}>
                  Type
                </th>
                <th style={{ textAlign: 'right', padding: '8px 6px', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748B', borderBottom: '1.5px solid #E2E8F0' }}>
                  Amount Settled
                </th>
              </tr>
            </thead>
            <tbody>
              {receipt.allocations.map((a, idx) => (
                <tr key={idx} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={{ padding: '8px 6px', textAlign: 'center', color: '#64748B', fontSize: '12px' }}>{idx + 1}</td>
                  <td style={{ padding: '8px 6px', fontWeight: 600, color: '#0F172A', fontSize: '12.5px' }}>{a.label}</td>
                  <td style={{ padding: '8px 6px', color: '#475569', fontSize: '12px' }}>
                    {a.targetType === 'opening_balance' ? 'Opening Balance' : 'Credit Invoice'}
                  </td>
                  <td style={{ padding: '8px 6px', textAlign: 'right', fontWeight: 700, color: '#15803D', whiteSpace: 'nowrap' }}>
                    {paisaMoney(a.amountPaisa, sym)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div style={{ fontSize: '12px', color: '#475569', padding: '8px 0' }}>
            General Baki Khata due payment
          </div>
        )}

        {noteText && (
          <div style={{ marginTop: '12px', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '8px 12px', fontSize: '11.5px', color: '#475569' }}>
            <strong>Note:</strong> {noteText}
          </div>
        )}
      </div>

      <div style={{ backgroundColor: '#F8FAFC', borderTop: '1px solid #E2E8F0', padding: '14px 24px', textAlign: 'center' }}>
        <div style={{ fontWeight: 700, fontSize: '12.5px', color: '#0F172A' }}>
          {settings.invoiceFooter || 'Thank you for your payment!'}
        </div>
        <div style={{ marginTop: '6px', fontSize: '11px', fontWeight: 700, color: '#4F46E5' }}>
          Payment receipt generated by SMART POS
        </div>
      </div>
    </div>
  )
}

export function buildDueCollectionReceiptHTML(
  receipt: DueCollectionReceipt,
  settings: BusinessSetting,
  mode: InvoiceMode = 'a4',
): string {
  const storeName = resolveStoreName(settings.shopName)
  const markup = renderToStaticMarkup(<DueCollectionReceiptDocument receipt={receipt} settings={settings} mode={mode} />)
  const pageCss =
    mode === 'thermal'
      ? '@page { size: 88mm auto; margin: 3mm; } body { margin: 0; padding: 0; background: #fff; }'
      : '@page { size: A4; margin: 10mm; } body { margin: 0; padding: 12px; background: #fff; }'

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(receipt.receiptNo)} — ${escapeHtml(storeName)}</title>
  <style>
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    ${pageCss}
  </style>
</head>
<body>${markup}</body>
</html>`
}

export function DueCollectionReceiptModal({
  receipt,
  onClose,
}: {
  receipt: DueCollectionReceipt
  onClose: () => void
}) {
  const { settings, toast } = useApp()
  const [mode, setMode] = useState<InvoiceMode>(settings.defaultInvoiceFormat === 'thermal' ? 'thermal' : 'a4')
  const [downloading, setDownloading] = useState(false)
  const captureRef = useRef<HTMLDivElement>(null)

  const handlePrintMode = (targetMode: InvoiceMode) => {
    printHTML(receipt.receiptNo, buildDueCollectionReceiptHTML(receipt, settings, targetMode), { raw: true })
  }

  const handleDownloadPDF = async () => {
    if (!captureRef.current || downloading) return
    setDownloading(true)
    try {
      const { blob } = await generateInvoicePDFBlob(captureRef.current, mode)
      const filename = `SmartPOS-${receipt.receiptNo}-${mode === 'thermal' ? '88mm-Thermal' : 'Standard-PDF'}.pdf`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast(`Downloaded ${filename}`)
    } catch (err) {
      toast((err as Error).message || 'Failed to generate receipt PDF', 'err')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <Modal
      title={`Due Collection Receipt — ${receipt.receiptNo}`}
      onClose={onClose}
      wide
      footer={
        <div className="flex flex-wrap items-center justify-between w-full gap-2">
          <div className="inline-flex rounded-[9px] border border-[#E5E9F0] dark:border-[#262A34] bg-[#F1F5F9] dark:bg-[#101216] p-0.5">
            <button
              type="button"
              onClick={() => setMode('a4')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] text-xs font-semibold transition cursor-pointer ${
                mode === 'a4'
                  ? 'bg-white dark:bg-[#272B36] text-[#4F46E5] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E5E7EB]'
              }`}
            >
              <FileText size={13} />
              Standard A4
            </button>
            <button
              type="button"
              onClick={() => setMode('thermal')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] text-xs font-semibold transition cursor-pointer ${
                mode === 'thermal'
                  ? 'bg-white dark:bg-[#272B36] text-[#4F46E5] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E5E7EB]'
              }`}
            >
              <Receipt size={13} />
              88mm Thermal
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            <Button variant="secondary" disabled={downloading} onClick={handleDownloadPDF}>
              {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              {downloading ? 'Generating PDF…' : 'Download PDF'}
            </Button>
            <Button variant="outline" onClick={() => handlePrintMode('a4')}>
              <Printer size={14} />
              Print A4
            </Button>
            <Button onClick={() => handlePrintMode('thermal')}>
              <Receipt size={14} />
              Print 88mm Thermal
            </Button>
          </div>
        </div>
      }
    >
      <div className="overflow-x-auto py-1">
        <DueCollectionReceiptDocument receipt={receipt} settings={settings} mode={mode} />
      </div>

      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-10000px',
          top: 0,
          pointerEvents: 'none',
          opacity: 1,
          zIndex: -1,
          backgroundColor: '#FFFFFF',
        }}
      >
        <div ref={captureRef} style={{ width: mode === 'thermal' ? '332px' : '794px', backgroundColor: '#FFFFFF' }}>
          <DueCollectionReceiptDocument receipt={receipt} settings={settings} mode={mode} />
        </div>
      </div>
    </Modal>
  )
}
