import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import type { BackendLogEntry } from '../types/api'
import { api, errorMessage, streamLogs, subscribeApiConfig } from './api'
import { clearClientLogs, clientLog, getClientLogs, subscribeClientLogs, type ClientLogEntry } from './clientLog'

export type StreamState = 'connecting' | 'live' | 'polling' | 'offline'
export type ClearTarget = 'all' | 'backend' | 'frontend'

const BACKEND_CAPACITY = 2000
const POLL_MS = 2000
const SSE_RETRY_MS = 20000

interface LogsState {
  backend: BackendLogEntry[]
  client: ClientLogEntry[]
  stream: StreamState
  streamError: string | null
  clear: (target: ClearTarget) => Promise<void>
  reconnect: () => void
  unreadErrors: number
  setTerminalActive: (active: boolean) => void
}

const LogsContext = createContext<LogsState | null>(null)

/** `enabled = false`: la cuenta no tiene acceso a la terminal (rol lector); no se conecta. */
export function LogsProvider({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const client = useSyncExternalStore(subscribeClientLogs, getClientLogs, getClientLogs)
  const [backend, setBackend] = useState<BackendLogEntry[]>([])
  const [stream, setStream] = useState<StreamState>('connecting')
  const [streamError, setStreamError] = useState<string | null>(null)
  const [terminalActive, setTerminalActive] = useState(false)
  const [seen, setSeen] = useState({ backend: 0, client: 0 })
  const [generation, setGeneration] = useState(0)

  const lastId = useRef(0)
  const pending = useRef<BackendLogEntry[]>([])
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const streamRef = useRef<StreamState>('connecting')

  const changeStream = useCallback((next: StreamState, error: string | null = null) => {
    const previous = streamRef.current
    streamRef.current = next
    setStream(next)
    setStreamError(error)
    if (previous === next) return
    if (next === 'live') clientLog('INFO', 'network', 'Terminal conectada al backend en tiempo real (Server-Sent Events)')
    else if (next === 'polling') clientLog('WARN', 'network', 'Stream SSE no disponible: la terminal consulta los logs cada 2 s')
    else if (next === 'offline') clientLog('ERROR', 'network', `Terminal sin conexión con el backend${error ? `: ${error}` : ''}`)
  }, [])

  const enqueue = useCallback((entries: BackendLogEntry[]) => {
    const fresh = entries.filter((e) => e.id > lastId.current)
    if (!fresh.length) return
    lastId.current = fresh[fresh.length - 1].id
    pending.current.push(...fresh)
    if (!flushTimer.current) {
      flushTimer.current = setTimeout(() => {
        flushTimer.current = null
        const batch = pending.current
        pending.current = []
        setBackend((list) => [...list, ...batch].slice(-BACKEND_CAPACITY))
      }, 100)
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let controller: AbortController | null = null
    let polling = false
    let pollTimer: ReturnType<typeof setTimeout> | null = null
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let reopenTimer: ReturnType<typeof setTimeout> | null = null
    let failures = 0

    const stopPolling = () => {
      polling = false
      if (pollTimer) clearTimeout(pollTimer)
      pollTimer = null
    }

    const poll = async () => {
      if (cancelled || !polling) return
      try {
        const page = await api.logs(lastId.current, 1000)
        if (cancelled || !polling) return
        enqueue(page.items)
        changeStream('polling')
      } catch (err) {
        if (cancelled || !polling) return
        changeStream('offline', errorMessage(err))
      }
      pollTimer = setTimeout(() => void poll(), POLL_MS)
    }

    const fallbackToPolling = () => {
      if (cancelled) return
      if (!polling) {
        polling = true
        void poll()
      }
      // Vuelve a intentar el stream SSE más tarde
      if (!retryTimer) {
        retryTimer = setTimeout(() => {
          retryTimer = null
          failures = 0
          connect()
        }, SSE_RETRY_MS)
      }
    }

    const connect = () => {
      if (cancelled) return
      if (typeof ReadableStream === 'undefined' || typeof TextDecoder === 'undefined') {
        fallbackToPolling()
        return
      }
      controller?.abort()
      const current = new AbortController()
      controller = current
      // Stream SSE con las credenciales en cabeceras (no en la URL)
      streamLogs(
        lastId.current,
        {
          onOpen: () => {
            failures = 0
            stopPolling()
            changeStream('live')
          },
          onLog: (entry) => enqueue([entry]),
          onClear: () => {
            pending.current = []
            setBackend([])
          },
        },
        current.signal,
      )
        .then(() => {
          // El servidor cierra el stream cada cierto tiempo: se reabre desde el último id
          if (cancelled || current.signal.aborted) return
          reopenTimer = setTimeout(connect, 500)
        })
        .catch(() => {
          if (cancelled || current.signal.aborted) return
          failures += 1
          if (streamRef.current === 'live') changeStream('connecting')
          // Un corte puntual (p. ej. reinicio del backend) se reintenta; si se repite, se usa polling
          if (failures >= 2) fallbackToPolling()
          else reopenTimer = setTimeout(connect, 3000)
        })
    }

    connect()
    return () => {
      cancelled = true
      controller?.abort()
      stopPolling()
      if (retryTimer) clearTimeout(retryTimer)
      if (reopenTimer) clearTimeout(reopenTimer)
    }
  }, [enqueue, changeStream, generation, enabled])

  const reconnect = useCallback(() => {
    changeStream('connecting')
    setGeneration((g) => g + 1)
  }, [changeStream])

  // Nueva URL de API: los logs anteriores son de otro servidor; se vacía y se reconecta.
  // Nueva clave admin o nueva sesión: solo se reconecta con las nuevas credenciales.
  useEffect(
    () =>
      subscribeApiConfig((change) => {
        if (change === 'base') {
          lastId.current = 0
          pending.current = []
          setBackend([])
        }
        reconnect()
      }),
    [reconnect],
  )

  const clear = useCallback(async (target: ClearTarget) => {
    if (target !== 'backend') clearClientLogs()
    if (target !== 'frontend') {
      pending.current = []
      setBackend([])
      await api.clearLogs()
    }
    if (target !== 'backend') clientLog('INFO', 'ui', 'Terminal del frontend limpiada')
  }, [])

  // Errores sin leer (para el indicador de la navegación)
  const latestBackend = backend.length ? backend[backend.length - 1].id : 0
  const latestClient = client.length ? client[client.length - 1].id : 0
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- marca como leídos los errores al ver la terminal
    if (terminalActive) setSeen({ backend: latestBackend, client: latestClient })
  }, [terminalActive, latestBackend, latestClient])

  const unreadErrors = useMemo(() => {
    let count = 0
    for (let i = backend.length - 1; i >= 0 && backend[i].id > seen.backend; i -= 1) {
      if (backend[i].level === 'ERROR') count += 1
    }
    for (let i = client.length - 1; i >= 0 && client[i].id > seen.client; i -= 1) {
      if (client[i].level === 'ERROR') count += 1
    }
    return count
  }, [backend, client, seen])

  const value = useMemo<LogsState>(
    () => ({ backend, client, stream, streamError, clear, reconnect, unreadErrors, setTerminalActive }),
    [backend, client, stream, streamError, clear, reconnect, unreadErrors],
  )

  return <LogsContext.Provider value={value}>{children}</LogsContext.Provider>
}

// oxlint-disable-next-line react/only-export-components
export function useLogs(): LogsState {
  const ctx = useContext(LogsContext)
  if (!ctx) throw new Error('useLogs debe usarse dentro de <LogsProvider>')
  return ctx
}
