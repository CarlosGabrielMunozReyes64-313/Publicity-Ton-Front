import {
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  Pencil,
  Plus,
  RotateCcw,
  Server,
  Trash,
  Upload,
  X,
} from 'lucide-react'
import { Fragment, useEffect, useState, type FormEvent } from 'react'
import { ExportServicesDialog, ImportServicesDialog } from '../components/ServiceTransfer'
import { Button, IconButton } from '../components/ui/Button'
import { Field, Input } from '../components/ui/Field'
import { ConfirmDialog, Modal } from '../components/ui/Modal'
import { ServiceGlyph } from '../components/ui/OriginChip'
import { EmptyState, Panel, ViewHeader } from '../components/ui/Panel'
import { Toggle } from '../components/ui/Toggle'
import { useToast } from '../components/ui/Toast'
import { cn } from '../components/ui/cn'
import { useApp } from '../lib/AppContext'
import { api, errorMessage } from '../lib/api'
import { clientLog } from '../lib/clientLog'
import { SERVICE_GUIDES, catalog } from '../lib/catalog'
import { accessOf, canEdit, useAuth } from '../lib/session'
import { fmtNumber, fmtRelative, fmtTime } from '../lib/format'
import {
  SERVICE_TYPES,
  type AgentService,
  type ServiceCreate,
  type ServiceTestResult,
  type ServiceType,
  type ServiceUpdate,
} from '../types/api'

const STATUS_PILL = {
  active: { label: 'Disponible', className: 'bg-ok-400/12 text-ok-400' },
  exhausted: { label: 'Agotado', className: 'bg-bad-400/12 text-bad-400' },
  inactive: { label: 'Inactivo', className: 'bg-ink-700 text-mist-400' },
} as const

interface FormState {
  name: string
  service_type: ServiceType
  endpoint_url: string
  api_key: string
  clear_key: boolean
  model_name: string
  batch_size: number
  priority: number
  is_active: boolean
}

function emptyForm(type: ServiceType = 'gemini', count = 0): FormState {
  return {
    name: `${catalog(type).label} ${count + 1}`,
    service_type: type,
    endpoint_url: '',
    api_key: '',
    clear_key: false,
    model_name: '',
    batch_size: 10,
    priority: count,
    is_active: true,
  }
}

