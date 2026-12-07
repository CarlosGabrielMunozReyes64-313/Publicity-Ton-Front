import { Download, FileUp, KeyRound, ShieldAlert, Upload } from 'lucide-react'
import { useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from 'react'
import {
  ApiError,
  api,
  describeApiBase,
  errorMessage,
  getAdminKey,
  getApiBase,
  normalizeApiBase,
  setAdminKey,
  setApiBase,
} from '../lib/api'
import { catalog } from '../lib/catalog'
import { clientLog } from '../lib/clientLog'
import { fmtDateTime } from '../lib/format'
import { useAuth } from '../lib/session'
import {
  SERVICES_EXPORT_FORMAT,
  SERVICES_EXPORT_VERSION,
  SERVICE_TYPES,
  type ServiceImportItem,
  type ServiceImportMode,
  type ServiceImportResult,
  type ServicesConfigFile,
} from '../types/api'
import { Button } from './ui/Button'
import { Modal } from './ui/Modal'
import { ServiceGlyph } from './ui/OriginChip'
import { Toggle } from './ui/Toggle'
import { useToast } from './ui/Toast'
import { cn } from './ui/cn'

// ------------------------------------------------------------------ utilidades

function todayStamp(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function downloadJson(data: unknown, name: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const href = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = href
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(href), 2000)
}

/** Lee y valida un archivo exportado por el panel. Lanza un Error con un mensaje claro si no sirve. */
export function parseServicesFile(text: string): ServicesConfigFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('El archivo no es un JSON válido.')
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('El archivo no tiene el formato de una exportación de agentes.')
  }
  const doc = data as Partial<ServicesConfigFile>
  if (doc.format !== undefined && doc.format !== SERVICES_EXPORT_FORMAT) {
    throw new Error('Este archivo no es una exportación de agentes de Publicity-Ton.')
  }
  if (typeof doc.version === 'number' && doc.version > SERVICES_EXPORT_VERSION) {
    throw new Error(`El archivo es de una versión más nueva (${doc.version}). Actualiza el panel y el backend.`)
  }
  if (!Array.isArray(doc.services)) throw new Error('El archivo no contiene la lista de agentes ("services").')
  doc.services.forEach((svc, index) => {
    if (!svc || typeof svc !== 'object' || typeof svc.name !== 'string' || !svc.name.trim()) {
      throw new Error(`El agente #${index + 1} no tiene nombre.`)
    }
    if (!(SERVICE_TYPES as readonly string[]).includes(svc.service_type)) {
      throw new Error(`El agente "${svc.name}" tiene un tipo desconocido (${String(svc.service_type)}).`)
    }
  })
  return {
    format: SERVICES_EXPORT_FORMAT,
    version: typeof doc.version === 'number' ? doc.version : SERVICES_EXPORT_VERSION,
    exported_at: typeof doc.exported_at === 'string' ? doc.exported_at : '',
    includes_api_keys: doc.includes_api_keys ?? doc.services.some((s) => Boolean(s.api_key)),
    services: doc.services,
    connection: doc.connection && typeof doc.connection === 'object' ? doc.connection : null,
  }
}

function SecretsWarning({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl bg-signal-400/8 px-3.5 py-3 text-[13px] leading-relaxed text-mist-200 ring-1 ring-signal-400/25">
      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-signal-400" aria-hidden />
      <div>{children}</div>
    </div>
  )
}

// ------------------------------------------------------------------ exportar

