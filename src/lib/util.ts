import { jsPDF } from 'jspdf'

export const cx = (...a: (string | false | undefined | null)[]) => a.filter(Boolean).join(' ')
export const r2 = (n: number) => {
  const sign = n < 0 ? -1 : 1
  return (sign * Math.round((Math.abs(n) + 1e-9) * 100)) / 100
}
export const r3 = (n: number) => {
  const sign = n < 0 ? -1 : 1
  return (sign * Math.round((Math.abs(n) + 1e-9) * 1000)) / 1000
}
export const money = (n: number, sym = '৳') =>
  (n < 0 ? '-' : '') + sym + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const num = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 3 })

export const dayKey = (d: Date | string = new Date()) => {
  const x = typeof d === 'string' ? new Date(d) : d
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

export const addDays = (key: string, n: number) => {
  const d = new Date(key + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return dayKey(d)
}

export function fmtDate(s: string, format = 'dd MMM yyyy'): string {
  const d = new Date(s.length === 10 ? s + 'T12:00:00' : s)
  if (Number.isNaN(d.getTime())) return s
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  if (format === 'yyyy-MM-dd') return `${yyyy}-${mm}-${dd}`
  if (format === 'dd/MM/yyyy') return `${dd}/${mm}/${yyyy}`
  if (format === 'MM/dd/yyyy') return `${mm}/${dd}/${yyyy}`
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function fmtTime(s: string, format = 'dd MMM yyyy'): string {
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return s
  const timeStr = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  return `${fmtDate(s, format)}, ${timeStr}`
}

type Row = (string | number)[]
function save(name: string, mime: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

export const escapeHtml = (v: string | number) =>
  String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const esc = escapeHtml

function csvCell(v: string | number): string {
  if (typeof v === 'number') return `"${String(v)}"`
  const s = String(v)
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return `"${neutralized.replace(/"/g, '""')}"`
}

export const exportCSV = (name: string, rows: Row[]) =>
  save(
    name + '.csv',
    'text/csv',
    '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\n'),
  )

const tableHTML = (rows: Row[]) =>
  '<table border="1" cellspacing="0" cellpadding="5">' +
  rows
    .map((r, i) => '<tr>' + r.map((c) => (i === 0 ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join('') + '</tr>')
    .join('') +
  '</table>'

export const exportExcel = (name: string, rows: Row[]) =>
  save(
    name + '.xls',
    'application/vnd.ms-excel',
    `<html><head><meta charset="utf-8"></head><body>${tableHTML(rows)}</body></html>`,
  )

export function printHTML(title: string, body: string, opts?: { raw?: boolean }) {
  const html = opts?.raw
    ? body
    : `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#0f172a;font-size:12px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}th{background:#f8fafc}h1{font-size:18px}.r{text-align:right}</style></head><body>${body}</body></html>`
  const frame = document.createElement('iframe')
  frame.style.position = 'fixed'
  frame.style.right = '0'
  frame.style.bottom = '0'
  frame.style.width = '0'
  frame.style.height = '0'
  frame.style.border = '0'
  document.body.appendChild(frame)
  const doc = frame.contentDocument || frame.contentWindow?.document
  if (!doc || !frame.contentWindow) {
    frame.remove()
    return
  }
  doc.open()
  doc.write(html)
  doc.close()
  setTimeout(() => {
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
    setTimeout(() => frame.remove(), 2000)
  }, 250)
}

function pdfSafeText(v: string | number): string {
  return String(v).replace(/৳/g, 'BDT ').replace(/[^\x20-\x7E]/g, ' ').trim()
}

export function exportPDF(title: string, rows: Row[], fileBaseName?: string) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 14
  const usable = pageWidth - margin * 2
  let y = 16

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(15, 23, 42)
  doc.text(pdfSafeText(title), margin, y)
  y += 6

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(100, 116, 139)
  doc.text(`SMART POS • Generated ${new Date().toLocaleString('en-GB')}`, margin, y)
  y += 6

  if (rows.length > 0) {
    const colCount = Math.max(1, rows[0].length)
    const colW = usable / colCount

    const renderRow = (row: Row, isHeader: boolean) => {
      const wrappedCells = row.map((cell) => doc.splitTextToSize(pdfSafeText(cell), colW - 3))
      const maxLines = Math.max(1, ...wrappedCells.map((c) => c.length))
      const rowH = maxLines * 4.2 + 3.6

      if (y + rowH > 282) {
        doc.addPage()
        y = 16
      }

      if (isHeader) {
        doc.setFillColor(248, 250, 252)
        doc.rect(margin, y, usable, rowH, 'F')
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8)
        doc.setTextColor(71, 85, 105)
      } else {
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8.5)
        doc.setTextColor(15, 23, 42)
      }

      doc.setDrawColor(226, 232, 240)
      doc.line(margin, y + rowH, margin + usable, y + rowH)

      wrappedCells.forEach((lines, idx) => {
        doc.text(lines, margin + idx * colW + 1.5, y + 4.5)
      })
      y += rowH
    }

    rows.forEach((row, idx) => renderRow(row, idx === 0))
  }

  const slug = (fileBaseName || title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  doc.save(`SmartPOS-${slug || 'report'}.pdf`)
}
