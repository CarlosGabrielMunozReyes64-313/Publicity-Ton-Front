import { CircleCheck, CircleExclamationPoint, Info, X } from 'lucide-react'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { clientLog } from '../../lib/clientLog'
import { cn } from './cn'

type Tone = 'success' | 'error' | 'info'

interface ToastItem {
  id: number
  tone: Tone
  title: string
  description?: string
}

interface ToastApi {
  push: (tone: Tone, title: string, description?: string) => void
  success: (title: string, description?: string) => void
  error: (title: string, description?: string) => void
  info: (title: string, description?: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)

let nextId = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), [])

  const push = useCallback(
    (tone: Tone, title: string, description?: string) => {
      clientLog(tone === 'error' ? 'ERROR' : 'INFO', 'ui', description ? `${title}: ${description}` : title)
      const id = nextId++
      setItems((list) => [...list.slice(-3), { id, tone, title, description }])
      setTimeout(() => dismiss(id), tone === 'error' ? 7000 : 4200)
    },
    [dismiss],
  )

  const value = useMemo<ToastApi>(
    () => ({
      push,
      success: (t, d) => push('success', t, d),
      error: (t, d) => push('error', t, d),
      info: (t, d) => push('info', t, d),
    }),
    [push],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
        {items.map((toast) => {
          const Icon = toast.tone === 'success' ? CircleCheck : toast.tone === 'error' ? CircleExclamationPoint : Info
          return (
            <div
              key={toast.id}
              role={toast.tone === 'error' ? 'alert' : 'status'}
              className="pointer-events-auto flex items-start gap-3 rounded-xl bg-ink-750 px-3.5 py-3 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.7)] ring-1 ring-ink-600"
            >
              <Icon
                className={cn(
                  'mt-0.5 size-4 shrink-0',
                  toast.tone === 'success' && 'text-ok-400',
                  toast.tone === 'error' && 'text-bad-400',
                  toast.tone === 'info' && 'text-info-400',
                )}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium text-mist-100">{toast.title}</p>
                {toast.description && <p className="mt-0.5 text-[12.5px] break-words text-mist-300">{toast.description}</p>}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="rounded p-0.5 text-mist-400 hover:text-mist-100"
                aria-label="Cerrar aviso"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

// oxlint-disable-next-line react/only-export-components
export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast debe usarse dentro de <ToastProvider>')
  return ctx
}
