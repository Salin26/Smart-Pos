import { useCallback, useEffect, useState } from 'react'
import { Plus, Trash2, Wallet } from 'lucide-react'
import { useApp } from '@/ctx'
import { ApiError, api } from '@/lib/api'
import {
  ALL_PAY_METHODS,
  PAY_METHOD_LABELS,
  paisaMoney,
  type CashSummaryResponse,
  type Expense,
  type OverrideCredentials,
  type PayMethod,
} from '@/lib/types'
import { dayKey, fmtDate, fmtTime } from '@/lib/util'
import { Badge, Button, Card, Empty, Field, Modal, PageHeader, Stat, Tabs, inputCls } from '@/ui/kit'

const EXPENSE_CATEGORIES = ['Rent', 'Utilities', 'Staff Salary', 'Transport', 'Packaging', 'Maintenance', 'Store Supplies', 'General']

export default function MoneyPage() {
  const { settings, toast, requestOverride, hasPerm } = useApp()
  const sym = settings.currencySymbol || '৳'
  const dateFmt = settings.dateFormat || 'dd MMM yyyy'
  const canExpenses = hasPerm('expenses.manage')
  const canCashbook = hasPerm('cashbook.view')

  const [tab, setTab] = useState<'expenses' | 'cash'>(canExpenses ? 'expenses' : 'cash')
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [cashDate, setCashDate] = useState(() => dayKey())
  const [cashSummary, setCashSummary] = useState<CashSummaryResponse | null>(null)

  const [expModal, setExpModal] = useState(false)
  const [eCat, setECat] = useState(EXPENSE_CATEGORIES[0])
  const [eDesc, setEDesc] = useState('')
  const [eAmt, setEAmt] = useState('')
  const [eMethod, setEMethod] = useState<PayMethod>('cash')
  const [eDate, setEDate] = useState(() => dayKey())
  const [busy, setBusy] = useState(false)

  const loadExpenses = useCallback(async () => {
    if (!canExpenses) return
    try {
      setExpenses(await api.getExpenses())
    } catch (err) {
      toast((err as Error).message, 'err')
    }
  }, [canExpenses, toast])

  const loadCash = useCallback(
    async (d: string) => {
      if (!canCashbook) return
      try {
        setCashSummary(await api.getCashSummary(d))
      } catch (err) {
        toast((err as Error).message, 'err')
      }
    },
    [canCashbook, toast],
  )

  useEffect(() => {
    loadExpenses()
  }, [loadExpenses])

  useEffect(() => {
    loadCash(cashDate)
  }, [cashDate, loadCash])

  const submitExpense = async () => {
    const amt = Number(eAmt)
    if (!(amt > 0)) return toast('Enter a positive expense amount', 'err')
    setBusy(true)
    try {
      await api.createExpense({
        category: eCat,
        description: eDesc.trim(),
        amount: amt,
        method: eMethod,
        expenseDate: eDate,
      })
      toast('Expense recorded')
      setExpModal(false)
      setEDesc('')
      setEAmt('')
      await Promise.all([loadExpenses(), loadCash(cashDate)])
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const removeExpense = async (id: string, override?: OverrideCredentials) => {
    try {
      await api.deleteExpense(id, override)
      toast('Expense deleted')
      await Promise.all([loadExpenses(), loadCash(cashDate)])
    } catch (err) {
      if (err instanceof ApiError && err.needsOverride) {
        const creds = await requestOverride(err.message)
        if (creds) return removeExpense(id, creds)
      } else {
        toast((err as Error).message, 'err')
      }
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Expenses & Daily Cashbook"
        sub="Track store operating expenses and reconcile Cash, Card, bKash, Nagad, and Bank drawers"
      >
        {canExpenses && (
          <Button onClick={() => setExpModal(true)}>
            <Plus size={14} />
            Add Expense
          </Button>
        )}
      </PageHeader>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            ...(canExpenses ? [{ id: 'expenses' as const, label: `Expenses (${expenses.length})` }] : []),
            ...(canCashbook ? [{ id: 'cash' as const, label: 'Daily Cashbook' }] : []),
          ]}
        />
        {tab === 'cash' && (
          <input
            type="date"
            className={inputCls + ' w-44'}
            value={cashDate}
            onChange={(e) => setCashDate(e.target.value)}
          />
        )}
      </div>

      {tab === 'expenses' ? (
        <Card className="overflow-hidden">
          {expenses.length === 0 ? (
            <Empty>No expenses recorded yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Description</th>
                    <th>Method</th>
                    <th>Recorded By</th>
                    <th className="r">Amount</th>
                    <th className="r">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((e) => (
                    <tr key={e.id}>
                      <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtDate(e.expenseDate, dateFmt)}</td>
                      <td>
                        <Badge tone="amber">{e.category}</Badge>
                      </td>
                      <td className="text-[#0F172A] dark:text-[#F3F4F6]">{e.description || '—'}</td>
                      <td className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">{PAY_METHOD_LABELS[e.method] ?? e.method}</td>
                      <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{e.createdBy.fullName}</td>
                      <td className="r font-semibold text-[#EF4444] dark:text-[#F87171] tabular-nums">{paisaMoney(e.amountPaisa, sym)}</td>
                      <td className="r">
                        <Button size="sm" variant="ghost" onClick={() => removeExpense(e.id)}>
                          <Trash2 size={13} className="text-[#EF4444] dark:text-[#F87171]" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <div className="space-y-4">
          {cashSummary && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {ALL_PAY_METHODS.map((m) => {
                const s = cashSummary.summaryByMethod[m] ?? {
                  openingPaisa: 0,
                  inflowPaisa: 0,
                  outflowPaisa: 0,
                  closingPaisa: 0,
                }
                return (
                  <Stat
                    key={m}
                    label={`${PAY_METHOD_LABELS[m]} Balance`}
                    value={paisaMoney(s.closingPaisa, sym)}
                    sub={`Open ${paisaMoney(s.openingPaisa, sym)} • +${paisaMoney(s.inflowPaisa, sym)} / -${paisaMoney(s.outflowPaisa, sym)}`}
                    tone={s.closingPaisa >= 0 ? 'indigo' : 'red'}
                    icon={<Wallet size={15} />}
                  />
                )
              })}
            </div>
          )}

          <Card className="overflow-hidden">
            {!cashSummary || cashSummary.entries.length === 0 ? (
              <Empty>No payment or expense movements on {fmtDate(cashDate, dateFmt)}.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Category</th>
                      <th>Method</th>
                      <th>Party / Note</th>
                      <th>User</th>
                      <th className="r">Inflow / Outflow</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cashSummary.entries.map((entry) => (
                      <tr key={entry.id}>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{fmtTime(entry.time, dateFmt)}</td>
                        <td>
                          <Badge tone={entry.direction === 'inflow' ? 'green' : 'red'}>{entry.category}</Badge>
                        </td>
                        <td className="text-xs font-semibold text-[#0F172A] dark:text-[#F3F4F6]">
                          {PAY_METHOD_LABELS[entry.method as PayMethod] ?? entry.method}
                        </td>
                        <td>
                          <div className="text-xs font-medium text-[#0F172A] dark:text-[#F3F4F6]">{entry.party || entry.note}</div>
                          {entry.party && entry.note && <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{entry.note}</div>}
                        </td>
                        <td className="text-xs text-[#64748B] dark:text-[#94A3B8]">{entry.userName}</td>
                        <td className={`r font-semibold tabular-nums ${entry.direction === 'inflow' ? 'text-[#16A34A] dark:text-[#4ADE80]' : 'text-[#EF4444] dark:text-[#F87171]'}`}>
                          {entry.direction === 'inflow' ? '+' : '-'}
                          {paisaMoney(entry.amountPaisa, sym)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {expModal && (
        <Modal
          title="Record Store Expense"
          onClose={() => setExpModal(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setExpModal(false)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={submitExpense}>
                {busy ? 'Saving…' : 'Save Expense'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Category">
                <select className={inputCls} value={eCat} onChange={(e) => setECat(e.target.value)}>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Date">
                <input type="date" className={inputCls} value={eDate} onChange={(e) => setEDate(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Amount (${sym})`}>
                <input type="number" min="0.01" step="0.01" className={inputCls} value={eAmt} onChange={(e) => setEAmt(e.target.value)} />
              </Field>
              <Field label="Paid From">
                <select className={inputCls} value={eMethod} onChange={(e) => setEMethod(e.target.value as PayMethod)}>
                  {ALL_PAY_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {PAY_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Description">
              <input className={inputCls} placeholder="Optional details..." value={eDesc} onChange={(e) => setEDesc(e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  )
}