export function ExportServicesDialog({ open, onClose, count }: { open: boolean; onClose: () => void; count: number }) {
  const toast = useToast()
  // Con sesión de usuario el panel se abre con correo y contraseña: el archivo no lleva la clave admin
  const sessionMode = Boolean(useAuth().session)
  const [includeKeys, setIncludeKeys] = useState(true)
  const [includeConnection, setIncludeConnection] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const exportNow = async () => {
    setBusy(true)
    setError(null)
    try {
      const doc = await api.services.exportConfig(includeKeys)
      const file: ServicesConfigFile = { ...doc }
      if (includeConnection) {
        file.connection = { api_base: getApiBase() || null, admin_key: sessionMode ? null : getAdminKey() || null }
      }
      const name = `publicity-ton-agentes-${todayStamp()}.json`
      downloadJson(file, name)
      clientLog(
        'INFO',
        'ui',
        `Configuración de ${doc.services.length} agentes exportada a ${name} (claves: ${includeKeys ? 'sí' : 'no'}, conexión: ${includeConnection ? 'sí' : 'no'})`,
      )
      toast.success('Archivo descargado', `${doc.services.length} agentes · ${name}`)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const includesAdminKey = includeConnection && !sessionMode && Boolean(getAdminKey())
  const secrets = [includeKeys && 'las claves de tus agentes', includesAdminKey && 'la clave de administración del panel'].filter(Boolean)

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Exportar agentes"
      description={`Descarga un archivo con la configuración de tus ${count} agentes para cargarla en cualquier navegador o dispositivo.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" icon={Download} loading={busy} onClick={() => void exportNow()}>
            Descargar archivo
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Toggle
          checked={includeKeys}
          onChange={setIncludeKeys}
          label="Incluir las claves de los agentes"
          description="Necesarias para volver a crear los agentes en otro backend. Sin ellas, el archivo solo actualiza agentes que ya existen."
        />
        <Toggle
          checked={includeConnection}
          onChange={setIncludeConnection}
          label="Incluir la conexión del panel"
          description={
            sessionMode
              ? 'URL de la API del backend. No incluye la clave de administración: con tu sesión no hace falta.'
              : 'URL de la API y clave de administración: al importar el archivo en otro navegador, el panel queda conectado sin escribir nada.'
          }
        />
        {secrets.length > 0 && (
          <SecretsWarning>
            El archivo llevará <strong className="text-mist-100">{secrets.join(' y ')}</strong>. Quien lo tenga podrá usar tus
            agentes{includesAdminKey ? ' y entrar al panel' : ''}: guárdalo en un lugar privado y no lo subas a GitHub ni
            lo compartas por chat.
          </SecretsWarning>
        )}
        {error && (
          <p className="rounded-xl bg-bad-400/8 px-3.5 py-3 text-[13px] text-bad-400 ring-1 ring-bad-400/25" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ importar

const ACTION_STYLE: Record<ServiceImportItem['action'], { label: string; className: string }> = {
  created: { label: 'Se crea', className: 'bg-ok-400/12 text-ok-400' },
  updated: { label: 'Se actualiza', className: 'bg-signal-400/12 text-signal-300' },
  unchanged: { label: 'Sin cambios', className: 'bg-ink-700 text-mist-400' },
  deleted: { label: 'Se elimina', className: 'bg-bad-400/12 text-bad-400' },
}

const CHANGE_LABEL: Record<string, string> = {
  name: 'nombre',
  endpoint_url: 'URL',
  model_name: 'modelo',
  batch_size: 'lote',
  is_active: 'activo',
  priority: 'turno',
  api_key: 'clave',
}

function describeImportError(err: unknown, usingFileKey: boolean, sessionMode = false): string {
  if (err instanceof ApiError) {
    if (sessionMode && (err.status === 401 || err.status === 403)) {
      return err.status === 403 ? 'Tu rol no permite importar agentes: pide al administrador el rol de operador.' : errorMessage(err)
    }
    if (err.status === 401 || err.status === 403) {
      return usingFileKey
        ? 'La clave de administración guardada en el archivo no es válida para este backend (¿la cambiaste en Railway?). Desactiva "Usar la conexión del archivo", escribe la clave actual en Conexión y vuelve a intentarlo.'
        : 'Este navegador no tiene una clave de administración válida. Usa un archivo exportado con la conexión incluida o escribe la clave en Conexión.'
    }
    if (err.status === 422 && err.details.length) return err.details.join('\n')
  }
  return errorMessage(err)
}

export function ImportServicesDialog({
  open,
  onClose,
  onImported,
}: {
  open: boolean
  onClose: () => void
  onImported: () => void
}) {
  const toast = useToast()
  // Con sesión de usuario se importa siempre en el backend de la sesión (cambiar de URL la cerraría)
  const sessionMode = Boolean(useAuth().session)
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<ServicesConfigFile | null>(null)
  const [fileName, setFileName] = useState('')
  const [parseError, setParseError] = useState<string | null>(null)
  const [useConnection, setUseConnection] = useState(true)
  const [mode, setMode] = useState<ServiceImportMode>('merge')
  const [preview, setPreview] = useState<ServiceImportResult | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [dragging, setDragging] = useState(false)

  const fileConnection = file?.connection ?? null
  const fileBase = fileConnection?.api_base ? normalizeApiBase(fileConnection.api_base) : null
  const fileKey = fileConnection?.admin_key?.trim() || ''
  const hasFileConnection = !sessionMode && Boolean(fileBase || fileKey)

  /** Conexión con la que se previsualiza e importa (la del archivo o la de este navegador). */
  const connectionFor = (doc: ServicesConfigFile | null, withFile: boolean) => {
    if (sessionMode) return undefined
    const conn = doc?.connection ?? null
    const base = conn?.api_base ? normalizeApiBase(conn.api_base) : null
    const key = conn?.admin_key?.trim() || ''
    return withFile && (base || key) ? { base: base ?? getApiBase(), adminKey: key || getAdminKey() } : { base: getApiBase(), adminKey: getAdminKey() }
  }

  const runPreview = async (doc: ServicesConfigFile, nextMode: ServiceImportMode, withFile: boolean) => {
    setPreviewing(true)
    setPreview(null)
    setPreviewError(null)
    const conn = connectionFor(doc, withFile)
    try {
      const result = await api.services.importConfig(
        { format: doc.format, version: doc.version, services: doc.services, mode: nextMode, dry_run: true },
        conn,
      )
      setPreview(result)
    } catch (err) {
      setPreviewError(describeImportError(err, !sessionMode && withFile && Boolean(doc.connection?.admin_key), sessionMode))
    } finally {
      setPreviewing(false)
    }
  }

  const loadFile = async (picked: File | undefined) => {
    if (!picked) return
    setParseError(null)
    setPreview(null)
    setPreviewError(null)
    try {
      const doc = parseServicesFile(await picked.text())
      setFile(doc)
      setFileName(picked.name)
      const withFile = !sessionMode && Boolean(doc.connection?.api_base || doc.connection?.admin_key)
      setUseConnection(withFile)
      setMode('merge')
      clientLog('INFO', 'ui', `Archivo de agentes cargado: ${picked.name} (${doc.services.length} agentes)`)
      void runPreview(doc, 'merge', withFile)
    } catch (err) {
      setFile(null)
      setFileName(picked.name)
      setParseError(errorMessage(err))
    }
  }

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    void loadFile(event.target.files?.[0])
    event.target.value = ''
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    void loadFile(event.dataTransfer.files?.[0])
  }

  const changeMode = (next: ServiceImportMode) => {
    setMode(next)
    if (file) void runPreview(file, next, useConnection)
  }

  const changeUseConnection = (value: boolean) => {
    setUseConnection(value)
    if (file) void runPreview(file, mode, value)
  }

  const reset = () => {
    setFile(null)
    setFileName('')
    setParseError(null)
    setPreview(null)
    setPreviewError(null)
    setMode('merge')
  }

  const close = () => {
    reset()
    onClose()
  }

  const importNow = async () => {
    if (!file) return
    setImporting(true)
    setPreviewError(null)
    try {
      if (useConnection && hasFileConnection) {
        if (fileBase !== null && fileBase !== getApiBase()) setApiBase(fileBase)
        if (fileKey && fileKey !== getAdminKey()) setAdminKey(fileKey)
      }
      const result = await api.services.importConfig({
        format: file.format,
        version: file.version,
        services: file.services,
        mode,
      })
      const parts = [
        `${result.created} creados`,
        `${result.updated} actualizados`,
        `${result.unchanged} sin cambios`,
        result.deleted ? `${result.deleted} eliminados` : '',
      ].filter(Boolean)
      clientLog('INFO', 'ui', `Agentes importados desde ${fileName}: ${parts.join(', ')}`)
      toast.success('Agentes importados', parts.join(' · '))
      onImported()
      close()
    } catch (err) {
      setPreviewError(describeImportError(err, !sessionMode && useConnection && Boolean(fileKey), sessionMode))
    } finally {
      setImporting(false)
    }
  }

  const deletions = preview?.deleted ?? 0

  return (
    <Modal
      open={open}
      onClose={close}
      width="lg"
      title="Importar agentes"
      description="Carga un archivo exportado desde el panel. Los agentes que ya existen no se duplican: se actualizan."
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button
            variant={mode === 'replace' && deletions > 0 ? 'danger' : 'primary'}
            icon={Upload}
            loading={importing}
            disabled={!file || previewing || Boolean(previewError) || !preview}
            onClick={() => void importNow()}
          >
            {mode === 'replace' && deletions > 0 ? `Importar y eliminar ${deletions}` : 'Importar agentes'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <input ref={input} type="file" accept=".json,application/json" className="hidden" onChange={onPick} />
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            'flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-colors',
            dragging ? 'border-signal-400 bg-signal-400/6' : 'border-ink-600 bg-ink-900/40',
          )}
        >
          <FileUp className="size-6 text-mist-400" aria-hidden />
          {file ? (
            <p className="text-[13.5px] text-mist-200">
              <span className="font-medium text-mist-100">{fileName}</span>
              <span className="block text-[12.5px] text-mist-400">
                {file.services.length} agentes
                {file.exported_at ? ` · exportado ${fmtDateTime(file.exported_at)}` : ''} ·{' '}
                {file.includes_api_keys ? 'con claves' : 'sin claves'}
              </span>
            </p>
          ) : (
            <p className="text-[13.5px] text-mist-300">Arrastra aquí el archivo .json o elígelo desde tu dispositivo.</p>
          )}
          <Button size="sm" icon={FileUp} onClick={() => input.current?.click()}>
            {file ? 'Elegir otro archivo' : 'Elegir archivo'}
          </Button>
        </div>

        {parseError && (
          <p className="rounded-xl bg-bad-400/8 px-3.5 py-3 text-[13px] text-bad-400 ring-1 ring-bad-400/25" role="alert">
            {fileName ? `${fileName}: ` : ''}
            {parseError}
          </p>
        )}

        {file && (
          <>
            {hasFileConnection && (
              <Toggle
                checked={useConnection}
                onChange={changeUseConnection}
                label="Usar la conexión guardada en el archivo"
                description={
                  <>
                    {fileBase ? `API: ${describeApiBase(fileBase)}` : 'API: la de este navegador'}
                    {fileKey ? ' · incluye la clave de administración' : ''}.{' '}
                    {useConnection
                      ? 'Este navegador quedará conectado con esos datos.'
                      : 'Desactivado: se usa la conexión que ya tiene este navegador.'}
                  </>
                }
              />
            )}
            {!file.includes_api_keys && (
              <p className="flex gap-2 rounded-xl bg-ink-800/70 px-3.5 py-3 text-[13px] leading-relaxed text-mist-300">
                <KeyRound className="mt-0.5 size-4 shrink-0 text-mist-400" aria-hidden />
                El archivo no trae las claves de los agentes: solo se pueden actualizar los que ya existen en el backend
                (sus claves guardadas se conservan).
              </p>
            )}

            <fieldset>
              <legend className="mb-2 text-[13px] font-medium text-mist-200">Qué hacer con los agentes actuales</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ['merge', 'Agregar y actualizar', 'Recomendado. No borra nada: crea los que faltan y actualiza los que ya existen.'],
                    ['replace', 'Reemplazar todo', 'Deja exactamente los agentes del archivo: elimina los que no estén en él.'],
                  ] as const
                ).map(([value, label, hint]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    onClick={() => changeMode(value)}
                    className={cn(
                      'rounded-xl px-3.5 py-3 text-left transition-colors',
                      mode === value ? 'bg-ink-750 ring-[1.5px] ring-signal-400' : 'ring-1 ring-ink-700 hover:bg-ink-800',
                    )}
                  >
                    <span className="block text-[13.5px] font-medium text-mist-100">{label}</span>
                    <span className="block text-[12.5px] leading-snug text-mist-400">{hint}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div>
              <p className="mb-2 text-[13px] font-medium text-mist-200">Vista previa</p>
              {previewing && <p className="text-[13px] text-mist-400">Calculando qué cambiará…</p>}
              {previewError && (
                <p
                  className="rounded-xl bg-bad-400/8 px-3.5 py-3 text-[13px] whitespace-pre-line text-bad-400 ring-1 ring-bad-400/25"
                  role="alert"
                >
                  {previewError}
                </p>
              )}
              {preview && (
                <>
                  <div className="mb-2 flex flex-wrap gap-2 text-[12.5px]">
                    {(['created', 'updated', 'unchanged', 'deleted'] as const).map((action) => (
                      <span key={action} className={cn('inline-flex items-center gap-1.5 rounded-lg px-2 py-1', ACTION_STYLE[action].className)}>
                        <span className="tabular font-semibold">{preview[action]}</span>
                        {ACTION_STYLE[action].label.toLowerCase()}
                      </span>
                    ))}
                  </div>
                  <ul className="max-h-60 divide-y divide-ink-700/60 overflow-y-auto rounded-xl ring-1 ring-ink-700">
                    {preview.items.map((item, index) => (
                      <li key={`${item.action}-${item.name}-${index}`} className="flex items-center gap-3 px-3 py-2">
                        <ServiceGlyph value={item.service_type} size={26} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] text-mist-100">{item.name}</p>
                          <p className="truncate text-[12px] text-mist-500">
                            {catalog(item.service_type).label}
                            {item.changes.length > 0 && ` · cambia ${item.changes.map((c) => CHANGE_LABEL[c] ?? c).join(', ')}`}
                          </p>
                        </div>
                        <span className={cn('rounded-md px-2 py-0.5 text-[11.5px] font-medium', ACTION_STYLE[item.action].className)}>
                          {ACTION_STYLE[item.action].label}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
