import { ArrowDown, ArrowUp, Eye, Plus, Send, Trash, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { Toggle } from '../../components/ui/Toggle'
import { useToast } from '../../components/ui/Toast'
import { cn } from '../../components/ui/cn'
import { useApp } from '../../lib/AppContext'
import { api, errorMessage } from '../../lib/api'
import { countryName, flagOf, sectorName } from '../../lib/classification'
import { fmtNumber } from '../../lib/format'
import type { MailButton, MailLanguage, MailPreview, MailRoute, MailRouteInput, MailSender, MailStep } from '../../types/mail'
import {
  LANGUAGE_DEFAULTS,
  LEVEL_LABEL,
  OUTCOME_LABEL,
  TIMEZONES,
  blankStep,
  newKey,
  starterRoute,
  starterSteps,
  targetName,
} from './shared'

const TEST_TO_STORAGE = 'publicity-ton.mail-test-to'
const LEVELS = ['A', 'B', 'C', 'D', 'SIN']
const HOURS = Array.from({ length: 25 }, (_, h) => h)

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] whitespace-nowrap ring-1 ring-inset transition-colors',
        active ? 'bg-signal-400/15 text-signal-300 ring-signal-400/50' : 'text-mist-300 ring-ink-600 hover:bg-ink-800',
      )}
    >
      {children}
    </button>
  )
}

function toInput(route: MailRoute): MailRouteInput {
  const { id: _id, created_at: _c, updated_at: _u, ...rest } = route
  return { ...rest, language: rest.language ?? 'es', steps: rest.steps.map((s) => ({ ...s, buttons: s.buttons.map((b) => ({ ...b })) })) }
}

/** Los pasos siguen siendo la plantilla inicial sin tocar (se pueden cambiar de idioma sin perder nada). */
function isStarter(steps: MailStep[], brand: string, language: MailLanguage): boolean {
  return JSON.stringify(steps) === JSON.stringify(starterSteps(brand, language))
}

interface RouteEditorProps {
  open: boolean
  route: MailRoute | null
  /** Nombre de la campaña para la ruta inicial (BRAND_NAME del backend) */
  brand?: string
  senders: MailSender[]
  variables: Record<string, string>
  onClose: () => void
  onSaved: (route: MailRoute) => void
}

