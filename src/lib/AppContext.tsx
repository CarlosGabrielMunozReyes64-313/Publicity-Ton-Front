import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usePolling } from '../hooks/usePolling'
import type { AgentService, HealthOut, MetaOut, ScrapeStatus } from '../types/api'
import { api, errorMessage, subscribeApiConfig } from './api'
import { clientLog } from './clientLog'

/** Registra en la terminal los cambios de estado del scraping observados por el panel. */
function logScrapeTransition(prev: ScrapeStatus | null, next: ScrapeStatus): void {
  if (!next.job_id) return
  const sameJob = prev?.job_id === next.job_id
  if (!sameJob && next.is_running) {
    clientLog(
      'INFO',
      'scrape',
      `Trabajo ${next.job_id} en ejecución: ${next.total} URLs en lotes de ${next.settings?.batch_size ?? 10}`,
    )
  }
  if (!sameJob && !next.is_running) return // estado de un trabajo anterior al abrir el panel
  if (sameJob && prev && next.batch_number > prev.batch_number && next.current_service) {
    clientLog(
      'DEBUG',
      'scrape',
      `Lote #${next.batch_number} → ${next.current_service.name} [${next.current_service.service_type}] (${Math.round(next.progress)}%)`,
    )
  }
  if (sameJob && prev && next.rotations_count > prev.rotations_count) {
    const rotation = next.rotations.find((r) => r.kind === 'auto')
    clientLog(
      'WARN',
      'scrape',
      `Rotación automática: ${rotation?.from_service?.name ?? '?'} → ${rotation?.to_service?.name ?? 'sin servicio'}${
        rotation ? ` (${rotation.reason.slice(0, 160)})` : ''
      }`,
    )
  }
  if (prev?.status !== next.status && sameJob) {
    if (next.status === 'stopping') clientLog('WARN', 'scrape', 'Detención solicitada: se termina el lote en curso')
    else if (next.status === 'completed') clientLog('INFO', 'scrape', next.message ?? 'Scraping completado')
    else if (next.status === 'stopped') clientLog('WARN', 'scrape', next.message ?? 'Scraping detenido')
    else if (next.status === 'exhausted') clientLog('ERROR', 'scrape', next.message ?? 'Sin servicios disponibles')
    else if (next.status === 'failed') clientLog('ERROR', 'scrape', next.message ?? 'El scraping falló')
  }
}

interface AppState {
  meta: MetaOut | null
  health: HealthOut | null
  backendError: string | null
  scrape: ScrapeStatus | null
  services: AgentService[]
  servicesError: string | null
  refreshScrape: () => Promise<ScrapeStatus | null>
  setScrape: (status: ScrapeStatus) => void
  refreshServices: () => Promise<void>
  refreshBackend: () => Promise<void>
  dataVersion: number
  bumpData: () => void
}

const AppContext = createContext<AppState | null>(null)

/** `canUsePanel = false` (rol lector): no consulta el estado del scraping, que está reservado a admin y operador. */
export function AppProvider({ children, canUsePanel = true }: { children: ReactNode; canUsePanel?: boolean }) {
  const [meta, setMeta] = useState<MetaOut | null>(null)
  const [health, setHealth] = useState<HealthOut | null>(null)
  const [backendError, setBackendError] = useState<string | null>(null)
  const [scrape, setScrapeState] = useState<ScrapeStatus | null>(null)
  const wasRunning = useRef(false)
  const lastStatus = useRef<ScrapeStatus | null>(null)
  const backendOnline = useRef<boolean | null>(null)
  const [services, setServices] = useState<AgentService[]>([])
  const [servicesError, setServicesError] = useState<string | null>(null)
  const [dataVersion, setDataVersion] = useState(0)

  const refreshBackend = useCallback(async () => {
    try {
      const [h, m] = await Promise.all([api.health(), api.meta()])
      setHealth(h)
      setMeta(m)
      setBackendError(null)
      if (backendOnline.current !== true) {
        clientLog(
          h.status === 'ok' ? 'INFO' : 'WARN',
          'network',
          `Backend conectado: Publicity-Ton ${h.version}, base de datos ${h.database}`,
        )
      }
      backendOnline.current = true
    } catch (error) {
      setHealth(null)
      setBackendError(errorMessage(error))
      if (backendOnline.current !== false) clientLog('ERROR', 'network', `Backend sin conexión: ${errorMessage(error)}`)
      backendOnline.current = false
    }
  }, [])

  const setScrape = useCallback((status: ScrapeStatus) => {
    // Al terminar un trabajo se avisa a las vistas para recargar contactos y métricas
    if (wasRunning.current && !status.is_running) setDataVersion((v) => v + 1)
    wasRunning.current = status.is_running
    logScrapeTransition(lastStatus.current, status)
    lastStatus.current = status
    setScrapeState(status)
  }, [])

  const refreshScrape = useCallback(async () => {
    if (!canUsePanel) return null
    try {
      const status = await api.scrapeStatus()
      setScrape(status)
      return status
    } catch {
      return null
    }
  }, [setScrape, canUsePanel])

  const refreshServices = useCallback(async () => {
    try {
      setServices(await api.services.list())
      setServicesError(null)
    } catch (error) {
      setServicesError(errorMessage(error))
    }
  }, [])

  const bumpData = useCallback(() => setDataVersion((v) => v + 1), [])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- carga inicial desde el backend
    void refreshBackend()
    void refreshScrape()
    void refreshServices()
  }, [refreshBackend, refreshScrape, refreshServices])

  // Al cambiar la URL de la API o la clave admin se recarga todo contra el nuevo backend, sin recargar la página
  useEffect(
    () =>
      subscribeApiConfig((change) => {
        if (change === 'base') {
          backendOnline.current = null
          lastStatus.current = null
          wasRunning.current = false
          setScrapeState(null)
          setServices([])
        }
        void refreshBackend()
        void refreshScrape()
        void refreshServices()
        setDataVersion((v) => v + 1)
      }),
    [refreshBackend, refreshScrape, refreshServices],
  )

  const running = Boolean(scrape?.is_running)

  // Monitor en vivo: cada 2 s mientras el trabajo esté activo; comprobación ligera cuando está inactivo.
  usePolling(refreshScrape, running ? 2000 : 15000, true)
  // Durante un trabajo, los contadores de los servicios cambian: se refrescan con menos frecuencia.
  usePolling(refreshServices, 4000, running)
  // Lectores: no ven el scraping, así que los servicios se refrescan cada 20 s
  usePolling(refreshServices, 20000, !canUsePanel)
  usePolling(refreshBackend, 20000, true)

  const value = useMemo<AppState>(
    () => ({
      meta,
      health,
      backendError,
      scrape,
      services,
      servicesError,
      refreshScrape,
      setScrape,
      refreshServices,
      refreshBackend,
      dataVersion,
      bumpData,
    }),
    [meta, health, backendError, scrape, services, servicesError, refreshScrape, setScrape, refreshServices, refreshBackend, dataVersion, bumpData],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

// oxlint-disable-next-line react/only-export-components
export function useApp(): AppState {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp debe usarse dentro de <AppProvider>')
  return ctx
}
