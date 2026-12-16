import { Inbox, MailCheck, Pencil, Plus, RefreshCw, Send, Trash } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { Field, Input, Select } from '../../components/ui/Field'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { EmptyState, Panel } from '../../components/ui/Panel'
import { PasswordInput } from '../../components/ui/PasswordInput'
import { Toggle } from '../../components/ui/Toggle'
import { useToast } from '../../components/ui/Toast'
import { cn } from '../../components/ui/cn'
import { api, errorMessage } from '../../lib/api'
import { fmtNumber, fmtRelative } from '../../lib/format'
import type { MailSender, MailSenderInput } from '../../types/mail'
import { SMTP_PRESETS, emptySender, imapHostFor } from './shared'

const TEST_TO_STORAGE = 'publicity-ton.mail-test-to'

function senderState(sender: MailSender): { label: string; tone: string } {
  if (!sender.enabled) return { label: 'Apagado', tone: 'bg-ink-700 text-mist-400' }
  if (sender.paused_until && new Date(sender.paused_until) > new Date())
    return { label: sender.last_error?.includes('rebotes') ? 'En pausa por rebotes' : 'En pausa por fallos', tone: 'bg-bad-400/12 text-bad-400' }
  if (sender.sent_24h >= sender.daily_limit) return { label: 'Cupo del día lleno', tone: 'bg-signal-400/12 text-signal-300' }
  return { label: 'Activo', tone: 'bg-ok-400/12 text-ok-400' }
}

function toInput(sender: MailSender): MailSenderInput {
  return {
    name: sender.name,
    from_email: sender.from_email,
    from_name: sender.from_name,
    reply_to: sender.reply_to,
    smtp_host: sender.smtp_host,
    smtp_port: sender.smtp_port,
    smtp_security: sender.smtp_security,
    smtp_username: sender.smtp_username,
    smtp_password: '',
    clear_password: false,
    daily_limit: sender.daily_limit,
    interval_seconds: sender.interval_seconds,
    enabled: sender.enabled,
    imap_enabled: sender.imap_enabled,
    imap_host: sender.imap_host,
    imap_port: sender.imap_port,
    imap_folder: sender.imap_folder,
  }
}

/** Línea de estado del lector de respuestas de un buzón. */
function InboxLine({ sender }: { sender: MailSender }) {
  if (!sender.imap_enabled) {
    return <p className="mt-0.5 text-[12px] text-mist-500">No lee respuestas: si alguien contesta por correo, márcalo a mano en Actividad.</p>
  }
  if (sender.imap_error) return <p className="mt-0.5 text-[12px] text-bad-400">Bandeja: {sender.imap_error}</p>
  return (
    <p className="mt-0.5 text-[12px] text-mist-500">
      Lee respuestas de {sender.imap_host_effective} · {sender.imap_checked_at ? `revisada ${fmtRelative(sender.imap_checked_at)}` : 'aún sin revisar'}
    </p>
  )
}

