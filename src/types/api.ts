// Tipos que reflejan exactamente los esquemas Pydantic de Publicity-Ton-Back.

export const SERVICE_ORIGINS = [
  'n8n',
  'dify',
  'make',
  'zapier',
  'coze',
  'botpress',
  'gemini',
  'custom_agent',
  'internal_scraper',
] as const
export type ServiceOrigin = (typeof SERVICE_ORIGINS)[number]

export const WEBHOOK_ORIGINS = SERVICE_ORIGINS.filter((o) => o !== 'internal_scraper') as Exclude<
  ServiceOrigin,
  'internal_scraper'
>[]
export type WebhookOrigin = Exclude<ServiceOrigin, 'internal_scraper'>

export const SERVICE_TYPES = [
  'n8n',
  'dify',
  'make',
  'zapier',
  'coze',
  'botpress',
  'gemini',
  'openai_compatible',
] as const
export type ServiceType = (typeof SERVICE_TYPES)[number]

export const EXTRACTORS = [...SERVICE_TYPES, 'regex'] as const
export type Extractor = (typeof EXTRACTORS)[number]

// ---------------------------------------------------------------- meta / health
export interface HealthOut {
  status: 'ok' | 'degraded'
  database: 'ok' | 'error'
  version: string
  time: string
}

export interface MetaOut {
  app: string
  version: string
  /** Campos añadidos en la versión con conexión configurable (opcionales por compatibilidad) */
  server_time?: string
  public_base_url?: string | null
  cors?: { allow_all: boolean; origins: string[]; origin_regex: string | null }
  admin_auth_enabled: boolean
  /** Usuarios registrados (correo y contraseña) */
  user_auth?: { self_registration: boolean; token_ttl_minutes: number }
  origins: ServiceOrigin[]
  webhook_origins: WebhookOrigin[]
  service_types: ServiceType[]
  extractors: Extractor[]
  scrape_running: boolean
  /** Catálogo de la clasificación de contactos (backend con país y sector) */
  classification?: ClassificationCatalog
  defaults: {
    batch_size: number
    max_batch_size: number
    max_urls_per_job: number
    respect_robots_txt: boolean
    gemini_model: string
    gemini_base_url: string
    dify_url: string
    coze_url: string
    max_service_failures: number
    auto_reset_daily_limits: boolean
  }
}

// ---------------------------------------------------------------- clasificación
/** Valor de los filtros y de las estadísticas para «Sin clasificar» */
export const UNCLASSIFIED = 'unknown'

/** De dónde salió la clasificación: perfil del agente local, deducida o sin datos */
export type ClassSource = 'profile' | 'inferred' | 'none'

export interface ClassificationCatalog {
  /** Código ISO-2 (o HISP) → nombre */
  countries: Record<string, string>
  /** Sector (ferreterias, restaurantes…) → nombre */
  sectors: Record<string, string>
  unknown: string
}

// ---------------------------------------------------------------- contactos
export interface Contact {
  id: number
  email: string | null
  phone: string | null
  source_url: string | null
  service_origin: ServiceOrigin
  batch_id: string | null
  extracted_by: Extractor | null
  created_at: string
  /** País ISO-2 (o HISP); null = sin clasificar */
  country?: string | null
  /** Sector del negocio; null = sin clasificar */
  sector?: string | null
  /** Nivel del perfil Parze (A, B, C) */
  prospect_level?: string | null
  /** null = aún no clasificado (contacto antiguo en cola) */
  class_source?: ClassSource | null
}

export interface ContactPage {
  items: Contact[]
  total: number
  page: number
  page_size: number
  pages: number
}

export type HasFilter = 'email' | 'phone' | 'both'
export type ContactSort = 'created_at' | 'email' | 'phone' | 'service_origin' | 'id'

export interface ContactQuery {
  page?: number
  page_size?: number
  q?: string
  service_origin?: ServiceOrigin | ''
  batch_id?: string
  has?: HasFilter | ''
  /** Código del país o 'unknown' */
  country?: string
  /** Sector o 'unknown' */
  sector?: string
  /** Nivel Parze (A, B, C) */
  level?: string
  sort?: ContactSort
  order?: 'asc' | 'desc'
}

export interface StatsOut {
  total_contacts: number
  unique_emails: number
  unique_phones: number
  contacts_with_email: number
  contacts_with_phone: number
  contacts_with_both: number
  last_24h_contacts: number
  last_contact_at: string | null
  active_services: number
  available_services: number
  total_services: number
  exhausted_services: number
  by_origin: Record<ServiceOrigin, number>
  by_extractor: Record<Extractor, number>
  /** Clasificación ('unknown' = sin clasificar). Opcionales por compatibilidad con backends anteriores. */
  by_country?: Record<string, number>
  by_sector?: Record<string, number>
  classified_contacts?: number
  /** Contactos antiguos que el servidor todavía está clasificando */
  classification_pending?: number
}

