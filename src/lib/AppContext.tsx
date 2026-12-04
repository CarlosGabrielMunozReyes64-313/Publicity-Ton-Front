import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usePolling } from '../hooks/usePolling'
import type { AgentService, HealthOut, MetaOut, ScrapeStatus } from '../types/api'
import { api, errorMessage } from './api'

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

export function AppProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<MetaOut | null>(null)
  const [health, setHealth] = useState<HealthOut | null>(null)
  const [backendError, setBackendError] = useState<string | null>(null)
  const [scrape, setScrapeState] = useState<ScrapeStatus | null>(null)
  const wasRunning = useRef(false)
  const [services, setServices] = useState<AgentService[]>([])
  const [servicesError, setServicesError] = useState<string | null>(null)
  const [dataVersion, setDataVersion] = useState(0)

  const refreshBackend = useCallback(async () => {
    try {
      const [h, m] = await Promise.all([api.health(), api.meta()])
      setHealth(h)
      setMeta(m)
      setBackendError(null)
    } catch (error) {
      setHealth(null)
      setBackendError(errorMessage(error))
    }
  }, [])

  const setScrape = useCallback((status: ScrapeStatus) => {
    // Al terminar un trabajo se avisa a las vistas para recargar contactos y métricas
    if (wasRunning.current && !status.is_running) setDataVersion((v) => v + 1)
    wasRunning.current = status.is_running
    setScrapeState(status)
  }, [])

  const refreshScrape = useCallback(async () => {
    try {
      const status = await api.scrapeStatus()
      setScrape(status)
      return status
    } catch {
      return null
    }
  }, [setScrape])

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

  const running = Boolean(scrape?.is_running)

  // Monitor en vivo: cada 2 s mientras el trabajo esté activo; comprobación ligera cuando está inactivo.
  usePolling(refreshScrape, running ? 2000 : 15000, true)
  // Durante un trabajo, los contadores de los servicios cambian: se refrescan con menos frecuencia.
  usePolling(refreshServices, 4000, running)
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
