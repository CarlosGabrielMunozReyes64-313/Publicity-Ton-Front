import { useSyncExternalStore } from 'react'
import { clientLog } from './clientLog'
import { clearSession, getSession, isKeyMode, sessionTokenFor } from './session'
import type {
  AgentService,
  AppUser,
  BackendLogEntry,
  ChangePasswordRequest,
  ClearLogsResult,
  ContactPage,
  ContactQuery,
  HealthOut,
  IngestPayload,
  IngestResponse,
  LogPage,
  MetaOut,
  RegisterOut,
  RegisterRequest,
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
  TokenOut,
  UserCreateRequest,
  UserListQuery,
  UserPage,
  UserRole,
  UserWithPassword,
  WebhookInfo,
} from '../types/api'
import type {
  MailEnrollment,
  MailEnrollmentQuery,
  MailEvent,
  MailInboxCheck,
  MailInboxPoll,
  MailLanguage,
  MailOutcome,
  MailPage,
  MailPreview,
  MailRoute,
  MailRouteInput,
  MailRouteStats,
  MailSender,
  MailSenderInput,
  MailStatus,
  MailStep,
} from '../types/mail'
import type { ChatContact, ChatMessage, ChatSendInput, ChatSettings, ChatStatus } from '../types/chat'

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
    // El token lo emitió otro backend: hay que iniciar sesión en el nuevo
    const session = getSession()
    if (session && session.base !== apiBase) {
      clearSession('Cambiaste el servidor: inicia sesión con tu cuenta de ese backend.')
    }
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
  /** Código estable del backend (`detail.code`), p. ej. INVALID_CREDENTIALS o PENDING_APPROVAL */
  code: string | null

  constructor(status: number, message: string, details: string[] = [], code: string | null = null) {
    super(message)
    this.status = status
    this.details = details
    this.code = code
  }
}

function describeDetail(detail: unknown): string[] {
  if (!detail) return []
  if (typeof detail === 'string') return [detail]
  if (!Array.isArray(detail) && typeof detail === 'object' && 'message' in detail) {
    return [String((detail as { message: unknown }).message)]
  }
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
  /** Sin credenciales (login, registro, alta del primer admin) */
  anonymous?: boolean
}

/**
 * Credenciales de una petición al backend `base`:
 * sesión de usuario (Bearer) o, en modo clave de administración, X-Admin-Key.
 */
export function authHeaders(base: string = apiBase): Record<string, string> {
  const token = sessionTokenFor(base)
  if (token) return { Authorization: `Bearer ${token}` }
  if (isKeyMode() && adminKey) return { 'X-Admin-Key': adminKey }
  return {}
}

// Respuestas que significan que la sesión guardada ya no vale
const SESSION_ENDED: Record<string, string> = {
  INVALID_TOKEN: 'Tu sesión expiró. Inicia sesión de nuevo.',
  SESSION_REVOKED: 'Tu sesión se cerró (cambio de contraseña o de rol). Inicia sesión de nuevo.',
  NOT_AUTHENTICATED: 'Tu sesión expiró. Inicia sesión de nuevo.',
  ACCOUNT_DISABLED: 'Tu acceso fue suspendido por un administrador.',
  PENDING_APPROVAL: 'Tu cuenta está pendiente de aprobación por un administrador.',
}

