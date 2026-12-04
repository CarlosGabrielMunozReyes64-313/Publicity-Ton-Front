import { ArrowDownToLine, Download, Eraser, Pause, Play, RefreshCw, Search, SquareTerminal } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../components/ui/Button'
import { Input, Select } from '../components/ui/Field'
import { ViewHeader } from '../components/ui/Panel'
import { useToast } from '../components/ui/Toast'
import { cn } from '../components/ui/cn'
import { useLogs, type ClearTarget } from '../lib/LogsContext'
import { errorMessage } from '../lib/api'
import { CLIENT_LOG_CATEGORIES } from '../lib/clientLog'
import { fmtNumber } from '../lib/format'
import { BACKEND_LOG_CATEGORIES, LOG_LEVELS, type LogLevel, type LogSource } from '../types/api'

type SourceFilter = 'all' | LogSource

interface Line {
  key: string
  ts: string
  time: number
  source: LogSource
  level: LogLevel
  category: string
  message: string
}

const MAX_RENDERED = 1500

const SOURCE_OPTIONS: Array<{ id: SourceFilter; label: string }> = [
  { id: 'all', label: 'ALL' },
  { id: 'backend', label: 'BACKEND' },
  { id: 'frontend', label: 'FRONTEND' },
]

const LEVEL_STYLE: Record<LogLevel, { text: string; chip: string }> = {
  DEBUG: { text: 'text-mist-500', chip: 'text-mist-400' },
  INFO: { text: 'text-[#7cc4ff]', chip: 'text-[#7cc4ff]' },
  WARN: { text: 'text-signal-400', chip: 'text-signal-400' },
  ERROR: { text: 'text-bad-400', chip: 'text-bad-400' },
}

const CATEGORY_COLOR: Record<string, string> = {
  server: '#aab5c9',
  http: '#7cc4ff',
  orchestrator: '#3fd49c',
  rotation: '#f5b841',
  fallback: '#ff8a4c',
  webhook: '#ea4b71',
  services: '#b26bff',
  contacts: '#2cc4e0',
  api: '#7cc4ff',
  network: '#ff6b6b',
  scrape: '#f5b841',
  ui: '#ccd4e2',
  console: '#c79bff',
  app: '#8794ac',
}

const STREAM_LABEL = {
  connecting: { label: 'Conectando…', dot: 'bg-signal-400 animate-pulse-soft' },
  live: { label: 'En vivo (SSE)', dot: 'bg-ok-400' },
  polling: { label: 'Consultando cada 2 s', dot: 'bg-signal-400' },
  offline: { label: 'Sin conexión', dot: 'bg-bad-400' },
} as const

const timeFormat = new Intl.DateTimeFormat('es-CO', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})

function clock(ts: string): string {
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return '--:--:--.---'
  return `${timeFormat.format(date)}.${String(date.getMilliseconds()).padStart(3, '0')}`
}

