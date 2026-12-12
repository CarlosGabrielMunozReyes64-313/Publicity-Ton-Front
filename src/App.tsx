import {
  Database,
  ImageUp,
  KeyRound,
  Mail,
  PlugZap,
  Radar,
  RefreshCw,
  Server,
  SquareTerminal,
  UsersRound,
  Webhook,
  type LucideIcon,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { AccountMenu } from './components/AccountMenu'
import { AppLogo } from './components/AppLogo'
import { LoginScreen } from './components/LoginScreen'
import { LogoSettings } from './components/LogoSettings'
import { Button, IconButton } from './components/ui/Button'
import { Field, Input } from './components/ui/Field'
import { Modal } from './components/ui/Modal'
import { ProgressBar } from './components/ui/Panel'
import { ToastProvider, useToast } from './components/ui/Toast'
import { cn } from './components/ui/cn'
import { usePolling } from './hooks/usePolling'
import { AppProvider, useApp } from './lib/AppContext'
import { LogsProvider, useLogs } from './lib/LogsContext'
import { api, describeApiBase, getAdminKey, setAdminKey, useApiConfig } from './lib/api'
import { catalog } from './lib/catalog'
import { clientLog } from './lib/clientLog'
import { fmtNumber } from './lib/format'
import ConnectionView from './views/ConnectionView'
import ContactsView from './views/ContactsView'
import EnviosView from './views/EnviosView'
import ScrapeView from './views/ScrapeView'
import { type Access, accessOf, canEdit, updateSessionUser, useAuth } from './lib/session'
import ServicesView from './views/ServicesView'
import TerminalView from './views/TerminalView'
import UsersView from './views/UsersView'
import WebhookView from './views/WebhookView'

type ViewId = 'contactos' | 'envios' | 'scraping' | 'servicios' | 'webhook' | 'terminal' | 'conexion' | 'usuarios'

const NAV: Array<{ id: ViewId; label: string; hint: string; icon: LucideIcon }> = [
  { id: 'contactos', label: 'Base de datos', hint: 'Contactos y métricas', icon: Database },
  { id: 'envios', label: 'Envíos', hint: 'Rutas de correo por sector', icon: Mail },
  { id: 'scraping', label: 'Scraping', hint: 'Rotación de 10 en 10', icon: Radar },
  { id: 'servicios', label: 'Servicios', hint: 'Turnos y cuotas', icon: Server },
  { id: 'webhook', label: 'Webhook', hint: 'Agentes externos', icon: Webhook },
  { id: 'terminal', label: 'Terminal', hint: 'Logs en vivo', icon: SquareTerminal },
  { id: 'conexion', label: 'Conexión', hint: 'URL de la API y claves', icon: PlugZap },
  { id: 'usuarios', label: 'Usuarios', hint: 'Accesos y roles', icon: UsersRound },
]

/** Secciones de cada tipo de acceso. Lector: solo ve los servicios (agentes IA). */
function allowedViews(access: Access): ViewId[] {
  if (access === 'viewer') return ['servicios', 'conexion']
  if (access === 'operator') return ['contactos', 'envios', 'scraping', 'servicios', 'webhook', 'terminal', 'conexion']
  return NAV.map((n) => n.id)
}

function readHash(allowed: ViewId[]): ViewId {
  const value = window.location.hash.replace('#', '') as ViewId
  if (allowed.includes(value)) return value
  return allowed.includes('contactos') ? 'contactos' : 'servicios'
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

function BackendStatus({ onAdminKey, onConnection }: { onAdminKey: () => void; onConnection: () => void }) {
  const { health, backendError, meta, refreshBackend } = useApp()
  const online = Boolean(health) && !backendError
  const { base, adminKey } = useApiConfig()
  // Con sesión de usuario la clave no hace falta: el botón solo aparece en modo clave
  const keyMode = accessOf(useAuth()) === 'key'
  const needsKey = meta?.admin_auth_enabled && !adminKey
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-xl px-2 py-1.5">
        <span className={cn('size-2 shrink-0 rounded-full', online ? 'bg-ok-400' : 'bg-bad-400')} aria-hidden />
        <button
          type="button"
          onClick={onConnection}
          className="min-w-0 flex-1 text-left text-[12.5px] leading-tight"
          title={`API: ${describeApiBase(base)}`}
        >
          <span className="block text-mist-200">{online ? 'Backend conectado' : 'Backend sin conexión'}</span>
          <span className="block truncate text-mist-500">
            {base ? base.replace(/^https?:\/\//, '') : 'mismo origen'}
            {online ? `, v${health?.version}` : ''}
          </span>
        </button>
        <IconButton icon={RefreshCw} label="Reintentar conexión" onClick={() => void refreshBackend()} />
      </div>
      {meta?.admin_auth_enabled && keyMode && (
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
  const { reconnect } = useLogs()
  const toast = useToast()
  const [value, setValue] = useState(getAdminKey())

  const save = async () => {
    setAdminKey(value)
    clientLog('INFO', 'ui', 'Clave de administración actualizada en este navegador')
    await Promise.all([refreshBackend(), refreshScrape(), refreshServices()])
    bumpData()
    reconnect()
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

function TopBar({ view, onNavigate, onLogo }: { view: ViewId; onNavigate: (id: ViewId) => void; onLogo: () => void }) {
  const { scrape, health, backendError } = useApp()
  const { base } = useApiConfig()
  const online = Boolean(health) && !backendError
  const current = NAV.find((n) => n.id === view)
  return (
    <header className="sticky top-0 z-40 flex h-16 items-center gap-3 border-b border-ink-700/70 bg-ink-950/90 px-4 backdrop-blur lg:px-6">
      <button
        type="button"
        onClick={onLogo}
        className="flex min-w-0 items-center gap-3 rounded-xl py-1 pr-2 transition-colors hover:bg-ink-850"
        title="Cambiar el logo de la página"
      >
        <AppLogo className="h-10 max-w-[120px]" />
        <span className="min-w-0 text-left leading-tight">
          <span className="block truncate text-[15.5px] font-semibold tracking-[-0.01em] text-mist-100">Publicity-Ton</span>
          <span className="block truncate text-[12px] text-mist-500">Contactos públicos</span>
        </span>
      </button>
      {current && (
        <>
          <span className="hidden h-6 w-px bg-ink-700 md:block" aria-hidden />
          <span className="hidden truncate text-[13.5px] text-mist-300 md:block">{current.label}</span>
        </>
      )}
      <div className="ml-auto flex items-center gap-2">
        {scrape?.is_running && (
          <button
            type="button"
            onClick={() => onNavigate('scraping')}
            className="flex items-center gap-2 rounded-lg bg-signal-400/12 px-2.5 py-1.5 text-[12.5px] font-medium text-signal-300 hover:bg-signal-400/20"
          >
            <span className="size-1.5 animate-pulse-soft rounded-full bg-signal-400" aria-hidden />
            <span className="hidden sm:inline">Lote #{scrape.batch_number},</span>
            <span className="tabular">{fmtNumber(Math.round(scrape.progress))}%</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onNavigate('conexion')}
          className="hidden items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] text-mist-400 hover:bg-ink-850 hover:text-mist-200 sm:flex"
          title={`${online ? `Backend ${health?.version}` : 'Backend sin conexión'}: ${describeApiBase(base)}`}
        >
          <span className={cn('size-2 rounded-full', online ? 'bg-ok-400' : 'bg-bad-400')} aria-hidden />
          {online ? 'Conectado' : 'Sin conexión'}
        </button>
        <IconButton icon={ImageUp} label="Logo de la página" onClick={onLogo} />
        <span className="mx-1 hidden h-6 w-px bg-ink-700 sm:block" aria-hidden />
        <AccountMenu />
      </div>
    </header>
  )
}

function Shell({ access }: { access: Access }) {
  const allowed = allowedViews(access)
  const nav = NAV.filter((n) => allowed.includes(n.id))
  const [view, setView] = useState<ViewId>(() => readHash(allowed))
  const [adminOpen, setAdminOpen] = useState(false)
  const [logoOpen, setLogoOpen] = useState(false)
  const [pendingUsers, setPendingUsers] = useState(0)
  const { scrape, services, health, backendError } = useApp()
  const { unreadErrors } = useLogs()
  const online = Boolean(health) && !backendError
  const isAdmin = access === 'admin'
  const allowedKey = allowed.join(',')

  useEffect(() => {
    const views = allowedKey.split(',') as ViewId[]
    const onHash = () => setView(readHash(views))
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [allowedKey])

  // Solicitudes de acceso pendientes (indicador en «Usuarios», solo para administradores)
  const refreshPending = useCallback(async () => {
    if (!isAdmin) return
    try {
      setPendingUsers(await api.users.pendingCount())
    } catch {
      /* el indicador es informativo */
    }
  }, [isAdmin])
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- consulta inicial de solicitudes pendientes
    void refreshPending()
  }, [refreshPending])
  usePolling(refreshPending, 30000, isAdmin)

  const go = (id: ViewId) => {
    if (window.location.hash !== `#${id}`) window.history.replaceState(null, '', `#${id}`)
    if (id !== view) {
      clientLog('INFO', 'ui', `Vista abierta: ${NAV.find((n) => n.id === id)?.label ?? id}`)
      window.scrollTo({ top: 0 })
    }
    setView(id)
  }

  const exhausted = services.filter((s) => s.status === 'exhausted').length

  const badgeFor = (id: ViewId): { text: string; tone: string } | null => {
    if (id === 'scraping' && scrape?.is_running) return { text: 'en curso', tone: 'bg-signal-400/15 text-signal-300' }
    if (id === 'servicios' && exhausted)
      return { text: `${exhausted} agotado${exhausted === 1 ? '' : 's'}`, tone: 'bg-bad-400/12 text-bad-400' }
    if (id === 'conexion' && !online) return { text: 'revisar', tone: 'bg-bad-400/12 text-bad-400' }
    if (id === 'terminal' && unreadErrors && view !== 'terminal')
      return { text: `${unreadErrors} error${unreadErrors === 1 ? '' : 'es'}`, tone: 'bg-bad-400/12 text-bad-400' }
    if (id === 'usuarios' && pendingUsers)
      return { text: `${pendingUsers} pendiente${pendingUsers === 1 ? '' : 's'}`, tone: 'bg-signal-400/15 text-signal-300' }
    return null
  }

  return (
    <div className="min-h-dvh">
      <TopBar view={view} onNavigate={go} onLogo={() => setLogoOpen(true)} />

      <div className="lg:grid lg:grid-cols-[240px_1fr]">
        {/* Navegación lateral (escritorio) */}
        <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] flex-col border-r border-ink-700/70 bg-ink-950/60 px-3 py-4 lg:flex">
          <nav className="flex flex-col gap-1" aria-label="Secciones">
            {nav.map((item) => {
              const Icon = item.icon
              const active = view === item.id
              const badge = badgeFor(item.id)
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
                    className={cn(
                      'size-[18px] shrink-0',
                      active ? 'text-signal-400' : 'text-mist-400 group-hover:text-mist-200',
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-[13.5px] font-medium', active ? 'text-mist-100' : 'text-mist-300')}>
                      {item.label}
                    </span>
                    <span className="block truncate text-[12px] text-mist-500">{item.hint}</span>
                  </span>
                  {badge && (
                    <span className={cn('rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap', badge.tone)}>
                      {badge.text}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
          <div className="mt-auto space-y-3">
            <JobBadge onOpen={() => go('scraping')} />
            <BackendStatus onAdminKey={() => setAdminOpen(true)} onConnection={() => go('conexion')} />
          </div>
        </aside>

        {/* Pestañas (móvil / tablet) */}
        <nav
          className="sticky top-16 z-30 flex gap-1 overflow-x-auto border-b border-ink-700/70 bg-ink-900/95 px-3 py-2 backdrop-blur lg:hidden"
          aria-label="Secciones"
        >
          {nav.map((item) => {
            const Icon = item.icon
            const active = view === item.id
            const badge = badgeFor(item.id)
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
                {badge && (item.id === 'terminal' || item.id === 'conexion') && <span className="size-1.5 rounded-full bg-bad-400" aria-hidden />}
                {badge && item.id === 'usuarios' && <span className="size-1.5 rounded-full bg-signal-400" aria-hidden />}
              </button>
            )
          })}
        </nav>

        <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
          <div className="mx-auto max-w-[1360px]">
            {allowed.includes('contactos') && (
              <div hidden={view !== 'contactos'}>
                <ContactsView active={view === 'contactos'} />
              </div>
            )}
            {allowed.includes('envios') && (
              <div hidden={view !== 'envios'}>
                <EnviosView active={view === 'envios'} />
              </div>
            )}
            {allowed.includes('scraping') && (
              <div hidden={view !== 'scraping'}>
                <ScrapeView active={view === 'scraping'} onOpenServices={() => go('servicios')} />
              </div>
            )}
            <div hidden={view !== 'servicios'}>
              <ServicesView active={view === 'servicios'} />
            </div>
            {allowed.includes('webhook') && (
              <div hidden={view !== 'webhook'}>
                <WebhookView active={view === 'webhook'} />
              </div>
            )}
            {allowed.includes('terminal') && (
              <div hidden={view !== 'terminal'}>
                <TerminalView active={view === 'terminal'} />
              </div>
            )}
            <div hidden={view !== 'conexion'}>{view === 'conexion' && <ConnectionView />}</div>
            {allowed.includes('usuarios') && (
              <div hidden={view !== 'usuarios'}>
                <UsersView active={view === 'usuarios'} onPendingChange={setPendingUsers} />
              </div>
            )}
            <div className="mt-10 lg:hidden">
              <BackendStatus onAdminKey={() => setAdminOpen(true)} onConnection={() => go('conexion')} />
            </div>
          </div>
        </main>
      </div>
      {adminOpen && <AdminKeyModal open={adminOpen} onClose={() => setAdminOpen(false)} />}
      {logoOpen && <LogoSettings open={logoOpen} onClose={() => setLogoOpen(false)} />}
    </div>
  )
}

/** Sin sesión: pantalla de inicio. Con sesión: el panel según el rol del usuario. */
function AuthGate() {
  const auth = useAuth()
  const access = accessOf(auth)
  const sessionKey = auth.session ? `${auth.session.user.id}:${auth.session.user.role}` : auth.keyMode ? 'key' : ''

  // Al abrir el panel con una sesión guardada se comprueba que siga vigente y se refrescan los datos del usuario
  const userId = auth.session?.user.id
  useEffect(() => {
    if (!userId) return
    api.auth
      .me()
      .then(updateSessionUser)
      .catch(() => {
        /* si caducó, la petición ya cerró la sesión */
      })
  }, [userId])

  if (!access) return <LoginScreen />
  const editor = canEdit(access)
  // La clave fuerza un panel nuevo al cambiar de usuario o de rol: no se mezclan datos entre cuentas
  return (
    <AppProvider key={sessionKey} canUsePanel={editor}>
      <LogsProvider enabled={editor}>
        <Shell access={access} />
      </LogsProvider>
    </AppProvider>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <AuthGate />
    </ToastProvider>
  )
}