export function SendersPanel({ senders, onChanged }: { senders: MailSender[]; onChanged: () => void }) {
  const toast = useToast()
  const [editing, setEditing] = useState<MailSender | 'new' | null>(null)
  const [removing, setRemoving] = useState<MailSender | null>(null)
  const [testing, setTesting] = useState<MailSender | null>(null)
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState<number | null>(null)
  const [polling, setPolling] = useState(false)

  const checkInbox = async (sender: MailSender) => {
    setChecking(sender.id)
    try {
      const result = await api.mail.testInbox(sender.id)
      toast.success('La bandeja se puede leer', `${result.host} · ${result.folder} · ${fmtNumber(result.messages)} correos`)
    } catch (err) {
      toast.error('No se pudo leer la bandeja', errorMessage(err))
    } finally {
      setChecking(null)
      onChanged()
    }
  }

  const pollNow = async () => {
    setPolling(true)
    try {
      const r = await api.mail.pollInbox()
      if (r.skipped_reason === 'busy' || r.skipped_reason === 'other-instance') toast.success('Ya se están revisando las bandejas', 'Vuelve a mirar en un momento.')
      else
        toast.success(
          'Bandejas revisadas',
          `${fmtNumber(r.read)} correos nuevos · ${fmtNumber(r.replied)} respuestas · ${fmtNumber(r.bounced)} rebotes · ${fmtNumber(r.auto)} automáticas`,
        )
    } catch (err) {
      toast.error('No se pudieron revisar las bandejas', errorMessage(err))
    } finally {
      setPolling(false)
      onChanged()
    }
  }

  const remove = async () => {
    if (!removing) return
    setBusy(true)
    try {
      await api.mail.removeSender(removing.id)
      toast.success('Buzón eliminado', removing.name)
      setRemoving(null)
      onChanged()
    } catch (err) {
      toast.error('No se pudo eliminar', errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      title="Buzones"
      description="Cuentas de correo que envían. Cada una respeta su límite diario y una pausa entre correos, y lee su bandeja para detener la ruta de quien contesta."
      actions={
        <>
          {senders.some((s) => s.imap_enabled) && (
            <Button size="sm" variant="ghost" icon={RefreshCw} loading={polling} onClick={() => void pollNow()}>
              Revisar respuestas
            </Button>
          )}
          <Button size="sm" variant="primary" icon={Plus} onClick={() => setEditing('new')}>
            Agregar buzón
          </Button>
        </>
      }
      bodyClassName="p-0"
    >
      {senders.length === 0 ? (
        <EmptyState icon={<Inbox className="size-7" />} title="Todavía no hay buzones">
          Para probar en tu computador usa <strong>Mailpit</strong>: no envía nada de verdad y te muestra cada correo. Para enviar de
          verdad, usa una cuenta de tu dominio comercial (p. ej. <code>comercial@tu-dominio.com</code>) con SPF, DKIM y DMARC.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-ink-700/70">
          {senders.map((sender) => {
            const state = senderState(sender)
            const pct = sender.daily_limit ? Math.min(100, (sender.sent_24h / sender.daily_limit) * 100) : 0
            return (
              <li key={sender.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3.5">
                <div className="min-w-[14rem] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[14px] font-medium text-mist-100">{sender.name}</p>
                    <span className={cn('rounded-md px-1.5 py-0.5 text-[11.5px] font-medium', state.tone)}>{state.label}</span>
                  </div>
                  <p className="text-[12.5px] text-mist-400">
                    {sender.from_name ? `${sender.from_name} · ` : ''}
                    {sender.from_email} · {sender.smtp_host}:{sender.smtp_port}
                  </p>
                  {sender.last_error && <p className="mt-0.5 text-[12px] text-bad-400">Último error: {sender.last_error}</p>}
                  <InboxLine sender={sender} />
                </div>
                <div className="w-48">
                  <div className="flex justify-between text-[12px] text-mist-400">
                    <span>Últimas 24 h</span>
                    <span className="tabular text-mist-200">
                      {fmtNumber(sender.sent_24h)} / {fmtNumber(sender.daily_limit)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-700">
                    <div className="h-full rounded-full bg-signal-400" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1 text-[11.5px] text-mist-500">
                    1 cada {sender.interval_seconds} s · último {fmtRelative(sender.last_sent_at)}
                  </p>
                </div>
                <div className="flex items-center gap-0.5">
                  <Button size="sm" variant="ghost" icon={Send} onClick={() => setTesting(sender)}>
                    Probar
                  </Button>
                  {sender.imap_enabled && (
                    <Button size="sm" variant="ghost" icon={MailCheck} loading={checking === sender.id} onClick={() => void checkInbox(sender)}>
                      Probar bandeja
                    </Button>
                  )}
                  <IconButton icon={Pencil} label="Editar buzón" onClick={() => setEditing(sender)} />
                  <IconButton icon={Trash} label="Eliminar buzón" tone="danger" onClick={() => setRemoving(sender)} />
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <SenderForm
        open={editing !== null}
        sender={editing === 'new' ? null : editing}
        count={senders.length}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          onChanged()
        }}
      />
      <SenderTest sender={testing} onClose={() => setTesting(null)} />
      <ConfirmDialog
        open={removing !== null}
        title="¿Eliminar este buzón?"
        description={
          <>
            <strong>{removing?.name}</strong> deja de enviar. Los contactos que iban por este buzón siguen su ruta desde otro buzón activo.
          </>
        }
        confirmLabel="Eliminar"
        busy={busy}
        onConfirm={remove}
        onClose={() => setRemoving(null)}
      />
    </Panel>
  )
}

function SenderForm({
  open,
  sender,
  count,
  onClose,
  onSaved,
}: {
  open: boolean
  sender: MailSender | null
  count: number
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [form, setForm] = useState<MailSenderInput>(() => emptySender(count))
  const [preset, setPreset] = useState('mailpit')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setForm(sender ? toInput(sender) : emptySender(count))
    setPreset(sender ? (SMTP_PRESETS.find((p) => p.host === sender.smtp_host)?.id ?? 'other') : 'mailpit')
    setError(null)
  }, [open, sender, count])

  const set = <K extends keyof MailSenderInput>(key: K, value: MailSenderInput[K]) => setForm((f) => ({ ...f, [key]: value }))
  const applyPreset = (id: string) => {
    setPreset(id)
    const p = SMTP_PRESETS.find((x) => x.id === id)
    if (!p) return
    setForm((f) => ({
      ...f,
      smtp_host: p.host || f.smtp_host,
      smtp_port: p.port,
      smtp_security: p.security,
      smtp_username: id === 'mailpit' ? null : f.smtp_username || f.from_email || null,
      imap_enabled: p.imap,
      imap_host: null,
    }))
  }
  const hint = SMTP_PRESETS.find((p) => p.id === preset)?.hint

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const body = { ...form, smtp_username: form.smtp_username || null, reply_to: form.reply_to || null }
      if (sender) await api.mail.updateSender(sender.id, body)
      else await api.mail.createSender(body)
      toast.success(sender ? 'Buzón guardado' : 'Buzón creado', form.from_email)
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={sender ? `Editar «${sender.name}»` : 'Agregar buzón'}
      description="La contraseña se guarda cifrada y nunca se vuelve a mostrar."
      footer={
        <>
          {error && <p className="mr-auto max-w-xs self-center text-[13px] text-bad-400">{error}</p>}
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="sender-form" loading={saving}>
            {sender ? 'Guardar' : 'Agregar'}
          </Button>
        </>
      }
    >
      <form id="sender-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Proveedor" htmlFor="sender-preset" className="sm:col-span-2" hint={hint}>
          <Select id="sender-preset" value={preset} onChange={(e) => applyPreset(e.target.value)}>
            {SMTP_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Nombre interno" htmlFor="sender-name" required>
          <Input id="sender-name" value={form.name} onChange={(e) => set('name', e.target.value)} required maxLength={80} />
        </Field>
        <Field label="Nombre visible" htmlFor="sender-from-name" hint="Lo que ve el contacto, p. ej. «Gabriel de CNS»">
          <Input id="sender-from-name" value={form.from_name} onChange={(e) => set('from_name', e.target.value)} maxLength={120} />
        </Field>
        <Field label="Correo remitente" htmlFor="sender-from" required>
          <Input id="sender-from" type="email" value={form.from_email} onChange={(e) => set('from_email', e.target.value)} required placeholder="comercial@tu-dominio.com" />
        </Field>
        <Field
          label="Responder a"
          htmlFor="sender-reply"
          hint={form.imap_enabled ? 'Déjalo vacío: así las respuestas llegan a este buzón y el sistema las detecta.' : 'Opcional: dónde llegan las respuestas'}
        >
          <Input id="sender-reply" type="email" value={form.reply_to ?? ''} onChange={(e) => set('reply_to', e.target.value || null)} />
        </Field>
        <Field label="Servidor SMTP" htmlFor="sender-host" required>
          <Input id="sender-host" value={form.smtp_host} onChange={(e) => set('smtp_host', e.target.value)} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Puerto" htmlFor="sender-port">
            <Input id="sender-port" type="number" min={1} max={65535} value={form.smtp_port} onChange={(e) => set('smtp_port', Number(e.target.value) || 587)} />
          </Field>
          <Field label="Seguridad" htmlFor="sender-security">
            <Select id="sender-security" value={form.smtp_security} onChange={(e) => set('smtp_security', e.target.value as MailSenderInput['smtp_security'])}>
              <option value="starttls">STARTTLS</option>
              <option value="ssl">SSL/TLS</option>
              <option value="none">Ninguna</option>
            </Select>
          </Field>
        </div>
        <Field label="Usuario SMTP" htmlFor="sender-user" hint="Vacío si el servidor no pide usuario (Mailpit)">
          <Input id="sender-user" value={form.smtp_username ?? ''} onChange={(e) => set('smtp_username', e.target.value || null)} autoComplete="off" />
        </Field>
        <Field
          label="Contraseña SMTP"
          htmlFor="sender-pass"
          hint={sender?.has_password ? 'Guardada. Déjala vacía para no cambiarla.' : undefined}
        >
          <PasswordInput id="sender-pass" value={form.smtp_password ?? ''} onChange={(e) => set('smtp_password', e.target.value)} autoComplete="new-password" />
        </Field>
        <Field label="Máximo por día (24 h)" htmlFor="sender-limit" hint="Empieza con 30–50 en un buzón nuevo y sube poco a poco.">
          <Input id="sender-limit" type="number" min={0} max={5000} value={form.daily_limit} onChange={(e) => set('daily_limit', Math.max(0, Number(e.target.value) || 0))} />
        </Field>
        <Field label="Pausa entre correos (segundos)" htmlFor="sender-interval">
          <Input id="sender-interval" type="number" min={5} value={form.interval_seconds} onChange={(e) => set('interval_seconds', Math.max(5, Number(e.target.value) || 90))} />
        </Field>
        <div className="sm:col-span-2">
          <Toggle checked={form.enabled} onChange={(v) => set('enabled', v)} label="Buzón activo" size="sm" />
        </div>
        <div className="border-t border-ink-700/70 pt-4 sm:col-span-2">
          <Toggle checked={form.imap_enabled} onChange={(v) => set('imap_enabled', v)} label="Leer respuestas (IMAP)" size="sm" />
          <p className="mt-1 text-[12px] text-mist-500">
            Revisa la bandeja con el mismo usuario y contraseña. Si alguien contesta, su ruta se detiene; si pide que no le escriban, queda en la
            lista de exclusión; y los rebotes se marcan solos. No marca nada como leído.
          </p>
        </div>
        {form.imap_enabled && (
          <>
            <Field label="Servidor IMAP" htmlFor="sender-imap-host" hint="Vacío = el que corresponde al SMTP">
              <Input
                id="sender-imap-host"
                value={form.imap_host ?? ''}
                onChange={(e) => set('imap_host', e.target.value || null)}
                placeholder={imapHostFor(form.smtp_host) || 'imap.tu-proveedor.com'}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Puerto IMAP" htmlFor="sender-imap-port" hint="SSL/TLS">
                <Input id="sender-imap-port" type="number" min={1} max={65535} value={form.imap_port} onChange={(e) => set('imap_port', Number(e.target.value) || 993)} />
              </Field>
              <Field label="Carpeta" htmlFor="sender-imap-folder">
                <Input id="sender-imap-folder" value={form.imap_folder} onChange={(e) => set('imap_folder', e.target.value || 'INBOX')} maxLength={120} />
              </Field>
            </div>
          </>
        )}
      </form>
    </Modal>
  )
}

function SenderTest({ sender, onClose }: { sender: MailSender | null; onClose: () => void }) {
  const toast = useToast()
  const [to, setTo] = useState(() => {
    try {
      return localStorage.getItem(TEST_TO_STORAGE) ?? ''
    } catch {
      return ''
    }
  })
  const [busy, setBusy] = useState(false)

  const send = async (event: FormEvent) => {
    event.preventDefault()
    if (!sender) return
    setBusy(true)
    try {
      localStorage.setItem(TEST_TO_STORAGE, to)
    } catch {
      /* sin almacenamiento */
    }
    try {
      await api.mail.testSender(sender.id, to)
      toast.success('Correo de prueba enviado', `Revisa ${to}`)
      onClose()
    } catch (err) {
      toast.error('El buzón no pudo enviar', errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={sender !== null}
      onClose={onClose}
      title={`Probar «${sender?.name ?? ''}»`}
      description="Envía un correo corto para comprobar el servidor, el usuario y la contraseña."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="sender-test-form" icon={Send} loading={busy}>
            Enviar
          </Button>
        </>
      }
    >
      <form id="sender-test-form" onSubmit={send}>
        <Field label="Enviar a" htmlFor="sender-test-to" required>
          <Input id="sender-test-to" type="email" required value={to} onChange={(e) => setTo(e.target.value)} placeholder="tu-correo@empresa.com" />
        </Field>
      </form>
    </Modal>
  )
}