function stamp(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

export default function TerminalView({ active }: { active: boolean }) {
  const toast = useToast()
  const { backend, client, stream, streamError, clear, reconnect, setTerminalActive } = useLogs()
  const [source, setSource] = useState<SourceFilter>('all')
  const [levels, setLevels] = useState<Record<LogLevel, boolean>>({ DEBUG: false, INFO: true, WARN: true, ERROR: true })
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [autoScroll, setAutoScroll] = useState(true)
  const [paused, setPaused] = useState(false)
  const [frozen, setFrozen] = useState<{ backend: typeof backend; client: typeof client } | null>(null)
  const [clearing, setClearing] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const programmatic = useRef(false)

  useEffect(() => {
    setTerminalActive(active)
    return () => setTerminalActive(false)
  }, [active, setTerminalActive])

  const togglePause = () => {
    if (paused) {
      setFrozen(null)
      setPaused(false)
    } else {
      setFrozen({ backend, client })
      setPaused(true)
    }
  }

  const sourceBackend = frozen?.backend ?? backend
  const sourceClient = frozen?.client ?? client
  const waiting = paused ? backend.length + client.length - (sourceBackend.length + sourceClient.length) : 0

  const merged = useMemo<Line[]>(() => {
    const lines: Line[] = []
    if (source !== 'frontend') {
      for (const e of sourceBackend) {
        lines.push({
          key: `b${e.id}`,
          ts: e.ts,
          time: Date.parse(e.ts),
          source: 'backend',
          level: e.level,
          category: e.category,
          message: e.message,
        })
      }
    }
    if (source !== 'backend') {
      for (const e of sourceClient) {
        lines.push({
          key: `f${e.id}`,
          ts: e.ts,
          time: Date.parse(e.ts),
          source: 'frontend',
          level: e.level,
          category: e.category,
          message: e.detail ? `${e.message} ${e.detail}` : e.message,
        })
      }
    }
    lines.sort((a, b) => a.time - b.time)
    return lines
  }, [source, sourceBackend, sourceClient])

  const counts = useMemo(() => {
    const result: Record<LogLevel, number> = { DEBUG: 0, INFO: 0, WARN: 0, ERROR: 0 }
    for (const line of merged) result[line.level] += 1
    return result
  }, [merged])

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    return merged.filter(
      (line) =>
        levels[line.level] &&
        (!category || line.category === category) &&
        (!term || line.message.toLowerCase().includes(term) || line.category.includes(term)),
    )
  }, [merged, levels, category, search])

  const rendered = filtered.length > MAX_RENDERED ? filtered.slice(-MAX_RENDERED) : filtered
  const hidden = filtered.length - rendered.length

  // Auto-scroll al final cuando llegan líneas nuevas
  useLayoutEffect(() => {
    const node = body.current
    if (!node || !autoScroll || !active) return
    programmatic.current = true
    node.scrollTop = node.scrollHeight
  }, [rendered.length, autoScroll, active, rendered])

  const onScroll = () => {
    const node = body.current
    if (!node) return
    if (programmatic.current) {
      programmatic.current = false
      return
    }
    const atBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 24
    if (!atBottom && autoScroll) setAutoScroll(false)
    if (atBottom && !autoScroll) setAutoScroll(true)
  }

  const categoryOptions =
    source === 'backend'
      ? [...BACKEND_LOG_CATEGORIES]
      : source === 'frontend'
        ? [...CLIENT_LOG_CATEGORIES]
        : [...BACKEND_LOG_CATEGORIES, ...CLIENT_LOG_CATEGORIES]

  const clearTarget: ClearTarget = source === 'all' ? 'all' : source
  const doClear = async () => {
    setClearing(true)
    try {
      await clear(clearTarget)
      setFrozen(null)
      setPaused(false)
      toast.success(
        clearTarget === 'all' ? 'Terminal limpiada' : `Logs del ${clearTarget === 'backend' ? 'backend' : 'frontend'} limpiados`,
      )
    } catch (err) {
      toast.error('No se pudo limpiar la terminal', errorMessage(err))
    } finally {
      setClearing(false)
    }
  }

  const download = () => {
    const text = filtered
      .map(
        (l) =>
          `${l.ts} ${l.source === 'backend' ? 'BACKEND ' : 'FRONTEND'} ${l.level.padEnd(5)} [${l.category}] ${l.message}`,
      )
      .join('\n')
    const blob = new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' })
    const href = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = href
    a.download = `publicity-ton-terminal-${stamp()}.log`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(href), 2000)
  }

  const streamInfo = STREAM_LABEL[stream]

  return (
    <div className="space-y-6">
      <ViewHeader
        title="Terminal en tiempo real"
        description="Lo que ocurre en el backend (FastAPI, orquestador, rotación de lotes de 10, fallbacks y webhook) junto a los eventos de este navegador."
      />

      <section className="overflow-hidden rounded-2xl bg-[#060a12] ring-1 ring-ink-700">
        {/* Barra de herramientas */}
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-700/80 bg-ink-900/80 px-3 py-2.5">
          <div className="flex rounded-lg bg-ink-950 p-0.5 ring-1 ring-ink-700" role="group" aria-label="Origen de los logs">
            {SOURCE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={source === opt.id}
                onClick={() => {
                  setSource(opt.id)
                  setCategory('')
                }}
                className={cn(
                  'rounded-md px-2.5 py-1 font-mono text-[11.5px] font-semibold tracking-wide transition-colors',
                  source === opt.id ? 'bg-ink-750 text-mist-100' : 'text-mist-500 hover:text-mist-200',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1" role="group" aria-label="Niveles">
            {LOG_LEVELS.map((level) => (
              <button
                key={level}
                type="button"
                aria-pressed={levels[level]}
                onClick={() => setLevels((l) => ({ ...l, [level]: !l[level] }))}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-2 py-1 font-mono text-[11.5px] font-semibold ring-1 transition-colors',
                  levels[level]
                    ? cn('bg-ink-800 ring-ink-600', LEVEL_STYLE[level].chip)
                    : 'text-mist-500 ring-ink-700/60 hover:text-mist-300',
                )}
                title={levels[level] ? `Ocultar ${level}` : `Mostrar ${level}`}
              >
                {level}
                <span className="tabular text-[10.5px] font-normal text-mist-500">{fmtNumber(counts[level])}</span>
              </button>
            ))}
          </div>

          <div className="w-52 shrink-0">
            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filtrar por categoría"
              className="h-8 font-mono text-[12px]"
            >
              <option value="">todas las categorías</option>
              {categoryOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>

          <div className="relative min-w-[160px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-mist-500" aria-hidden />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar texto"
              aria-label="Filtrar texto de los logs"
              className="h-8 pl-8 font-mono text-[12px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <Button
              size="sm"
              variant={autoScroll ? 'secondary' : 'ghost'}
              icon={ArrowDownToLine}
              aria-pressed={autoScroll}
              onClick={() => setAutoScroll((v) => !v)}
              title="Desplazamiento automático al final"
            >
              Auto-scroll
            </Button>
            <Button size="sm" variant={paused ? 'secondary' : 'ghost'} icon={paused ? Play : Pause} onClick={togglePause}>
              {paused ? 'Reanudar' : 'Pausar'}
            </Button>
            <Button size="sm" variant="ghost" icon={Download} onClick={download} disabled={!filtered.length}>
              .log
            </Button>
            <Button size="sm" variant="danger" icon={Eraser} loading={clearing} onClick={() => void doClear()}>
              Limpiar
            </Button>
          </div>
        </div>

        {/* Líneas */}
        <div
          ref={body}
          onScroll={onScroll}
          className="relative h-[calc(100dvh-330px)] min-h-[420px] overflow-auto py-2 font-mono text-[12.5px] leading-[1.65]"
          role="log"
          aria-live="off"
          aria-label="Salida de la terminal"
        >
          {hidden > 0 && (
            <p className="px-4 pb-1 text-mist-500">… {fmtNumber(hidden)} líneas anteriores ocultas (descarga el .log para verlas)</p>
          )}
          {rendered.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center font-sans">
              <SquareTerminal className="size-8 text-mist-500" aria-hidden />
              <p className="text-[14px] text-mist-200">
                {merged.length ? 'Ninguna línea coincide con los filtros' : 'Esperando eventos…'}
              </p>
              <p className="max-w-md text-[13px] text-mist-500">
                Inicia un scraping, envía un contacto al webhook o prueba un servicio para ver la actividad aquí.
              </p>
            </div>
          ) : (
            rendered.map((line) => (
              <div
                key={line.key}
                className={cn(
                  'grid grid-cols-[auto_auto_auto_minmax(0,1fr)] gap-x-3 px-4 hover:bg-white/[0.03] sm:grid-cols-[96px_70px_44px_100px_minmax(0,1fr)]',
                  line.level === 'ERROR' && 'bg-bad-400/[0.07]',
                  line.level === 'WARN' && 'bg-signal-400/[0.04]',
                )}
              >
                <span className="hidden text-mist-500 sm:block">{clock(line.ts)}</span>
                <span className={line.source === 'backend' ? 'text-[#5ec8ff]' : 'text-[#c79bff]'}>
                  {line.source === 'backend' ? 'BACKEND' : 'FRONTEND'}
                </span>
                <span className={cn('font-semibold', LEVEL_STYLE[line.level].text)}>{line.level}</span>
                <span className="truncate" style={{ color: CATEGORY_COLOR[line.category] ?? '#aab5c9' }}>
                  {line.category}
                </span>
                <span
                  className={cn(
                    'col-span-4 break-words whitespace-pre-wrap sm:col-span-1',
                    line.level === 'ERROR' ? 'text-[#ffd0d0]' : line.level === 'DEBUG' ? 'text-mist-400' : 'text-mist-100',
                  )}
                >
                  {line.message}
                </span>
              </div>
            ))
          )}
        </div>

        {/* Estado */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-700/80 bg-ink-900/80 px-4 py-2 font-mono text-[11.5px] text-mist-400">
          <span className="flex items-center gap-2">
            <span className={cn('size-2 rounded-full', streamInfo.dot)} aria-hidden />
            <span className="text-mist-200">{streamInfo.label}</span>
            {streamError && stream === 'offline' && <span className="text-bad-400">{streamError}</span>}
            {stream !== 'live' && (
              <button type="button" onClick={reconnect} className="flex items-center gap-1 text-signal-400 hover:text-signal-300">
                <RefreshCw className="size-3" aria-hidden />
                reconectar
              </button>
            )}
            {paused && <span className="text-signal-300">pausado, {fmtNumber(Math.max(0, waiting))} en espera</span>}
          </span>
          <span className="tabular">
            {fmtNumber(filtered.length)} visibles de {fmtNumber(merged.length)}. Backend {fmtNumber(backend.length)}, frontend{' '}
            {fmtNumber(client.length)}
          </span>
        </div>
      </section>
    </div>
  )
}
