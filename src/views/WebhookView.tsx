import { ExternalLink, Eye, EyeOff, KeyRound, RotateCcw, Send, Webhook } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button } from '../components/ui/Button'
import { CodeBlock, CopyField } from '../components/ui/CodeBlock'
import { Field, Input, Select, Textarea } from '../components/ui/Field'
import { ConfirmDialog } from '../components/ui/Modal'
import { ServiceGlyph } from '../components/ui/OriginChip'
import { EmptyState, Panel, ViewHeader } from '../components/ui/Panel'
import { Toggle } from '../components/ui/Toggle'
import { useToast } from '../components/ui/Toast'
import { cn } from '../components/ui/cn'
import { useApp } from '../lib/AppContext'
import { api, apiUrl, errorMessage, useApiConfig } from '../lib/api'
import { catalog } from '../lib/catalog'
import { buildGuides, examplePayload, RESPONSE_FOR_ENGINE, type PlatformId } from '../lib/snippets'
import { WEBHOOK_ORIGINS, type IngestResponse, type WebhookInfo, type WebhookOrigin } from '../types/api'

const BASE_STORAGE = 'publicity-ton.public-base-url'

function readBase(): string {
  try {
    return localStorage.getItem(BASE_STORAGE) ?? ''
  } catch {
    return ''
  }
}

function mask(key: string): string {
  return key.length <= 10 ? '•'.repeat(key.length) : `${key.slice(0, 5)}${'•'.repeat(18)}${key.slice(-4)}`
}