// ---------------------------------------------------------------- servicios
export type ServiceStatus = 'active' | 'inactive' | 'exhausted'

export interface AgentService {
  id: number
  name: string
  service_type: ServiceType
  endpoint_url: string | null
  effective_endpoint: string | null
  model_name: string | null
  batch_size: number
  is_active: boolean
  daily_limit_reached: boolean
  requests_count: number
  total_requests: number
  priority: number
  consecutive_failures: number
  last_error: string | null
  last_used_at: string | null
  limit_reached_at: string | null
  created_at: string
  updated_at: string
  has_api_key: boolean
  api_key_masked: string | null
  status: ServiceStatus
}

export interface ServiceCreate {
  name: string
  service_type: ServiceType
  endpoint_url?: string | null
  api_key?: string | null
  model_name?: string | null
  batch_size?: number
  is_active?: boolean
  priority?: number
}

export type ServiceUpdate = Partial<ServiceCreate>

// ------------------------------------------------------------------ exportar / importar agentes
export const SERVICES_EXPORT_FORMAT = 'publicity-ton/agent-services'
export const SERVICES_EXPORT_VERSION = 1

/** Un agente tal como va en el archivo exportado (sin contadores ni estado de cuota). */
export interface ServiceExportItem extends ServiceCreate {
  batch_size: number
  is_active: boolean
  priority: number
}

/** Respuesta de GET /api/services/export. */
export interface ServiceExport {
  format: typeof SERVICES_EXPORT_FORMAT
  version: number
  exported_at: string
  includes_api_keys: boolean
  services: ServiceExportItem[]
}

/** Conexión del panel guardada en el archivo para abrirlo ya conectado en otro navegador. */
export interface PanelConnection {
  api_base?: string | null
  admin_key?: string | null
}

/** Archivo que descarga el panel: la exportación del backend + (opcional) la conexión. */
export interface ServicesConfigFile extends ServiceExport {
  connection?: PanelConnection | null
}

export type ServiceImportMode = 'merge' | 'replace'

export interface ServiceImportRequest {
  format?: string
  version?: number
  services: ServiceExportItem[]
  mode?: ServiceImportMode
  dry_run?: boolean
}

export interface ServiceImportItem {
  name: string
  service_type: ServiceType
  action: 'created' | 'updated' | 'unchanged' | 'deleted'
  id: number | null
  changes: string[]
}

export interface ServiceImportResult {
  mode: ServiceImportMode
  dry_run: boolean
  created: number
  updated: number
  unchanged: number
  deleted: number
  items: ServiceImportItem[]
}

/** Cuerpo de POST /api/services/test-config (probar sin guardar). */
export interface ServiceTestConfig extends Omit<ServiceCreate, 'name'> {
  name?: string
  /** Reutiliza la api_key guardada de este servicio si no se envía otra */
  service_id?: number | null
}

export interface ServiceTestResult {
  ok: boolean
  service_id: number | null
  service_type: ServiceType
  status: 'ok' | 'delegated' | 'exhausted' | 'error'
  message: string
  latency_ms: number
  contacts: Array<Record<string, unknown>>
  raw_preview: string | null
}

// ---------------------------------------------------------------- scraping
export type JobStatus = 'idle' | 'running' | 'stopping' | 'completed' | 'stopped' | 'exhausted' | 'failed'
export type ItemState = 'queued' | 'fetching' | 'extracting' | 'done' | 'failed' | 'requeued' | 'delegated'
export type RotationMode = 'round_robin' | 'sticky'

export interface ScrapeStartRequest {
  urls: string[] | string
  batch_size?: number
  use_ai?: boolean
  fallback_to_regex?: boolean
  respect_robots_txt?: boolean | null
  rotation_mode?: RotationMode
  service_ids?: number[] | null
}

export interface ServiceRef {
  id: number | null
  name: string
  service_type: ServiceType | 'regex'
  model_name: string | null
}

export interface BatchItem {
  url: string
  state: ItemState
  found: number
  saved: number
  duplicates: number
  error: string | null
}

export interface CurrentBatch {
  batch_id: string
  number: number
  size: number
  service: ServiceRef
  started_at: string
  items: BatchItem[]
}

export interface RotationEvent {
  at: string
  batch_number: number
  kind: 'turn' | 'auto'
  from_service: ServiceRef | null
  to_service: ServiceRef | null
  reason: string
}

export interface ServiceUsage {
  service: ServiceRef
  batches: number
  urls: number
  contacts_saved: number
  errors: number
}

