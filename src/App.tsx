import { Database, KeyRound, Radar, RefreshCw, Server, Webhook, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, IconButton } from './components/ui/Button'
import { Field, Input } from './components/ui/Field'
import { Modal } from './components/ui/Modal'
import { ProgressBar } from './components/ui/Panel'
import { ToastProvider, useToast } from './components/ui/Toast'
import { cn } from './components/ui/cn'
import { AppProvider, useApp } from './lib/AppContext'
import { getAdminKey, setAdminKey } from './lib/api'
import { catalog } from './lib/catalog'
import { fmtNumber } from './lib/format'
import ContactsView from './views/ContactsView'
import ScrapeView from './views/ScrapeView'
import ServicesView from './views/ServicesView'
import WebhookView from './views/WebhookView'

type ViewId = 'contactos' | 'scraping' | 'servicios' | 'webhook'

const NAV: Array<{ id: ViewId; label: string; hint: string; icon: LucideIcon }> = [
  { id: 'contactos', label: 'Base de datos', hint: 'Contactos y métricas', icon: Database },
  { id: 'scraping', label: 'Scraping', hint: 'Rotación de 10 en 10', icon: Radar },
  { id: 'servicios', label: 'Servicios', hint: 'Turnos y cuotas', icon: Server },
  { id: 'webhook', label: 'Webhook', hint: 'Agentes externos', icon: Webhook },
]

function readHash(): ViewId {
  const value = window.location.hash.replace('#', '') as ViewId
  return NAV.some((n) => n.id === value) ? value : 'contactos'
}

function BrandMark() {
  return (
    <svg viewBox="0 0 64 64" className="size-8 shrink-0" aria-hidden>
      <rect width="64" height="64" rx="14" fill="#162136" />
      <g fill="none" strokeWidth="5" strokeLinecap="round">
        <path d="M32 12a20 20 0 0 1 18.5 12.4" stroke="#f5b841" />
        <path d="M51.6 36A20 20 0 0 1 36 51.6" stroke="#8f8bff" />
        <path d="M24.4 50.5A20 20 0 0 1 12.4 28" stroke="#ea4b71" />
      </g>
      <circle cx="32" cy="32" r="7" fill="#e7ecf5" />
    </svg>
  )
}

function JobBadge({ onOpen }: { onOpen: () => void }) {
  const { scrape } = useApp()
  if (!scrape?.is_running) return null
  const service = scrape.current_service
  const entry = catalog(service?.service_type)
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full rounded-xl bg-ink-800 p-3 text-left ring-1 ring-ink-700 transition-colors hover:bg-ink-750"
    >
      <div className="flex items-center justify-between gap-2 text-[12.5px]">
        <span className="flex items-center gap-1.5 font-medium text-mist-100">
          <span className="size-2 animate-pulse-soft rounded-full bg-signal-400" aria-hidden />
          Lote #{scrape.batch_number}
        </span>
        <span className="tabular text-mist-400">{Math.round(scrape.progress)}%</span>
      </div>
      <p className="mt-1 truncate text-[12.5px]" style={{ color: entry.color }}>
        {service?.name ?? 'Preparando…'}
      </p>
      <ProgressBar value={scrape.progress} className="mt-2 h-1.5" />
    </button>
  )
}

function BackendStatus({ onAdminKey }: { onAdminKey: () => void }) {
  const { health, backendError, meta, refreshBackend } = useApp()
  const online = Boolean(health) && !backendError
  const needsKey = meta?.admin_auth_enabled && !getAdminKey()
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-xl px-2 py-1.5">
        <span
          className={cn('size-2 shrink-0 rounded-full', online ? 'bg-ok-400' : 'bg-bad-400')}
          aria-hidden
        />
        <div className="min-w-0 flex-1 text-[12.5px] leading-tight">
          <p className="text-mist-200">{online ? 'Backend conectado' : 'Backend sin conexión'}</p>
          <p className="truncate text-mist-500">{online ? `Versión ${health?.version}` : 'Revisa el servidor FastAPI'}</p>
        </div>
        <IconButton icon={RefreshCw} label="Reintentar conexión" onClick={() => void refreshBackend()} />
      </div>
      {meta?.admin_auth_enabled && (
        <button
          type="button"
          onClick={onAdminKey}
          className={cn(
            'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] transition-colors hover:bg-ink-800',
            needsKey ? 'text-signal-400' : 'text-mist-400',
          )}
        >
          <KeyRound className="size-3.5" aria-hidden />
          {needsKey ? 'Introduce la clave de administración' : 'Clave de administración'}
        </button>
      )}
    </div>
  )
}

function AdminKeyModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { refreshBackend, refreshScrape, refreshServices, bumpData } = useApp()
  const toast = useToast()
  const [value, setValue] = useState(getAdminKey())

  const save = async () => {
    setAdminKey(value)
    await Promise.all([refreshBackend(), refreshScrape(), refreshServices()])
    bumpData()
    toast.success('Clave de administración guardada', 'Se usará en todas las peticiones de este navegador.')
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Clave de administración"
      description="El backend tiene ADMIN_API_KEY activa. La clave se guarda solo en este navegador."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void save()}>
            Guardar clave
          </Button>
        </>
      }
    >
      <Field label="X-Admin-Key" htmlFor="admin-key">
        <Input
          id="admin-key"
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void save()}
          placeholder="Pega aquí la clave definida en el backend"
        />
      </Field>
    </Modal>
  )
}

