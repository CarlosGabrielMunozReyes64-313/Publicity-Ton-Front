import { useSyncExternalStore } from 'react'
import { clientLog } from './clientLog'

export const LOGO_FORMATS = ['svg', 'png', 'jpg'] as const
export type LogoFormat = (typeof LOGO_FORMATS)[number]
export type LogoPreference = 'auto' | LogoFormat | 'custom'

/** Archivos que se buscan en la carpeta public/ del frontend. */
export const LOGO_FILES: Record<LogoFormat, string[]> = {
  svg: ['logo.svg'],
  png: ['logo.png'],
  jpg: ['logo.jpg', 'logo.jpeg'],
}

export const LOGO_MIME: Record<string, LogoFormat> = {
  'image/svg+xml': 'svg',
  'image/png': 'png',
  'image/jpeg': 'jpg',
}

export const MAX_CUSTOM_LOGO_BYTES = 1_500_000

const PREF_KEY = 'publicity-ton.logo-format'
const CUSTOM_KEY = 'publicity-ton.logo-custom'

export interface LogoSettings {
  preference: LogoPreference
  custom: string | null
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function load(): LogoSettings {
  const pref = read(PREF_KEY) as LogoPreference | null
  const custom = read(CUSTOM_KEY)
  const valid: LogoPreference[] = ['auto', 'svg', 'png', 'jpg', 'custom']
  return {
    preference: pref && valid.includes(pref) && (pref !== 'custom' || custom) ? pref : 'auto',
    custom: custom && custom.startsWith('data:image/') ? custom : null,
  }
}

let settings: LogoSettings = load()
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((l) => l())
}

export function logoUrl(file: string): string {
  return `${import.meta.env.BASE_URL}${file}`
}

/** Orden de búsqueda según la preferencia; si un archivo no existe se pasa al siguiente. */
export function logoCandidates({ preference, custom }: LogoSettings): string[] {
  const order: LogoFormat[] =
    preference === 'png' ? ['png', 'svg', 'jpg'] : preference === 'jpg' ? ['jpg', 'png', 'svg'] : ['svg', 'png', 'jpg']
  const files = order.flatMap((format) => LOGO_FILES[format].map(logoUrl))
  return preference === 'custom' && custom ? [custom, ...files] : files
}

export function setLogoPreference(preference: LogoPreference): void {
  settings = { ...settings, preference }
  try {
    localStorage.setItem(PREF_KEY, preference)
  } catch {
    /* sin almacenamiento */
  }
  clientLog('INFO', 'ui', `Logo: formato preferido ${preference === 'auto' ? 'automático (SVG → PNG → JPG)' : preference.toUpperCase()}`)
  emit()
}

export function setCustomLogo(dataUrl: string | null): boolean {
  try {
    if (dataUrl) localStorage.setItem(CUSTOM_KEY, dataUrl)
    else localStorage.removeItem(CUSTOM_KEY)
  } catch {
    clientLog('ERROR', 'ui', 'No se pudo guardar el logo en este navegador (almacenamiento lleno o bloqueado)')
    return false
  }
  settings = {
    custom: dataUrl,
    preference: dataUrl ? 'custom' : settings.preference === 'custom' ? 'auto' : settings.preference,
  }
  emit()
  return true
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const getSnapshot = () => settings

export function useLogoSettings(): LogoSettings {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export interface ProbeResult {
  ok: boolean
  url: string
  width?: number
  height?: number
}

/** Comprueba si una imagen existe y se puede decodificar (el servidor de Vite responde index.html si falta). */
export function probeImage(url: string): Promise<ProbeResult> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ ok: img.naturalWidth > 0, url, width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => resolve({ ok: false, url })
    img.src = url.startsWith('data:') ? url : `${url}${url.includes('?') ? '&' : '?'}v=${Date.now()}`
  })
}

export async function probeFormat(format: LogoFormat): Promise<ProbeResult> {
  for (const file of LOGO_FILES[format]) {
    const result = await probeImage(logoUrl(file))
    if (result.ok) return result
  }
  return { ok: false, url: logoUrl(LOGO_FILES[format][0]) }
}