export function RouteEditor({ open, route, brand = 'CNS', senders, variables, onClose, onSaved }: RouteEditorProps) {
  const { meta } = useApp()
  const toast = useToast()
  const names = meta?.classification
  const [form, setForm] = useState<MailRouteInput>(() => (route ? toInput(route) : starterRoute(null, '', brand)))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ step: MailStep; data: MailPreview | null; loading: boolean } | null>(null)
  const [testing, setTesting] = useState<MailStep | null>(null)
  // Conteos reales de la base: incluyen sectores y países que no están en el catálogo
  // (p. ej. «comercio», que mandan los agentes en lotes de perfil C-MX-comercio)
  const [counts, setCounts] = useState<{ sectors: Record<string, number>; countries: Record<string, number> }>({ sectors: {}, countries: {} })

  useEffect(() => {
    if (open) {
      setForm(route ? toInput(route) : starterRoute(null, '', brand))
      setError(null)
      api
        .stats()
        .then((s) => setCounts({ sectors: s.by_sector ?? {}, countries: s.by_country ?? {} }))
        .catch(() => undefined)
    }
  }, [open, route])

  const sectors = useMemo(() => {
    const keys = new Set([...Object.keys(names?.sectors ?? {}), ...Object.keys(counts.sectors)])
    keys.delete('unknown')
    if (form.sector && form.sector !== 'unknown') keys.add(form.sector)
    return [...keys].sort(
      (a, b) => (counts.sectors[b] ?? 0) - (counts.sectors[a] ?? 0) || sectorName(a, names).localeCompare(sectorName(b, names), 'es'),
    )
  }, [names, counts.sectors, form.sector])
  const countries = useMemo(() => {
    const preferred = ['CO', 'MX', 'ES', 'US', 'AR', 'CL', 'PE', 'EC']
    const keys = new Set([...Object.keys(names?.countries ?? {}), ...Object.keys(counts.countries), ...form.countries])
    keys.delete('unknown')
    const rest = [...keys]
      .filter((c) => !preferred.includes(c))
      .sort((a, b) => (counts.countries[b] ?? 0) - (counts.countries[a] ?? 0) || countryName(a, names).localeCompare(countryName(b, names), 'es'))
    return [...preferred.filter((c) => keys.has(c) || !names), ...rest]
  }, [names, counts.countries, form.countries])
  const countLabel = (n: number | undefined) => (n ? ` · ${fmtNumber(n)}` : '')

  const set = <K extends keyof MailRouteInput>(key: K, value: MailRouteInput[K]) => setForm((f) => ({ ...f, [key]: value }))
  const language: MailLanguage = form.language ?? 'es'
  const changeLanguage = (next: MailLanguage) =>
    setForm((f) => {
      const current: MailLanguage = f.language ?? 'es'
      if (next === current) return f
      const old = LANGUAGE_DEFAULTS[current]
      const sameSchedule = f.timezone === old.timezone && f.start_hour === old.start_hour && f.end_hour === old.end_hour
      return {
        ...f,
        language: next,
        // Si aún no se tocaron, la plantilla y el horario pasan al otro idioma
        steps: isStarter(f.steps, brand, current) ? starterSteps(brand, next) : f.steps,
        ...(sameSchedule ? LANGUAGE_DEFAULTS[next] : {}),
      }
    })
  const stepsLookTranslated = isStarter(form.steps, brand, language) || !isStarter(form.steps, brand, language === 'en' ? 'es' : 'en')
  const toggleIn = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

  const updateStep = (index: number, step: MailStep) =>
    setForm((f) => ({ ...f, steps: f.steps.map((s, i) => (i === index ? step : s)) }))
  const removeStep = (index: number) =>
    setForm((f) => {
      const gone = f.steps[index].key
      const steps = f.steps
        .filter((_, i) => i !== index)
        .map((s) => ({
          ...s,
          no_action_next: s.no_action_next === gone ? null : s.no_action_next,
          buttons: s.buttons.map((b) => (b.next === gone ? { ...b, next: null } : b)),
        }))
      return { ...f, steps }
    })
  const moveStep = (index: number, delta: number) =>
    setForm((f) => {
      const target = index + delta
      if (target < 0 || target >= f.steps.length) return f
      const steps = [...f.steps]
      ;[steps[index], steps[target]] = [steps[target], steps[index]]
      return { ...f, steps }
    })
  const addStep = () =>
    setForm((f) => ({ ...f, steps: [...f.steps, blankStep(f.steps.map((s) => s.key), f.steps.length)] }))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const saved = route ? await api.mail.updateRoute(route.id, form) : await api.mail.createRoute(form)
      toast.success(route ? 'Ruta guardada' : 'Ruta creada', saved.enabled ? 'Está activa: enviará cuando el envío general esté encendido.' : 'Está inactiva hasta que la actives.')
      onSaved(saved)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const openPreview = async (step: MailStep) => {
    setPreview({ step, data: null, loading: true })
    try {
      const data = await api.mail.preview(step, form.physical_address, route?.id, form.chat_links, language)
      setPreview({ step, data, loading: false })
    } catch (err) {
      setPreview(null)
      toast.error('No se pudo generar la vista previa', errorMessage(err))
    }
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        width="lg"
        title={route ? `Editar ruta «${route.name}»` : 'Nueva ruta de envío'}
        description="A quién le escribe, desde qué buzones, en qué horario y qué correo sigue según lo que responda cada contacto."
        footer={
          <>
            {error && <p className="mr-auto max-w-md self-center text-[13px] text-bad-400">{error}</p>}
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="primary" type="submit" form="route-form" loading={saving}>
              {route ? 'Guardar cambios' : 'Crear ruta'}
            </Button>
          </>
        }
      >
        <form id="route-form" onSubmit={submit} className="flex flex-col gap-6">
          <section className="grid gap-4 sm:grid-cols-[1fr_8rem]">
            <Field label="Nombre de la ruta" htmlFor="route-name" required>
              <Input id="route-name" value={form.name} onChange={(e) => set('name', e.target.value)} required maxLength={120} />
            </Field>
            <Field label="Prioridad" htmlFor="route-priority" hint="Menor = primero">
              <Input
                id="route-priority"
                type="number"
                min={0}
                value={form.priority}
                onChange={(e) => set('priority', Number(e.target.value) || 0)}
              />
            </Field>
            <Field
              label="Idioma de los correos"
              htmlFor="route-language"
              className="sm:col-span-2"
              hint={
                language === 'en'
                  ? 'El pie, el enlace de baja, las páginas de los botones y el chat salen en inglés. Escribe los pasos en inglés.'
                  : 'El pie, el enlace de baja, las páginas de los botones y el chat salen en español.'
              }
            >
              <Select id="route-language" value={language} onChange={(e) => changeLanguage(e.target.value as MailLanguage)}>
                <option value="es">Español</option>
                <option value="en">Inglés (Estados Unidos)</option>
              </Select>
            </Field>
            {!stepsLookTranslated && (
              <p role="status" className="rounded-lg bg-signal-400/10 px-3 py-2 text-[13px] text-signal-300 ring-1 ring-signal-400/30 ring-inset sm:col-span-2">
                {language === 'en'
                  ? 'Los pasos siguen con la plantilla en español: tradúcelos antes de activar la ruta.'
                  : 'Los pasos siguen con la plantilla en inglés: tradúcelos antes de activar la ruta.'}
              </p>
            )}
            <div className="sm:col-span-2">
              <Toggle
                checked={form.enabled}
                onChange={(v) => set('enabled', v)}
                label="Ruta activa"
                description="Solo envía si además el envío general (arriba del panel) está encendido."
              />
            </div>
          </section>

          <section className="flex flex-col gap-4">
            <h3 className="text-[13px] font-semibold tracking-wide text-mist-400 uppercase">A quién le escribe</h3>
            <Field label="Sector" htmlFor="route-sector" hint="Incluye los sectores que mandan tus agentes. El número es cuántos contactos hay de cada uno.">
              <Select
                id="route-sector"
                value={form.sector ?? ''}
                onChange={(e) => {
                  const value = e.target.value || null
                  setForm((f) => ({
                    ...f,
                    sector: value,
                    name: !route && (f.name === 'Nueva ruta' || f.name === sectorName(f.sector, names)) && value && value !== 'unknown' ? sectorName(value, names) : f.name,
                  }))
                }}
              >
                <option value="">Todos los sectores</option>
                <option value="unknown">{`Sin sector${countLabel(counts.sectors.unknown)}`}</option>
                {sectors.map((s) => (
                  <option key={s} value={s}>
                    {`${sectorName(s, names)}${countLabel(counts.sectors[s])}`}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Países"
              hint={form.countries.length ? `${form.countries.length} elegido(s)` : 'Ninguno elegido = todos los países. Revisa qué permite la ley de cada uno antes de activar.'}
            >
              <div className="flex flex-wrap gap-1.5">
                {countries.map((c) => (
                  <Chip key={c} active={form.countries.includes(c)} onClick={() => set('countries', toggleIn(form.countries, c))}>
                    {flagOf(c)} {countryName(c, names)}
                    {counts.countries[c] ? <span className="text-[11.5px] text-mist-500">{fmtNumber(counts.countries[c])}</span> : null}
                  </Chip>
                ))}
                <Chip active={form.countries.includes('unknown')} onClick={() => set('countries', toggleIn(form.countries, 'unknown'))}>
                  Sin país
                  {counts.countries.unknown ? <span className="text-[11.5px] text-mist-500">{fmtNumber(counts.countries.unknown)}</span> : null}
                </Chip>
              </div>
            </Field>
            <Field label="Niveles" hint="Se escribe primero al nivel A, luego B, C, D y sin nivel; dentro de cada nivel, del contacto más antiguo al más nuevo. Los clientes nunca reciben estos correos.">
              <div className="flex flex-wrap gap-1.5">
                {LEVELS.map((lv) => (
                  <Chip key={lv} active={form.levels.includes(lv)} onClick={() => set('levels', toggleIn(form.levels, lv))}>
                    {LEVEL_LABEL[lv]}
                  </Chip>
                ))}
              </div>
            </Field>
          </section>

          <section className="flex flex-col gap-4">
            <h3 className="text-[13px] font-semibold tracking-wide text-mist-400 uppercase">Desde dónde y cuándo</h3>
            <Field label="Buzones" hint={senders.length ? 'Ninguno elegido = todos los buzones activos. Cada contacto sigue recibiendo desde el mismo buzón.' : 'Crea un buzón en la pestaña «Buzones».'}>
              <div className="flex flex-wrap gap-1.5">
                {senders.map((s) => (
                  <Chip key={s.id} active={form.sender_ids.includes(s.id)} onClick={() => set('sender_ids', toggleIn(form.sender_ids, s.id))}>
                    {s.name} <span className="text-mist-500">{s.from_email}</span>
                  </Chip>
                ))}
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-[1fr_7rem_7rem]">
              <Field label="Zona horaria" htmlFor="route-tz">
                <Select id="route-tz" value={form.timezone} onChange={(e) => set('timezone', e.target.value)}>
                  {TIMEZONES.map((tz) => (
                    <option key={tz.id} value={tz.id}>
                      {tz.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Desde" htmlFor="route-start">
                <Select id="route-start" value={form.start_hour} onChange={(e) => set('start_hour', Number(e.target.value))}>
                  {HOURS.slice(0, 24).map((h) => (
                    <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Hasta" htmlFor="route-end">
                <Select id="route-end" value={form.end_hour} onChange={(e) => set('end_hour', Number(e.target.value))}>
                  {HOURS.slice(1).map((h) => (
                    <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <Toggle checked={form.weekdays_only} onChange={(v) => set('weekdays_only', v)} label="Solo de lunes a viernes" size="sm" />
            <Field
              label="Dirección física (pie del correo)"
              htmlFor="route-address"
              required={form.enabled}
              hint="Obligatoria por ley en los correos publicitarios (CAN-SPAM, LSSI…). Va en el pie junto al enlace de baja."
            >
              <Input
                id="route-address"
                value={form.physical_address}
                onChange={(e) => set('physical_address', e.target.value)}
                placeholder="Razón social · Calle 00 # 00-00, Ciudad, País"
                maxLength={300}
              />
            </Field>
            <Toggle
              checked={form.chat_links ?? true}
              onChange={(v) => set('chat_links', v)}
              label="Botones de WhatsApp y Telegram"
              description="Cada correo invita a escribir por chat con el código del contacto. Si escribe, la ruta se detiene y queda como interesado."
              size="sm"
            />
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-semibold tracking-wide text-mist-400 uppercase">Pasos</h3>
                <p className="text-[12.5px] text-mist-400">El paso 1 es el primer correo. Cada botón lleva a otro paso o termina la ruta.</p>
              </div>
              <Button size="sm" icon={Plus} onClick={addStep} disabled={form.steps.length >= 20}>
                Agregar paso
              </Button>
            </div>
            {form.steps.map((step, index) => (
              <StepCard
                key={step.key}
                step={step}
                index={index}
                steps={form.steps}
                variables={variables}
                canTest={Boolean(route)}
                onChange={(next) => updateStep(index, next)}
                onRemove={() => removeStep(index)}
                onMove={(delta) => moveStep(index, delta)}
                onPreview={() => void openPreview(step)}
                onTest={() => setTesting(step)}
              />
            ))}
          </section>
        </form>
      </Modal>

      <Modal
        open={preview !== null}
        onClose={() => setPreview(null)}
        width="lg"
        title={preview?.data ? preview.data.subject : 'Vista previa'}
        description={preview?.data ? `Así lo vería ${preview.data.sample_email} (datos de un contacto real de la ruta, si hay).` : 'Generando…'}
      >
        {preview?.data && (
          <iframe
            title="Vista previa del correo"
            sandbox=""
            srcDoc={preview.data.html}
            className="h-[60vh] w-full rounded-lg bg-white"
          />
        )}
      </Modal>

      <TestSendDialog
        step={testing}
        route={route}
        senders={senders}
        physicalAddress={form.physical_address}
        language={language}
        onClose={() => setTesting(null)}
      />
    </>
  )
}

interface StepCardProps {
  step: MailStep
  index: number
  steps: MailStep[]
  variables: Record<string, string>
  canTest: boolean
  onChange: (step: MailStep) => void
  onRemove: () => void
  onMove: (delta: number) => void
  onPreview: () => void
  onTest: () => void
}

function StepCard({ step, index, steps, variables, canTest, onChange, onRemove, onMove, onPreview, onTest }: StepCardProps) {
  const body = useRef<HTMLTextAreaElement>(null)
  const others = steps.filter((s) => s.key !== step.key)
  const set = <K extends keyof MailStep>(key: K, value: MailStep[K]) => onChange({ ...step, [key]: value })
  const setButton = (i: number, button: MailButton) => set('buttons', step.buttons.map((b, j) => (j === i ? button : b)))
  const addButton = () =>
    set('buttons', [
      ...step.buttons,
      { key: newKey('b', step.buttons.map((b) => b.key)), label: '', outcome: 'other', next: null, thanks: '' },
    ])

  const insertVariable = (name: string) => {
    const token = `{{${name}}}`
    const el = body.current
    if (!el) return set('body', step.body + token)
    const start = el.selectionStart ?? step.body.length
    const end = el.selectionEnd ?? start
    const next = step.body.slice(0, start) + token + step.body.slice(end)
    onChange({ ...step, body: next })
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + token.length, start + token.length)
    })
  }

  const waitLabel = step.buttons.length ? 'Si no hace clic en' : 'Después de'
  return (
    <article className="rounded-xl bg-ink-900/70 ring-1 ring-ink-700">
      <header className="flex flex-wrap items-center gap-2 border-b border-ink-700 px-4 py-2.5">
        <span className="inline-flex size-6 items-center justify-center rounded-md bg-signal-400/15 text-[12px] font-semibold text-signal-300">
          {index + 1}
        </span>
        <div className="w-64 max-w-full">
          <Input
            aria-label={`Nombre del paso ${index + 1}`}
            value={step.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="Nombre del paso"
            maxLength={80}
          />
        </div>
        {index === 0 && <span className="text-[12px] text-mist-400">primer correo</span>}
        <div className="ml-auto flex items-center gap-0.5">
          <Button size="sm" variant="ghost" icon={Eye} onClick={onPreview} disabled={!step.subject || !step.body}>
            Vista previa
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={Send}
            onClick={onTest}
            disabled={!canTest || !step.subject || !step.body}
            title={canTest ? 'Enviar este paso a tu correo' : 'Guarda la ruta para enviar una prueba'}
          >
            Prueba
          </Button>
          <IconButton icon={ArrowUp} label="Subir paso" onClick={() => onMove(-1)} disabled={index === 0} />
          <IconButton icon={ArrowDown} label="Bajar paso" onClick={() => onMove(1)} disabled={index === steps.length - 1} />
          <IconButton icon={Trash} label="Eliminar paso" tone="danger" onClick={onRemove} disabled={steps.length === 1} />
        </div>
      </header>
      <div className="flex flex-col gap-3 p-4">
        <Field label="Asunto" htmlFor={`subject-${step.key}`}>
          <Input id={`subject-${step.key}`} value={step.subject} onChange={(e) => set('subject', e.target.value)} maxLength={200} />
        </Field>
        <Field
          label="Mensaje"
          htmlFor={`body-${step.key}`}
          hint={
            <span className="flex flex-wrap items-center gap-1">
              Variables:
              {Object.entries(variables).map(([name, help]) => (
                <button
                  key={name}
                  type="button"
                  title={help}
                  onClick={() => insertVariable(name)}
                  className="rounded bg-ink-750 px-1.5 py-0.5 font-mono text-[11.5px] text-mist-200 hover:bg-ink-700"
                >
                  {`{{${name}}}`}
                </button>
              ))}
              · Deja una línea en blanco entre párrafos.
            </span>
          }
        >
          <Textarea id={`body-${step.key}`} ref={body} rows={6} value={step.body} onChange={(e) => set('body', e.target.value)} />
        </Field>

        <div className="flex flex-col gap-2">
          <p className="text-[13px] font-medium text-mist-200">Botones del correo</p>
          {step.buttons.length === 0 && <p className="text-[12.5px] text-mist-400">Sin botones: el contacto solo puede responder por correo.</p>}
          {step.buttons.map((button, i) => (
            <div key={button.key} className="grid gap-2 rounded-lg bg-ink-850 p-3 ring-1 ring-ink-700 sm:grid-cols-[1.3fr_1fr_1fr_auto]">
              <Input aria-label="Texto del botón" placeholder="Texto del botón" value={button.label} maxLength={60} onChange={(e) => setButton(i, { ...button, label: e.target.value })} />
              <Select aria-label="Qué significa" value={button.outcome} onChange={(e) => setButton(i, { ...button, outcome: e.target.value as MailButton['outcome'] })}>
                {(Object.keys(OUTCOME_LABEL) as Array<MailButton['outcome']>).map((o) => (
                  <option key={o} value={o}>
                    {OUTCOME_LABEL[o]}
                  </option>
                ))}
              </Select>
              <Select aria-label="Qué pasa después" value={button.next ?? ''} onChange={(e) => setButton(i, { ...button, next: e.target.value || null })}>
                <option value="">Termina la ruta</option>
                {others.map((s) => (
                  <option key={s.key} value={s.key}>
                    → {targetName(s.key, steps)}
                  </option>
                ))}
              </Select>
              <IconButton icon={X} label="Quitar botón" tone="danger" onClick={() => set('buttons', step.buttons.filter((_, j) => j !== i))} />
              <Input
                aria-label="Enlace del botón"
                type="url"
                placeholder="Enlace a tu página o calendario (opcional): https://…"
                value={button.url ?? ''}
                maxLength={500}
                onChange={(e) => setButton(i, { ...button, url: e.target.value.trim() || null })}
                className="sm:col-span-4"
              />
              {button.url ? (
                <p className="text-[12px] text-mist-500 sm:col-span-4">
                  Al pulsar «Continuar» se registra la respuesta y se abre el enlace con el código del contacto (?ref=…) y las marcas utm de la ruta.
                </p>
              ) : (
                <Input
                  aria-label="Mensaje de agradecimiento"
                  placeholder="Mensaje que ve al confirmar (opcional)"
                  value={button.thanks}
                  maxLength={600}
                  onChange={(e) => setButton(i, { ...button, thanks: e.target.value })}
                  className="sm:col-span-4"
                />
              )}
            </div>
          ))}
          {step.buttons.length < 3 && (
            <div>
              <Button size="sm" variant="ghost" icon={Plus} onClick={addButton}>
                Agregar botón
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[13px] text-mist-300">
          <span>{waitLabel}</span>
          <div className="w-20">
            <Input
              aria-label="Días de espera"
              type="number"
              min={0}
              max={90}
              step={0.5}
              value={step.wait_days}
              onChange={(e) => set('wait_days', Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <span>día(s) →</span>
          <div className="w-60 max-w-full">
            <Select
              aria-label="Paso si no responde"
              value={step.no_action_next ?? ''}
              onChange={(e) => set('no_action_next', e.target.value || null)}
            >
              <option value="">{step.buttons.length ? 'termina la ruta' : 'no envía nada más'}</option>
              {others.map((s) => (
                <option key={s.key} value={s.key}>
                  {targetName(s.key, steps)}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>
    </article>
  )
}

function TestSendDialog({
  step,
  route,
  senders,
  physicalAddress,
  language,
  onClose,
}: {
  step: MailStep | null
  route: MailRoute | null
  senders: MailSender[]
  physicalAddress: string
  language: MailLanguage
  onClose: () => void
}) {
  const toast = useToast()
  const [to, setTo] = useState(() => {
    try {
      return localStorage.getItem(TEST_TO_STORAGE) ?? ''
    } catch {
      return ''
    }
  })
  const [senderId, setSenderId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (step) setSenderId(route?.sender_ids[0] ?? senders[0]?.id ?? null)
  }, [step, route, senders])

  const send = async (event: FormEvent) => {
    event.preventDefault()
    if (!step || !route) return
    setBusy(true)
    try {
      localStorage.setItem(TEST_TO_STORAGE, to)
    } catch {
      /* sin almacenamiento */
    }
    try {
      const result = await api.mail.testRoute(route.id, { to, step, sender_id: senderId, physical_address: physicalAddress, language })
      toast.success('Prueba enviada', `«${result.subject}» a ${result.to}`)
      onClose()
    } catch (err) {
      toast.error('No se pudo enviar la prueba', errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={step !== null}
      onClose={onClose}
      title="Enviar una prueba"
      description="Llega con [PRUEBA] en el asunto. Sus botones no registran nada."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="test-send-form" icon={Send} loading={busy} disabled={!senders.length}>
            Enviar prueba
          </Button>
        </>
      }
    >
      <form id="test-send-form" onSubmit={send} className="flex flex-col gap-4">
        <Field label="Enviar a" htmlFor="test-to" required>
          <Input id="test-to" type="email" required value={to} onChange={(e) => setTo(e.target.value)} placeholder="tu-correo@empresa.com" />
        </Field>
        <Field label="Desde el buzón" htmlFor="test-sender" hint={senders.length ? undefined : 'Crea primero un buzón.'}>
          <Select id="test-sender" value={senderId ?? ''} onChange={(e) => setSenderId(Number(e.target.value) || null)}>
            {senders.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.from_email}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Modal>
  )
}