export interface UrlResult {
  url: string
  status: 'done' | 'failed' | 'delegated'
  service_name: string | null
  extractor: string | null
  found: number
  saved: number
  duplicates: number
  error: string | null
  finished_at: string
}

export interface LogEvent {
  at: string
  level: 'info' | 'warning' | 'error' | 'success'
  message: string
}

export interface JobSettings {
  batch_size: number
  use_ai: boolean
  fallback_to_regex: boolean
  respect_robots_txt: boolean
  rotation_mode: RotationMode
  service_ids: number[] | null
}

export interface ScrapeStatus {
  job_id: string | null
  status: JobStatus
  message: string | null
  is_running: boolean
  started_at: string | null
  finished_at: string | null
  elapsed_seconds: number
  settings: JobSettings | null
  total: number
  pending: number
  in_progress: number
  processed: number
  failed: number
  delegated: number
  progress: number
  contacts_found: number
  saved: number
  ignored_duplicates: number
  batch_number: number
  current_service: ServiceRef | null
  current_batch: CurrentBatch | null
  rotations_count: number
  turn_changes: number
  rotations: RotationEvent[]
  service_usage: ServiceUsage[]
  recent_results: UrlResult[]
  events: LogEvent[]
  pending_preview: string[]
}

export interface ScrapeStartResponse {
  accepted: number
  discarded: number
  status: ScrapeStatus
}

// ---------------------------------------------------------------- webhook
export interface IngestContact {
  email?: string | null
  phone?: string | null
  source_url?: string | null
}

export interface IngestPayload {
  service_origin?: WebhookOrigin | string | null
  batch_id?: string | null
  source_url?: string | null
  contacts: IngestContact[]
  dry_run?: boolean
}

export interface IngestResponse {
  status: 'ok'
  service_origin: WebhookOrigin
  batch_id: string
  received: number
  valid: number
  invalid: number
  saved: number
  ignored_duplicates: number
  dry_run: boolean
}

export interface WebhookInfo {
  method: 'POST'
  endpoint_path: string
  url: string
  header_name: string
  api_key: string
  api_key_hint: string
  key_source: 'env' | 'file'
  allowed_origins: WebhookOrigin[]
  max_contacts_per_ingest: number
  example_payload: IngestPayload
  example_response: IngestResponse
}

export interface RotateKeyResult {
  api_key: string
  api_key_hint: string
}

// ---------------------------------------------------------------- terminal / logs
export const LOG_LEVELS = ['DEBUG', 'INFO', 'WARN', 'ERROR'] as const
export type LogLevel = (typeof LOG_LEVELS)[number]
export type LogSource = 'backend' | 'frontend'

export const BACKEND_LOG_CATEGORIES = [
  'server',
  'http',
  'orchestrator',
  'rotation',
  'fallback',
  'webhook',
  'services',
  'contacts',
  'mail',
] as const
export type BackendLogCategory = (typeof BACKEND_LOG_CATEGORIES)[number]

export interface BackendLogEntry {
  id: number
  ts: string
  source: 'backend'
  level: LogLevel
  category: BackendLogCategory | string
  message: string
  logger: string | null
}

export interface LogPage {
  items: BackendLogEntry[]
  last_id: number
  buffer_size: number
  capacity: number
  categories: string[]
  levels: LogLevel[]
  subscribers: number
}

export interface ClearLogsResult {
  cleared: number
}

// ---------------------------------------------------------------- usuarios y sesión
export type UserRole = 'admin' | 'operator' | 'viewer'
export type UserStatus = 'pending' | 'active' | 'disabled'
export type UserStatusFilter = UserStatus | 'all'

export interface AppUser {
  id: string
  full_name: string
  email: string
  role: UserRole
  status: UserStatus
  is_approved: boolean
  is_active: boolean
  approved_by: string | null
  approved_at: string | null
  last_login_at: string | null
  created_at: string
  updated_at: string
}

export interface TokenOut {
  access_token: string
  token_type: 'bearer'
  expires_in: number
  user: AppUser
}

export interface RegisterRequest {
  full_name: string
  email: string
  password: string
}

export interface RegisterOut {
  status: 'pending_approval'
  message: string
}

export interface ChangePasswordRequest {
  current_password: string
  new_password: string
}

export interface UserPage {
  items: AppUser[]
  total: number
  page: number
  page_size: number
  pages: number
  /** Solicitudes pendientes (total, sin filtros) */
  pending: number
}

export interface UserCreateRequest {
  full_name: string
  email: string
  role: UserRole
  /** Vacía = el backend genera una contraseña temporal */
  password?: string
}

export interface UserWithPassword {
  user: AppUser
  temporary_password: string | null
}

export interface UserListQuery {
  status?: UserStatusFilter
  q?: string
  page?: number
  page_size?: number
}
