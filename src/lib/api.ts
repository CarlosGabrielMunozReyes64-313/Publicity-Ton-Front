import { useSyncExternalStore } from 'react'
import { clientLog } from './clientLog'
import type {
  AgentService,
  ClearLogsResult,
  ContactPage,
  ContactQuery,
  HealthOut,
  IngestPayload,
  IngestResponse,
  LogPage,
  MetaOut,
  RotateKeyResult,
  ScrapeStartRequest,
  ScrapeStartResponse,
  ScrapeStatus,
  ServiceCreate,
  ServiceExport,
  ServiceImportRequest,
  ServiceImportResult,
  ServiceTestConfig,
  ServiceTestResult,
  ServiceUpdate,
  StatsOut,
  WebhookInfo,
} from '../types/api'

// ------------------------------------------------------------------ configuración de conexión
const ADMIN_KEY_STORAGE = 'publicity-ton.admin-key'
const API_BASE_STORAGE = 'publicity-ton.api-base'
const API_HISTORY_STORAGE = 'publicity-ton.api-history'

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* almacenamiento no disponible */
  }
}

/**
 * Normaliza una URL base del backend pegada por el usuario.
 * - '' = mismo origen (proxy de Vite).
 * - Añade el esquema si falta y elimina rutas /api/... o /docs pegadas por error.
 * Devuelve null si no es una URL http(s) válida.
 */
export function normalizeApiBase(input: string): string | null {
  let value = (input ?? '').trim()
  if (!value) return ''
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    const local = /^(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[^/:]+\.local)/i.test(value)
    value = `${local ? 'http' : 'https'}://${value}`
  }
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) return null
  let path = url.pathname.replace(/\/+$/, '')
  const cut = path.search(/\/(api|docs|openapi\.json)(\/|$)/)
  if (cut !== -1) path = path.slice(0, cut)
  return `${url.protocol}//${url.host}${path}`
}

/** URL base definida al compilar (VITE_API_URL). Vacía = mismo origen. */
export const DEFAULT_API_BASE = normalizeApiBase(import.meta.env.VITE_API_URL ?? '') ?? ''

function initialBase(): string {
  const stored = readStorage(API_BASE_STORAGE)
  if (stored === null) return DEFAULT_API_BASE
  return normalizeApiBase(stored) ?? DEFAULT_API_BASE
}

let apiBase = initialBase()
let adminKey = readStorage(ADMIN_KEY_STORAGE) ?? ''

export type ApiConfigChange = 'base' | 'admin'
const configListeners = new Set<(change: ApiConfigChange) => void>()

/** Notifica a los contextos (datos, terminal) para reconectar sin recargar la página. */
export function subscribeApiConfig(listener: (change: ApiConfigChange) => void): () => void {
  configListeners.add(listener)
  return () => {
    configListeners.delete(listener)
  }
}

export interface ApiConfigSnapshot {
  base: string
  adminKey: string
  custom: boolean
}

let configSnapshot: ApiConfigSnapshot = {
  base: apiBase,
  adminKey,
  custom: readStorage(API_BASE_STORAGE) !== null,
}

function notifyConfig(change: ApiConfigChange) {
  configSnapshot = { base: apiBase, adminKey, custom: readStorage(API_BASE_STORAGE) !== null }
  configListeners.forEach((listener) => listener(change))
}

const getConfigSnapshot = () => configSnapshot

/** Configuración de conexión reactiva (URL base, clave admin) para usar en componentes. */
export function useApiConfig(): ApiConfigSnapshot {
  return useSyncExternalStore(subscribeApiConfig, getConfigSnapshot, getConfigSnapshot)
}

export function getApiBase(): string {
  return apiBase
}

/** true si la URL base proviene de localStorage (no del valor por defecto). */
export function isCustomApiBase(): boolean {
  return readStorage(API_BASE_STORAGE) !== null
}

export function describeApiBase(base: string = apiBase): string {
  return base || `${typeof window !== 'undefined' ? window.location.origin : ''} (mismo origen, proxy de Vite)`
}

