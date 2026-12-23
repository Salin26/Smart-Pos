import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import type { User } from './lib/types'
import { getDB } from './lib/db'
import { Button, Field, Modal, inputCls } from './ui/kit'
import { CheckCircle2, AlertCircle } from 'lucide-react'

interface Ctx {
  user: User; go: (page: string, params?: Record<string, string>) => void; params: Record<string, string>
  authorize: (reason: string) => Promise<User | null>; toast: (m: string, kind?: 'ok' | 'err') => void
  run: <T,>(fn: () => T, okMsg?: string) => T | undefined; logout: () => void
}
export const AppCtx = createContext<Ctx>(null as unknown as Ctx)
export const useApp = () => useContext(AppCtx)

const authSchema = z.object({ username: z.string().min(1, 'Required'), password: z.string().min(1, 'Required') })
export function AuthModal({ reason, onDone }: { reason: string; onDone: (u: User | null) => void }) {
  const f = useForm<z.infer<typeof authSchema>>({ resolver: zodResolver(authSchema) })
  const [err, setErr] = useState('')
  return (
    <Modal title="Owner authorization required" onClose={() => onDone(null)}>
      <form onSubmit={f.handleSubmit((v) => {
        const u = getDB().users.find((x) => x.role === 'owner' && x.active && x.username === v.username && x.password === v.password)
        if (u) onDone(u); else setErr('Invalid owner credentials')
      })} className="space-y-3">
        <p className="text-zinc-400 text-xs">{reason}</p>
        <Field label="Owner username" error={f.formState.errors.username?.message}><input autoFocus className={inputCls} {...f.register('username')} /></Field>
        <Field label="Owner password" error={f.formState.errors.password?.message}><input type="password" className={inputCls} {...f.register('password')} /></Field>
        {err && <div className="text-red-400 text-xs">{err}</div>}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => onDone(null)}>Cancel</Button><Button type="submit">Authorize</Button></div>
      </form>
    </Modal>
  )
}

export function Provider({ user, logout, children }: { user: User; logout: () => void; children: ReactNode }) {
  const [page, setPage] = useState<{ page: string; params: Record<string, string> }>(() => ({ page: location.hash.slice(1) || 'dashboard', params: {} }))
  const [toasts, setToasts] = useState<{ id: number; m: string; kind: 'ok' | 'err' }[]>([])
  const [auth, setAuth] = useState<{ reason: string; resolve: (u: User | null) => void } | null>(null)
  const toast = useCallback((m: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Math.random(); setToasts((t) => [...t, { id, m, kind }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500)
  }, [])
  const go = useCallback((p: string, params: Record<string, string> = {}) => { location.hash = p; setPage({ page: p, params }) }, [])
  const authorize = useCallback((reason: string) => user.role === 'owner' ? Promise.resolve(user) : new Promise<User | null>((resolve) => setAuth({ reason, resolve })), [user])
  const run = useCallback(<T,>(fn: () => T, ok?: string) => {
    try { const r = fn(); if (ok) toast(ok); return r } catch (e) { toast((e as Error).message, 'err'); return undefined }
  }, [toast])
  return (
    <AppCtx.Provider value={{ user, go, params: page.params, authorize, toast, run, logout }}>
      <PageCtx.Provider value={page.page}>{children}</PageCtx.Provider>
      {auth && <AuthModal reason={auth.reason} onDone={(u) => { auth.resolve(u); setAuth(null) }} />}
      <div className="fixed bottom-4 right-4 z-[60] space-y-2">
        {toasts.map((t) => (
          <div key={t.id} className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs shadow-xl max-w-sm ${t.kind === 'ok' ? 'bg-[#0f1a12] border-emerald-500/30 text-emerald-200' : 'bg-[#1f0e0e] border-red-500/30 text-red-200'}`}>
            {t.kind === 'ok' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}{t.m}
          </div>
        ))}
      </div>
    </AppCtx.Provider>
  )
}
export const PageCtx = createContext('dashboard')