function Shell() {
  const [view, setView] = useState<ViewId>(readHash)
  const [adminOpen, setAdminOpen] = useState(false)
  const { scrape, services } = useApp()

  useEffect(() => {
    const onHash = () => setView(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const go = (id: ViewId) => {
    if (window.location.hash !== `#${id}`) window.history.replaceState(null, '', `#${id}`)
    setView(id)
  }

  const exhausted = services.filter((s) => s.status === 'exhausted').length

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      {/* Navegación lateral (escritorio) */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-ink-700/70 bg-ink-950/60 px-3 py-4 lg:flex">
        <div className="flex items-center gap-2.5 px-2 pb-6">
          <BrandMark />
          <div className="leading-tight">
            <p className="text-[15px] font-semibold tracking-[-0.01em]">Publicity-Ton</p>
            <p className="text-[12px] text-mist-500">Contactos públicos</p>
          </div>
        </div>
        <nav className="flex flex-col gap-1" aria-label="Secciones">
          {NAV.map((item) => {
            const Icon = item.icon
            const active = view === item.id
            const badge =
              item.id === 'scraping' && scrape?.is_running
                ? 'en curso'
                : item.id === 'servicios' && exhausted
                  ? `${exhausted} agotado${exhausted === 1 ? '' : 's'}`
                  : null
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group flex items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors',
                  active ? 'bg-ink-800 ring-1 ring-ink-700' : 'hover:bg-ink-850',
                )}
              >
                <Icon
                  className={cn('size-[18px] shrink-0', active ? 'text-signal-400' : 'text-mist-400 group-hover:text-mist-200')}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-[13.5px] font-medium', active ? 'text-mist-100' : 'text-mist-300')}>
                    {item.label}
                  </span>
                  <span className="block truncate text-[12px] text-mist-500">{item.hint}</span>
                </span>
                {badge && (
                  <span
                    className={cn(
                      'rounded-md px-1.5 py-0.5 text-[11px] font-medium',
                      item.id === 'scraping' ? 'bg-signal-400/15 text-signal-300' : 'bg-bad-400/12 text-bad-400',
                    )}
                  >
                    {badge}
                  </span>
                )}
              </button>
            )
          })}
        </nav>
        <div className="mt-auto space-y-3">
          <JobBadge onOpen={() => go('scraping')} />
          <BackendStatus onAdminKey={() => setAdminOpen(true)} />
        </div>
      </aside>

      {/* Cabecera y pestañas (móvil / tablet) */}
      <header className="sticky top-0 z-30 border-b border-ink-700/70 bg-ink-900/95 backdrop-blur lg:hidden">
        <div className="flex items-center justify-between gap-3 px-4 pt-3">
          <div className="flex items-center gap-2">
            <BrandMark />
            <span className="text-[15px] font-semibold">Publicity-Ton</span>
          </div>
          {scrape?.is_running && (
            <button
              type="button"
              onClick={() => go('scraping')}
              className="flex items-center gap-1.5 rounded-lg bg-signal-400/12 px-2 py-1 text-[12px] font-medium text-signal-300"
            >
              <span className="size-1.5 animate-pulse-soft rounded-full bg-signal-400" aria-hidden />
              {fmtNumber(Math.round(scrape.progress))}%
            </button>
          )}
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 py-2" aria-label="Secciones">
          {NAV.map((item) => {
            const Icon = item.icon
            const active = view === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-[13px] font-medium',
                  active ? 'bg-ink-800 text-mist-100 ring-1 ring-ink-700' : 'text-mist-400',
                )}
              >
                <Icon className={cn('size-4', active && 'text-signal-400')} aria-hidden />
                {item.label}
              </button>
            )
          })}
        </nav>
      </header>

      <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
        <div className="mx-auto max-w-[1360px]">
          <div hidden={view !== 'contactos'}>
            <ContactsView active={view === 'contactos'} />
          </div>
          <div hidden={view !== 'scraping'}>
            <ScrapeView active={view === 'scraping'} onOpenServices={() => go('servicios')} />
          </div>
          <div hidden={view !== 'servicios'}>
            <ServicesView active={view === 'servicios'} />
          </div>
          <div hidden={view !== 'webhook'}>
            <WebhookView active={view === 'webhook'} />
          </div>
          <div className="mt-10 lg:hidden">
            <BackendStatus onAdminKey={() => setAdminOpen(true)} />
          </div>
        </div>
      </main>
      {adminOpen && <AdminKeyModal open={adminOpen} onClose={() => setAdminOpen(false)} />}
    </div>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <AppProvider>
        <Shell />
      </AppProvider>
    </ToastProvider>
  )
}