function validate(form: FormState, editing: AgentService | null): string[] {
  const guide = SERVICE_GUIDES[form.service_type]
  const errors: string[] = []
  if (!form.name.trim()) errors.push('El nombre es obligatorio.')
  const endpoint = form.endpoint_url.trim()
  if (endpoint && !/^https?:\/\//i.test(endpoint)) errors.push('La URL debe empezar por http:// o https://')
  if (guide.endpointRequired && !endpoint) errors.push(`${guide.endpointLabel} es obligatorio para ${catalog(form.service_type).label}.`)
  const hasKey = form.api_key.trim() || (editing?.has_api_key && !form.clear_key)
  if (guide.keyRequired && !hasKey) errors.push(`${guide.keyLabel} es obligatoria.`)
  if (guide.modelRequired && !form.model_name.trim()) errors.push(`${guide.modelLabel} es obligatorio.`)
  if (form.batch_size < 1 || form.batch_size > 50) errors.push('El tamaño de lote debe estar entre 1 y 50.')
  return errors
}

function ServiceForm({
  open,
  editing,
  count,
  onClose,
  onSaved,
}: {
  open: boolean
  editing: AgentService | null
  count: number
  onClose: () => void
  onSaved: (svc: AgentService) => void
}) {
  const toast = useToast()
  const [form, setForm] = useState<FormState>(() =>
    editing
      ? {
          name: editing.name,
          service_type: editing.service_type,
          endpoint_url: editing.endpoint_url ?? '',
          api_key: '',
          clear_key: false,
          model_name: editing.model_name ?? '',
          batch_size: editing.batch_size,
          priority: editing.priority,
          is_active: editing.is_active,
        }
      : emptyForm('gemini', count),
  )
  const [showKey, setShowKey] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<ServiceTestResult | null>(null)

  /** Prueba la configuración del formulario sin guardarla (reutiliza la clave guardada al editar). */
  const testDraft = async () => {
    const problems = validate(form, editing)
    setErrors(problems)
    if (problems.length) return
    setTesting(true)
    setTestResult(null)
    try {
      const result = await api.services.testConfig({
        name: form.name.trim() || 'Prueba de conexión',
        service_type: form.service_type,
        endpoint_url: form.endpoint_url.trim() || null,
        api_key: form.clear_key ? null : form.api_key.trim() || null,
        model_name: form.model_name.trim() || null,
        batch_size: form.batch_size,
        priority: form.priority,
        service_id: editing && !form.clear_key && !form.api_key.trim() ? editing.id : null,
      })
      setTestResult(result)
      clientLog(
        result.ok ? 'INFO' : 'WARN',
        'network',
        `Prueba de ${form.name.trim() || catalog(form.service_type).label} sin guardar: ${result.status} (${result.latency_ms} ms) ${result.message}`,
      )
    } catch (err) {
      setErrors([errorMessage(err)])
    } finally {
      setTesting(false)
    }
  }

  const guide = SERVICE_GUIDES[form.service_type]
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }))

  const pickType = (type: ServiceType) => {
    setForm((f) => {
      const autoName = !editing && /^\S.* \d+$/.test(f.name) && f.name.startsWith(catalog(f.service_type).label)
      return { ...f, service_type: type, name: autoName ? `${catalog(type).label} ${count + 1}` : f.name, model_name: '' }
    })
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const problems = validate(form, editing)
    setErrors(problems)
    if (problems.length) return
    setSaving(true)
    try {
      const base = {
        name: form.name.trim(),
        service_type: form.service_type,
        endpoint_url: form.endpoint_url.trim() || null,
        model_name: form.model_name.trim() || null,
        batch_size: form.batch_size,
        priority: form.priority,
        is_active: form.is_active,
      }
      let saved: AgentService
      if (editing) {
        const update: ServiceUpdate = { ...base }
        if (form.clear_key) update.api_key = ''
        else if (form.api_key.trim()) update.api_key = form.api_key.trim()
        saved = await api.services.update(editing.id, update)
        toast.success('Servicio actualizado', saved.name)
      } else {
        const create: ServiceCreate = { ...base, api_key: form.api_key.trim() || null }
        saved = await api.services.create(create)
        toast.success('Servicio creado', `${saved.name} entra en el turno ${saved.priority}.`)
      }
      onSaved(saved)
      onClose()
    } catch (err) {
      setErrors([errorMessage(err)])
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="lg"
      title={editing ? `Editar ${editing.name}` : 'Nuevo servicio'}
      description="Servicio o agente que recibirá lotes de URLs en su turno."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button icon={FlaskConical} loading={testing} onClick={() => void testDraft()}>
            Probar conexión
          </Button>
          <Button variant="primary" type="submit" form="service-form" loading={saving}>
            {editing ? 'Guardar cambios' : 'Crear servicio'}
          </Button>
        </>
      }
    >
      <form id="service-form" onSubmit={(e) => void submit(e)} className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-[13px] font-medium text-mist-200">Tipo</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SERVICE_TYPES.map((type) => {
              const entry = catalog(type)
              const selected = form.service_type === type
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={selected}
                  disabled={Boolean(editing)}
                  onClick={() => pickType(type)}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors disabled:cursor-not-allowed',
                    selected ? 'bg-ink-750 text-mist-100' : 'text-mist-300 hover:bg-ink-800',
                    editing && !selected && 'opacity-40',
                  )}
                  style={selected ? { boxShadow: `inset 0 0 0 1.5px ${entry.color}` } : { boxShadow: 'inset 0 0 0 1px var(--color-ink-700)' }}
                >
                  <ServiceGlyph value={type} size={28} />
                  <span className="truncate">{entry.label}</span>
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-[13px] text-mist-400">{guide.summary}</p>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre" htmlFor="svc-name" required>
            <Input id="svc-name" value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={120} />
          </Field>
          <Field
            label={guide.modelLabel}
            htmlFor="svc-model"
            required={guide.modelRequired}
            hint={form.service_type === 'gemini' && !form.model_name ? `Vacío = ${guide.modelPlaceholder}` : undefined}
          >
            <Input
              id="svc-model"
              value={form.model_name}
              onChange={(e) => set('model_name', e.target.value)}
              placeholder={guide.modelPlaceholder}
              list={guide.modelSuggestions.length ? `models-${form.service_type}` : undefined}
              autoComplete="off"
            />
            {guide.modelSuggestions.length > 0 && (
              <datalist id={`models-${form.service_type}`}>
                {guide.modelSuggestions.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            )}
          </Field>
        </div>

        <Field label={guide.endpointLabel} htmlFor="svc-endpoint" required={guide.endpointRequired}>
          <Input
            id="svc-endpoint"
            value={form.endpoint_url}
            onChange={(e) => set('endpoint_url', e.target.value)}
            placeholder={guide.endpointPlaceholder}
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>

        <Field
          label={guide.keyLabel}
          htmlFor="svc-key"
          required={guide.keyRequired && !editing?.has_api_key}
          hint={
            editing?.has_api_key
              ? `Clave actual ${editing.api_key_masked}. Déjalo vacío para conservarla.`
              : 'Se guarda en la base de datos local y nunca se devuelve completa.'
          }
        >
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                id="svc-key"
                type={showKey ? 'text' : 'password'}
                value={form.api_key}
                onChange={(e) => setForm((f) => ({ ...f, api_key: e.target.value, clear_key: false }))}
                placeholder={editing?.has_api_key ? 'Sin cambios' : ''}
                autoComplete="new-password"
                spellCheck={false}
                className="pr-10"
                disabled={form.clear_key}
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
            {editing?.has_api_key && (
              <Button
                variant={form.clear_key ? 'danger' : 'ghost'}
                icon={X}
                onClick={() => setForm((f) => ({ ...f, clear_key: !f.clear_key, api_key: '' }))}
              >
                {form.clear_key ? 'Se borrará' : 'Borrar clave'}
              </Button>
            )}
          </div>
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Tareas por lote" htmlFor="svc-batch" hint="Por defecto 10">
            <Input
              id="svc-batch"
              type="number"
              min={1}
              max={50}
              value={form.batch_size}
              onChange={(e) => set('batch_size', Number(e.target.value) || 1)}
              className="tabular"
            />
          </Field>
          <Field label="Orden de turno" htmlFor="svc-priority" hint="Menor número, antes en la rotación">
            <Input
              id="svc-priority"
              type="number"
              min={0}
              max={1000}
              value={form.priority}
              onChange={(e) => set('priority', Math.max(0, Number(e.target.value) || 0))}
              className="tabular"
            />
          </Field>
          <div className="flex items-end pb-1.5">
            <Toggle id="svc-active" checked={form.is_active} onChange={(v) => set('is_active', v)} label="Activo" />
          </div>
        </div>

        <p className="rounded-xl bg-ink-800/70 px-3.5 py-3 text-[13px] leading-relaxed text-mist-300">{guide.notes}</p>

        {testResult && <TestResultPanel result={testResult} onClose={() => setTestResult(null)} />}

        {errors.length > 0 && (
          <ul className="space-y-1 rounded-xl bg-bad-400/8 px-3.5 py-3 text-[13px] text-bad-400 ring-1 ring-bad-400/25" role="alert">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
      </form>
    </Modal>
  )
}

function TestResultPanel({ result, onClose }: { result: ServiceTestResult; onClose: () => void }) {
  const tone =
    result.status === 'ok'
      ? 'text-ok-400 ring-ok-400/25 bg-ok-400/6'
      : result.status === 'delegated'
        ? 'text-[#c79bff] ring-[#b26bff]/25 bg-[#b26bff]/6'
        : 'text-bad-400 ring-bad-400/25 bg-bad-400/6'
  return (
    <div className={cn('rounded-xl px-4 py-3 ring-1', tone)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13.5px] font-medium">{result.message}</p>
          {result.latency_ms > 0 && <p className="mt-0.5 text-[12.5px] text-mist-400">{fmtNumber(result.latency_ms)} ms</p>}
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

export default function ServicesView({ active }: { active: boolean }) {
  const toast = useToast()
  const { services, servicesError, refreshServices, bumpData } = useApp()
  // Lectores: ven los mismos agentes que todos, sin poder cambiarlos
  const editor = canEdit(accessOf(useAuth()))
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AgentService | null>(null)
  const [toDelete, setToDelete] = useState<AgentService | null>(null)
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const [tests, setTests] = useState<Record<number, ServiceTestResult>>({})
  const [resettingAll, setResettingAll] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  const importButton = (
    <Button icon={Upload} onClick={() => setImportOpen(true)}>
      Importar agentes
    </Button>
  )

  useEffect(() => {
    if (active) void refreshServices()
  }, [active, refreshServices])

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy((b) => ({ ...b, [key]: true }))
    try {
      await action()
    } finally {
      setBusy((b) => ({ ...b, [key]: false }))
    }
  }

  const toggle = (svc: AgentService, value: boolean) =>
    run(`toggle-${svc.id}`, async () => {
      try {
        await api.services.toggle(svc.id, value)
        await refreshServices()
        bumpData()
      } catch (err) {
        toast.error('No se pudo cambiar el estado', errorMessage(err))
      }
    })

  const resetLimit = (svc: AgentService) =>
    run(`reset-${svc.id}`, async () => {
      try {
        await api.services.resetLimit(svc.id)
        await refreshServices()
        toast.success('Cuota reiniciada', `${svc.name} vuelve a estar disponible en la rotación.`)
      } catch (err) {
        toast.error('No se pudo reiniciar la cuota', errorMessage(err))
      }
    })

  const test = (svc: AgentService) =>
    run(`test-${svc.id}`, async () => {
      try {
        const result = await api.services.test(svc.id)
        setTests((t) => ({ ...t, [svc.id]: result }))
        await refreshServices()
      } catch (err) {
        toast.error('No se pudo ejecutar la prueba', errorMessage(err))
      }
    })

  const resetAll = async () => {
    setResettingAll(true)
    try {
      const result = await api.services.resetAll()
      await refreshServices()
      toast.success('Cuotas reiniciadas', `${result.reset} servicios disponibles de nuevo.`)
    } catch (err) {
      toast.error('No se pudieron reiniciar las cuotas', errorMessage(err))
    } finally {
      setResettingAll(false)
    }
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    await run(`delete-${toDelete.id}`, async () => {
      try {
        await api.services.remove(toDelete.id)
        toast.success('Servicio eliminado', toDelete.name)
        setToDelete(null)
        await refreshServices()
        bumpData()
      } catch (err) {
        toast.error('No se pudo eliminar', errorMessage(err))
      }
    })
  }

  const counts = {
    active: services.filter((s) => s.status === 'active').length,
    exhausted: services.filter((s) => s.status === 'exhausted').length,
    inactive: services.filter((s) => s.status === 'inactive').length,
  }

  return (
    <div className="space-y-6">
      <ViewHeader
        title="Servicios y turnos"
        description="Cada servicio recibe lotes de 10 URLs en su turno. Con un 429, un 401/403 o fallos seguidos se marca como agotado y su lote pasa al siguiente."
        actions={
          editor ? (
          <>
            <Button icon={RotateCcw} loading={resettingAll} onClick={() => void resetAll()} disabled={!services.length}>
              Reiniciar cuotas
            </Button>
            {importButton}
            <Button icon={Download} onClick={() => setExportOpen(true)} disabled={!services.length}>
              Exportar agentes
            </Button>
            <Button
              variant="primary"
              icon={Plus}
              onClick={() => {
                setEditing(null)
                setFormOpen(true)
              }}
            >
              Nuevo servicio
            </Button>
          </>
          ) : (
            <span className="inline-flex items-center gap-2 rounded-lg bg-ink-800 px-3 py-1.5 text-[13px] text-mist-300 ring-1 ring-ink-700">
              <Eye className="size-4 text-mist-400" aria-hidden />
              Solo lectura
            </span>
          )
        }
      />

      {!editor && (
        <p className="-mt-2 text-[13px] text-mist-400">
          Tu cuenta puede ver los agentes y su estado. Para crearlos o cambiarlos, pide al administrador el rol de
          operador.
        </p>
      )}

      {services.length > 0 && (
        <div className="flex flex-wrap gap-2 text-[13px]">
          {(['active', 'exhausted', 'inactive'] as const).map((key) => (
            <span key={key} className={cn('inline-flex items-center gap-2 rounded-lg px-2.5 py-1', STATUS_PILL[key].className)}>
              <span className="tabular font-semibold">{counts[key]}</span>
              {key === 'active' ? 'disponibles' : key === 'exhausted' ? 'agotados' : 'inactivos'}
            </span>
          ))}
        </div>
      )}

      <Panel bodyClassName="p-0">
        {servicesError ? (
          <EmptyState
            icon={<Server className="size-7" />}
            title="No se pudieron cargar los servicios"
            action={editor ? importButton : undefined}
          >
            {servicesError}
            {editor && (
              <span className="mt-1 block">
                ¿Faltan agentes en este backend? Importa el archivo de agentes que exportaste.
              </span>
            )}
          </EmptyState>
        ) : services.length === 0 ? (
          <EmptyState
            icon={<Server className="size-7" />}
            title="Todavía no hay servicios"
            action={
              editor && (
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" icon={Plus} onClick={() => setFormOpen(true)}>
                  Añadir el primer servicio
                </Button>
                {importButton}
              </div>
              )
            }
          >
            Añade claves de Gemini, flujos de n8n, Make, Zapier, apps de Dify, workflows de Coze, bots de Botpress o
            cualquier API compatible con OpenAI. Sin servicios, el motor usa el extractor regex interno.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-[13.5px]">
              <thead>
                <tr className="text-left text-[12.5px] text-mist-400">
                  <th className="w-20 py-3 pr-3 pl-5 font-medium">Turno</th>
                  <th className="py-3 pr-3 font-medium">Servicio</th>
                  <th className="py-3 pr-3 font-medium">Modelo</th>
                  <th className="py-3 pr-3 text-right font-medium">Lote</th>
                  <th className="py-3 pr-3 text-right font-medium">Peticiones hoy</th>
                  <th className="py-3 pr-3 font-medium">Estado</th>
                  <th className="py-3 pr-3 font-medium">Activo</th>
                  {editor && (
                    <th className="py-3 pr-4">
                      <span className="sr-only">Acciones</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {services.map((svc, index) => {
                  const entry = catalog(svc.service_type)
                  const pill = STATUS_PILL[svc.status]
                  const result = tests[svc.id]
                  return (
                    <Fragment key={svc.id}>
                      <tr className={cn('border-t border-ink-700/60 align-middle', svc.status === 'inactive' && 'text-mist-400')}>
                        <td className="tabular py-3 pr-3 pl-5 text-[13px] text-mist-500">{index + 1}</td>
                        <td className="max-w-[340px] py-3 pr-3">
                          <div className="flex items-center gap-3">
                            <ServiceGlyph value={svc.service_type} size={34} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-mist-100">{svc.name}</p>
                              <p className="truncate text-[12.5px]">
                                <span style={{ color: entry.color }}>{entry.label}</span>
                                <span className="ml-2 text-mist-500" title={svc.effective_endpoint ?? ''}>
                                  {svc.effective_endpoint ?? 'Sin endpoint'}
                                </span>
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="max-w-[180px] py-3 pr-3">
                          <span className="block truncate text-mist-300" title={svc.model_name ?? ''}>
                            {svc.model_name ?? '—'}
                          </span>
                        </td>
                        <td className="tabular py-3 pr-3 text-right">{svc.batch_size}</td>
                        <td className="tabular py-3 pr-3 text-right">
                          {fmtNumber(svc.requests_count)}
                          <span className="block text-[11.5px] text-mist-500">{fmtNumber(svc.total_requests)} en total</span>
                        </td>
                        <td className="py-3 pr-3">
                          <span className={cn('inline-flex h-6 items-center rounded-md px-2 text-[12px] font-medium', pill.className)}>
                            {pill.label}
                          </span>
                          {svc.status === 'exhausted' && svc.limit_reached_at && (
                            <span className="mt-0.5 block text-[11.5px] text-mist-500" title={svc.last_error ?? ''}>
                              desde las {fmtTime(svc.limit_reached_at)}
                            </span>
                          )}
                          {svc.status !== 'exhausted' && svc.last_used_at && (
                            <span className="mt-0.5 block text-[11.5px] text-mist-500">usado {fmtRelative(svc.last_used_at)}</span>
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          <Toggle
                            size="sm"
                            checked={svc.is_active}
                            disabled={!editor || busy[`toggle-${svc.id}`]}
                            onChange={(v) => void toggle(svc, v)}
                            ariaLabel={`${svc.is_active ? 'Desactivar' : 'Activar'} ${svc.name}`}
                          />
                        </td>
                        {editor && (
                        <td className="py-3 pr-4">
                          <div className="flex justify-end gap-0.5">
                            <IconButton
                              icon={FlaskConical}
                              label="Probar conexión"
                              loading={busy[`test-${svc.id}`]}
                              onClick={() => void test(svc)}
                            />
                            <IconButton
                              icon={RotateCcw}
                              label="Reiniciar cuota diaria"
                              tone={svc.status === 'exhausted' ? 'accent' : 'default'}
                              loading={busy[`reset-${svc.id}`]}
                              onClick={() => void resetLimit(svc)}
                            />
                            <IconButton
                              icon={Pencil}
                              label="Editar"
                              onClick={() => {
                                setEditing(svc)
                                setFormOpen(true)
                              }}
                            />
                            <IconButton icon={Trash} label="Eliminar" tone="danger" onClick={() => setToDelete(svc)} />
                          </div>
                        </td>
                        )}
                      </tr>
                      {(result || (svc.status === 'exhausted' && svc.last_error)) && (
                        <tr>
                          <td />
                          <td colSpan={editor ? 7 : 6} className="pr-4 pb-3">
                            {result ? (
                              <TestResultPanel
                                result={result}
                                onClose={() =>
                                  setTests((t) => {
                                    const next = { ...t }
                                    delete next[svc.id]
                                    return next
                                  })
                                }
                              />
                            ) : (
                              <p className="line-clamp-2 rounded-lg bg-bad-400/6 px-3 py-2 text-[12.5px] text-mist-300">
                                <span className="text-bad-400">Motivo:</span> {svc.last_error}
                              </p>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {formOpen && (
      <ServiceForm
        key={editing?.id ?? 'nuevo'}
        open={formOpen}
        editing={editing}
        count={services.length}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          void refreshServices()
          bumpData()
        }}
      />
      )}

      {exportOpen && (
        <ExportServicesDialog open={exportOpen} count={services.length} onClose={() => setExportOpen(false)} />
      )}
      {importOpen && (
        <ImportServicesDialog
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onImported={() => {
            void refreshServices()
            bumpData()
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Eliminar servicio"
        description={
          <>
            <strong className="text-mist-100">{toDelete?.name}</strong> dejará de recibir lotes. Los contactos ya
            guardados no se modifican.
          </>
        }
        confirmLabel="Eliminar servicio"
        busy={toDelete ? busy[`delete-${toDelete.id}`] : false}
        onConfirm={confirmDelete}
        onClose={() => setToDelete(null)}
      />
    </div>
  )
}