// Consultas periódicas del panel: no se registran en la terminal salvo que fallen por HTTP
const QUIET_GET = [/^\/api\/mail\/(status|events|senders|routes|enrollments)/, /^\/api\/logs/, /^\/api\/scrape\/status/, /^\/api\/health/, /^\/api\/meta/, /^\/api\/stats/, /^\/api\/contacts(\?|$)/, /^\/api\/services$/, /^\/api\/auth\/me$/, /^\/api\/users\?status=pending&page_size=1$/]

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
  const { body, headers = {}, raw, connection, anonymous, ...init } = options
  const method = (init.method ?? 'GET').toUpperCase()
  const quiet = isQuiet(method, path)
  const base = connection ? connection.base : apiBase
  const credentials = anonymous
    ? {}
    : connection?.adminKey
      ? { 'X-Admin-Key': connection.adminKey }
      : authHeaders(base)
  const finalHeaders: Record<string, string> = { Accept: 'application/json', ...credentials, ...headers }
  if (body !== undefined) finalHeaders['Content-Type'] = 'application/json'
  const usedSession = Boolean(finalHeaders.Authorization)

  const started = performance.now()
  let response: Response
  try {
    response = await fetch(apiUrl(path, base), {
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
    let code: string | null = null
    try {
      const data = await response.json()
      const detail = data?.detail ?? data
      if (detail && typeof detail === 'object' && !Array.isArray(detail) && typeof detail.code === 'string') {
        code = detail.code
      }
      details = describeDetail(detail)
    } catch {
      details = [response.statusText]
    }
    const message = details[0] ?? `Error HTTP ${response.status}`
    // La sesión guardada dejó de valer (caducó, se revocó o la cuenta fue suspendida)
    if (usedSession && code && code in SESSION_ENDED && (response.status === 401 || response.status === 403)) {
      clientLog('WARN', 'app', `Sesión cerrada: ${SESSION_ENDED[code]}`)
      clearSession(SESSION_ENDED[code])
    }
    if (shouldLogFailure(method, path, response.status)) {
      clientLog(
        response.status >= 500 ? 'ERROR' : 'WARN',
        'api',
        `${method} ${shortPath(path)} → ${response.status} (${elapsed} ms): ${details.join('; ')}`,
      )
    }
    throw new ApiError(response.status, message, details, code)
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
  const { q, service_origin, batch_id, has, country, sector, level } = query
  const response = await request<Response>(
    `/api/contacts/export${buildQuery({ format, q, service_origin, batch_id, has, country, sector, level })}`,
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

/** Descarga el CSV de contactos de las rutas de envío (p. ej. los interesados). */
export async function downloadMailExport(query: MailEnrollmentQuery): Promise<string> {
  const { route_id, status, outcome, q } = query
  const response = await request<Response>(`/api/mail/enrollments/export${buildQuery({ route_id, status, outcome, q })}`, {
    raw: true,
    headers: { Accept: 'text/csv' },
  })
  const blob = await response.blob()
  const name = filenameFrom(response, 'envios.csv')
  clientLog('INFO', 'ui', `Exportación de envíos descargada: ${name}`)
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

  auth: {
    login: (email: string, password: string) =>
      request<TokenOut>('/api/auth/login', { method: 'POST', body: { email, password }, anonymous: true }),
    register: (body: RegisterRequest) =>
      request<RegisterOut>('/api/auth/register', { method: 'POST', body, anonymous: true }),
    me: () => request<AppUser>('/api/auth/me'),
    changePassword: (body: ChangePasswordRequest) =>
      request<TokenOut>('/api/auth/change-password', { method: 'POST', body }),
    /** Crea el PRIMER administrador (solo si no existe ninguno). Exige la ADMIN_API_KEY del backend. */
    bootstrapAdmin: (body: RegisterRequest, adminApiKey: string) =>
      request<TokenOut>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body,
        anonymous: true,
        headers: { 'X-Admin-Key': adminApiKey },
      }),
    /** Comprueba una clave de administración sin guardarla. */
    checkAdminKey: (adminApiKey: string) =>
      request<AgentService[]>('/api/services', { anonymous: true, headers: { 'X-Admin-Key': adminApiKey } }),
  },

  users: {
    list: (query: UserListQuery = {}) => request<UserPage>(`/api/users${buildQuery({ ...query })}`),
    pendingCount: async () =>
      (await request<UserPage>(`/api/users${buildQuery({ status: 'pending', page_size: 1 })}`)).pending,
    create: (body: UserCreateRequest) => request<UserWithPassword>('/api/users', { method: 'POST', body }),
    approve: (id: string, role: UserRole) =>
      request<AppUser>(`/api/users/${id}/approve`, { method: 'POST', body: { role } }),
    reject: (id: string) => request<void>(`/api/users/${id}`, { method: 'DELETE' }),
    deactivate: (id: string) => request<AppUser>(`/api/users/${id}/deactivate`, { method: 'POST' }),
    activate: (id: string) => request<AppUser>(`/api/users/${id}/activate`, { method: 'POST' }),
    update: (id: string, body: { full_name?: string; role?: UserRole }) =>
      request<AppUser>(`/api/users/${id}`, { method: 'PATCH', body }),
    resetPassword: (id: string) =>
      request<UserWithPassword>(`/api/users/${id}/reset-password`, { method: 'POST' }),
  },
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

  mail: {
    status: () => request<MailStatus>('/api/mail/status'),
    setEnabled: (enabled: boolean) => request<{ enabled: boolean }>('/api/mail/status', { method: 'PUT', body: { enabled } }),
    senders: () => request<MailSender[]>('/api/mail/senders'),
    createSender: (body: MailSenderInput) => request<MailSender>('/api/mail/senders', { method: 'POST', body }),
    updateSender: (id: number, body: MailSenderInput) => request<MailSender>(`/api/mail/senders/${id}`, { method: 'PUT', body }),
    removeSender: (id: number) => request<void>(`/api/mail/senders/${id}`, { method: 'DELETE' }),
    testSender: (id: number, to: string) =>
      request<{ ok: boolean; to: string; subject: string }>(`/api/mail/senders/${id}/test`, { method: 'POST', body: { to } }),
    testInbox: (id: number) => request<MailInboxCheck>(`/api/mail/senders/${id}/imap-test`, { method: 'POST' }),
    pollInbox: () => request<MailInboxPoll>('/api/mail/inbox/poll', { method: 'POST' }),
    routes: () => request<MailRoute[]>('/api/mail/routes'),
    createRoute: (body: MailRouteInput) => request<MailRoute>('/api/mail/routes', { method: 'POST', body }),
    updateRoute: (id: number, body: MailRouteInput) => request<MailRoute>(`/api/mail/routes/${id}`, { method: 'PUT', body }),
    removeRoute: (id: number) => request<void>(`/api/mail/routes/${id}`, { method: 'DELETE' }),
    preview: (step: MailStep, physicalAddress: string, routeId?: number, chatLinks?: boolean, language?: MailLanguage) =>
      routeId
        ? request<MailPreview>(`/api/mail/routes/${routeId}/preview`, {
            method: 'POST',
            body: { step, physical_address: physicalAddress, chat_links: chatLinks, language },
          })
        : request<MailPreview>('/api/mail/preview', { method: 'POST', body: { step, physical_address: physicalAddress, chat_links: chatLinks, language } }),
    testRoute: (routeId: number, body: { to: string; step: MailStep; sender_id: number | null; physical_address: string; language?: MailLanguage }) =>
      request<{ ok: boolean; to: string; subject: string }>(`/api/mail/routes/${routeId}/test`, { method: 'POST', body }),
    routeStats: (id: number) => request<MailRouteStats>(`/api/mail/routes/${id}/stats`),
    events: (query: { route_id?: number; kind?: string; q?: string; limit?: number; offset?: number } = {}) =>
      request<MailPage<MailEvent>>(`/api/mail/events${buildQuery({ ...query })}`),
    enrollments: (query: MailEnrollmentQuery = {}) =>
      request<MailPage<MailEnrollment>>(`/api/mail/enrollments${buildQuery({ ...query })}`),
    mark: (id: number, outcome: MailOutcome) =>
      request<{ ok: boolean; status: string; outcome: string }>(`/api/mail/enrollments/${id}/mark`, { method: 'POST', body: { outcome } }),
  },

  chat: {
    status: () => request<ChatStatus>('/api/chat/status'),
    saveSettings: (body: ChatSettings) => request<ChatSettings>('/api/chat/settings', { method: 'PUT', body }),
    contacts: (query: { channel?: string; q?: string; limit?: number; offset?: number } = {}) =>
      request<{ items: ChatContact[]; total: number }>(`/api/chat/contacts${buildQuery({ ...query })}`),
    messages: (id: number) => request<{ contact: ChatContact; messages: ChatMessage[] }>(`/api/chat/contacts/${id}/messages`),
    send: (id: number, body: ChatSendInput) => request<{ ok: boolean; message: ChatMessage }>(`/api/chat/contacts/${id}/send`, { method: 'POST', body }),
    optout: (id: number) => request<{ ok: boolean }>(`/api/chat/contacts/${id}/optout`, { method: 'POST' }),
    telegramConnect: () => request<{ ok: boolean; username: string | null; webhook_url: string; warning?: string }>('/api/chat/telegram/connect', { method: 'POST' }),
  },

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

interface LogStreamHandlers {
  onOpen: () => void
  onLog: (entry: BackendLogEntry) => void
  onClear: () => void
}

/**
 * Stream de logs en tiempo real (Server-Sent Events) leído con fetch para enviar las credenciales
 * en cabeceras: así ni el token de sesión ni la clave admin quedan en la URL (ni en los logs de acceso).
 * Termina cuando el servidor cierra el stream; lanza un error si no se puede abrir o se corta.
 */
export async function streamLogs(sinceId: number, handlers: LogStreamHandlers, signal: AbortSignal): Promise<void> {
  const response = await fetch(apiUrl(`/api/logs/stream${buildQuery({ since_id: sinceId, backlog: sinceId ? 2000 : 500 })}`), {
    headers: { Accept: 'text/event-stream', ...authHeaders() },
    cache: 'no-store',
    signal,
  })
  const type = response.headers.get('content-type') ?? ''
  if (!response.ok || !response.body || !type.includes('text/event-stream')) {
    throw new ApiError(response.status, `El stream de logs respondió ${response.status}`)
  }
  handlers.onOpen()
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const dispatch = (block: string) => {
    let event = 'message'
    const data: string[] = []
    for (const line of block.split(/\r?\n/)) {
      if (!line || line.startsWith(':')) continue
      const colon = line.indexOf(':')
      const field = colon === -1 ? line : line.slice(0, colon)
      const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '')
      if (field === 'event') event = value
      else if (field === 'data') data.push(value)
    }
    if (event === 'clear') handlers.onClear()
    else if (event === 'log' && data.length) {
      try {
        handlers.onLog(JSON.parse(data.join('\n')) as BackendLogEntry)
      } catch {
        /* evento malformado */
      }
    }
  }
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let match = buffer.match(/\r?\n\r?\n/)
    while (match && match.index !== undefined) {
      dispatch(buffer.slice(0, match.index))
      buffer = buffer.slice(match.index + match[0].length)
      match = buffer.match(/\r?\n\r?\n/)
    }
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.details.length > 1 ? error.details.join('; ') : error.message
  if (error instanceof Error) return error.message
  return 'Error desconocido'
}
