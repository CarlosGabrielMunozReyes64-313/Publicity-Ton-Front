import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  Download,
  ExternalLink,
  Globe,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Trash,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button, IconButton } from '../components/ui/Button'
import { Input, Select } from '../components/ui/Field'
import { ConfirmDialog } from '../components/ui/Modal'
import { OriginChip } from '../components/ui/OriginChip'
import { EmptyState, Panel, ViewHeader } from '../components/ui/Panel'
import { useToast } from '../components/ui/Toast'
import { cn } from '../components/ui/cn'
import { useDebounced } from '../hooks/useDebounced'
import { usePolling } from '../hooks/usePolling'
import { useApp } from '../lib/AppContext'
import { api, downloadExport, errorMessage } from '../lib/api'
import { catalog } from '../lib/catalog'
import { UNCLASSIFIED_LABEL, countryName, flagOf, sectorName, sortedCounts, type CountEntry } from '../lib/classification'
import { fmtDateTime, fmtNumber, fmtRelative, hostOf } from '../lib/format'
import {
  EXTRACTORS,
  SERVICE_ORIGINS,
  UNCLASSIFIED,
  type ClassificationCatalog,
  type Contact,
  type ContactPage,
  type HasFilter,
  type ServiceOrigin,
  type StatsOut,
} from '../types/api'

const PAGE_SIZES = [25, 50, 100, 200]

function Metric({ label, value, detail }: { label: string; value: number | undefined; detail: string }) {
  return (
    <div className="min-w-0 py-2 lg:px-5 lg:py-1 lg:first:pl-0">
      <p className="text-[13px] text-mist-400">{label}</p>
      <p className="tabular mt-1 text-[30px] leading-none font-semibold tracking-[-0.03em] text-mist-100">
        {value === undefined ? '—' : fmtNumber(value)}
      </p>
      <p className="mt-2 text-[12.5px] leading-snug text-mist-500 lg:truncate">{detail}</p>
    </div>
  )
}

function StackedBar({ parts }: { parts: Array<{ key: string; value: number; color: string; label: string }> }) {
  const total = parts.reduce((sum, p) => sum + p.value, 0)
  if (!total) return <div className="h-3 rounded-full bg-ink-700" aria-hidden />
  return (
    <div className="flex h-3 gap-[3px] overflow-hidden rounded-full" role="img" aria-label="Distribución por origen">
      {parts
        .filter((p) => p.value > 0)
        .map((p) => (
          <div
            key={p.key}
            title={`${p.label}: ${fmtNumber(p.value)}`}
            className="h-full first:rounded-l-full last:rounded-r-full"
            style={{ width: `${(p.value / total) * 100}%`, backgroundColor: p.color, minWidth: 4 }}
          />
        ))}
    </div>
  )
}

function OriginBreakdown({
  stats,
  selected,
  onSelect,
}: {
  stats: StatsOut | null
  selected: ServiceOrigin | ''
  onSelect: (origin: ServiceOrigin | '') => void
}) {
  const parts = SERVICE_ORIGINS.map((origin) => ({
    key: origin,
    value: stats?.by_origin[origin] ?? 0,
    color: catalog(origin).color,
    label: catalog(origin).label,
  }))
  const internal = stats?.by_origin.internal_scraper ?? 0
  const extractorParts = EXTRACTORS.map((ex) => ({
    key: ex,
    value: stats?.by_extractor[ex] ?? 0,
    color: catalog(ex).color,
    label: catalog(ex).label,
  }))
  const total = stats?.total_contacts ?? 0

  return (
    <Panel
      title="Origen de los contactos"
      description="Pulsa un origen para filtrar la tabla."
      actions={
        selected ? (
          <Button size="sm" variant="ghost" onClick={() => onSelect('')}>
            Quitar filtro
          </Button>
        ) : null
      }
    >
      <StackedBar parts={parts} />
      <div className="mt-4 grid grid-cols-2 gap-1 sm:grid-cols-3 xl:grid-cols-5">
        {parts.map((p) => {
          const active = selected === p.key
          const pct = total ? Math.round((p.value / total) * 100) : 0
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => onSelect(active ? '' : (p.key as ServiceOrigin))}
              aria-pressed={active}
              className={cn(
                'flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors',
                active ? 'bg-ink-750 ring-1 ring-ink-600' : 'hover:bg-ink-800',
                p.value === 0 && !active && 'opacity-55',
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: p.color }} aria-hidden />
                <span className="truncate text-[13px] text-mist-200">{p.label}</span>
              </span>
              <span className="tabular shrink-0 text-[13px] text-mist-100">
                {fmtNumber(p.value)}
                <span className="ml-1 text-[11.5px] text-mist-500">{pct}%</span>
              </span>
            </button>
          )
        })}
      </div>
      {internal > 0 && (
        <div className="mt-5 border-t border-ink-700/70 pt-4">
          <p className="mb-2.5 text-[13px] text-mist-400">
            Motor interno: servicio que validó cada contacto ({fmtNumber(internal)})
          </p>
          <StackedBar parts={extractorParts} />
          <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
            {extractorParts
              .filter((p) => p.value > 0)
              .map((p) => (
                <span key={p.key} className="flex items-center gap-1.5 text-[12.5px] text-mist-300">
                  <span className="size-2 rounded-full" style={{ backgroundColor: p.color }} aria-hidden />
                  {p.label}
                  <span className="tabular text-mist-500">{fmtNumber(p.value)}</span>
                </span>
              ))}
          </div>
        </div>
      )}
    </Panel>
  )
}

