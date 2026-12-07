import type { HealthOut, MetaOut } from '../types/api'
import { describeApiBase, normalizeApiBase } from './api'
import { clientLog } from './clientLog'

export type ProbeStepId = 'reach' | 'cors' | 'meta' | 'auth' | 'stream'

export interface ProbeStep {
  id: ProbeStepId
  label: string
  /** true = correcto, false = fallo, null = omitido */
  ok: boolean | null
  detail: string
  ms?: number
}

export interface ProbeResult {
  ok: boolean
  base: string
  steps: ProbeStep[]
  version?: string
  adminRequired?: boolean
  totalMs: number
}

const TIMEOUT_MS = 8000

async function timedFetch(url: string, init: RequestInit = {}, timeout = TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  const started = performance.now()
  try {
    const response = await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' })
    return { response, ms: Math.round(performance.now() - started), controller }
  } finally {
    clearTimeout(timer)
  }
}

function isCrossOrigin(base: string): boolean {
  if (!base) return false
  try {
    return new URL(base).origin !== window.location.origin
  } catch {
    return false
  }
}

/** Credenciales para la prueba: clave de administración escrita o token de la sesión actual. */
export interface ProbeAuth {
  adminKey?: string
  token?: string | null
}

/**
 * Comprueba de verdad una URL base del backend: alcance, CORS, /api/meta, autenticación y
 * stream SSE de la terminal. No cambia la configuración activa.
 */