export default function WebhookView({ active }: { active: boolean }) {
  const toast = useToast()
  const { bumpData, dataVersion } = useApp()
  const { base: apiBase } = useApiConfig()
  const [info, setInfo] = useState<WebhookInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [schema, setSchema] = useState<Record<string, unknown> | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [publicBase, setPublicBase] = useState(readBase)
  const [platform, setPlatform] = useState<PlatformId>('n8n')
  const [confirmRotate, setConfirmRotate] = useState(false)
  const [rotating, setRotating] = useState(false)
  const [testOrigin, setTestOrigin] = useState<WebhookOrigin>('n8n')
  const [dryRun, setDryRun] = useState(true)
  const [testBody, setTestBody] = useState(() => JSON.stringify(examplePayload('n8n'), null, 2))
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; body: IngestResponse | string } | null>(null)

  const load = useCallback(async () => {
    try {
      const [i, s] = await Promise.all([api.webhookInfo(), api.webhookSchema()])
      setInfo(i)
      setSchema(s)
      setError(null)
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- carga inicial desde el backend
    if (active) void load()
  }, [active, load, dataVersion])

  const base = publicBase.trim().replace(/\/$/, '')
  const endpointUrl = base ? `${base}${info?.endpoint_path ?? '/api/webhook/ingest'}` : (info?.url ?? '')
  const openapiUrl = base
    ? `${base}/api/webhook/openapi.json`
    : (info?.url ?? '').replace(/\/api\/webhook\/ingest$/, '/api/webhook/openapi.json')
  const key = info?.api_key ?? 'TU_X_API_KEY'

  const guides = useMemo(() => buildGuides({ url: endpointUrl, key, openapiUrl }), [endpointUrl, key, openapiUrl])
  const guide = guides.find((g) => g.id === platform) ?? guides[0]

  const savePublicBase = (value: string) => {
    setPublicBase(value)
    try {
      if (value.trim()) localStorage.setItem(BASE_STORAGE, value.trim())
      else localStorage.removeItem(BASE_STORAGE)
    } catch {
      /* sin almacenamiento */
    }
  }

  const choosePlatform = (id: PlatformId) => {
    setPlatform(id)
    const origin = guides.find((g) => g.id === id)?.origin ?? 'custom_agent'
    setTestOrigin(origin)
    setTestBody(JSON.stringify(examplePayload(origin), null, 2))
    setTestResult(null)
  }

  const rotate = async () => {
    setRotating(true)
    try {
      await api.rotateWebhookKey()
      await load()
      setRevealed(true)
      toast.success('Nueva X-API-Key generada', 'Actualiza la clave en tus flujos: la anterior ya no funciona.')
      setConfirmRotate(false)
    } catch (err) {
      toast.error('No se pudo rotar la clave', errorMessage(err))
    } finally {
      setRotating(false)
    }
  }

  const sendTest = async () => {
    if (!info) return
    let payload: Record<string, unknown>
    try {
      payload = JSON.parse(testBody)
    } catch {
      setTestResult({ ok: false, body: 'El cuerpo no es un JSON válido.' })
      return
    }
    setTesting(true)
    try {
      const response = await api.ingest(
        { ...(payload as object), service_origin: testOrigin, dry_run: dryRun } as Parameters<typeof api.ingest>[0],
        info.api_key,
      )
      setTestResult({ ok: true, body: response })
      if (!dryRun) bumpData()
    } catch (err) {
      setTestResult({ ok: false, body: errorMessage(err) })
    } finally {
      setTesting(false)
    }
  }

  if (error && !info) {
    return (
      <div className="space-y-6">
        <ViewHeader title="Webhook para agentes" />
        <Panel>
          <EmptyState icon={<Webhook className="size-8" />} title="No se pudo leer la configuración del webhook" action={<Button onClick={() => void load()}>Reintentar</Button>}>
            {error}
          </EmptyState>
        </Panel>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <ViewHeader
        title="Webhook para agentes"
        description="n8n, Dify, Make, Zapier, Coze, Botpress y Gemini envían contactos a la misma base de datos con un POST autenticado."
      />

      <Panel title="Conexión" description="Datos que necesita cualquier plataforma para enviar contactos.">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <div>
              <p className="mb-1.5 flex items-center gap-2 text-[13px] font-medium text-mist-200">
                <span className="rounded-md bg-signal-400/15 px-1.5 py-0.5 text-[11.5px] font-semibold text-signal-300">POST</span>
                URL del webhook
              </p>
              <CopyField value={endpointUrl} label="URL del webhook" />
            </div>
            <div>
              <p className="mb-1.5 text-[13px] font-medium text-mist-200">Cabecera</p>
              <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                <code className="rounded-lg bg-ink-950/70 px-3 py-2 font-mono text-[12.5px] text-mist-300 ring-1 ring-ink-700">
                  {info?.header_name ?? 'X-API-Key'}
                </code>
                <div className="flex min-w-0 items-center gap-1">
                  <div className="min-w-0 flex-1">
                    <CopyField value={key} display={revealed ? key : mask(key)} label="X-API-Key" />
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={revealed ? EyeOff : Eye}
                    onClick={() => setRevealed((v) => !v)}
                    aria-label={revealed ? 'Ocultar clave' : 'Mostrar clave'}
                  />
                </div>
              </div>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-mist-400">
                <span className="flex items-center gap-1.5">
                  <KeyRound className="size-3.5" aria-hidden />
                  {info?.key_source === 'env' ? 'Definida por WEBHOOK_API_KEY en el backend' : 'Generada y guardada en .webhook_api_key'}
                </span>
                {info?.key_source === 'file' && (
                  <button type="button" onClick={() => setConfirmRotate(true)} className="flex items-center gap-1 text-signal-400 hover:text-signal-300">
                    <RotateCcw className="size-3.5" aria-hidden />
                    Generar otra clave
                  </button>
                )}
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <Field
              label="URL pública del backend"
              htmlFor="public-base"
              hint="Para agentes en la nube (n8n Cloud, Make, Zapier…) usa un dominio o túnel (ngrok, Cloudflare Tunnel). Solo cambia los ejemplos de esta página."
            >
              <Input
                id="public-base"
                value={publicBase}
                onChange={(e) => savePublicBase(e.target.value)}
                placeholder={info?.url.replace(/\/api\/webhook\/ingest$/, '') ?? 'https://mi-backend.ngrok-free.app'}
                inputMode="url"
                spellCheck={false}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <a
                href={apiUrl('/api/webhook/openapi.json', apiBase)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-mist-300 ring-1 ring-ink-600 hover:bg-ink-800 hover:text-mist-100"
              >
                OpenAPI del webhook
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
              <a
                href={apiUrl('/api/webhook/schema', apiBase)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-mist-300 ring-1 ring-ink-600 hover:bg-ink-800 hover:text-mist-100"
              >
                JSON Schema
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
              <a
                href={apiUrl('/docs', apiBase)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-mist-300 ring-1 ring-ink-600 hover:bg-ink-800 hover:text-mist-100"
              >
                Documentación de la API
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </div>
            <p className="text-[12.5px] leading-relaxed text-mist-400">
              Orígenes aceptados en <code className="font-mono text-mist-300">service_origin</code>:{' '}
              {(info?.allowed_origins ?? WEBHOOK_ORIGINS).map((o, i, all) => (
                <span key={o}>
                  <code className="font-mono" style={{ color: catalog(o).color }}>
                    {o}
                  </code>
                  {i < all.length - 1 ? ', ' : ''}
                </span>
              ))}
              . Máximo {info?.max_contacts_per_ingest ?? 5000} contactos por petición. Duplicados omitidos por combinación
              correo + teléfono.
            </p>
          </div>
        </div>
      </Panel>

      <Panel title="Guías por plataforma" bodyClassName="p-0">
        <div className="flex gap-1 overflow-x-auto border-b border-ink-700/70 px-4 pt-3" role="tablist" aria-label="Plataformas">
          {guides.map((g) => {
            const selected = g.id === platform
            const entry = catalog(g.origin)
            return (
              <button
                key={g.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => choosePlatform(g.id)}
                className={cn(
                  '-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 pt-1.5 pb-2.5 text-[13.5px] font-medium transition-colors',
                  selected ? 'text-mist-100' : 'border-transparent text-mist-400 hover:text-mist-200',
                )}
                style={selected ? { borderColor: entry.color } : undefined}
              >
                <entry.icon className="size-4" style={{ color: entry.color }} aria-hidden />
                {g.label}
              </button>
            )
          })}
        </div>
        <div className="grid gap-6 p-5 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <ServiceGlyph value={guide.origin} size={40} />
              <p className="text-[14px] leading-snug text-mist-200">{guide.intro}</p>
            </div>
            <ol className="space-y-3">
              {guide.steps.map((step, i) => (
                <li key={step} className="flex gap-3 text-[13.5px] leading-relaxed text-mist-300">
                  <span className="tabular flex size-6 shrink-0 items-center justify-center rounded-full bg-ink-750 text-[12px] font-semibold text-mist-200">
                    {i + 1}
                  </span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
            <div className="rounded-xl bg-ink-800/70 px-4 py-3">
              <p className="text-[13px] font-medium text-mist-100">Uso desde el motor interno</p>
              <p className="mt-1 text-[13px] leading-relaxed text-mist-400">{guide.engine}</p>
            </div>
          </div>
          <div className="min-w-0 space-y-4">
            {guide.snippets.map((snippet) => (
              <CodeBlock key={snippet.title} title={snippet.title} language={snippet.language} code={snippet.code} />
            ))}
            {guide.id !== 'generic' && (
              <CodeBlock title="Respuesta esperada cuando el motor interno llama a tu flujo" language="json" code={RESPONSE_FOR_ENGINE} />
            )}
          </div>
        </div>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel
          title="Probar el webhook"
          description="Envía un payload con la clave actual. En modo validación no se guarda nada."
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <Field label="service_origin" htmlFor="test-origin">
                <Select
                  id="test-origin"
                  value={testOrigin}
                  onChange={(e) => setTestOrigin(e.target.value as WebhookOrigin)}
                  className="w-44"
                >
                  {WEBHOOK_ORIGINS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="pb-1.5">
                <Toggle id="dry-run" checked={dryRun} onChange={setDryRun} label="Solo validar (dry_run)" />
              </div>
            </div>
            <Textarea
              value={testBody}
              onChange={(e) => setTestBody(e.target.value)}
              rows={12}
              spellCheck={false}
              className="font-mono text-[12.5px]"
              aria-label="Cuerpo JSON de la prueba"
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" icon={Send} loading={testing} onClick={() => void sendTest()} disabled={!info}>
                {dryRun ? 'Validar payload' : 'Enviar y guardar'}
              </Button>
              <span className="text-[12.5px] text-mist-500">service_origin y dry_run se toman de los controles.</span>
            </div>
            {testResult && (
              <div
                className={cn(
                  'rounded-xl px-4 py-3 ring-1',
                  testResult.ok ? 'bg-ok-400/6 ring-ok-400/25' : 'bg-bad-400/6 ring-bad-400/25',
                )}
                role="status"
              >
                {typeof testResult.body === 'string' ? (
                  <p className="text-[13px] text-bad-400">{testResult.body}</p>
                ) : (
                  <>
                    <p className="text-[13.5px] font-medium text-ok-400">
                      {testResult.body.dry_run ? 'Payload válido' : 'Contactos recibidos'}: {testResult.body.saved}{' '}
                      {testResult.body.dry_run ? 'se guardarían' : 'nuevos'}, {testResult.body.ignored_duplicates} duplicados,{' '}
                      {testResult.body.invalid} no válidos
                    </p>
                    <pre className="mt-2 overflow-auto font-mono text-[12px] text-mist-300">
                      {JSON.stringify(testResult.body, null, 2)}
                    </pre>
                  </>
                )}
              </div>
            )}
          </div>
        </Panel>

        <Panel title="Esquema del payload" description="JSON Schema que valida el webhook. Útil para salidas estructuradas de LLM.">
          <div className="space-y-4">
            <CodeBlock title="JSON Schema" language="json" code={schema ? JSON.stringify(schema, null, 2) : 'Cargando…'} maxHeight={300} />
            {info && (
              <CodeBlock title="Respuesta del webhook" language="json" code={JSON.stringify(info.example_response, null, 2)} />
            )}
          </div>
        </Panel>
      </div>

      <ConfirmDialog
        open={confirmRotate}
        title="Generar otra X-API-Key"
        description="La clave actual dejará de funcionar de inmediato. Tendrás que actualizarla en n8n, Dify, Make, Zapier, Coze, Botpress y tus agentes de Gemini."
        confirmLabel="Generar nueva clave"
        busy={rotating}
        onConfirm={rotate}
        onClose={() => setConfirmRotate(false)}
      />
    </div>
  )
}
