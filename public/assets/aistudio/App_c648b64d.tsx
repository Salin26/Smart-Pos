import { useContext, useEffect, useState, type ComponentType } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Bell, ClipboardList, DatabaseBackup, FileBarChart, History, LayoutDashboard, LogOut, Package, Receipt, RotateCcw, Settings, ShoppingCart, Store, UserCog, Users as UsersIcon, Wallet, Banknote, BookOpen } from 'lucide-react'
import { initDB, useDB } from './lib/db'
import { notices } from './lib/services'
import type { User } from './lib/types'
import { PageCtx, Provider, useApp } from './ctx'
import { Button, Field, inputCls } from './ui/kit'
import { cx } from './lib/util'
import Dashboard from './pages/dashboard'
import POS from './pages/pos'
import { Baki, Customers } from './pages/customers'
import Inventory from './pages/inventory'
import { Returns, SalesHistory } from './pages/sales'
import { CashSummary, Expenses } from './pages/money'
import Reports from './pages/reports'
import { Backup, Logs, Notifications, SettingsPage, Users } from './pages/admin'

const NAV: { id: string; label: string; icon: ComponentType<{ size?: number }>; owner?: boolean; C: ComponentType }[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, C: Dashboard },
  { id: 'pos', label: 'POS & Billing', icon: ShoppingCart, C: POS },
  { id: 'customers', label: 'Customers', icon: UsersIcon, C: Customers },
  { id: 'baki', label: 'Baki Khata', icon: BookOpen, C: Baki },
  { id: 'inventory', label: 'Inventory', icon: Package, C: Inventory },
  { id: 'sales', label: 'Sales History', icon: Receipt, C: SalesHistory },
  { id: 'returns', label: 'Returns', icon: RotateCcw, C: Returns },
  { id: 'expenses', label: 'Expenses', icon: Wallet, C: Expenses },
  { id: 'cash', label: 'Daily Cash', icon: Banknote, C: CashSummary },
  { id: 'reports', label: 'Reports', icon: FileBarChart, owner: true, C: Reports },
  { id: 'notifications', label: 'Notifications', icon: Bell, C: Notifications },
  { id: 'logs', label: 'Activity Logs', icon: History, owner: true, C: Logs },
  { id: 'users', label: 'Users', icon: UserCog, owner: true, C: Users },
  { id: 'settings', label: 'Settings', icon: Settings, owner: true, C: SettingsPage },
  { id: 'backup', label: 'Backup & Restore', icon: DatabaseBackup, owner: true, C: Backup },
]

function Shell() {
  const d = useDB(); const { user, go, logout } = useApp(); const page = useContext(PageCtx)
  const items = NAV.filter((n) => !n.owner || user.role === 'owner')
  const cur = items.find((n) => n.id === page) ?? items[0]
  const unread = notices(d).filter((n) => !d.meta.read.includes(n.key)).length
  return (
    <div className="flex h-full">
      <aside className="w-56 shrink-0 bg-[#0d0d0d] border-r border-white/8 flex flex-col">
        <div className="px-4 h-14 flex items-center gap-2.5 border-b border-white/8"><div className="size-8 rounded-lg bg-brand grid place-items-center text-black"><Store size={17} /></div><div className="leading-tight"><div className="text-white font-semibold text-[13px]">Smart Baki Khata</div><div className="text-[10px] text-zinc-500 truncate w-32">{d.settings.shopName}</div></div></div>
        <nav className="flex-1 overflow-auto p-2 space-y-0.5">
          {items.map((n) => (
            <button key={n.id} onClick={() => go(n.id)} className={cx('w-full flex items-center gap-2.5 px-3 h-9 rounded-md text-[13px] transition', cur.id === n.id ? 'bg-brand/12 text-brand font-medium' : 'text-zinc-400 hover:bg-white/5 hover:text-white')}>
              <n.icon size={15} />{n.label}{n.id === 'notifications' && unread > 0 && <span className="ml-auto text-[10px] bg-brand text-black rounded-full px-1.5 font-semibold">{unread}</span>}
            </button>))}
        </nav>
        <div className="p-3 border-t border-white/8 flex items-center gap-2"><div className="size-8 rounded-full bg-white/8 grid place-items-center text-xs text-white">{user.name[0]}</div>
          <div className="flex-1 min-w-0"><div className="text-xs text-white truncate">{user.name}</div><div className="text-[10px] text-zinc-500 capitalize">{user.role}</div></div>
          <button onClick={logout} title="Sign out" className="text-zinc-500 hover:text-white"><LogOut size={15} /></button></div>
      </aside>
      <main className="flex-1 overflow-auto p-4 min-w-0"><cur.C /></main>
    </div>
  )
}

const loginSchema = z.object({ username: z.string().min(1, 'Enter username'), password: z.string().min(1, 'Enter password') })
function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const d = useDB(); const [err, setErr] = useState('')
  const f = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) })
  return (
    <div className="h-full grid place-items-center bg-[radial-gradient(ellipse_at_top,#2a1700_0%,#090909_60%)]">
      <form onSubmit={f.handleSubmit((v) => {
        const u = d.users.find((x) => x.username === v.username && x.password === v.password)
        if (!u) return setErr('Wrong username or password')
        if (!u.active) return setErr('This account is disabled')
        sessionStorage.setItem('uid', u.id); onLogin(u)
      })} className="w-[360px] rounded-2xl border border-white/10 bg-panel p-7 space-y-4 shadow-2xl">
        <div className="flex items-center gap-3"><div className="size-11 rounded-xl bg-brand grid place-items-center text-black"><Store size={22} /></div><div><div className="text-white font-bold text-lg leading-tight">Smart Baki Khata</div><div className="text-xs text-zinc-500">Grocery & general store management</div></div></div>
        <Field label="Username" error={f.formState.errors.username?.message}><input autoFocus className={inputCls} {...f.register('username')} /></Field>
        <Field label="Password" error={f.formState.errors.password?.message}><input type="password" className={inputCls} {...f.register('password')} /></Field>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <Button type="submit" className="w-full h-10">Sign in</Button>
        <div className="text-[11px] text-zinc-500 border-t border-white/8 pt-3 flex justify-between"><span>Owner: owner / owner123</span><span>Cashier: cashier / cashier123</span></div>
      </form>
    </div>
  )
}

function Root() {
  const d = useDB()
  const [uid, setUid] = useState<string | null>(sessionStorage.getItem('uid'))
  const user = d.users.find((u) => u.id === uid && u.active)
  if (!user) return <Login onLogin={(u) => setUid(u.id)} />
  return <Provider user={user} logout={() => { sessionStorage.removeItem('uid'); setUid(null) }}><Shell /></Provider>
}

export default function App() {
  const [ready, setReady] = useState(false)
  useEffect(() => { initDB().then(() => setReady(true)) }, [])
  if (!ready) return <div className="h-full grid place-items-center text-zinc-500 text-sm">Loading shop data…</div>
  return <Root />
}
void ClipboardList
