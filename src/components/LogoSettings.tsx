import { Check, ImageUp, Trash, Wand } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { clientLog } from '../lib/clientLog'
import {
  LOGO_FILES,
  LOGO_FORMATS,
  LOGO_MIME,
  MAX_CUSTOM_LOGO_BYTES,
  probeFormat,
  setCustomLogo,
  setLogoPreference,
  useLogoSettings,
  type LogoFormat,
  type LogoPreference,
  type ProbeResult,
} from '../lib/logo'
import { AppLogo } from './AppLogo'
import { Button } from './ui/Button'
import { Modal } from './ui/Modal'
import { useToast } from './ui/Toast'
import { cn } from './ui/cn'

type Availability = Record<LogoFormat, ProbeResult | 'checking'>

function OptionCard({
  selected,
  onSelect,
  title,
  subtitle,
  preview,
  disabled,
}: {
  selected: boolean
  onSelect: () => void
  title: string
  subtitle: string
  preview: ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        'flex flex-col gap-3 rounded-xl p-3 text-left ring-1 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        selected ? 'bg-ink-750 ring-signal-400' : 'bg-ink-800/50 ring-ink-700 hover:bg-ink-800',
      )}
    >
      <div className="flex h-20 items-center justify-center rounded-lg bg-[repeating-conic-gradient(#1b2840_0_25%,#162136_0_50%)] bg-[length:16px_16px] p-2">
        {preview}
      </div>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[13.5px] font-medium text-mist-100">{title}</p>
          <p className="truncate text-[12px] text-mist-400">{subtitle}</p>
        </div>
        {selected && <Check className="mt-0.5 size-4 shrink-0 text-signal-400" aria-hidden />}
      </div>
    </button>
  )
}

export function LogoSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const settings = useLogoSettings()
  const [availability, setAvailability] = useState<Availability>({ svg: 'checking', png: 'checking', jpg: 'checking' })
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    for (const format of LOGO_FORMATS) {
      void probeFormat(format).then((result) => {
        if (!cancelled) setAvailability((a) => ({ ...a, [format]: result }))
      })
    }
    return () => {
      cancelled = true
    }
  }, [open])

  const choose = (preference: LogoPreference) => setLogoPreference(preference)

  const upload = (file: File) => {
    const format = LOGO_MIME[file.type] ?? (/\.svg$/i.test(file.name) ? 'svg' : undefined)
    if (!format) {
      toast.error('Formato no admitido', 'Usa un archivo SVG, PNG o JPG.')
      return
    }
    if (file.size > MAX_CUSTOM_LOGO_BYTES) {
      toast.error('Archivo demasiado grande', 'El logo debe pesar menos de 1,5 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      let dataUrl = String(reader.result)
      if (format === 'svg' && !dataUrl.startsWith('data:image/svg+xml')) {
        dataUrl = dataUrl.replace(/^data:[^;]*/, 'data:image/svg+xml')
      }
      if (setCustomLogo(dataUrl)) {
        clientLog('INFO', 'ui', `Logo subido: ${file.name} (${format.toUpperCase()}, ${Math.round(file.size / 1024)} KB)`)
        toast.success('Logo actualizado', `${file.name} se guardó en este navegador.`)
      } else {
        toast.error('No se pudo guardar el logo', 'El almacenamiento del navegador está lleno o bloqueado.')
      }
    }
    reader.onerror = () => toast.error('No se pudo leer el archivo')
    reader.readAsDataURL(file)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="lg"
      title="Logo de la página"
      description="Se muestra en la cabecera. Admite SVG, PNG y JPG: coloca logo.svg, logo.png o logo.jpg en la carpeta public/ del frontend o sube uno aquí."
      footer={
        <Button variant="primary" onClick={onClose}>
          Listo
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-4 rounded-xl bg-ink-950/60 px-4 py-3 ring-1 ring-ink-700">
          <AppLogo className="h-12" />
          <div className="min-w-0">
            <p className="text-[13.5px] font-medium text-mist-100">Vista previa actual</p>
            <p className="text-[12.5px] text-mist-400">
              {settings.preference === 'auto'
                ? 'Automático: SVG, luego PNG, luego JPG'
                : settings.preference === 'custom'
                  ? 'Logo subido en este navegador'
                  : `Preferido: ${settings.preference.toUpperCase()} (si falta se usa otro formato)`}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <OptionCard
            selected={settings.preference === 'auto'}
            onSelect={() => choose('auto')}
            title="Automático"
            subtitle="SVG → PNG → JPG"
            preview={<Wand className="size-7 text-mist-300" aria-hidden />}
          />
          {LOGO_FORMATS.map((format) => {
            const state = availability[format]
            const ok = state !== 'checking' && state.ok
            return (
              <OptionCard
                key={format}
                selected={settings.preference === format}
                onSelect={() => choose(format)}
                disabled={state !== 'checking' && !state.ok}
                title={format.toUpperCase()}
                subtitle={
                  state === 'checking'
                    ? 'Comprobando…'
                    : ok
                      ? `public/${state.url.split('/').pop()?.split('?')[0]}${state.width ? `, ${state.width}×${state.height}` : ''}`
                      : `Falta public/${LOGO_FILES[format][0]}`
                }
                preview={
                  ok ? (
                    <img src={state.url} alt={`Logo ${format.toUpperCase()}`} className="max-h-full max-w-full object-contain" />
                  ) : (
                    <span className="text-[12px] text-mist-500">{state === 'checking' ? '…' : 'No encontrado'}</span>
                  )
                }
              />
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-ink-800/50 px-4 py-3 ring-1 ring-ink-700">
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-medium text-mist-100">Subir un logo</p>
            <p className="text-[12.5px] text-mist-400">SVG, PNG o JPG de hasta 1,5 MB. Tiene prioridad sobre los archivos de public/.</p>
          </div>
          {settings.custom && (
            <Button
              variant={settings.preference === 'custom' ? 'secondary' : 'ghost'}
              onClick={() => choose('custom')}
              icon={settings.preference === 'custom' ? Check : undefined}
            >
              Usar el subido
            </Button>
          )}
          {settings.custom && (
            <Button
              variant="danger"
              icon={Trash}
              onClick={() => {
                setCustomLogo(null)
                clientLog('INFO', 'ui', 'Logo subido eliminado')
              }}
            >
              Quitar
            </Button>
          )}
          <Button icon={ImageUp} onClick={() => fileInput.current?.click()}>
            Elegir archivo
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".svg,.png,.jpg,.jpeg,image/svg+xml,image/png,image/jpeg"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) upload(file)
              e.target.value = ''
            }}
          />
        </div>
      </div>
    </Modal>
  )
}
