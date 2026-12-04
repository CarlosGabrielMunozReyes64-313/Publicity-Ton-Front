import type { LogLevel } from '../types/api'

/** Categorías de eventos del frontend que muestra la terminal. */
export const CLIENT_LOG_CATEGORIES = ['api', 'network', 'scrape', 'ui', 'console', 'app'] as const
export type ClientLogCategory = (typeof CLIENT_LOG_CATEGORIES)[number]

export interface ClientLogEntry {
  id: number
  ts: string
  source: 'frontend'
  level: LogLevel
  category: ClientLogCategory
  message: string
  detail?: string
}

const CAPACITY = 1000

let entries: ClientLogEntry[] = []
let pending: ClientLogEntry[] = []
let nextId = 1
let flushTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

function flush() {
  flushTimer = null
  if (!pending.length) return
  entries = [...entries, ...pending].slice(-CAPACITY)
  pending = []
  listeners.forEach((listener) => listener())
}

/**
 * Registra un evento del frontend. La notificación a React se agrupa y se difiere,
 * así es seguro llamarla durante un render o desde console.error.
 */
export function clientLog(level: LogLevel, category: ClientLogCategory, message: string, detail?: string): void {
  pending.push({
    id: nextId++,
    ts: new Date().toISOString(),
    source: 'frontend',
    level,
    category,
    message: message.length > 2000 ? `${message.slice(0, 2000)}…` : message,
    detail,
  })
  if (!flushTimer) flushTimer = setTimeout(flush, 80)
}

export function clearClientLogs(): void {
  entries = []
  pending = []
  listeners.forEach((listener) => listener())
}

export function subscribeClientLogs(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getClientLogs(): ClientLogEntry[] {
  return entries
}

// ------------------------------------------------------------------ captura segura
function describe(value: unknown): string {
  if (value instanceof Error) return value.stack?.split('\n').slice(0, 2).join(' ') ?? `${value.name}: ${value.message}`
  if (typeof value === 'string') return value
  if (value === undefined) return 'undefined'
  try {
    const text = JSON.stringify(value)
    return text.length > 500 ? `${text.slice(0, 500)}…` : text
  } catch {
    return String(value)
  }
}

function formatArgs(args: unknown[]): string {
  // Sustituye los marcadores %s / %d / %o de React y otras librerías
  if (typeof args[0] === 'string' && /%[sdoOif]/.test(args[0])) {
    let index = 1
    const head = (args[0] as string).replace(/%[sdoOif]/g, () => (index < args.length ? describe(args[index++]) : ''))
    return [head, ...args.slice(index).map(describe)].join(' ').trim()
  }
  return args.map(describe).join(' ').trim()
}

let installed = false

/** Intercepta console.info/warn/error, errores globales y cambios de red sin alterar su comportamiento. */
export function installClientLogCapture(): void {
  if (installed || typeof window === 'undefined') return
  installed = true

  const methods: Array<['info' | 'warn' | 'error', LogLevel]> = [
    ['info', 'INFO'],
    ['warn', 'WARN'],
    ['error', 'ERROR'],
  ]
  let reentrant = false
  for (const [method, level] of methods) {
    const original = console[method].bind(console)
    console[method] = (...args: unknown[]) => {
      original(...args)
      if (reentrant) return
      reentrant = true
      try {
        clientLog(level, 'console', formatArgs(args))
      } catch {
        /* nunca romper la consola */
      } finally {
        reentrant = false
      }
    }
  }

  window.addEventListener('error', (event) => {
    const where = event.filename ? ` (${event.filename.split('/').pop()}:${event.lineno})` : ''
    clientLog('ERROR', 'app', `${event.message || 'Error de JavaScript'}${where}`)
  })
  window.addEventListener('unhandledrejection', (event) => {
    clientLog('ERROR', 'app', `Promesa rechazada sin manejar: ${describe(event.reason)}`)
  })
  window.addEventListener('online', () => clientLog('INFO', 'network', 'El navegador recuperó la conexión a internet'))
  window.addEventListener('offline', () => clientLog('WARN', 'network', 'El navegador perdió la conexión a internet'))
  document.addEventListener('visibilitychange', () =>
    clientLog('DEBUG', 'ui', document.visibilityState === 'visible' ? 'Pestaña visible' : 'Pestaña en segundo plano'),
  )

  clientLog('INFO', 'app', `Panel iniciado (${navigator.language}, ${window.innerWidth}×${window.innerHeight})`)
}
