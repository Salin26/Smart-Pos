import { useCallback, useEffect, useState } from 'react'
import { Download, History, RefreshCw, Search } from 'lucide-react'
import { useApp } from '@/ctx'
import { api } from '@/lib/api'
import type { ActivityLogRow, UserAccount } from '@/lib/types'
import { exportCSV, exportPDF, fmtTime } from '@/lib/util'
import { Badge, Button, Card, Empty, PageHeader, inputCls } from '@/ui/kit'

const ENTITY_OPTIONS = [
  { value: '', label: 'All Entities' },
  { value: 'sale', label: 'Sales' },
  { value: 'return', label: 'Returns' },
  { value: 'product', label: 'Products' },
  { value: 'inventory', label: 'Inventory' },
  { value: 'customer', label: 'Customers' },
  { value: 'credit_limit', label: 'Credit Limits' },
  { value: 'credit_override', label: 'Credit Overrides' },
  { value: 'baki', label: 'Baki Khata' },
  { value: 'user', label: 'Users' },
  { value: 'role', label: 'Roles & Permissions' },
  { value: 'purchase', label: 'Purchases' },
  { value: 'supplier', label: 'Suppliers' },
]

export default function AdminAuditLogPage() {
  const { settings, toast } = useApp()
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'

  const [logs, setLogs] = useState<ActivityLogRow[]>([])
  const [users, setUsers] = useState<UserAccount[]>([])
  const [q, setQ] = useState('')
  const [entityType, setEntityType] = useState('')
  const [userId, setUserId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [limit, setLimit] = useState(200)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api
      .getUsers()
      .then((uRows) => setUsers(uRows))
      .catch(() => undefined)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const rows = await api.getActivityLogs({
        limit,
        entityType: entityType || undefined,
        userId: userId || undefined,
        from: from || undefined,
        to: to || undefined,
        q: q.trim() || undefined,
      })
      setLogs(rows)
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setLoading(false)
    }
  }, [limit, entityType, userId, from, to, q, toast])

  useEffect(() => {
    load()
  }, [load])

  const exportRows = () => [
    ['Timestamp', 'User', 'Action', 'Entity Type', 'Entity ID', 'Details', 'IP Address'],
    ...logs.map((l) => [
      fmtTime(l.createdAt, dateFmt),
      l.userName,
      l.action,
      l.entityType,
      l.entityId,
      l.detail,
      l.ipAddress || '',
    ]),
  ]

  return (
    <div className="space-y-4">
      <PageHeader
        title="Audit Log"
        sub="Traceable activity trail across sales, credit overrides, inventory adjustments, users, and purchases"
      >
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Refresh
        </Button>
        <Button size="sm" variant="outline" onClick={() => exportCSV('smartpos-audit-log', exportRows())}>
          <Download size={13} />
          CSV
        </Button>
        <Button size="sm" variant="secondary" onClick={() => exportPDF('SMART POS — AUDIT LOG', exportRows(), 'audit-log')}>
          PDF
        </Button>
      </PageHeader>

      <Card className="p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-2.5 text-[#64748B] dark:text-[#94A3B8]" />
          <input
            className={inputCls + ' pl-8'}
            placeholder="Search action, details, user, or ID..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select className={inputCls + ' w-40'} value={entityType} onChange={(e) => setEntityType(e.target.value)}>
          {ENTITY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select className={inputCls + ' w-40'} value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="">All Users</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.fullName} (@{u.username})
            </option>
          ))}
        </select>
        <input type="date" className={inputCls + ' w-36'} value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" className={inputCls + ' w-36'} value={to} onChange={(e) => setTo(e.target.value)} />
        <select className={inputCls + ' w-28'} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
          <option value={100}>100 rows</option>
          <option value={200}>200 rows</option>
          <option value={500}>500 rows</option>
        </select>
      </Card>

      <Card className="overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#E2E8F0] dark:border-[#262A34] flex items-center justify-between text-xs font-semibold text-[#0F172A] dark:text-[#F3F4F6]">
          <span className="flex items-center gap-2">
            <History size={14} className="text-[#4F46E5] dark:text-[#818CF8]" />
            Showing {logs.length} log entries
          </span>
        </div>
        {logs.length === 0 ? (
          <Empty>No audit log entries match your selected filters.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Date &amp; Time</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Details</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtTime(l.createdAt, dateFmt)}</td>
                    <td className="text-xs font-medium text-[#0F172A] dark:text-[#F3F4F6]">{l.userName}</td>
                    <td className="text-xs font-semibold text-[#0F172A] dark:text-[#F3F4F6]">{l.action}</td>
                    <td>
                      <Badge tone="indigo">{l.entityType}</Badge>
                    </td>
                    <td className="text-xs text-[#475569] dark:text-[#CBD5E1]">{l.detail || '—'}</td>
                    <td className="font-mono text-[11px] text-[#94A3B8] dark:text-[#6B7280]">{l.ipAddress || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
