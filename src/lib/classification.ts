import { UNCLASSIFIED, type ClassificationCatalog } from '../types/api'

// Respaldo mientras llega /api/meta (los nombres reales vienen del backend)
const FALLBACK_COUNTRIES: Record<string, string> = {
  CO: 'Colombia',
  MX: 'México',
  AR: 'Argentina',
  CL: 'Chile',
  PE: 'Perú',
  EC: 'Ecuador',
  ES: 'España',
  US: 'Estados Unidos',
  HISP: 'Hispano (país sin identificar)',
}

export const UNCLASSIFIED_LABEL = 'Sin clasificar'

export function countryName(code: string | null | undefined, catalog?: ClassificationCatalog | null): string {
  if (!code || code === UNCLASSIFIED) return UNCLASSIFIED_LABEL
  return catalog?.countries[code] ?? FALLBACK_COUNTRIES[code] ?? code
}

export function sectorName(slug: string | null | undefined, catalog?: ClassificationCatalog | null): string {
  if (!slug || slug === UNCLASSIFIED) return UNCLASSIFIED_LABEL
  const known = catalog?.sectors[slug]
  if (known) return known
  const text = slug.replace(/[_-]+/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Bandera a partir del código ISO-2 (los indicadores regionales de Unicode). */
export function flagOf(code: string | null | undefined): string {
  if (!code || !/^[A-Z]{2}$/.test(code)) return ''
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
}

export interface CountEntry {
  key: string
  value: number
}

/** Entradas ordenadas de mayor a menor; «Sin clasificar» siempre al final. */
export function sortedCounts(counts: Record<string, number> | undefined): CountEntry[] {
  if (!counts) return []
  const entries = Object.entries(counts)
    .filter(([, value]) => value > 0)
    .map(([key, value]) => ({ key, value }))
  const known = entries.filter((e) => e.key !== UNCLASSIFIED).sort((a, b) => b.value - a.value)
  const unknown = entries.filter((e) => e.key === UNCLASSIFIED)
  return [...known, ...unknown]
}
