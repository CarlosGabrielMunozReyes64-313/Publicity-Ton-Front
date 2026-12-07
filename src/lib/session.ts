import { useSyncExternalStore } from 'react'
import type { AppUser, TokenOut, UserRole } from '../types/api'

/**
 * Sesión del panel.
 *
 * - Sesión de usuario: token de POST /api/auth/login (correo y contraseña). Se guarda en este
 *   navegador junto con la URL del backend que lo emitió; si cambia la URL, la sesión se cierra.
 * - Modo clave de administración: alternativa de emergencia (X-Admin-Key), solo si la persona
 *   la elige en la pantalla de inicio.
 *
 * Los agentes y servicios viven en la base de datos del backend: cualquier usuario aprobado los
 * ve desde cualquier dispositivo con solo iniciar sesión.
 */

const SESSION_STORAGE = 'publicity-ton.session'
const KEY_MODE_STORAGE = 'publicity-ton.key-mode'

export interface Session {
  token: string
  user: AppUser
  /** Epoch en ms */
  expiresAt: number
  /** URL base del backend que emitió el token ('' = mismo origen) */
  base: string
}

export type Access = 'admin' | 'operator' | 'viewer' | 'key'

export interface AuthSnapshot {
  session: Session | null
  keyMode: boolean
  /** Mensaje para la pantalla de inicio (sesión caducada, cuenta suspendida…) */
  notice: string | null
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* almacenamiento no disponible */
  }
}

function isSession(value: unknown): value is Session {
  if (!value || typeof value !== 'object') return false
  const v = value as Partial<Session>
  return (
    typeof v.token === 'string' &&
    typeof v.expiresAt === 'number' &&
    typeof v.base === 'string' &&
    Boolean(v.user && typeof v.user.email === 'string' && typeof v.user.role === 'string')
  )
}

function loadSession(): Session | null {
  try {
    const parsed: unknown = JSON.parse(read(SESSION_STORAGE) ?? 'null')
    if (!isSession(parsed)) return null
    if (parsed.expiresAt <= Date.now()) {
      write(SESSION_STORAGE, null)
      return null
    }
    return parsed
  } catch {
    return null
  }
}

let snapshot: AuthSnapshot = {
  session: loadSession(),
  keyMode: read(KEY_MODE_STORAGE) === '1',
  notice: null,
}
if (snapshot.session) snapshot = { ...snapshot, keyMode: false }

const listeners = new Set<() => void>()
let expiryTimer: ReturnType<typeof setTimeout> | null = null

function emit(next: AuthSnapshot) {
  snapshot = next
  scheduleExpiry()
  listeners.forEach((listener) => listener())
}

function scheduleExpiry() {
  if (expiryTimer) clearTimeout(expiryTimer)
  expiryTimer = null
  const session = snapshot.session
  if (!session) return
  // setTimeout no admite más de ~24,8 días
  const wait = Math.min(session.expiresAt - Date.now(), 2_000_000_000)
  expiryTimer = setTimeout(() => {
    if (snapshot.session && snapshot.session.expiresAt <= Date.now() + 1000) {
      clearSession('Tu sesión expiró. Inicia sesión de nuevo.')
    } else {
      scheduleExpiry()
    }
  }, Math.max(wait, 0))
}
scheduleExpiry()

export function subscribeAuth(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const getSnapshot = () => snapshot

export function useAuth(): AuthSnapshot {
  return useSyncExternalStore(subscribeAuth, getSnapshot, getSnapshot)
}

export function getSession(): Session | null {
  return snapshot.session
}

/** Token de la sesión si fue emitido por `base` (otra URL de backend no lo reconocería). */
export function sessionTokenFor(base: string): string | null {
  const session = snapshot.session
  if (!session || session.base !== base) return null
  return session.token
}

export function isKeyMode(): boolean {
  return snapshot.keyMode && !snapshot.session
}

export function startSession(result: TokenOut, base: string): Session {
  const session: Session = {
    token: result.access_token,
    user: result.user,
    expiresAt: Date.now() + Math.max(result.expires_in - 30, 30) * 1000,
    base,
  }
  write(SESSION_STORAGE, JSON.stringify(session))
  write(KEY_MODE_STORAGE, null)
  emit({ session, keyMode: false, notice: null })
  return session
}

/** Actualiza los datos del usuario (nombre, rol) sin cambiar el token. */
export function updateSessionUser(user: AppUser): void {
  const session = snapshot.session
  if (!session || session.user.id !== user.id) return
  const next = { ...session, user }
  write(SESSION_STORAGE, JSON.stringify(next))
  emit({ ...snapshot, session: next })
}

export function clearSession(notice: string | null = null): void {
  if (!snapshot.session && !snapshot.keyMode && snapshot.notice === notice) return
  write(SESSION_STORAGE, null)
  write(KEY_MODE_STORAGE, null)
  emit({ session: null, keyMode: false, notice })
}

export function enterKeyMode(): void {
  write(SESSION_STORAGE, null)
  write(KEY_MODE_STORAGE, '1')
  emit({ session: null, keyMode: true, notice: null })
}

export function dismissNotice(): void {
  if (snapshot.notice) emit({ ...snapshot, notice: null })
}

export function accessOf(auth: AuthSnapshot): Access | null {
  if (auth.session) return auth.session.user.role
  if (auth.keyMode) return 'key'
  return null
}

/** Puede crear, editar y probar servicios, lanzar scraping, etc. */
export function canEdit(access: Access | null): boolean {
  return access === 'admin' || access === 'operator' || access === 'key'
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrador',
  operator: 'Operador',
  viewer: 'Lector',
}

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  viewer: 'Solo ve los servicios y agentes IA. No puede cambiar nada.',
  operator: 'Usa todo el panel: agentes, scraping, contactos, webhook y terminal.',
  admin: 'Todo lo anterior y además aprueba solicitudes y gestiona usuarios.',
}
