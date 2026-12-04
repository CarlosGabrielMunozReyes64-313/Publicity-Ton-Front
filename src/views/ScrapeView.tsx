import {
  ArrowRight,
  Ban,
  CircleCheck,
  CircleX,
  Clock,
  FileText,
  Hourglass,
  LoaderCircle,
  Play,
  Radar,
  Repeat,
  Send,
  Shuffle,
  Square,
  TriangleExclamationPoint,
  Upload,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../components/ui/Button'
import { Field, Input, Textarea } from '../components/ui/Field'
import { OriginChip, ServiceGlyph } from '../components/ui/OriginChip'
import { EmptyState, Panel, ProgressBar, ViewHeader } from '../components/ui/Panel'
import { Toggle } from '../components/ui/Toggle'
import { useToast } from '../components/ui/Toast'
import { cn } from '../components/ui/cn'
import { useApp } from '../lib/AppContext'
import { api, errorMessage } from '../lib/api'
import { catalog } from '../lib/catalog'
import { fmtDuration, fmtNumber, fmtTime, hostOf, parseUrlList, pathOf, pluralize } from '../lib/format'
import type { BatchItem, ItemState, JobStatus, RotationMode, ScrapeStatus } from '../types/api'

const STATUS_LABEL: Record<JobStatus, { label: string; tone: string }> = {
  idle: { label: 'Sin trabajos', tone: 'bg-ink-700 text-mist-300' },
  running: { label: 'En ejecución', tone: 'bg-signal-400/15 text-signal-300' },
  stopping: { label: 'Deteniendo', tone: 'bg-signal-400/15 text-signal-300' },
  completed: { label: 'Completado', tone: 'bg-ok-400/12 text-ok-400' },
  stopped: { label: 'Detenido', tone: 'bg-ink-700 text-mist-200' },
  exhausted: { label: 'Sin servicios disponibles', tone: 'bg-bad-400/12 text-bad-400' },
  failed: { label: 'Error', tone: 'bg-bad-400/12 text-bad-400' },
}

const ITEM_STATE: Record<ItemState, { label: string; icon: LucideIcon; className: string; spin?: boolean }> = {
  queued: { label: 'En cola', icon: Hourglass, className: 'bg-ink-800/50 text-mist-400 border border-dashed border-ink-600' },
  fetching: { label: 'Descargando', icon: LoaderCircle, className: 'bg-info-400/10 text-info-400 ring-info-400/30 ring-1 ring-inset', spin: true },
  extracting: { label: 'Extrayendo', icon: LoaderCircle, className: 'bg-signal-400/10 text-signal-300 ring-signal-400/35 ring-1 ring-inset', spin: true },
  done: { label: 'Completada', icon: CircleCheck, className: 'bg-ok-400/10 text-ok-400 ring-ok-400/30 ring-1 ring-inset' },
  failed: { label: 'Fallida', icon: CircleX, className: 'bg-bad-400/10 text-bad-400 ring-bad-400/30 ring-1 ring-inset' },
  requeued: { label: 'Reasignada', icon: Repeat, className: 'bg-signal-400/10 text-signal-400 ring-signal-400/30 ring-1 ring-inset' },
  delegated: { label: 'Delegada', icon: Send, className: 'bg-[#b26bff]/10 text-[#c79bff] ring-[#b26bff]/30 ring-1 ring-inset' },
}

function StatusBadge({ status }: { status: JobStatus }) {
  const entry = STATUS_LABEL[status]
  return (
    <span className={cn('inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium', entry.tone)}>
      {(status === 'running' || status === 'stopping') && (
        <span className="size-1.5 animate-pulse-soft rounded-full bg-current" aria-hidden />
      )}
      {entry.label}
    </span>
  )
}

function Counter({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[12.5px] text-mist-400">{label}</p>
      <p className={cn('tabular mt-0.5 text-[20px] leading-tight font-semibold tracking-[-0.02em]', tone ?? 'text-mist-100')}>
        {fmtNumber(value)}
      </p>
    </div>
  )
}

function BatchSlot({ item, index }: { item: BatchItem | null; index: number }) {
  if (!item) {
    return (
      <div className="flex h-[74px] items-center justify-center rounded-xl text-[12px] text-ink-500 ring-1 ring-ink-700/70 ring-inset">
        {index + 1}
      </div>
    )
  }
  const state = ITEM_STATE[item.state]
  const Icon = state.icon
  return (
    <div
      className={cn('flex h-[74px] min-w-0 flex-col justify-between rounded-xl px-3 py-2.5', state.className)}
      title={`${item.url}${item.error ? `\n${item.error}` : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[12px] font-medium">
          <Icon className={cn('size-3.5', state.spin && 'animate-spin')} aria-hidden />
          {state.label}
        </span>
        {item.state === 'done' && (
          <span className="tabular text-[12px] font-semibold">+{item.saved}</span>
        )}
      </div>
      <div className="min-w-0">
        <p className="truncate text-[12.5px] text-mist-100">{hostOf(item.url)}</p>
        <p className="truncate text-[11.5px] text-mist-500">
          {item.state === 'done' && item.duplicates
            ? `${item.duplicates} duplicado${item.duplicates === 1 ? '' : 's'}`
            : item.error ?? (pathOf(item.url) || '/')}
        </p>
      </div>
    </div>
  )
}

function CurrentBatchPanel({ status }: { status: ScrapeStatus }) {
  const batch = status.current_batch
  const service = batch?.service ?? status.current_service
  const entry = catalog(service?.service_type)
  const size = Math.max(batch?.size ?? 0, status.settings?.batch_size ?? 10)
  const slots = Array.from({ length: size }, (_, i) => batch?.items[i] ?? null)

  return (
    <section
      className="relative overflow-hidden rounded-2xl bg-ink-850 ring-1 ring-ink-700/80"
      style={{ boxShadow: `inset 0 1px 0 color-mix(in oklab, ${entry.color} 40%, transparent)` }}
    >
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 pt-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <ServiceGlyph value={service?.service_type} size={44} />
          <div className="min-w-0">
            <p className="text-[12.5px] text-mist-400">Servicio en turno</p>
            <p className="truncate text-[18px] leading-tight font-semibold tracking-[-0.01em]" style={{ color: entry.color }}>
              {service?.name ?? 'Preparando lote…'}
            </p>
            <p className="truncate text-[12.5px] text-mist-500">
              {entry.label}
              {service?.model_name ? `, modelo ${service.model_name}` : ''}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="tabular text-[26px] leading-none font-semibold tracking-[-0.03em] text-mist-100">
            #{status.batch_number}
          </p>
          <p className="mt-1 text-[12.5px] text-mist-500">
            lote de {batch?.size ?? '—'} {batch?.size === 1 ? 'tarea' : 'tareas'} concurrentes
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 p-5 sm:grid-cols-5">
        {slots.map((item, i) => (
          <BatchSlot key={item?.url ?? `slot-${i}`} item={item} index={i} />
        ))}
      </div>
    </section>
  )
}

function TurnTrack({ status }: { status: ScrapeStatus | null }) {
  const { services } = useApp()
  const track = useRef<HTMLOListElement>(null)
  const ids = status?.settings?.service_ids
  const pool = services.filter((s) => !ids || ids.includes(s.id))
  const currentId = status?.is_running ? status.current_service?.id : null
  const usesRegex = status?.is_running && status.current_service?.service_type === 'regex'

  // Mantiene visible la estación del servicio en turno
  useEffect(() => {
    const list = track.current
    const node = list?.querySelector<HTMLElement>('[data-current="true"]')
    if (!list || !node) return
    const left = node.offsetLeft - list.offsetLeft
    if (left < list.scrollLeft || left + node.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollTo({ left: Math.max(0, left - 16), behavior: 'smooth' })
    }
  }, [currentId, usesRegex])

  if (!pool.length) {
    return (
      <p className="text-[13px] text-mist-400">
        No hay servicios configurados: el motor usará el extractor regex interno.
      </p>
    )
  }
  return (
    <ol ref={track} className="flex gap-2 overflow-x-auto pb-1" aria-label="Orden de turnos">
      {pool.map((svc, index) => {
        const entry = catalog(svc.service_type)
        const current = currentId === svc.id
        return (
          <li
            key={svc.id}
            data-current={current}
            className={cn(
              'flex min-w-[150px] shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 ring-1 ring-inset',
              current ? 'bg-ink-750' : 'bg-ink-800/60 ring-ink-700',
              svc.status !== 'active' && 'opacity-60',
            )}
            style={current ? { boxShadow: `inset 0 0 0 1.5px ${entry.color}` } : undefined}
          >
            <span className="tabular w-4 text-[12px] text-mist-500">{index + 1}</span>
            <ServiceGlyph value={svc.service_type} size={28} />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium text-mist-100">{svc.name}</span>
              <span
                className={cn(
                  'block text-[11.5px]',
                  svc.status === 'exhausted' ? 'text-bad-400' : current ? 'text-signal-300' : 'text-mist-500',
                )}
              >
                {current
                  ? 'Ejecutando lote'
                  : svc.status === 'exhausted'
                    ? 'Cuota agotada'
                    : svc.status === 'inactive'
                      ? 'Inactivo'
                      : `${fmtNumber(svc.requests_count)} peticiones hoy`}
              </span>
            </span>
          </li>
        )
      })}
      {(usesRegex || status?.settings?.fallback_to_regex !== false) && (
        <li
          data-current={Boolean(usesRegex)}
          className={cn(
            'flex min-w-[150px] shrink-0 items-center gap-2.5 rounded-xl border border-dashed border-ink-600 px-3 py-2.5',
            usesRegex ? 'bg-ink-750' : 'bg-transparent',
          )}
        >
          <ServiceGlyph value="regex" size={28} />
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-medium text-mist-200">Regex interno</span>
            <span className={cn('block text-[11.5px]', usesRegex ? 'text-signal-300' : 'text-mist-500')}>
              {usesRegex ? 'Ejecutando lote' : 'Respaldo si se agotan'}
            </span>
          </span>
        </li>
      )}
    </ol>
  )
}

function RotationLog({ status }: { status: ScrapeStatus }) {
  if (!status.rotations.length) {
    return <p className="text-[13px] text-mist-400">Aún no hay cambios de servicio en este trabajo.</p>
  }
  return (
    <ul className="max-h-[300px] space-y-1.5 overflow-y-auto pr-1">
      {status.rotations.map((rot, i) => {
        const auto = rot.kind === 'auto'
        return (
          <li
            key={`${rot.at}-${i}`}
            className={cn('rounded-lg px-3 py-2 text-[13px]', auto ? 'bg-bad-400/8 ring-1 ring-bad-400/20' : 'bg-ink-800/60')}
          >
            <div className="flex flex-wrap items-center gap-2">
              {auto ? (
                <TriangleExclamationPoint className="size-3.5 text-bad-400" aria-hidden />
              ) : (
                <Shuffle className="size-3.5 text-mist-500" aria-hidden />
              )}
              <span className="font-medium" style={{ color: catalog(rot.from_service?.service_type).color }}>
                {rot.from_service?.name ?? '—'}
              </span>
              <ArrowRight className="size-3.5 text-mist-500" aria-hidden />
              <span className="font-medium" style={{ color: catalog(rot.to_service?.service_type).color }}>
                {rot.to_service?.name ?? 'sin servicio'}
              </span>
              <span className="ml-auto text-[12px] text-mist-500">
                lote #{rot.batch_number}, {fmtTime(rot.at)}
              </span>
            </div>
            {auto && <p className="mt-1 line-clamp-2 text-[12.5px] text-mist-400">{rot.reason}</p>}
          </li>
        )
      })}
    </ul>
  )
}

const LEVEL_TONE = {
  info: 'text-mist-300',
  warning: 'text-signal-300',
  error: 'text-bad-400',
  success: 'text-ok-400',
} as const

export default function ScrapeView({ active, onOpenServices }: { active: boolean; onOpenServices: () => void }) {
  const toast = useToast()
  const { scrape: status, setScrape, refreshScrape, services, meta, refreshServices } = useApp()
  const [rawUrls, setRawUrls] = useState('')
  const [batchSizeChoice, setBatchSize] = useState<number | null>(null)
  const [useAi, setUseAi] = useState(true)
  const [fallback, setFallback] = useState(true)
  const [robotsChoice, setRobots] = useState<boolean | null>(null)
  const [rotation, setRotation] = useState<RotationMode>('round_robin')
  const [excluded, setExcluded] = useState<Set<number>>(new Set())
  const [starting, setStarting] = useState(false)
  const [stopping, setStopping] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const previous = useRef<ScrapeStatus | null>(null)

  useEffect(() => {
    if (active) {
      void refreshScrape()
      void refreshServices()
    }
  }, [active, refreshScrape, refreshServices])

  // Aviso al terminar el trabajo
  useEffect(() => {
    const prev = previous.current
    if (prev?.is_running && status && !status.is_running && prev.job_id === status.job_id) {
      if (status.status === 'completed') toast.success('Scraping completado', status.message ?? undefined)
      else if (status.status === 'stopped') toast.info('Scraping detenido', status.message ?? undefined)
      else toast.error('El scraping terminó sin completar', status.message ?? undefined)
    }
    previous.current = status
  }, [status, toast])

  const batchSize = batchSizeChoice ?? meta?.defaults.batch_size ?? 10
  const robots = robotsChoice ?? meta?.defaults.respect_robots_txt ?? true
  const parsed = useMemo(() => parseUrlList(rawUrls), [rawUrls])
  const activeServices = services.filter((s) => s.is_active)
  const selectedIds = activeServices.filter((s) => !excluded.has(s.id)).map((s) => s.id)
  const running = Boolean(status?.is_running)
  const maxBatch = meta?.defaults.max_batch_size ?? 50

  const loadFile = async (file: File) => {
    const text = await file.text()
    setRawUrls((current) => (current.trim() ? `${current.trim()}\n${text}` : text))
    toast.info('Archivo cargado', file.name)
  }

  const start = async () => {
    if (!parsed.valid.length) {
      toast.error('Añade al menos una URL válida', 'Una URL por línea; se acepta con o sin https://')
      return
    }
    setStarting(true)
    try {
      const response = await api.scrapeStart({
        urls: parsed.valid,
        batch_size: batchSize,
        use_ai: useAi,
        fallback_to_regex: fallback,
        respect_robots_txt: robots,
        rotation_mode: rotation,
        service_ids: useAi && excluded.size ? selectedIds : null,
      })
      setScrape(response.status)
      toast.success(
        'Scraping iniciado',
        `${pluralize(response.accepted, 'URL')} en lotes de ${batchSize}${response.discarded ? `, ${response.discarded} descartadas` : ''}.`,
      )
    } catch (err) {
      toast.error('No se pudo iniciar', errorMessage(err))
    } finally {
      setStarting(false)
    }
  }

  const stop = async () => {
    setStopping(true)
    try {
      setScrape(await api.scrapeStop())
      toast.info('Deteniendo', 'Se termina el lote en curso y se conserva el resto de la cola.')
    } catch (err) {
      toast.error('No se pudo detener', errorMessage(err))
    } finally {
      setStopping(false)
    }
  }

  const loadPending = async () => {
    try {
      const pending = await api.scrapePending()
      setRawUrls(pending.urls.join('\n'))
      toast.info('Pendientes cargadas', `${pluralize(pending.urls.length, 'URL')} listas para reanudar.`)
    } catch (err) {
      toast.error('No se pudieron cargar las pendientes', errorMessage(err))
    }
  }

  const showMonitor = status && status.status !== 'idle'

  return (
    <div className="space-y-6">
      <ViewHeader
        title="Centro de scraping"
        description="Pega URLs públicas: el motor las reparte en lotes de 10 tareas concurrentes y rota al siguiente servicio cuando uno alcanza su límite."
      />

      <div className="grid items-start gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
        {/* Formulario */}
        <Panel title="Nueva carga">
          <div className="space-y-5">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="urls" className="text-[13px] font-medium text-mist-200">
                  URLs
                </label>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" icon={Upload} onClick={() => fileInput.current?.click()}>
                    Archivo
                  </Button>
                  {rawUrls && (
                    <Button size="sm" variant="ghost" icon={X} onClick={() => setRawUrls('')}>
                      Vaciar
                    </Button>
                  )}
                </div>
                <input
                  ref={fileInput}
                  type="file"
                  accept=".txt,.csv,text/plain,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void loadFile(file)
                    e.target.value = ''
                  }}
                />
              </div>
              <Textarea
                id="urls"
                rows={11}
                value={rawUrls}
                onChange={(e) => setRawUrls(e.target.value)}
                placeholder={'https://empresa.com/contacto\notra-empresa.co\nhttps://directorio.org/sedes'}
                spellCheck={false}
                className="font-mono text-[12.5px]"
              />
              <p className="mt-1.5 flex flex-wrap gap-x-3 text-[12.5px] text-mist-400">
                <span className={parsed.valid.length ? 'text-mist-200' : undefined}>
                  {pluralize(parsed.valid.length, 'URL válida', 'URLs válidas')}
                </span>
                {parsed.duplicates > 0 && <span>{pluralize(parsed.duplicates, 'repetida')}</span>}
                {parsed.invalid > 0 && <span className="text-bad-400">{pluralize(parsed.invalid, 'no válida', 'no válidas')}</span>}
                {parsed.valid.length > 0 && (
                  <span>≈ {pluralize(Math.ceil(parsed.valid.length / Math.max(1, batchSize)), 'lote')}</span>
                )}
              </p>
            </div>

            <Field label="Tareas por lote" htmlFor="batch" hint={`Concurrencia por servicio en turno. Por defecto 10, máximo ${maxBatch}.`}>
              <Input
                id="batch"
                type="number"
                min={1}
                max={maxBatch}
                value={batchSize}
                onChange={(e) => setBatchSize(Math.max(1, Math.min(maxBatch, Number(e.target.value) || 1)))}
                className="tabular w-28"
              />
            </Field>

            <fieldset>
              <legend className="mb-1.5 text-[13px] font-medium text-mist-200">Turnos</legend>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-ink-950/60 p-1 ring-1 ring-ink-700">
                {(
                  [
                    { id: 'round_robin', label: 'Rotar cada lote', icon: Shuffle },
                    { id: 'sticky', label: 'Fijo hasta agotar', icon: Repeat },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={rotation === opt.id}
                    onClick={() => setRotation(opt.id)}
                    className={cn(
                      'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[13px] font-medium transition-colors',
                      rotation === opt.id ? 'bg-ink-750 text-mist-100 ring-1 ring-ink-600' : 'text-mist-400 hover:text-mist-200',
                    )}
                  >
                    <opt.icon className="size-3.5" aria-hidden />
                    {opt.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="space-y-3.5">
              <Toggle
                id="use-ai"
                checked={useAi}
                onChange={setUseAi}
                label="Validar con servicios de IA"
                description="Si se desactiva, solo se usa el extractor regex interno."
              />
              <Toggle
                id="fallback"
                checked={fallback}
                onChange={setFallback}
                disabled={!useAi}
                label="Continuar con regex si se agotan"
                description="Si no, el trabajo se pausa y conserva la cola."
              />
              <Toggle
                id="robots"
                checked={robots}
                onChange={setRobots}
                label="Respetar robots.txt"
                description="Omite las páginas que el sitio no permite rastrear."
              />
            </div>

            {useAi && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[13px] font-medium text-mist-200">Servicios en la rotación</span>
                  <button type="button" onClick={onOpenServices} className="text-[12.5px] text-signal-400 hover:text-signal-300">
                    Gestionar
                  </button>
                </div>
                {activeServices.length === 0 ? (
                  <p className="rounded-lg bg-ink-800/60 px-3 py-2.5 text-[12.5px] text-mist-400">
                    No hay servicios activos. Añade Gemini, n8n u otro agente en Servicios, o se usará regex.
                  </p>
                ) : (
                  <ul className="max-h-48 space-y-1 overflow-y-auto">
                    {activeServices.map((svc) => {
                      const checked = !excluded.has(svc.id)
                      return (
                        <li key={svc.id}>
                          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-ink-800">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setExcluded((set) => {
                                  const next = new Set(set)
                                  if (next.has(svc.id)) next.delete(svc.id)
                                  else next.add(svc.id)
                                  return next
                                })
                              }
                              className="size-4 accent-[#f5b841]"
                            />
                            <span className="min-w-0 flex-1 truncate text-[13px] text-mist-100">{svc.name}</span>
                            <OriginChip value={svc.service_type} />
                            {svc.status === 'exhausted' && <span className="text-[11.5px] text-bad-400">agotado</span>}
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )}

            {running ? (
              <Button variant="danger" icon={Square} loading={stopping} onClick={() => void stop()} className="w-full" disabled={status?.status === 'stopping'}>
                {status?.status === 'stopping' ? 'Deteniendo…' : 'Detener tras el lote actual'}
              </Button>
            ) : (
              <Button
                variant="primary"
                icon={Play}
                loading={starting}
                onClick={() => void start()}
                disabled={!parsed.valid.length || (useAi && activeServices.length > 0 && selectedIds.length === 0 && !fallback)}
                className="w-full"
              >
                Iniciar scraping
              </Button>
            )}
          </div>
        </Panel>

        {/* Monitor */}
        <div className="min-w-0 space-y-6">
          {!showMonitor ? (
            <Panel>
              <EmptyState icon={<Radar className="size-8" />} title="El monitor se activa al iniciar un trabajo">
                Verás el servicio que ejecuta cada lote de 10, el estado de cada URL, las rotaciones automáticas y los
                contactos guardados. Se actualiza cada 2 segundos.
              </EmptyState>
              <div className="border-t border-ink-700/70 pt-4">
                <p className="mb-3 text-[13px] text-mist-400">Orden de turnos configurado</p>
                <TurnTrack status={status} />
              </div>
            </Panel>
          ) : (
            <>
              <Panel bodyClassName="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusBadge status={status.status} />
                    <span className="flex items-center gap-1.5 text-[13px] text-mist-400">
                      <Clock className="size-3.5" aria-hidden />
                      {fmtDuration(status.elapsed_seconds)}
                    </span>
                    {status.job_id && <span className="text-[12.5px] text-mist-500">Trabajo {status.job_id}</span>}
                  </div>
                  {status.settings && (
                    <span className="text-[12.5px] text-mist-500">
                      Lotes de {status.settings.batch_size},{' '}
                      {status.settings.rotation_mode === 'round_robin' ? 'rotación por lote' : 'fijo hasta agotar'}
                      {status.settings.use_ai ? '' : ', solo regex'}
                    </span>
                  )}
                </div>
                <div className="mt-5 flex items-end justify-between gap-4">
                  <p className="tabular text-[40px] leading-none font-semibold tracking-[-0.04em]">
                    {Math.round(status.progress)}
                    <span className="text-[22px] text-mist-400">%</span>
                  </p>
                  <p className="tabular text-right text-[13px] text-mist-400">
                    {fmtNumber(status.total - status.pending)} de {fmtNumber(status.total)} URLs
                  </p>
                </div>
                <ProgressBar value={status.progress} className="mt-3" />
                <div className="mt-5 grid grid-cols-3 gap-x-4 gap-y-4 sm:grid-cols-5">
                  <Counter label="Pendientes" value={status.pending} />
                  <Counter label="En curso" value={status.in_progress} tone="text-signal-300" />
                  <Counter label="Completadas" value={status.processed} tone="text-ok-400" />
                  <Counter label="Fallidas" value={status.failed} tone={status.failed ? 'text-bad-400' : undefined} />
                  <Counter label="Delegadas" value={status.delegated} />
                </div>
                <div className="mt-5 grid grid-cols-3 gap-4 border-t border-ink-700/70 pt-4">
                  <Counter label="Contactos encontrados" value={status.contacts_found} />
                  <Counter label="Nuevos guardados" value={status.saved} tone="text-signal-300" />
                  <Counter label="Duplicados omitidos" value={status.ignored_duplicates} />
                </div>
                {status.message && !status.is_running && (
                  <div
                    className={cn(
                      'mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-[13px]',
                      status.status === 'completed' ? 'bg-ok-400/8 text-ok-400' : 'bg-signal-400/8 text-signal-300',
                    )}
                  >
                    <span>{status.message}</span>
                    {status.pending > 0 && status.pending_preview.length > 0 && (
                      <Button size="sm" onClick={() => void loadPending()}>
                        Cargar pendientes en el formulario
                      </Button>
                    )}
                  </div>
                )}
              </Panel>

              {status.is_running && <CurrentBatchPanel status={status} />}

              <Panel
                title="Turno de servicios"
                description={`${pluralize(status.rotations_count, 'rotación automática', 'rotaciones automáticas')} y ${pluralize(
                  status.turn_changes,
                  'cambio de turno',
                  'cambios de turno',
                )}`}
              >
                <TurnTrack status={status} />
                <div className="mt-5">
                  <RotationLog status={status} />
                </div>
              </Panel>

              <div className="grid gap-6 2xl:grid-cols-2">
                <Panel title="Uso por servicio" bodyClassName="p-0 pt-2">
                  {status.service_usage.length === 0 ? (
                    <p className="px-5 pb-5 text-[13px] text-mist-400">Sin lotes procesados todavía.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[420px] text-[13px]">
                        <thead>
                          <tr className="text-left text-[12.5px] text-mist-400">
                            <th className="py-2 pr-3 pl-5 font-medium">Servicio</th>
                            <th className="py-2 pr-3 text-right font-medium">Lotes</th>
                            <th className="py-2 pr-3 text-right font-medium">URLs</th>
                            <th className="py-2 pr-3 text-right font-medium">Guardados</th>
                            <th className="py-2 pr-5 text-right font-medium">Errores</th>
                          </tr>
                        </thead>
                        <tbody>
                          {status.service_usage.map((u) => (
                            <tr key={`${u.service.id}-${u.service.name}`} className="border-t border-ink-700/60">
                              <td className="py-2 pr-3 pl-5">
                                <span className="flex items-center gap-2">
                                  <span
                                    className="size-2 rounded-full"
                                    style={{ backgroundColor: catalog(u.service.service_type).color }}
                                    aria-hidden
                                  />
                                  <span className="truncate text-mist-100">{u.service.name}</span>
                                </span>
                              </td>
                              <td className="tabular py-2 pr-3 text-right">{fmtNumber(u.batches)}</td>
                              <td className="tabular py-2 pr-3 text-right">{fmtNumber(u.urls)}</td>
                              <td className="tabular py-2 pr-3 text-right text-signal-300">{fmtNumber(u.contacts_saved)}</td>
                              <td className={cn('tabular py-2 pr-5 text-right', u.errors ? 'text-bad-400' : 'text-mist-500')}>
                                {fmtNumber(u.errors)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Panel>

                <Panel title="Resultados recientes" bodyClassName="p-0 pt-2">
                  {status.recent_results.length === 0 ? (
                    <p className="px-5 pb-5 text-[13px] text-mist-400">Las URLs terminadas aparecerán aquí.</p>
                  ) : (
                    <ul className="max-h-[320px] overflow-y-auto">
                      {status.recent_results.map((r, i) => (
                        <li
                          key={`${r.url}-${r.finished_at}-${i}`}
                          className="flex items-center gap-3 border-t border-ink-700/60 px-5 py-2 text-[13px]"
                        >
                          {r.status === 'done' ? (
                            <CircleCheck className="size-4 shrink-0 text-ok-400" aria-hidden />
                          ) : r.status === 'delegated' ? (
                            <Send className="size-4 shrink-0 text-[#c79bff]" aria-hidden />
                          ) : (
                            <Ban className="size-4 shrink-0 text-bad-400" aria-hidden />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-mist-100" title={r.url}>
                              {hostOf(r.url)}
                              <span className="text-mist-500">{pathOf(r.url)}</span>
                            </span>
                            <span className="block truncate text-[12px] text-mist-500">
                              {r.error ?? `${r.service_name ?? ''}${r.extractor ? `, ${catalog(r.extractor).label}` : ''}`}
                            </span>
                          </span>
                          {r.status === 'done' && (
                            <span className="tabular shrink-0 text-right text-[12.5px]">
                              <span className="text-signal-300">+{r.saved}</span>
                              {r.duplicates > 0 && <span className="ml-1.5 text-mist-500">{r.duplicates} dup.</span>}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>

              <Panel title="Registro de eventos" bodyClassName="p-0 pt-2">
                <ol className="max-h-[260px] overflow-y-auto pb-2 font-mono text-[12px]">
                  {status.events.slice(0, 80).map((ev, i) => (
                    <li key={`${ev.at}-${i}`} className="flex gap-3 px-5 py-1">
                      <span className="shrink-0 text-mist-500">{fmtTime(ev.at)}</span>
                      <span className={LEVEL_TONE[ev.level]}>{ev.message}</span>
                    </li>
                  ))}
                </ol>
              </Panel>
            </>
          )}
          {showMonitor && !status.is_running && status.pending_preview.length > 0 && (
            <Panel title="URLs pendientes" description="Primeras URLs que quedaron en la cola.">
              <ul className="space-y-1 text-[12.5px] text-mist-300">
                {status.pending_preview.map((u) => (
                  <li key={u} className="flex items-center gap-2 truncate">
                    <FileText className="size-3.5 shrink-0 text-mist-500" aria-hidden />
                    {u}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  )
}
