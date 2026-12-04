const numberFormat = new Intl.NumberFormat('es-CO')
const dateFormat = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
const timeFormat = new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const relativeFormat = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })

export const fmtNumber = (value: number | null | undefined): string => numberFormat.format(value ?? 0)

export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date)
}

export function fmtTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : timeFormat.format(date)
}

export function fmtRelative(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const seconds = Math.round((date.getTime() - Date.now()) / 1000)
  const abs = Math.abs(seconds)
  if (abs < 45) return 'hace un momento'
  if (abs < 3600) return relativeFormat.format(Math.round(seconds / 60), 'minute')
  if (abs < 86400) return relativeFormat.format(Math.round(seconds / 3600), 'hour')
  if (abs < 86400 * 30) return relativeFormat.format(Math.round(seconds / 86400), 'day')
  return dateFormat.format(date)
}

export function fmtDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h) return `${h} h ${m} min`
  if (m) return `${m} min ${sec} s`
  return `${sec} s`
}

export function hostOf(url: string | null | undefined): string {
  if (!url) return '—'
  try {
    const parsed = new URL(url)
    return parsed.host.replace(/^www\./, '')
  } catch {
    return url
  }
}

export function pathOf(url: string): string {
  try {
    const parsed = new URL(url)
    const path = `${parsed.pathname}${parsed.search}`
    return path === '/' ? '' : path
  } catch {
    return ''
  }
}

/** Réplica del parseo del backend (split_url_text) para mostrar el conteo antes de enviar. */
export function parseUrlList(raw: string): { valid: string[]; invalid: number; duplicates: number } {
  const parts = raw.split(/[\s,;]+/).filter(Boolean)
  const seen = new Set<string>()
  const valid: string[] = []
  let invalid = 0
  let duplicates = 0
  for (const part of parts) {
    let candidate = part.trim().replace(/^["'<]+|["'>]+$/g, '')
    if (!candidate || candidate.startsWith('#')) continue
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) candidate = `https://${candidate.replace(/^\/+/, '')}`
    try {
      const url = new URL(candidate)
      const host = url.hostname
      if (!['http:', 'https:'].includes(url.protocol) || !host || (!host.includes('.') && host !== 'localhost')) {
        invalid += 1
        continue
      }
      url.hash = ''
      const normalized = url.toString()
      const key = normalized.replace(/\/$/, '')
      if (seen.has(key)) {
        duplicates += 1
        continue
      }
      seen.add(key)
      valid.push(normalized)
    } catch {
      invalid += 1
    }
  }
  return { valid, invalid, duplicates }
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${fmtNumber(count)} ${count === 1 ? singular : (plural ?? `${singular}s`)}`
}
