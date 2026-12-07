import {
  CircleCheck,
  CircleMinus,
  CircleX,
  ClipboardPaste,
  Clock,
  Eye,
  EyeOff,
  FlaskConical,
  PlugZap,
  RotateCcw,
  Save,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, IconButton } from '../components/ui/Button'
import { Field, Input } from '../components/ui/Field'
import { ServiceGlyph } from '../components/ui/OriginChip'
import { Panel, ViewHeader } from '../components/ui/Panel'
import { useToast } from '../components/ui/Toast'
import { cn } from '../components/ui/cn'
import { useApp } from '../lib/AppContext'
import { useLogs } from '../lib/LogsContext'
import {
  DEFAULT_API_BASE,
  api,
  describeApiBase,
  errorMessage,
  getApiBase,
  getApiHistory,
  normalizeApiBase,
  setAdminKey,
  setApiBase,
  useApiConfig,
} from '../lib/api'
import { SERVICE_GUIDES, catalog } from '../lib/catalog'
import { clientLog } from '../lib/clientLog'
import { probeApi, type ProbeResult } from '../lib/connection'
import { ROLE_LABELS, accessOf, canEdit, sessionTokenFor, useAuth } from '../lib/session'
import { fmtNumber, fmtRelative } from '../lib/format'
import { detectService, validateDraft } from '../lib/serviceDetect'
import { SERVICE_TYPES, type ServiceTestResult, type ServiceType } from '../types/api'

const STREAM_TEXT = {
  connecting: 'conectando',
  live: 'en vivo (SSE)',
  polling: 'consultando cada 2 s',
  offline: 'sin conexión',
} as const

function StepIcon({ ok }: { ok: boolean | null }) {
  if (ok === null) return <CircleMinus className="size-4 shrink-0 text-mist-500" aria-hidden />
  return ok ? (
    <CircleCheck className="size-4 shrink-0 text-ok-400" aria-hidden />
  ) : (
    <CircleX className="size-4 shrink-0 text-bad-400" aria-hidden />
  )
}

