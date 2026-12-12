import type { EnrollmentStatus, MailEventKind, MailOutcome, MailRouteInput, MailStep, MailSenderInput } from '../../types/mail'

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
  click: 'Respondió',
  no_action: 'Sin respuesta',
  finished: 'Terminó',
  unsubscribed: 'Baja',
  bounced: 'Rebote',
  error: 'Error del buzón',
}

export const EVENT_TONE: Record<MailEventKind, string> = {
  sent: 'bg-signal-400/12 text-signal-300',
  click: 'bg-ok-400/12 text-ok-400',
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

export const SMTP_PRESETS: Array<{ id: string; label: string; host: string; port: number; security: MailSenderInput['smtp_security']; hint: string }> = [
  { id: 'mailpit', label: 'Mailpit (prueba local)', host: 'localhost', port: 1025, security: 'none', hint: 'No envía nada de verdad: los correos se ven en http://localhost:8025.' },
  { id: 'google', label: 'Google Workspace', host: 'smtp.gmail.com', port: 587, security: 'starttls', hint: 'Usuario: el correo completo. Contraseña: una «contraseña de aplicación» (requiere verificación en 2 pasos).' },
  { id: 'zoho', label: 'Zoho Mail', host: 'smtp.zoho.com', port: 587, security: 'starttls', hint: 'Usuario: el correo completo. Si tienes 2 pasos, usa una contraseña de aplicación.' },
  { id: 'other', label: 'Otro servidor', host: '', port: 587, security: 'starttls', hint: 'Los datos SMTP te los da tu proveedor de correo.' },
]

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

export function starterRoute(sector: string | null, sectorLabel: string): MailRouteInput {
  const steps: MailStep[] = [
    {
      key: 'p1',
      name: 'Presentación',
      subject: '{{sitio}}: tu tienda en línea con Parze',
      body:
        'Hola, equipo de {{sitio}}:\n\nVimos su negocio y creemos que Parze les puede ayudar a vender en línea en pocos días, con pagos y envíos incluidos.\n\n¿Les gustaría que les contemos cómo funciona?',
      buttons: [
        { key: 'si', label: 'Sí, quiero saber más', outcome: 'interested', next: 'p2', thanks: '¡Gracias! En breve te enviamos la información.' },
        { key: 'no', label: 'No me interesa', outcome: 'not_interested', next: null, thanks: 'Entendido, gracias por responder. No te escribiremos más sobre esto.' },
      ],
      wait_days: 4,
      no_action_next: 'p3',
    },
    {
      key: 'p2',
      name: 'Información',
      subject: 'Así funciona Parze para {{sitio}}',
      body: 'Hola de nuevo:\n\nTe cuento en tres pasos cómo quedaría la tienda de {{sitio}}…\n\nResponde a este correo y agendamos una llamada.',
      buttons: [],
      wait_days: 0,
      no_action_next: null,
    },
    {
      key: 'p3',
      name: 'Recordatorio',
      subject: '¿Lo viste, {{sitio}}?',
      body: 'Hola:\n\nTe escribimos hace unos días sobre vender en línea con Parze. ¿Te interesa?',
      buttons: [
        { key: 'si', label: 'Sí, cuéntame', outcome: 'interested', next: 'p2', thanks: '¡Gracias! En breve te enviamos la información.' },
        { key: 'no', label: 'No, gracias', outcome: 'not_interested', next: null, thanks: 'Entendido, no te escribiremos más.' },
      ],
      wait_days: 7,
      no_action_next: null,
    },
  ]
  return {
    name: sector ? `${sectorLabel}` : 'Nueva ruta',
    enabled: false,
    priority: 100,
    sector,
    countries: [],
    levels: ['A', 'B', 'C', 'SIN'],
    sender_ids: [],
    timezone: 'America/Bogota',
    start_hour: 8,
    end_hour: 18,
    weekdays_only: true,
    physical_address: '',
    steps,
  }
}

/** Texto corto de a dónde lleva una rama. */
export function targetName(key: string | null, steps: MailStep[]): string {
  if (!key) return 'termina'
  const index = steps.findIndex((s) => s.key === key)
  if (index === -1) return '¿paso borrado?'
  return `paso ${index + 1}${steps[index].name ? ` · ${steps[index].name}` : ''}`
}