const LIST_LIMIT = 10

function CountList({
  title,
  entries,
  total,
  selected,
  onSelect,
  labelOf,
  prefixOf,
}: {
  title: string
  entries: CountEntry[]
  total: number
  selected: string
  onSelect: (key: string) => void
  labelOf: (key: string) => string
  prefixOf?: (key: string) => string
}) {
  const [expanded, setExpanded] = useState(false)
  const visible = expanded ? entries : entries.slice(0, LIST_LIMIT)
  const max = entries.reduce((m, e) => Math.max(m, e.value), 0)
  return (
    <div className="min-w-0">
      <p className="mb-2 px-2.5 text-[13px] text-mist-400">{title}</p>
      {entries.length === 0 ? (
        <p className="px-2.5 text-[13px] text-mist-500">Sin datos todavía.</p>
      ) : (
        <ul className="space-y-0.5">
          {visible.map((e) => {
            const active = selected === e.key
            const unknown = e.key === UNCLASSIFIED
            const pct = total ? Math.round((e.value / total) * 100) : 0
            const prefix = prefixOf?.(e.key)
            return (
              <li key={e.key}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelect(active ? '' : e.key)}
                  title={`${labelOf(e.key)}: ${fmtNumber(e.value)} contactos (${pct}%)`}
                  className={cn(
                    'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg px-2.5 py-1.5 text-left transition-colors',
                    active ? 'bg-ink-750 ring-1 ring-ink-600' : 'hover:bg-ink-800',
                  )}
                >
                  <span className={cn('flex min-w-0 items-center gap-2 text-[13px]', unknown ? 'text-mist-400' : 'text-mist-200')}>
                    {prefix && <span aria-hidden>{prefix}</span>}
                    <span className="truncate">{labelOf(e.key)}</span>
                  </span>
                  <span className="tabular text-[13px] text-mist-100">
                    {fmtNumber(e.value)}
                    <span className="ml-1 text-[11.5px] text-mist-500">{pct}%</span>
                  </span>
                  <span className="col-span-2 block h-1.5 overflow-hidden rounded-full bg-ink-700/70" aria-hidden>
                    <span
                      className={cn('block h-full rounded-full', unknown ? 'bg-ink-500' : 'bg-signal-400/85')}
                      style={{ width: `${max ? (e.value / max) * 100 : 0}%`, minWidth: 4 }}
                    />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {entries.length > LIST_LIMIT && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1.5 px-2.5 text-[12.5px] text-signal-400 hover:text-signal-300"
        >
          {expanded ? 'Ver menos' : `Ver los ${fmtNumber(entries.length)}`}
        </button>
      )}
    </div>
  )
}

function ClassificationBreakdown({
  stats,
  names,
  country,
  sector,
  onCountry,
  onSector,
}: {
  stats: StatsOut | null
  names: ClassificationCatalog | null | undefined
  country: string
  sector: string
  onCountry: (value: string) => void
  onSector: (value: string) => void
}) {
  const countries = sortedCounts(stats?.by_country)
  const sectors = sortedCounts(stats?.by_sector)
  const total = stats?.total_contacts ?? 0
  const pending = stats?.classification_pending ?? 0
  if (stats && stats.by_country === undefined) return null // backend anterior, sin clasificación
  return (
    <Panel
      title="Clasificación por país y sector"
      description={
        pending > 0
          ? `Clasificando contactos antiguos: faltan ${fmtNumber(pending)}. Pulsa un país o sector para filtrar.`
          : 'Pulsa un país o un sector para filtrar la tabla y la exportación.'
      }
      actions={
        country || sector ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              onCountry('')
              onSector('')
            }}
          >
            Quitar filtros
          </Button>
        ) : null
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <CountList
          title="Por país"
          entries={countries}
          total={total}
          selected={country}
          onSelect={onCountry}
          labelOf={(key) => countryName(key, names)}
          prefixOf={(key) => flagOf(key)}
        />
        <CountList
          title="Por sector"
          entries={sectors}
          total={total}
          selected={sector}
          onSelect={onSector}
          labelOf={(key) => sectorName(key, names)}
        />
      </div>
    </Panel>
  )
}

function ClassificationCell({ contact, names }: { contact: Contact; names: ClassificationCatalog | null | undefined }) {
  if (!contact.country && !contact.sector) {
    return (
      <span className="text-[12.5px] text-mist-500">
        {contact.class_source === null ? 'Clasificando…' : UNCLASSIFIED_LABEL}
      </span>
    )
  }
  const inferred = contact.class_source === 'inferred'
  return (
    <div
      className="flex min-w-0 flex-col items-start gap-0.5"
      title={inferred ? 'Deducido del dominio, el correo, el teléfono o la página' : 'Perfil del agente local'}
    >
      <span className="flex max-w-full items-center gap-1.5 text-[13px] text-mist-100">
        {contact.country ? (
          <>
            {flagOf(contact.country) ? (
              <span aria-hidden>{flagOf(contact.country)}</span>
            ) : (
              <Globe className="size-3.5 shrink-0 text-mist-500" aria-hidden />
            )}
            <span className="truncate">{countryName(contact.country, names)}</span>
          </>
        ) : (
          <span className="text-mist-500">Sin país</span>
        )}
      </span>
      <span className="flex max-w-full items-center gap-1.5 text-[11.5px] text-mist-400">
        <span className="min-w-0 truncate">{contact.sector ? sectorName(contact.sector, names) : 'Sin sector'}</span>
        {contact.prospect_level && (
          <span className="shrink-0 rounded bg-signal-400/12 px-1 text-[11px] font-medium whitespace-nowrap text-signal-300">
            Nivel {contact.prospect_level}
          </span>
        )}
        {inferred && <span className="shrink-0 whitespace-nowrap text-mist-500">· deducido</span>}
      </span>
    </div>
  )
}

function ContactRow({
  contact,
  names,
  onDelete,
}: {
  contact: Contact
  names: ClassificationCatalog | null | undefined
  onDelete: (c: Contact) => void
}) {
  const toast = useToast()
  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast.info(`${label} copiado`, value)
    } catch {
      toast.error('No se pudo copiar al portapapeles')
    }
  }
  return (
    <tr className="group border-t border-ink-700/60 align-middle hover:bg-ink-800/50">
      <td className="max-w-[280px] py-2.5 pr-3 pl-5">
        {contact.email ? (
          <button
            type="button"
            onClick={() => void copy(contact.email!, 'Correo')}
            className="flex max-w-full items-center gap-2 text-left text-mist-100 hover:text-signal-300"
            title="Copiar correo"
          >
            <Mail className="size-3.5 shrink-0 text-mist-500" aria-hidden />
            <span className="truncate">{contact.email}</span>
          </button>
        ) : (
          <span className="text-mist-500">—</span>
        )}
      </td>
      <td className="py-2.5 pr-3 whitespace-nowrap">
        {contact.phone ? (
          <button
            type="button"
            onClick={() => void copy(contact.phone!, 'Teléfono')}
            className="tabular flex items-center gap-2 text-mist-100 hover:text-signal-300"
            title="Copiar teléfono"
          >
            <Phone className="size-3.5 shrink-0 text-mist-500" aria-hidden />
            {contact.phone}
          </button>
        ) : (
          <span className="text-mist-500">—</span>
        )}
      </td>
      <td className="py-2.5 pr-3">
        <div className="flex flex-col items-start gap-1">
          <OriginChip value={contact.service_origin} />
          {contact.extracted_by && (
            <span className="text-[11.5px] text-mist-500">vía {catalog(contact.extracted_by).label}</span>
          )}
        </div>
      </td>
      <td className="w-[220px] max-w-[220px] py-2.5 pr-3">
        <ClassificationCell contact={contact} names={names} />
      </td>
      <td className="max-w-[220px] py-2.5 pr-3">
        {contact.source_url ? (
          <a
            href={contact.source_url}
            target="_blank"
            rel="noreferrer noopener"
            className="flex max-w-full items-center gap-1.5 text-mist-300 hover:text-mist-100"
            title={contact.source_url}
          >
            <span className="truncate">{hostOf(contact.source_url)}</span>
            <ExternalLink className="size-3 shrink-0 opacity-0 group-hover:opacity-100" aria-hidden />
          </a>
        ) : (
          <span className="text-mist-500">—</span>
        )}
      </td>
      <td className="max-w-[160px] py-2.5 pr-3">
        <span className="block truncate text-[12.5px] text-mist-400" title={contact.batch_id ?? ''}>
          {contact.batch_id ?? '—'}
        </span>
      </td>
      <td className="py-2.5 pr-3 whitespace-nowrap text-mist-400" title={fmtDateTime(contact.created_at)}>
        {fmtRelative(contact.created_at)}
      </td>
      <td className="py-2.5 pr-4 text-right">
        <div className="flex justify-end opacity-60 group-hover:opacity-100">
          <IconButton
            icon={Copy}
            label="Copiar contacto"
            onClick={() => void copy([contact.email, contact.phone].filter(Boolean).join(', '), 'Contacto')}
          />
          <IconButton icon={Trash} label="Eliminar contacto" tone="danger" onClick={() => onDelete(contact)} />
        </div>
      </td>
    </tr>
  )
}