function ProbePanel({ result, onClose }: { result: ProbeResult; onClose: () => void }) {
  return (
    <div
      className={cn(
        'rounded-xl px-4 py-3 ring-1',
        result.ok ? 'bg-ok-400/6 ring-ok-400/25' : 'bg-bad-400/6 ring-bad-400/25',
      )}
      role="status"
    >
      <div className="flex items-start justify-between gap-3">
        <p className={cn('text-[13.5px] font-medium', result.ok ? 'text-ok-400' : 'text-bad-400')}>
          {result.ok ? 'Conexión correcta' : 'La conexión tiene problemas'}
          <span className="ml-2 font-normal text-mist-400">
            {describeApiBase(result.base)}, {fmtNumber(result.totalMs)} ms
          </span>
        </p>
        <IconButton icon={X} label="Cerrar resultado" onClick={onClose} />
      </div>
      <ul className="mt-2 space-y-1.5">
        {result.steps.map((step) => (
          <li key={step.id} className="flex items-start gap-2.5 text-[13px]">
            <StepIcon ok={step.ok} />
            <span className="w-28 shrink-0 font-medium text-mist-200">{step.label}</span>
            <span className="min-w-0 flex-1 text-mist-300">
              {step.detail}
              {step.ms !== undefined && <span className="ml-1.5 text-mist-500">{step.ms} ms</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function TestResultBox({ result, onClose }: { result: ServiceTestResult; onClose: () => void }) {
  const tone =
    result.status === 'ok'
      ? 'text-ok-400 ring-ok-400/25 bg-ok-400/6'
      : result.status === 'delegated'
        ? 'text-[#c79bff] ring-[#b26bff]/25 bg-[#b26bff]/6'
        : 'text-bad-400 ring-bad-400/25 bg-bad-400/6'
  return (
    <div className={cn('rounded-xl px-4 py-3 ring-1', tone)} role="status">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13.5px] font-medium">{result.message}</p>
          <p className="mt-0.5 text-[12.5px] text-mist-400">
            {catalog(result.service_type).label}, {fmtNumber(result.latency_ms)} ms
          </p>
        </div>
        <IconButton icon={X} label="Cerrar resultado" onClick={onClose} />
      </div>
      {result.contacts.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {result.contacts.map((c, i) => (
            <li key={i} className="rounded-md bg-ink-950/60 px-2 py-1 font-mono text-[12px] text-mist-200">
              {[c.email, c.phone].filter(Boolean).join(', ') || JSON.stringify(c)}
            </li>
          ))}
        </ul>
      )}
      {result.raw_preview && (
        <pre className="mt-2 max-h-32 overflow-auto rounded-lg bg-ink-950/70 p-2.5 font-mono text-[11.5px] whitespace-pre-wrap text-mist-400">
          {result.raw_preview}
        </pre>
      )}
    </div>
  )
}

function BackendConnection() {
  const toast = useToast()
  const { health, meta, backendError } = useApp()
  const { stream } = useLogs()
  const config = useApiConfig()
  const activeBase = config.base
  const [baseInput, setBaseInput] = useState(activeBase)
  const auth = useAuth()
  const session = auth.session
  const [keyInput, setKeyInput] = useState(config.adminKey)
  const [showKey, setShowKey] = useState(false)
  const [probing, setProbing] = useState(false)
  const [result, setResult] = useState<ProbeResult | null>(null)
  const [history, setHistory] = useState(getApiHistory)

  const normalized = normalizeApiBase(baseInput)
  const invalid = normalized === null
  const dirty = normalized !== activeBase || keyInput.trim() !== config.adminKey
  const online = Boolean(health) && !backendError

  const runProbe = async (base = baseInput) => {
    setProbing(true)
    try {
      const target = normalizeApiBase(base)
      const probe = await probeApi(
        base,
        session ? { token: target !== null ? sessionTokenFor(target) : null } : { adminKey: keyInput },
      )
      setResult(probe)
      return probe
    } finally {
      setProbing(false)
    }
  }

  const apply = async () => {
    if (invalid) {
      toast.error('URL no válida', 'Usa una dirección http:// o https://, por ejemplo http://127.0.0.1:8000')
      return
    }
    const probe = await runProbe()
    setApiBase(baseInput)
    setAdminKey(keyInput)
    setHistory(getApiHistory())
    setBaseInput(getApiBase())
    if (probe.ok) toast.success('Conectado', `El panel usa ahora ${describeApiBase(getApiBase())}.`)
    else toast.error('Guardado con avisos', 'La configuración se aplicó, pero la prueba encontró problemas: revisa el detalle.')
  }

  const reset = () => {
    setApiBase(null)
    setBaseInput(getApiBase())
    clientLog('INFO', 'ui', 'URL de la API restablecida al valor predeterminado')
    toast.info('URL restablecida', describeApiBase(DEFAULT_API_BASE))
  }

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text.trim()) setBaseInput(text.trim())
    } catch {
      toast.error('No se pudo leer el portapapeles', 'Pega la URL con Ctrl+V en el campo.')
    }
  }

  return (
    <Panel
      title="API del backend"
      description="URL de Publicity-Ton-Back que usa este navegador. El cambio se aplica al instante en datos, servicios y terminal."
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-ink-950/60 px-4 py-3 text-[13px] ring-1 ring-ink-700">
          <span className="flex items-center gap-2">
            <span className={cn('size-2 rounded-full', online ? 'bg-ok-400' : 'bg-bad-400')} aria-hidden />
            <span className="font-medium text-mist-100">{online ? 'Conectado' : 'Sin conexión'}</span>
          </span>
          <span className="min-w-0 truncate text-mist-300" title={describeApiBase(activeBase)}>
            {describeApiBase(activeBase)}
          </span>
          {online && <span className="text-mist-400">versión {health?.version}</span>}
          {meta && (
            <span className="text-mist-400">
              protección admin {meta.admin_auth_enabled ? 'activa' : 'desactivada'}
            </span>
          )}
          <span className="text-mist-400">terminal {STREAM_TEXT[stream]}</span>
          {config.custom && (
            <span className="rounded-md bg-signal-400/12 px-1.5 py-0.5 text-[11.5px] text-signal-300">personalizada</span>
          )}
          {!online && backendError && <span className="w-full text-bad-400">{backendError}</span>}
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Field
            label="URL base de la API"
            htmlFor="api-base"
            hint={
              invalid
                ? 'URL no válida: usa http:// o https://'
                : session && normalized !== activeBase
                  ? 'Al cambiar de servidor se cerrará tu sesión: tendrás que iniciar sesión en el nuevo backend.'
                  : normalized === ''
                  ? `Vacío = mismo origen (${window.location.origin}) a través del proxy de Vite`
                  : `Se usará ${normalized}/api/…`
            }
          >
            <div className="flex gap-2">
              <Input
                id="api-base"
                value={baseInput}
                onChange={(e) => setBaseInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void apply()}
                placeholder={DEFAULT_API_BASE || 'http://127.0.0.1:8000'}
                inputMode="url"
                spellCheck={false}
                autoComplete="off"
                className={cn(invalid && 'ring-bad-400/70')}
              />
              <IconButton icon={ClipboardPaste} label="Pegar desde el portapapeles" onClick={() => void pasteFromClipboard()} />
            </div>
          </Field>
          {session ? (
            <Field label="Sesión" hint="Las peticiones de este navegador usan tu sesión: no hace falta la clave de administración.">
              <div className="flex h-9 items-center gap-2 rounded-lg bg-ink-950/60 px-3 text-[13.5px] ring-1 ring-inset ring-ink-600">
                <span className="size-2 rounded-full bg-ok-400" aria-hidden />
                <span className="min-w-0 truncate text-mist-100">{session.user.email}</span>
                <span className="ml-auto text-[12.5px] text-mist-400">{ROLE_LABELS[session.user.role]}</span>
              </div>
            </Field>
          ) : (
            <Field
              label="Clave de administración (X-Admin-Key)"
              htmlFor="api-admin-key"
              hint="Solo si el backend define ADMIN_API_KEY. Se guarda en este navegador."
            >
              <div className="relative">
                <Input
                  id="api-admin-key"
                  type={showKey ? 'text' : 'password'}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Opcional"
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-mist-400 hover:text-mist-100"
                  aria-label={showKey ? 'Ocultar clave' : 'Mostrar clave'}
                >
                  {showKey ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                </button>
              </div>
            </Field>
          )}
        </div>

        {history.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
            <span className="flex items-center gap-1.5 text-mist-500">
              <Clock className="size-3.5" aria-hidden />
              Recientes:
            </span>
            {history.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setBaseInput(h)}
                className={cn(
                  'rounded-md px-2 py-0.5 font-mono text-[12px] ring-1 transition-colors',
                  h === activeBase ? 'text-signal-300 ring-signal-400/40' : 'text-mist-300 ring-ink-600 hover:bg-ink-800',
                )}
              >
                {h.replace(/^https?:\/\//, '')}
              </button>
            ))}
            {DEFAULT_API_BASE !== baseInput && (
              <button
                type="button"
                onClick={() => setBaseInput(DEFAULT_API_BASE)}
                className="rounded-md px-2 py-0.5 text-[12px] text-mist-400 ring-1 ring-ink-600 hover:bg-ink-800"
              >
                {DEFAULT_API_BASE ? 'predeterminada' : 'mismo origen'}
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button icon={FlaskConical} loading={probing} onClick={() => void runProbe()} disabled={invalid}>
            Probar conexión
          </Button>
          <Button variant="primary" icon={PlugZap} onClick={() => void apply()} disabled={invalid || probing || !dirty}>
            Guardar y conectar
          </Button>
          {config.custom && (
            <Button variant="ghost" icon={RotateCcw} onClick={reset}>
              Restablecer predeterminada
            </Button>
          )}
        </div>

        {result && <ProbePanel result={result} onClose={() => setResult(null)} />}

        {meta?.cors && (
          <p className="text-[12.5px] leading-relaxed text-mist-500">
            CORS del backend:{' '}
            {meta.cors.allow_all
              ? 'abierto a cualquier origen.'
              : `${meta.cors.origins.length} orígenes fijos${meta.cors.origin_regex ? ' más localhost y redes locales en cualquier puerto' : ''}.`}{' '}
            Para abrir el panel desde otro dominio, define CORS_ORIGINS o CORS_ALLOW_ALL=true en el backend.
            {meta.server_time && ` Hora del servidor: ${fmtRelative(meta.server_time)}.`}
          </p>
        )}
      </div>
    </Panel>
  )
}

function QuickService() {
  const toast = useToast()
  const { services, refreshServices, bumpData } = useApp()
  const [url, setUrl] = useState('')
  const [key, setKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [chosenType, setChosenType] = useState<ServiceType>('gemini')
  const [typeTouched, setTypeTouched] = useState(false)
  const [model, setModel] = useState('')
  const [name, setName] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<ServiceTestResult | null>(null)

  // Detección automática a partir de lo pegado (el usuario puede elegir otro tipo)
  const found = useMemo(() => (url.trim() || key.trim() ? detectService(url, key) : null), [url, key])
  const type: ServiceType = !typeTouched && found?.type ? found.type : chosenType
  const detected = found?.type ? `${catalog(found.type).label}: ${found.reason}` : null
  const guide = SERVICE_GUIDES[type]
  const sameType = services.filter((s) => s.service_type === type).length
  const autoName = `${catalog(type).label} ${sameType + 1}`

  /** Extrae clave y modelo de una URL completa de Gemini (al salir del campo o al enviar). */
  const tidy = () => {
    const parsed = detectService(url, key)
    const next = { url: url.trim(), key: key.trim(), model: model.trim() }
    if (parsed.type === 'gemini' && type === 'gemini') {
      next.url = parsed.endpoint
      next.key = parsed.apiKey || next.key
      next.model = next.model || parsed.model
    }
    setUrl(next.url)
    setKey(next.key)
    setModel(next.model)
    return next
  }

  const draft = () => {
    const clean = tidy()
    return {
      name: name.trim() || autoName,
      service_type: type,
      endpoint_url: clean.url,
      api_key: clean.key,
      model_name: clean.model,
    }
  }

  const test = async () => {
    const d = draft()
    const problems = validateDraft(d)
    setErrors(problems)
    if (problems.length) return
    setTesting(true)
    setResult(null)
    try {
      const outcome = await api.services.testConfig({
        name: d.name,
        service_type: d.service_type,
        endpoint_url: d.endpoint_url || null,
        api_key: d.api_key || null,
        model_name: d.model_name || null,
      })
      setResult(outcome)
      clientLog(
        outcome.ok ? 'INFO' : 'WARN',
        'network',
        `Prueba de ${catalog(type).label} sin guardar: ${outcome.status} (${outcome.latency_ms} ms) ${outcome.message}`,
      )
    } catch (err) {
      setErrors([errorMessage(err)])
    } finally {
      setTesting(false)
    }
  }

  const save = async () => {
    const d = draft()
    const problems = validateDraft(d)
    setErrors(problems)
    if (problems.length) return
    setSaving(true)
    try {
      const created = await api.services.create({
        name: d.name,
        service_type: d.service_type,
        endpoint_url: d.endpoint_url || null,
        api_key: d.api_key || null,
        model_name: d.model_name || null,
        batch_size: 10,
        priority: services.length,
        is_active: true,
      })
      toast.success('Servicio guardado', `${created.name} entra en la rotación con lotes de 10.`)
      await refreshServices()
      bumpData()
      setUrl('')
      setKey('')
      setModel('')
      setName('')
      setChosenType(created.service_type)
      setTypeTouched(false)
      setResult(null)
    } catch (err) {
      setErrors([errorMessage(err)])
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel
      title="Registrar servicio o clave"
      description="Pega la URL del webhook o la API key de Gemini, n8n, Dify, Make, Zapier, Coze, Botpress u OpenAI-compatible. Pruébala antes de guardarla."
    >
      <div className="space-y-5">
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="URL / endpoint" htmlFor="quick-url" hint={guide.endpointPlaceholder ? `Ej.: ${guide.endpointPlaceholder}` : undefined}>
            <Input
              id="quick-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onBlur={tidy}
              placeholder={guide.endpointRequired ? guide.endpointPlaceholder : `${guide.endpointLabel}`}
              inputMode="url"
              spellCheck={false}
              autoComplete="off"
            />
          </Field>
          <Field label={guide.keyLabel} htmlFor="quick-key" required={guide.keyRequired}>
            <div className="relative">
              <Input
                id="quick-key"
                type={showKey ? 'text' : 'password'}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                onBlur={tidy}
                placeholder={type === 'gemini' ? 'AIza…' : 'Opcional'}
                autoComplete="new-password"
                spellCheck={false}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-mist-400 hover:text-mist-100"
                aria-label={showKey ? 'Ocultar clave' : 'Mostrar clave'}
              >
                {showKey ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </div>
          </Field>
        </div>

        <fieldset>
          <legend className="mb-2 flex flex-wrap items-center gap-2 text-[13px] font-medium text-mist-200">
            Tipo
            {detected && (
              <span className="rounded-md bg-ok-400/10 px-1.5 py-0.5 text-[11.5px] font-normal text-ok-400">
                Detectado: {detected}
              </span>
            )}
          </legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SERVICE_TYPES.map((t) => {
              const entry = catalog(t)
              const selected = type === t
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setChosenType(t)
                    setTypeTouched(true)
                    setResult(null)
                  }}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors',
                    selected ? 'bg-ink-750 text-mist-100' : 'text-mist-300 hover:bg-ink-800',
                  )}
                  style={{ boxShadow: selected ? `inset 0 0 0 1.5px ${entry.color}` : 'inset 0 0 0 1px var(--color-ink-700)' }}
                >
                  <ServiceGlyph value={t} size={26} />
                  <span className="truncate">{entry.label}</span>
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-[13px] text-mist-400">{guide.summary}</p>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre" htmlFor="quick-name">
            <Input id="quick-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={autoName} maxLength={120} />
          </Field>
          <Field label={guide.modelLabel} htmlFor="quick-model" required={guide.modelRequired}>
            <Input
              id="quick-model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={guide.modelPlaceholder}
              list={guide.modelSuggestions.length ? `quick-models-${type}` : undefined}
              autoComplete="off"
            />
            {guide.modelSuggestions.length > 0 && (
              <datalist id={`quick-models-${type}`}>
                {guide.modelSuggestions.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            )}
          </Field>
        </div>

        {errors.length > 0 && (
          <ul className="space-y-1 rounded-xl bg-bad-400/8 px-3.5 py-3 text-[13px] text-bad-400 ring-1 ring-bad-400/25" role="alert">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button icon={FlaskConical} loading={testing} onClick={() => void test()}>
            Probar conexión
          </Button>
          <Button variant="primary" icon={Save} loading={saving} onClick={() => void save()}>
            Guardar servicio
          </Button>
          <span className="text-[12.5px] text-mist-500">
            La prueba la hace el backend con una página de ejemplo y consume una petición de la cuota.
          </span>
        </div>

        {result && <TestResultBox result={result} onClose={() => setResult(null)} />}
      </div>
    </Panel>
  )
}

export default function ConnectionView() {
  const editor = canEdit(accessOf(useAuth()))
  return (
    <div className="space-y-6">
      <ViewHeader
        title="Conexión"
        description="Elige a qué backend se conecta este panel y prueba URLs o claves de servicios antes de añadirlas a la rotación."
      />
      <BackendConnection />
      {editor && <QuickService />}
    </div>
  )
}
