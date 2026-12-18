import type { EnrollmentStatus, MailEventKind, MailLanguage, MailOutcome, MailRouteInput, MailStep, MailSenderInput } from '../../types/mail'

export const OUTCOME_LABEL: Record<MailOutcome, string> = {
  interested: 'Interesado',
  not_interested: 'No interesado',
  other: 'Otra respuesta',
}

export const OUTCOME_TONE: Record<MailOutcome, string> = {
  interested: 'bg-ok-400/12 text-ok-400',
  not_interested: 'bg-ink-700 text-mist-300',
  other: 'bg-info-400/12 text-info-400',
}

export const STATUS_LABEL: Record<EnrollmentStatus, string> = {
  active: 'Por enviar',
  waiting: 'Esperando respuesta',
  finished: 'Terminó',
  unsubscribed: 'Se dio de baja',
  bounced: 'Rebotó',
  skipped: 'Excluido',
}

export const STATUS_TONE: Record<EnrollmentStatus, string> = {
  active: 'bg-signal-400/12 text-signal-300',
  waiting: 'bg-info-400/12 text-info-400',
  finished: 'bg-ink-700 text-mist-300',
  unsubscribed: 'bg-bad-400/12 text-bad-400',
  bounced: 'bg-bad-400/12 text-bad-400',
  skipped: 'bg-ink-700 text-mist-400',
}

export const EVENT_LABEL: Record<MailEventKind, string> = {
  sent: 'Enviado',
  click: 'Clic en botón',
  replied: 'Contestó por correo',
  auto_reply: 'Respuesta automática',
  chat: 'Escribió por chat',
  no_action: 'Sin respuesta',
  finished: 'Terminó',
  unsubscribed: 'Baja',
  bounced: 'Rebote',
  error: 'Error del buzón',
}

export const EVENT_TONE: Record<MailEventKind, string> = {
  sent: 'bg-signal-400/12 text-signal-300',
  click: 'bg-ok-400/12 text-ok-400',
  replied: 'bg-ok-400/12 text-ok-400',
  auto_reply: 'bg-ink-700 text-mist-300',
  chat: 'bg-ok-400/12 text-ok-400',
  no_action: 'bg-ink-700 text-mist-300',
  finished: 'bg-ink-700 text-mist-400',
  unsubscribed: 'bg-bad-400/12 text-bad-400',
  bounced: 'bg-bad-400/12 text-bad-400',
  error: 'bg-bad-400/12 text-bad-400',
}

export const LEVEL_LABEL: Record<string, string> = {
  A: 'Nivel A',
  B: 'Nivel B',
  C: 'Nivel C',
  D: 'Nivel D',
  SIN: 'Sin nivel',
}