export default function ContactsView({ active }: { active: boolean }) {
  const toast = useToast()
  const { dataVersion, scrape, meta } = useApp()
  const names = meta?.classification
  const [stats, setStats] = useState<StatsOut | null>(null)
  const [page, setPage] = useState<ContactPage | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearchState] = useState('')
  const [origin, setOriginState] = useState<ServiceOrigin | ''>('')
  const [has, setHasState] = useState<HasFilter | ''>('')
  const [country, setCountryState] = useState('')
  const [sector, setSectorState] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const [pageSize, setPageSizeState] = useState(25)
  const [exporting, setExporting] = useState<'csv' | 'json' | null>(null)
  const [toDelete, setToDelete] = useState<Contact | null>(null)
  const [deleting, setDeleting] = useState(false)
  const q = useDebounced(search.trim(), 250)

  // Cualquier cambio de filtro vuelve a la primera página
  const setSearch = (value: string) => {
    setSearchState(value)
    setPageNumber(1)
  }
  const setOrigin = (value: ServiceOrigin | '') => {
    setOriginState(value)
    setPageNumber(1)
  }
  const setHas = (value: HasFilter | '') => {
    setHasState(value)
    setPageNumber(1)
  }
  const setCountry = (value: string) => {
    setCountryState(value)
    setPageNumber(1)
  }
  const setSector = (value: string) => {
    setSectorState(value)
    setPageNumber(1)
  }
  const setPageSize = (value: number) => {
    setPageSizeState(value)
    setPageNumber(1)
  }

  const loadStats = useCallback(async () => {
    try {
      setStats(await api.stats())
    } catch {
      /* el error principal se muestra con la tabla */
    }
  }, [])

  const loadContacts = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.contacts({
        page: pageNumber,
        page_size: pageSize,
        q,
        service_origin: origin,
        has,
        country,
        sector,
      })
      setPage(data)
      setError(null)
      if (data.page > data.pages && data.pages >= 1) setPageNumber(data.pages)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [pageNumber, pageSize, q, origin, has, country, sector])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- carga inicial desde el backend
    if (active) void loadContacts()
  }, [active, loadContacts, dataVersion])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- carga inicial desde el backend
    if (active) void loadStats()
  }, [active, loadStats, dataVersion])

  // Mientras el motor interno trabaja, la base crece: refresco ligero
  const running = Boolean(scrape?.is_running)
  usePolling(
    async () => {
      await Promise.all([loadStats(), loadContacts()])
    },
    running ? 4000 : 15000,
    active,
  )

  const exportAs = async (format: 'csv' | 'json') => {
    setExporting(format)
    try {
      const name = await downloadExport(format, { q, service_origin: origin, has, country, sector })
      toast.success('Exportación descargada', name)
    } catch (err) {
      toast.error('No se pudo exportar', errorMessage(err))
    } finally {
      setExporting(null)
    }
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    setDeleting(true)
    try {
      await api.deleteContact(toDelete.id)
      toast.success('Contacto eliminado')
      setToDelete(null)
      await Promise.all([loadContacts(), loadStats()])
    } catch (err) {
      toast.error('No se pudo eliminar', errorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  const filtersActive = Boolean(q || origin || has || country || sector)
  const countryOptions = sortedCounts(stats?.by_country)
  const sectorOptions = sortedCounts(stats?.by_sector)
  // El filtro elegido sigue en la lista aunque el desglose aún no lo traiga
  if (country && !countryOptions.some((o) => o.key === country)) countryOptions.push({ key: country, value: 0 })
  if (sector && !sectorOptions.some((o) => o.key === sector)) sectorOptions.push({ key: sector, value: 0 })
  const classified = stats?.by_country !== undefined

  return (
    <div className="space-y-6">
      <ViewHeader
        title="Base de datos común"
        description="Correos y teléfonos públicos del motor interno y de los agentes externos, sin duplicados."
        actions={
          <>
            <Button icon={Download} loading={exporting === 'csv'} onClick={() => void exportAs('csv')}>
              Exportar CSV
            </Button>
            <Button icon={Download} loading={exporting === 'json'} onClick={() => void exportAs('json')}>
              Exportar JSON
            </Button>
          </>
        }
      />

      <section className="grid grid-cols-2 gap-x-5 gap-y-3 rounded-2xl bg-ink-850 px-5 py-4 ring-1 ring-ink-700/80 lg:grid-cols-4 lg:gap-x-0 lg:divide-x lg:divide-ink-700/70 lg:py-5">
        <Metric
          label="Total contactos"
          value={stats?.total_contacts}
          detail={stats ? `${fmtNumber(stats.last_24h_contacts)} en las últimas 24 h` : 'Cargando…'}
        />
        <Metric
          label="Correos únicos"
          value={stats?.unique_emails}
          detail={stats ? `${fmtNumber(stats.contacts_with_email)} registros con correo` : ''}
        />
        <Metric
          label="Teléfonos únicos"
          value={stats?.unique_phones}
          detail={stats ? `${fmtNumber(stats.contacts_with_both)} con correo y teléfono` : ''}
        />
        <Metric
          label="Servicios activos"
          value={stats?.active_services}
          detail={
            stats
              ? `${fmtNumber(stats.available_services)} disponibles, ${fmtNumber(stats.exhausted_services)} agotados`
              : ''
          }
        />
      </section>

      <OriginBreakdown stats={stats} selected={origin} onSelect={setOrigin} />

      <ClassificationBreakdown
        stats={stats}
        names={names}
        country={country}
        sector={sector}
        onCountry={setCountry}
        onSector={setSector}
      />

      <Panel bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-2 px-5 py-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-mist-500" aria-hidden />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por correo, teléfono o URL"
              aria-label="Buscar contactos"
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <Select
              value={origin}
              onChange={(e) => setOrigin(e.target.value as ServiceOrigin | '')}
              aria-label="Filtrar por origen"
              className="w-44"
            >
              <option value="">Todos los orígenes</option>
              {SERVICE_ORIGINS.map((o) => (
                <option key={o} value={o}>
                  {catalog(o).label}
                </option>
              ))}
            </Select>
            <Select
              value={has}
              onChange={(e) => setHas(e.target.value as HasFilter | '')}
              aria-label="Filtrar por tipo de dato"
              className="w-40"
            >
              <option value="">Correo o teléfono</option>
              <option value="email">Con correo</option>
              <option value="phone">Con teléfono</option>
              <option value="both">Con ambos</option>
            </Select>
            {classified && (
              <>
                <Select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  aria-label="Filtrar por país"
                  className="w-44"
                >
                  <option value="">Todos los países</option>
                  {countryOptions.map((o) => (
                    <option key={o.key} value={o.key}>
                      {countryName(o.key, names)}
                    </option>
                  ))}
                </Select>
                <Select
                  value={sector}
                  onChange={(e) => setSector(e.target.value)}
                  aria-label="Filtrar por sector"
                  className="w-48"
                >
                  <option value="">Todos los sectores</option>
                  {sectorOptions.map((o) => (
                    <option key={o.key} value={o.key}>
                      {sectorName(o.key, names)}
                    </option>
                  ))}
                </Select>
              </>
            )}
          </div>
          <IconButton
            icon={RefreshCw}
            label="Recargar"
            loading={loading}
            onClick={() => void Promise.all([loadContacts(), loadStats()])}
          />
        </div>

        {error ? (
          <EmptyState icon={<Database className="size-7" />} title="No se pudieron cargar los contactos">
            {error}
          </EmptyState>
        ) : page && page.items.length === 0 ? (
          <EmptyState
            icon={<Database className="size-7" />}
            title={filtersActive ? 'Ningún contacto coincide con los filtros' : 'La base de datos está vacía'}
            action={
              filtersActive ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setSearch('')
                    setOrigin('')
                    setHas('')
                    setCountry('')
                    setSector('')
                  }}
                >
                  Limpiar filtros
                </Button>
              ) : null
            }
          >
            {filtersActive
              ? 'Prueba con otro término o quita los filtros de origen, país o sector.'
              : 'Carga URLs en Scraping o conecta un agente desde Webhook para empezar a recibir contactos.'}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-[13.5px]">
              <thead>
                <tr className="text-left text-[12.5px] text-mist-400">
                  <th className="py-2 pr-3 pl-5 font-medium">Correo</th>
                  <th className="py-2 pr-3 font-medium">Teléfono</th>
                  <th className="py-2 pr-3 font-medium">Origen</th>
                  <th className="py-2 pr-3 font-medium">País y sector</th>
                  <th className="py-2 pr-3 font-medium">Fuente</th>
                  <th className="py-2 pr-3 font-medium">Lote</th>
                  <th className="py-2 pr-3 font-medium">Recibido</th>
                  <th className="py-2 pr-4">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody className={cn(loading && 'opacity-70 transition-opacity')}>
                {page?.items.map((c) => (
                  <ContactRow key={c.id} contact={c} names={names} onDelete={setToDelete} />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {page && page.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-700/70 px-5 py-3 text-[13px] text-mist-400">
            <span className="tabular">
              {fmtNumber((page.page - 1) * page.page_size + 1)}–
              {fmtNumber(Math.min(page.page * page.page_size, page.total))} de {fmtNumber(page.total)}
            </span>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 whitespace-nowrap">
                Por página
                <Select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="h-8 w-20"
                  aria-label="Contactos por página"
                >
                  {PAGE_SIZES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              </label>
              <IconButton
                icon={ChevronLeft}
                label="Página anterior"
                disabled={page.page <= 1}
                onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
              />
              <span className="tabular min-w-[64px] text-center text-mist-200">
                {page.page} / {page.pages}
              </span>
              <IconButton
                icon={ChevronRight}
                label="Página siguiente"
                disabled={page.page >= page.pages}
                onClick={() => setPageNumber((p) => Math.min(page.pages, p + 1))}
              />
            </div>
          </div>
        )}
      </Panel>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Eliminar contacto"
        description={
          <>
            Se eliminará <strong className="text-mist-100">{toDelete?.email ?? toDelete?.phone}</strong> de la base de
            datos común. Si vuelve a llegar, se guardará de nuevo.
          </>
        }
        confirmLabel="Eliminar contacto"
        busy={deleting}
        onConfirm={confirmDelete}
        onClose={() => setToDelete(null)}
      />
    </div>
  )
}