export function getApiHistory(): string[] {
  try {
    const parsed = JSON.parse(readStorage(API_HISTORY_STORAGE) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

/** Cambia la URL base en caliente. `null` vuelve al valor por defecto (VITE_API_URL o mismo origen). */
export function setApiBase(value: string | null): string {
  const previous = apiBase
  if (value === null) {
    writeStorage(API_BASE_STORAGE, null)
    apiBase = DEFAULT_API_BASE
  } else {
    const normalized = normalizeApiBase(value)
    if (normalized === null) throw new Error('La URL de la API no es válida (usa http:// o https://)')
    writeStorage(API_BASE_STORAGE, normalized)
    apiBase = normalized
    if (normalized) {
      const history = [normalized, ...getApiHistory().filter((h) => h !== normalized)].slice(0, 6)
      writeStorage(API_HISTORY_STORAGE, JSON.stringify(history))
    }
  }
  if (apiBase !== previous) {
    clientLog('INFO', 'network', `URL de la API cambiada: ${describeApiBase(previous)} → ${describeApiBase(apiBase)}`)
  }
  notifyConfig('base')
  return apiBase
}

export function getAdminKey(): string {
  return adminKey
}

export function setAdminKey(value: string): void {
  const next = value.trim()
  const changed = next !== adminKey
  adminKey = next
  writeStorage(ADMIN_KEY_STORAGE, adminKey || null)
  if (changed) notifyConfig('admin')
}

export function apiUrl(path: string, base: string = apiBase): string {
  return `${base}${path}`
}

export class ApiError extends Error {
  status: number
  details: string[]

  constructor(status: number, message: string, details: string[] = []) {
    super(message)
    this.status = status
    this.details = details
  }
}

function describeDetail(detail: unknown): string[] {
  if (!detail) return []
  if (typeof detail === 'string') return [detail]
  if (Array.isArray(detail)) {
    return detail.map((item) => {
      if (typeof item === 'string') return item
      if (item && typeof item === 'object' && 'msg' in item) {
        const loc = Array.isArray((item as { loc?: unknown[] }).loc)
          ? (item as { loc: unknown[] }).loc.filter((p) => p !== 'body').join('.')
          : ''
        return loc ? `${loc}: ${(item as { msg: string }).msg}` : (item as { msg: string }).msg
      }
      return JSON.stringify(item)
    })
  }
  return [JSON.stringify(detail)]
}

function buildQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    search.set(key, String(value))
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  headers?: Record<string, string>
  raw?: boolean
  /** Conexión puntual distinta de la guardada (vista previa de un archivo importado). */
  connection?: { base: string; adminKey: string }
}

// Consultas periódicas del panel: no se registran en la terminal salvo que fallen por HTTP
const QUIET_GET = [/^\/api\/logs/, /^\/api\/scrape\/status/, /^\/api\/health/, /^\/api\/meta/, /^\/api\/stats/, /^\/api\/contacts(\?|$)/, /^\/api\/services$/]

function isQuiet(method: string, path: string): boolean {
  return method === 'GET' && QUIET_GET.some((re) => re.test(path))
}

// Evita inundar la terminal si una consulta periódica falla una y otra vez (máx. 1 aviso cada 30 s)
const lastQuietFailure = new Map<string, number>()
function shouldLogFailure(method: string, path: string, status: number): boolean {
  if (!isQuiet(method, path)) return true
  const key = `${method} ${path.split('?')[0]} ${status}`
  const now = Date.now()
  if (now - (lastQuietFailure.get(key) ?? 0) < 30_000) return false
  lastQuietFailure.set(key, now)
  return true
}

function shortPath(path: string): string {
  return path.length > 120 ? `${path.slice(0, 120)}…` : path
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers = {}, raw, connection, ...init } = options
  const method = (init.method ?? 'GET').toUpperCase()
  const quiet = isQuiet(method, path)
  const finalHeaders: Record<string, string> = { Accept: 'application/json', ...headers }
  if (body !== undefined) finalHeaders['Content-Type'] = 'application/json'
  const key = connection ? connection.adminKey : adminKey
  if (key && !finalHeaders['X-Admin-Key']) finalHeaders['X-Admin-Key'] = key

  const started = performance.now()
  let response: Response
  try {
    response = await fetch(apiUrl(path, connection ? connection.base : apiBase), {
      ...init,
      headers: finalHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    // La pérdida de conexión de las consultas periódicas la registra AppContext una sola vez
    if (!quiet) clientLog('ERROR', 'network', `${method} ${shortPath(path)} → sin conexión con el backend`)
    throw new ApiError(0, 'No hay conexión con el backend. Revisa que Publicity-Ton-Back esté en ejecución.')
  }
  const elapsed = Math.round(performance.now() - started)

  if (!response.ok) {
    let details: string[] = []
    try {
      const data = await response.json()
      details = describeDetail(data?.detail ?? data)
    } catch {
      details = [response.statusText]
    }
    const message = details[0] ?? `Error HTTP ${response.status}`
    if (shouldLogFailure(method, path, response.status)) {
      clientLog(
        response.status >= 500 ? 'ERROR' : 'WARN',
        'api',
        `${method} ${shortPath(path)} → ${response.status} (${elapsed} ms): ${details.join('; ')}`,
      )
    }
    throw new ApiError(response.status, message, details)
  }

  if (!quiet) clientLog(method === 'GET' ? 'DEBUG' : 'INFO', 'api', `${method} ${shortPath(path)} → ${response.status} (${elapsed} ms)`)

  if (raw) return response as unknown as T
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

function filenameFrom(response: Response, fallback: string): string {
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const match = disposition.match(/filename="?([^";]+)"?/i)
  return match?.[1] ?? fallback
}

export async function downloadExport(format: 'csv' | 'json', query: ContactQuery): Promise<string> {
  const { q, service_origin, batch_id, has } = query
  const response = await request<Response>(
    `/api/contacts/export${buildQuery({ format, q, service_origin, batch_id, has })}`,
    { raw: true, headers: { Accept: format === 'csv' ? 'text/csv' : 'application/json' } },
  )
  const blob = await response.blob()
  const name = filenameFrom(response, `contacts.${format}`)
  clientLog('INFO', 'ui', `Exportación ${format.toUpperCase()} descargada: ${name} (${Math.round(blob.size / 1024)} KB)`)
  const href = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = href
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(href), 2000)
  return name
}

export const api = {
  health: () => request<HealthOut>('/api/health'),
  meta: () => request<MetaOut>('/api/meta'),
  stats: () => request<StatsOut>('/api/stats'),

  contacts: (query: ContactQuery) => request<ContactPage>(`/api/contacts${buildQuery({ ...query })}`),
  deleteContact: (id: number) => request<void>(`/api/contacts/${id}`, { method: 'DELETE' }),

  scrapeStart: (body: ScrapeStartRequest) =>
    request<ScrapeStartResponse>('/api/scrape/start', { method: 'POST', body }),
  scrapeStatus: () => request<ScrapeStatus>('/api/scrape/status'),
  scrapeStop: () => request<ScrapeStatus>('/api/scrape/stop', { method: 'POST' }),
  scrapePending: () => request<{ job_id: string | null; urls: string[] }>('/api/scrape/pending'),

  webhookInfo: () => request<WebhookInfo>('/api/webhook/info'),
  webhookSchema: () => request<Record<string, unknown>>('/api/webhook/schema'),
  rotateWebhookKey: () => request<RotateKeyResult>('/api/webhook/rotate-key', { method: 'POST' }),
  ingest: (payload: IngestPayload, apiKey: string) =>
    request<IngestResponse>('/api/webhook/ingest', {
      method: 'POST',
      body: payload,
      headers: { 'X-API-Key': apiKey },
    }),

  logs: (sinceId = 0, limit = 1000) => request<LogPage>(`/api/logs${buildQuery({ since_id: sinceId, limit })}`),
  clearLogs: () => request<ClearLogsResult>('/api/logs', { method: 'DELETE' }),

  services: {
    list: () => request<AgentService[]>('/api/services'),
    create: (body: ServiceCreate) => request<AgentService>('/api/services', { method: 'POST', body }),
    update: (id: number, body: ServiceUpdate) =>
      request<AgentService>(`/api/services/${id}`, { method: 'PUT', body }),
    toggle: (id: number, isActive?: boolean) =>
      request<AgentService>(`/api/services/${id}/toggle`, {
        method: 'PATCH',
        body: isActive === undefined ? {} : { is_active: isActive },
      }),
    resetLimit: (id: number) => request<AgentService>(`/api/services/${id}/reset-limit`, { method: 'POST' }),
    resetAll: () => request<{ reset: number }>('/api/services/reset-all', { method: 'POST' }),
    test: (id: number) => request<ServiceTestResult>(`/api/services/${id}/test`, { method: 'POST' }),
    testConfig: (body: ServiceTestConfig) =>
      request<ServiceTestResult>('/api/services/test-config', { method: 'POST', body }),
    remove: (id: number) => request<void>(`/api/services/${id}`, { method: 'DELETE' }),
    exportConfig: (includeKeys: boolean) =>
      request<ServiceExport>(`/api/services/export${buildQuery({ include_keys: includeKeys })}`),
    importConfig: (body: ServiceImportRequest, connection?: { base: string; adminKey: string }) =>
      request<ServiceImportResult>('/api/services/import', { method: 'POST', body, connection }),
  },
}

/** URL del stream SSE de logs (EventSource no admite cabeceras: la clave admin va en la query). */
export function logStreamUrl(sinceId: number): string {
  return apiUrl(`/api/logs/stream${buildQuery({ since_id: sinceId, backlog: sinceId ? 2000 : 500, admin_key: adminKey || undefined })}`)
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.details.length > 1 ? error.details.join('; ') : error.message
  if (error instanceof Error) return error.message
  return 'Error desconocido'
}
