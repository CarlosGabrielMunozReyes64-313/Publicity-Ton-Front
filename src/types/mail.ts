// Rutas de envío de correos (/api/mail)

export type MailOutcome = 'interested' | 'not_interested' | 'other'
export type SmtpSecurity = 'starttls' | 'ssl' | 'none'
export type EnrollmentStatus = 'active' | 'waiting' | 'finished' | 'unsubscribed' | 'bounced' | 'skipped'
export type MailEventKind = 'sent' | 'click' | 'no_action' | 'finished' | 'unsubscribed' | 'bounced' | 'error' | 'replied' | 'auto_reply' | 'chat'

export interface MailProblem {
  code: string
  level: 'error' | 'warn'
  message: string
}

export interface MailStatus {
  enabled: boolean
  engine_running: boolean
  tick_seconds: number
  last_tick_at: string | null
  last_error: string | null
  problems: MailProblem[]
  sent_24h: number
  capacity_24h: number
  pending_new: number
  by_status: Partial<Record<EnrollmentStatus, number>>
  by_outcome: Partial<Record<MailOutcome, number>>
  variables: Record<string, string>
  outcomes: MailOutcome[]
  levels: string[]
  public_base_url: string
  /** Nombre de la campaña (BRAND_NAME del backend) */
  brand?: string
  inbox?: MailInboxStatus
}

/** Lector de la bandeja (respuestas, bajas y rebotes por IMAP). */
export interface MailInboxStatus {
  poll_seconds: number
  readers: number
  last_poll_at: string | null
  last_error: string | null
  last_summary: Partial<Record<'senders' | 'read' | 'replied' | 'bounced' | 'auto' | 'ignored', number>>
}

export interface MailInboxPoll {
  senders: number
  read: number
  replied: number
  bounced: number
  auto: number
  ignored: number
  skipped_reason: string | null
}

export interface MailInboxCheck {
  ok: boolean
  host: string
  folder: string
  messages: number
}

export interface MailSender {
  id: number
  name: string
  from_email: string
  from_name: string
  reply_to: string | null
  smtp_host: string
  smtp_port: number
  smtp_security: SmtpSecurity
  smtp_username: string | null
  has_password: boolean
  daily_limit: number
  interval_seconds: number
  enabled: boolean
  last_sent_at: string | null
  consecutive_failures: number
  paused_until: string | null
  last_error: string | null
  sent_24h: number
  created_at: string
  imap_enabled: boolean
  imap_host: string | null
  imap_host_effective: string
  imap_port: number
  imap_folder: string
  imap_checked_at: string | null
  imap_error: string | null
}

export interface MailSenderInput {
  name: string
  from_email: string
  from_name: string
  reply_to: string | null
  smtp_host: string
  smtp_port: number
  smtp_security: SmtpSecurity
  smtp_username: string | null
  smtp_password?: string | null
  clear_password?: boolean
  daily_limit: number
  interval_seconds: number
  enabled: boolean
  imap_enabled: boolean
  imap_host: string | null
  imap_port: number
  imap_folder: string
}

export interface MailButton {
  key: string
  label: string
  outcome: MailOutcome
  next: string | null
  thanks: string
  /** Página o calendario al que lleva el botón (con ?ref=<código> y utm_*). Vacío = página de gracias. */
  url?: string | null
}

export interface MailStep {
  key: string
  name: string
  subject: string
  body: string
  buttons: MailButton[]
  wait_days: number
  no_action_next: string | null
}

export interface MailRouteInput {
  name: string
  enabled: boolean
  priority: number
  sector: string | null
  countries: string[]
  levels: string[]
  sender_ids: number[]
  timezone: string
  start_hour: number
  end_hour: number
  weekdays_only: boolean
  physical_address: string
  /** Enlaces de WhatsApp y Telegram con el código del contacto (si el backend los tiene configurados). */
  chat_links: boolean
  /** Idioma de lo que añade el sistema: pie, enlace de baja, páginas de los botones y chat. */
  language: MailLanguage
  steps: MailStep[]
}

export type MailLanguage = 'es' | 'en'

export interface MailRoute extends MailRouteInput {
  id: number
  created_at: string
  updated_at: string
}

export interface MailPreview {
  subject: string
  html: string
  text: string
  sample_email: string
}

export interface MailRouteStats {
  route_id: number
  pending_new: number
  by_status: Partial<Record<EnrollmentStatus, number>>
  by_outcome: Partial<Record<MailOutcome, number>>
  steps: Array<{ key: string; name: string; sent: number; no_action: number; clicks: Array<{ label: string; count: number }> }>
}

export interface MailEvent {
  id: number
  enrollment_id: number | null
  route_id: number | null
  sender_id: number | null
  step_key: string | null
  email: string | null
  kind: MailEventKind
  detail: string | null
  created_at: string
}

export interface MailEnrollment {
  id: number
  route_id: number
  email: string
  status: EnrollmentStatus
  step_key: string | null
  outcome: MailOutcome | null
  steps_sent: number
  sender_id: number | null
  next_action_at: string | null
  last_sent_at: string | null
  created_at: string
  source_url: string | null
  country: string | null
  sector: string | null
  prospect_level: string | null
}

export interface MailPage<T> {
  total: number
  items: T[]
}

export interface MailEnrollmentQuery {
  route_id?: number
  status?: EnrollmentStatus | ''
  outcome?: MailOutcome | ''
  q?: string
  limit?: number
  offset?: number
}
