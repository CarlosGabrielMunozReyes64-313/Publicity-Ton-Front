import type {
  AgentService,
  ContactPage,
  ContactQuery,
  HealthOut,
  IngestPayload,
  IngestResponse,
  MetaOut,
  RotateKeyResult,
  ScrapeStartRequest,
  ScrapeStartResponse,
  ScrapeStatus,
  ServiceCreate,
  ServiceTestResult,
  ServiceUpdate,
  StatsOut,
  WebhookInfo,
} from '../types/api'

/** URL base del backend. Vacía = mismo origen (proxy de Vite en desarrollo). */
export const API_BASE = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/$/, '')

const ADMIN_KEY_STORAGE = 'publicity-ton.admin-key'

function readStorage(key: string): string {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

let adminKey = readStorage(ADMIN_KEY_STORAGE)

export function getAdminKey(): string {
  return adminKey
}

export function setAdminKey(value: string): void {
  adminKey = value.trim()
  try {
    if (adminKey) localStorage.setItem(ADMIN_KEY_STORAGE, adminKey)
    else localStorage.removeItem(ADMIN_KEY_STORAGE)
  } catch {
    /* almacenamiento no disponible */
  }
}

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`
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
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers = {}, raw, ...init } = options
  const finalHeaders: Record<string, string> = { Accept: 'application/json', ...headers }
  if (body !== undefined) finalHeaders['Content-Type'] = 'application/json'
  if (adminKey && !finalHeaders['X-Admin-Key']) finalHeaders['X-Admin-Key'] = adminKey

  let response: Response
  try {
    response = await fetch(apiUrl(path), {
      ...init,
      headers: finalHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'No hay conexión con el backend. Revisa que Publicity-Ton-Back esté en ejecución.')
  }

  if (!response.ok) {
    let details: string[] = []
    try {
      const data = await response.json()
      details = describeDetail(data?.detail ?? data)
    } catch {
      details = [response.statusText]
    }
    const message = details[0] ?? `Error HTTP ${response.status}`
    throw new ApiError(response.status, message, details)
  }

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
    remove: (id: number) => request<void>(`/api/services/${id}`, { method: 'DELETE' }),
  },
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.details.length > 1 ? error.details.join('; ') : error.message
  if (error instanceof Error) return error.message
  return 'Error desconocido'
}