export async function probeApi(baseInput: string, auth: ProbeAuth = {}): Promise<ProbeResult> {
  const adminKey = (auth.adminKey ?? '').trim()
  const token = adminKey ? null : (auth.token ?? null)
  const started = performance.now()
  const steps: ProbeStep[] = []
  const base = normalizeApiBase(baseInput)
  const label = base === null ? baseInput : describeApiBase(base)
  const finish = (version?: string, adminRequired?: boolean): ProbeResult => {
    const ok = steps.filter((s) => s.id !== 'stream' && s.id !== 'cors').every((s) => s.ok !== false)
    const result: ProbeResult = {
      ok: ok && steps.some((s) => s.id === 'reach' && s.ok),
      base: base ?? baseInput,
      steps,
      version,
      adminRequired,
      totalMs: Math.round(performance.now() - started),
    }
    clientLog(
      result.ok ? 'INFO' : 'ERROR',
      'network',
      `Prueba de conexión a ${label}: ${result.ok ? 'correcta' : 'con errores'} (${result.totalMs} ms)`,
    )
    return result
  }
  const record = (step: ProbeStep) => {
    steps.push(step)
    clientLog(
      step.ok === false ? 'WARN' : step.ok === null ? 'DEBUG' : 'INFO',
      'network',
      `Conexión · ${step.label}: ${step.detail}${step.ms !== undefined ? ` (${step.ms} ms)` : ''}`,
    )
  }

  if (base === null) {
    record({ id: 'reach', label: 'URL', ok: false, detail: 'No es una URL http(s) válida' })
    return finish()
  }

  const cross = isCrossOrigin(base)
  const credentials: Record<string, string> = adminKey
    ? { 'X-Admin-Key': adminKey }
    : token
      ? { Authorization: `Bearer ${token}` }
      : {}
  const headers: Record<string, string> = { Accept: 'application/json', ...credentials }

  // 1) Alcance
  if (window.location.protocol === 'https:' && base.startsWith('http:')) {
    record({
      id: 'reach',
      label: 'Alcance',
      ok: false,
      detail: 'El panel se abrió por HTTPS y la API es HTTP: el navegador bloquea el contenido mixto. Usa HTTPS para la API.',
    })
    return finish()
  }
  let health: HealthOut | null = null
  try {
    const { response, ms } = await timedFetch(`${base}/api/health`)
    const type = response.headers.get('content-type') ?? ''
    if (!response.ok || !type.includes('json')) {
      record({
        id: 'reach',
        label: 'Alcance',
        ok: false,
        ms,
        detail: `GET /api/health respondió ${response.status}${type.includes('html') ? ' con HTML' : ''}: no parece Publicity-Ton-Back`,
      })
      return finish()
    }
    health = (await response.json()) as HealthOut
    record({
      id: 'reach',
      label: 'Alcance',
      ok: health.status === 'ok',
      ms,
      detail: `GET /api/health → ${response.status}, base de datos ${health.database}, versión ${health.version}`,
    })
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === 'AbortError'
    record({
      id: 'reach',
      label: 'Alcance',
      ok: false,
      detail: aborted
        ? `Sin respuesta en ${TIMEOUT_MS / 1000} s`
        : cross
          ? `No responde o bloquea CORS para ${window.location.origin}. Revisa que el backend esté encendido y su CORS_ORIGINS / CORS_ALLOW_ALL`
          : 'El servidor no responde',
    })
    return finish()
  }

  // 2) CORS
  record(
    cross
      ? { id: 'cors', label: 'CORS', ok: true, detail: `Origen ${window.location.origin} permitido por el backend` }
      : { id: 'cors', label: 'CORS', ok: null, detail: 'Mismo origen (proxy de Vite): CORS no aplica' },
  )

  // 3) Configuración pública
  let meta: MetaOut | null = null
  try {
    const { response, ms } = await timedFetch(`${base}/api/meta`)
    meta = (await response.json()) as MetaOut
    record({
      id: 'meta',
      label: 'Configuración',
      ok: response.ok,
      ms,
      detail: `${meta.app} ${meta.version}, ${meta.service_types.length} tipos de servicio, protección admin ${
        meta.admin_auth_enabled ? 'activa' : 'desactivada'
      }`,
    })
  } catch {
    record({ id: 'meta', label: 'Configuración', ok: false, detail: 'GET /api/meta no devolvió JSON válido' })
  }

  // 4) Autenticación (endpoint protegido)
  try {
    const { response, ms } = await timedFetch(`${base}/api/services`, { headers })
    if (response.status === 401 || response.status === 403) {
      record({
        id: 'auth',
        label: 'Autenticación',
        ok: false,
        ms,
        detail: adminKey
          ? 'La clave de administración (X-Admin-Key) es incorrecta'
          : token
            ? 'Tu sesión no es válida en este servidor: inicia sesión en él'
            : 'El backend exige iniciar sesión (o la clave de administración)',
      })
    } else if (response.ok) {
      const services = (await response.json()) as unknown[]
      record({
        id: 'auth',
        label: 'Autenticación',
        ok: true,
        ms,
        detail: `Acceso concedido: ${services.length} servicio${services.length === 1 ? '' : 's'} configurado${services.length === 1 ? '' : 's'}`,
      })
    } else {
      record({ id: 'auth', label: 'Autenticación', ok: false, ms, detail: `GET /api/services respondió ${response.status}` })
    }
  } catch {
    record({ id: 'auth', label: 'Autenticación', ok: false, detail: 'No se pudo consultar /api/services' })
  }

  // 5) Stream SSE de la terminal (credenciales en cabeceras, nunca en la URL)
  try {
    const { response, ms, controller } = await timedFetch(
      `${base}/api/logs/stream?backlog=0`,
      { headers: { Accept: 'text/event-stream', ...credentials } },
      5000,
    )
    const type = response.headers.get('content-type') ?? ''
    controller.abort()
    if (response.status === 403) {
      record({ id: 'stream', label: 'Tiempo real', ok: null, ms, detail: 'La terminal es solo para administradores y operadores' })
      return finish(meta?.version ?? health?.version, meta?.admin_auth_enabled)
    }
    record({
      id: 'stream',
      label: 'Tiempo real',
      ok: response.ok && type.includes('text/event-stream'),
      ms,
      detail:
        response.ok && type.includes('text/event-stream')
          ? 'Stream de logs (SSE) disponible'
          : `/api/logs/stream respondió ${response.status}: la terminal usará polling`,
    })
  } catch {
    record({ id: 'stream', label: 'Tiempo real', ok: false, detail: 'Stream SSE no disponible: la terminal usará polling' })
  }

  return finish(meta?.version ?? health?.version, meta?.admin_auth_enabled)
}