export const TIMEZONES: Array<{ id: string; label: string }> = [
  { id: 'America/Bogota', label: 'Bogotá, Lima, Quito (UTC−5)' },
  { id: 'America/Mexico_City', label: 'Ciudad de México (UTC−6)' },
  { id: 'America/Santiago', label: 'Santiago de Chile' },
  { id: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires (UTC−3)' },
  { id: 'America/Caracas', label: 'Caracas (UTC−4)' },
  { id: 'America/Santo_Domingo', label: 'Santo Domingo (UTC−4)' },
  { id: 'America/Panama', label: 'Panamá (UTC−5)' },
  { id: 'America/New_York', label: 'Nueva York, Miami (EE. UU. Este)' },
  { id: 'America/Chicago', label: 'Chicago, Houston (EE. UU. Centro)' },
  { id: 'America/Los_Angeles', label: 'Los Ángeles (EE. UU. Pacífico)' },
  { id: 'Europe/Madrid', label: 'Madrid (España)' },
]

export const SMTP_PRESETS: Array<{
  id: string
  label: string
  host: string
  port: number
  security: MailSenderInput['smtp_security']
  /** ¿Se pueden leer las respuestas por IMAP con la misma contraseña? */
  imap: boolean
  hint: string
}> = [
  { id: 'mailpit', label: 'Mailpit (prueba local)', host: 'localhost', port: 1025, security: 'none', imap: false, hint: 'No envía nada de verdad: los correos se ven en http://localhost:8025.' },
  { id: 'hostinger', label: 'Hostinger', host: 'smtp.hostinger.com', port: 465, security: 'ssl', imap: true, hint: 'Usuario: el correo completo. Contraseña: la del buzón (la misma sirve para leer las respuestas). En hPanel → Correos, activa el DKIM. El plan Business Starter permite 1.000 envíos al día por buzón.' },
  { id: 'google', label: 'Google Workspace', host: 'smtp.gmail.com', port: 587, security: 'starttls', imap: true, hint: 'Usuario: el correo completo. Contraseña: una «contraseña de aplicación» (requiere verificación en 2 pasos). La misma sirve para leer las respuestas.' },
  { id: 'microsoft', label: 'Microsoft 365', host: 'smtp.office365.com', port: 587, security: 'starttls', imap: false, hint: 'TI debe habilitar «SMTP AUTH» en el buzón. Microsoft no deja leer la bandeja con contraseña: las respuestas por correo hay que marcarlas a mano en Actividad.' },
  { id: 'zoho', label: 'Zoho Mail', host: 'smtp.zoho.com', port: 587, security: 'starttls', imap: true, hint: 'Usuario: el correo completo. Si tienes 2 pasos, usa una contraseña de aplicación (activa IMAP en la configuración de Zoho).' },
  { id: 'other', label: 'Otro servidor', host: '', port: 587, security: 'starttls', imap: true, hint: 'Los datos SMTP e IMAP te los da tu proveedor de correo.' },
]

const KNOWN_IMAP_HOSTS: Record<string, string> = {
  'smtp.gmail.com': 'imap.gmail.com',
  'smtp-relay.gmail.com': 'imap.gmail.com',
  'smtp.office365.com': 'outlook.office365.com',
  'smtp.zoho.com': 'imap.zoho.com',
  'smtp.hostinger.com': 'imap.hostinger.com',
  'smtppro.zoho.com': 'imappro.zoho.com',
}

/** Servidor IMAP que usará el backend si el campo queda vacío (misma regla que app/mail/inbox.py). */
export function imapHostFor(smtpHost: string): string {
  const host = smtpHost.trim().toLowerCase()
  if (KNOWN_IMAP_HOSTS[host]) return KNOWN_IMAP_HOSTS[host]
  if (host.startsWith('smtp.')) return `imap.${host.slice(5)}`
  return host
}

export function emptySender(count: number): MailSenderInput {
  return {
    name: `Buzón ${count + 1}`,
    from_email: '',
    from_name: '',
    reply_to: null,
    smtp_host: 'localhost',
    smtp_port: 1025,
    smtp_security: 'none',
    smtp_username: null,
    smtp_password: '',
    daily_limit: 50,
    interval_seconds: 90,
    enabled: true,
    imap_enabled: false, // Mailpit no tiene bandeja; se activa al elegir Google Workspace u otro proveedor
    imap_host: null,
    imap_port: 993,
    imap_folder: 'INBOX',
  }
}

let keySeed = 0
export function newKey(prefix: string, taken: string[]): string {
  for (let i = 1; i < 500; i += 1) {
    const key = `${prefix}${i}`
    if (!taken.includes(key)) return key
  }
  keySeed += 1
  return `${prefix}${Date.now().toString(36)}${keySeed}`
}

export function blankStep(taken: string[], index: number): MailStep {
  return {
    key: newKey('p', taken),
    name: index === 0 ? 'Presentación' : `Paso ${index + 1}`,
    subject: '',
    body: '',
    buttons: [],
    wait_days: 4,
    no_action_next: null,
  }
}

/**
 * Ruta inicial: un primer correo y, si no hay respuesta en 5 días, el mismo correo otra vez.
 * Quien pulsa «No me interesa», contesta por correo, se da de baja o rebota no recibe el reenvío.
 * El botón «Agendar una cita» puede llevar al calendario propio (campo «Enlace» del botón).
 */
/** Zona y horario con que arranca una ruta nueva según su idioma (inglés = Estados Unidos). */
export const LANGUAGE_DEFAULTS: Record<MailLanguage, { timezone: string; start_hour: number; end_hour: number }> = {
  es: { timezone: 'America/Bogota', start_hour: 8, end_hour: 18 },
  en: { timezone: 'America/New_York', start_hour: 10, end_hour: 17 },
}

export const LANGUAGE_LABEL: Record<MailLanguage, string> = { es: 'Español', en: 'Inglés' }

/** Pasos de la ruta inicial: presentación y un reenvío si no responde. */
export function starterSteps(brand = 'CNS', language: MailLanguage = 'es'): MailStep[] {
  if (language === 'en') {
    const subject = '{{sitio}}: start selling online with your own store'
    const body =
      `Hi {{sitio}} team,\n\nI'm reaching out from ${brand}. We help businesses like yours start selling online within a few days, with their own online store, payments and shipping included.\n\nWould you be open to a short call so we can show you how it would work for you?`
    const buttons = (): MailStep['buttons'] => [
      { key: 'cita', label: 'Book a meeting', outcome: 'interested', next: null, thanks: "Thank you! We'll get back to you within one business day to set up a time.", url: null },
      { key: 'no', label: 'Not interested', outcome: 'not_interested', next: null, thanks: "Understood, thanks for letting us know. We won't email you about this again." },
    ]
    return [
      { key: 'p1', name: 'Presentación', subject, body, buttons: buttons(), wait_days: 5, no_action_next: 'p2' },
      {
        key: 'p2',
        name: 'Reenvío',
        subject,
        body: `I'm following up in case my previous message got lost.\n\n${body}`,
        buttons: buttons(),
        wait_days: 7,
        no_action_next: null,
      },
    ]
  }
  const subject = '{{sitio}}: vende en línea con tu propia tienda'
  const body =
    `Hola, equipo de {{sitio}}:\n\nSoy del equipo de ${brand}. Ayudamos a negocios como el suyo a vender en línea en pocos días, con una tienda propia, pagos y envíos incluidos.\n\n¿Les gustaría agendar una llamada corta para mostrarles cómo funcionaría para ustedes?`
  const buttons = (): MailStep['buttons'] => [
    { key: 'cita', label: 'Agendar una cita', outcome: 'interested', next: null, thanks: '¡Gracias! Te escribimos en menos de un día hábil para agendar.', url: null },
    { key: 'no', label: 'No me interesa', outcome: 'not_interested', next: null, thanks: 'Entendido, gracias por responder. No te escribiremos más sobre esto.' },
  ]
  return [
    { key: 'p1', name: 'Presentación', subject, body, buttons: buttons(), wait_days: 5, no_action_next: 'p2' },
    {
      key: 'p2',
      name: 'Reenvío',
      subject,
      body: `Le escribo de nuevo por si mi mensaje anterior se perdió.\n\n${body}`,
      buttons: buttons(),
      wait_days: 7,
      no_action_next: null,
    },
  ]
}

export function starterRoute(sector: string | null, sectorLabel: string, brand = 'CNS', language: MailLanguage = 'es'): MailRouteInput {
  return {
    name: sector ? `${sectorLabel}` : 'Nueva ruta',
    enabled: false,
    priority: 100,
    sector,
    countries: [],
    levels: ['A', 'B'],
    sender_ids: [],
    ...LANGUAGE_DEFAULTS[language],
    weekdays_only: true,
    physical_address: '',
    chat_links: true,
    language,
    steps: starterSteps(brand, language),
  }
}

/** Texto corto de a dónde lleva una rama. */
export function targetName(key: string | null, steps: MailStep[]): string {
  if (!key) return 'termina'
  const index = steps.findIndex((s) => s.key === key)
  if (index === -1) return '¿paso borrado?'
  return `paso ${index + 1}${steps[index].name ? ` · ${steps[index].name}` : ''}`
}
