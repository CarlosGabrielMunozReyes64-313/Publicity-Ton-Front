import { Ban, Check, Copy, MessageCircle, Plug, Search, Send } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { Field, Input, Textarea } from '../../components/ui/Field'
import { EmptyState, Panel } from '../../components/ui/Panel'
import { Toggle } from '../../components/ui/Toggle'
import { useToast } from '../../components/ui/Toast'
import { cn } from '../../components/ui/cn'
import { useCopy } from '../../hooks/useCopy'
import { useDebounced } from '../../hooks/useDebounced'
import { usePolling } from '../../hooks/usePolling'
import { api, errorMessage } from '../../lib/api'
import { fmtNumber, fmtRelative } from '../../lib/format'
import type { ChatChannel, ChatContact, ChatMessage, ChatStatus } from '../../types/chat'

const CHANNEL_LABEL: Record<ChatChannel, string> = { whatsapp: 'WhatsApp', telegram: 'Telegram' }
const CHANNEL_TONE: Record<ChatChannel, string> = {
  whatsapp: 'bg-ok-400/12 text-ok-400',
  telegram: 'bg-info-400/12 text-info-400',
}

function Tag({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={cn('rounded-md px-1.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap', tone)}>{children}</span>
}

function Check2({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-[13px]">
      <span className={cn('inline-flex size-4 items-center justify-center rounded-full', ok ? 'bg-ok-400/15 text-ok-400' : 'bg-ink-700 text-mist-500')}>
        {ok ? <Check className="size-3" /> : <span className="size-1.5 rounded-full bg-mist-500" />}
      </span>
      <span className={ok ? 'text-mist-200' : 'text-mist-400'}>{label}</span>
    </li>
  )
}

function CopyLine({ value }: { value: string }) {
  const [copied, copy] = useCopy()
  return (
    <div className="flex items-center gap-2 rounded-lg bg-ink-950/60 px-2.5 py-1.5 ring-1 ring-ink-700">
      <code className="min-w-0 flex-1 truncate text-[12px] text-mist-300">{value}</code>
      <button type="button" onClick={() => void copy(value)} className="text-mist-400 hover:text-mist-100" aria-label="Copiar">
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
    </div>
  )
}

function who(contact: ChatContact): string {
  return contact.name || contact.phone || (contact.username ? `@${contact.username}` : contact.external_id)
}

function SetupPanel({ status, onChanged }: { status: ChatStatus; onChanged: () => void }) {
  const toast = useToast()
  const [connecting, setConnecting] = useState(false)
  const [welcome, setWelcome] = useState(status.settings.welcome_text)
  const [welcomeEn, setWelcomeEn] = useState(status.settings.welcome_text_en ?? '')
  const [welcomeLang, setWelcomeLang] = useState<'es' | 'en'>('es')
  const [autoReply, setAutoReply] = useState(status.settings.auto_reply)
  const [saving, setSaving] = useState(false)
  const wa = status.whatsapp
  const tg = status.telegram

  useEffect(() => {
    setWelcome(status.settings.welcome_text)
    setWelcomeEn(status.settings.welcome_text_en ?? '')
    setAutoReply(status.settings.auto_reply)
  }, [status.settings.welcome_text, status.settings.welcome_text_en, status.settings.auto_reply])

  const connect = async () => {
    setConnecting(true)
    try {
      const r = await api.chat.telegramConnect()
      if (r.warning) toast.error('Bot conectado, pero revisa el nombre', r.warning)
      else toast.success('Bot de Telegram conectado', r.username ? `@${r.username}` : r.webhook_url)
      onChanged()
    } catch (err) {
      toast.error('No se pudo conectar el bot', errorMessage(err))
    } finally {
      setConnecting(false)
    }
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      await api.chat.saveSettings({ auto_reply: autoReply, welcome_text: welcome, welcome_text_en: welcomeEn })
      toast.success('Bienvenida guardada')
      onChanged()
    } catch (err) {
      toast.error('No se pudo guardar', errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel
      title="Canales"
      description="Nadie recibe un chat sin haber escrito primero: los correos invitan a escribir con un código y aquí se contesta. Las claves se ponen en las variables del backend en Railway."
    >
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Tag tone={CHANNEL_TONE.whatsapp}>WhatsApp</Tag>
            {wa.number && <span className="text-[13px] text-mist-300">+{wa.number}</span>}
          </div>
          <ul className="flex flex-col gap-1.5">
            <Check2 ok={wa.links} label="Enlaces en los correos (WHATSAPP_NUMBER)" />
            <Check2 ok={wa.api} label="API oficial para recibir y responder (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID)" />
            <Check2 ok={wa.signature && wa.verify_token} label="Webhook seguro (WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN)" />
          </ul>
          {wa.webhook_url && (
            <Field label="URL del webhook (en Meta for Developers, campo «messages»)">
              <CopyLine value={wa.webhook_url} />
            </Field>
          )}
          {!wa.api && wa.links && (
            <p className="text-[12.5px] text-mist-400">
              Sin la API, los enlaces funcionan pero los mensajes llegan solo al celular. Allí el código «PZ-…» dice de qué correo vienen.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Tag tone={CHANNEL_TONE.telegram}>Telegram</Tag>
            {tg.username && <span className="text-[13px] text-mist-300">@{tg.username}</span>}
          </div>
          <ul className="flex flex-col gap-1.5">
            <Check2 ok={tg.api} label="Bot creado con @BotFather (TELEGRAM_BOT_TOKEN)" />
            <Check2 ok={tg.links} label="Enlaces en los correos (TELEGRAM_BOT_USERNAME)" />
          </ul>
          <div>
            <Button size="sm" variant="secondary" icon={Plug} loading={connecting} disabled={!tg.api} onClick={() => void connect()}>
              Conectar bot
            </Button>
            <p className="mt-1.5 text-[12.5px] text-mist-400">Registra el webhook del bot en este backend. Hazlo una vez, después de poner el token.</p>
          </div>
        </div>

        <form onSubmit={save} className="flex flex-col gap-3">
          <Toggle checked={autoReply} onChange={setAutoReply} label="Bienvenida automática" size="sm" description="Se envía al primer mensaje de cada persona." />
          <div role="tablist" aria-label="Idioma de la bienvenida" className="flex gap-1.5">
            {(['es', 'en'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                role="tab"
                aria-selected={welcomeLang === lang}
                onClick={() => setWelcomeLang(lang)}
                className={cn(
                  'h-7 rounded-md px-2.5 text-[12.5px] ring-1 ring-inset transition-colors',
                  welcomeLang === lang ? 'bg-signal-400/15 text-signal-300 ring-signal-400/50' : 'text-mist-300 ring-ink-600 hover:bg-ink-800',
                )}
              >
                {lang === 'es' ? 'Español' : 'Inglés'}
              </button>
            ))}
          </div>
          {welcomeLang === 'es' ? (
            <Textarea rows={6} value={welcome} onChange={(e) => setWelcome(e.target.value)} maxLength={2000} disabled={!autoReply} aria-label="Texto de bienvenida en español" />
          ) : (
            <Textarea rows={6} value={welcomeEn} onChange={(e) => setWelcomeEn(e.target.value)} maxLength={2000} disabled={!autoReply} aria-label="Texto de bienvenida en inglés" />
          )}
          <p className="text-[12.5px] text-mist-400">
            {welcomeLang === 'es'
              ? 'Termínala preguntando si quiere más mensajes: «SÍ» queda como aceptación y «BAJA» la detiene.'
              : 'Para quien viene de una ruta en inglés o escribe en inglés. «YES» queda como aceptación y «STOP» la detiene.'}
          </p>
          <div>
            <Button size="sm" variant="primary" type="submit" loading={saving}>
              Guardar bienvenida
            </Button>
          </div>
        </form>
      </div>
    </Panel>
  )
}

function Conversation({ contact, onChanged }: { contact: ChatContact; onChanged: () => void }) {
  const toast = useToast()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [current, setCurrent] = useState<ChatContact>(contact)
  const [text, setText] = useState('')
  const [template, setTemplate] = useState('')
  const [language, setLanguage] = useState('es')
  const [sending, setSending] = useState(false)
  const list = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    const data = await api.chat.messages(contact.id)
    setMessages(data.messages)
    setCurrent(data.contact)
  }, [contact.id])

  useEffect(() => {
    setMessages([])
    setCurrent(contact)
    void load().catch(() => undefined)
  }, [contact, load])
  usePolling(load, 8_000, true)
  useEffect(() => {
    // Baja solo dentro de la lista de mensajes (no mueve la página)
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [messages.length])

  const needsTemplate = current.channel === 'whatsapp' && !current.window_open
  const send = async (event: FormEvent) => {
    event.preventDefault()
    setSending(true)
    try {
      await api.chat.send(current.id, needsTemplate ? { template_name: template.trim(), template_language: language.trim() || 'es' } : { text: text.trim() })
      setText('')
      await load()
      onChanged()
    } catch (err) {
      toast.error('No se pudo enviar', errorMessage(err))
    } finally {
      setSending(false)
    }
  }

  const optout = async () => {
    try {
      await api.chat.optout(current.id)
      toast.success('Baja registrada', 'No se le enviarán más mensajes por este canal.')
      await load()
      onChanged()
    } catch (err) {
      toast.error('No se pudo registrar la baja', errorMessage(err))
    }
  }

  let blocked: string | null = null
  if (current.opted_out_at) blocked = 'Pidió no recibir más mensajes. Solo si vuelve a escribir «SÍ» se le puede contestar.'
  else if (!current.can_write)
    blocked = current.opted_in_at
      ? 'Fuera del horario de la Ley 2300 (L-V 7:00–19:00, sáb 8:00–15:00). Inténtalo en horario hábil.'
      : 'Pasaron más de 24 h desde su último mensaje y no aceptó recibir más: espera a que vuelva a escribir.'

  return (
    <div className="flex min-h-[28rem] flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-700/70 px-5 py-3">
        <p className="text-[14px] font-medium text-mist-100">{who(current)}</p>
        <Tag tone={CHANNEL_TONE[current.channel]}>{CHANNEL_LABEL[current.channel]}</Tag>
        {current.email && <span className="text-[12.5px] text-mist-400">{current.email}{current.linked_by === 'code' ? ' · vino del correo' : ' · por su teléfono'}</span>}
        {current.opted_in_at && <Tag tone="bg-ok-400/12 text-ok-400">Aceptó mensajes</Tag>}
        {current.opted_out_at && <Tag tone="bg-bad-400/12 text-bad-400">Baja</Tag>}
        {current.window_open && <Tag tone="bg-signal-400/12 text-signal-300">Ventana de 24 h abierta</Tag>}
        {!current.opted_out_at && (
          <Button size="sm" variant="ghost" icon={Ban} className="ml-auto" onClick={() => void optout()}>
            Dar de baja
          </Button>
        )}
      </div>
      <div ref={list} className="flex max-h-[26rem] flex-1 flex-col gap-2 overflow-y-auto px-5 py-4">
        {messages.map((m) => (
          <div key={m.id} className={cn('flex', m.direction === 'out' ? 'justify-end' : 'justify-start')}>
            <div
              className={cn(
                'max-w-[80%] rounded-xl px-3 py-2 text-[13.5px] whitespace-pre-wrap',
                m.direction === 'out' ? 'bg-signal-400/15 text-mist-100' : 'bg-ink-700 text-mist-100',
                m.status === 'failed' && 'ring-1 ring-bad-400/60',
              )}
            >
              {m.text}
              <p className="mt-1 text-[11px] text-mist-500">
                {fmtRelative(m.created_at)}
                {m.automatic && ' · automático'}
                {m.status === 'failed' && <span className="text-bad-400"> · no se envió: {m.error}</span>}
              </p>
            </div>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="flex flex-col gap-2 border-t border-ink-700/70 px-5 py-3">
        {blocked ? (
          <p className="text-[13px] text-mist-400">{blocked}</p>
        ) : needsTemplate ? (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Plantilla aprobada en Meta" htmlFor="chat-template" className="min-w-[14rem] flex-1">
              <Input id="chat-template" value={template} onChange={(e) => setTemplate(e.target.value)} placeholder="seguimiento_comercial" required />
            </Field>
            <Field label="Idioma" htmlFor="chat-lang" className="w-24">
              <Input id="chat-lang" value={language} onChange={(e) => setLanguage(e.target.value)} />
            </Field>
            <Button variant="primary" type="submit" icon={Send} loading={sending}>
              Enviar plantilla
            </Button>
            <p className="w-full text-[12px] text-mist-500">Pasaron más de 24 h: WhatsApp solo deja escribir con una plantilla aprobada.</p>
          </div>
        ) : (
          <div className="flex items-end gap-2">
            <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Escribe tu respuesta…" className="flex-1" aria-label="Respuesta" />
            <Button variant="primary" type="submit" icon={Send} loading={sending} disabled={!text.trim()}>
              Enviar
            </Button>
          </div>
        )}
      </form>
    </div>
  )
}

export function ChatsPanel({ active }: { active: boolean }) {
  const [status, setStatus] = useState<ChatStatus | null>(null)
  const [contacts, setContacts] = useState<ChatContact[]>([])
  const [total, setTotal] = useState(0)
  const [selected, setSelected] = useState<ChatContact | null>(null)
  const [channel, setChannel] = useState<ChatChannel | ''>('')
  const [q, setQ] = useState('')
  const query = useDebounced(q, 300)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [s, list] = await Promise.all([api.chat.status(), api.chat.contacts({ channel: channel || undefined, q: query.trim() || undefined, limit: 100 })])
      setStatus(s)
      setContacts(list.items)
      setTotal(list.total)
      setError(null)
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [channel, query])

  useEffect(() => {
    if (active) void load()
  }, [active, load])
  usePolling(load, 10_000, active)

  if (error && !status) return <Panel title="Chats"><p className="text-[13px] text-bad-400">{error}</p></Panel>
  if (!status) return <Panel title="Chats"><p className="text-[13px] text-mist-400">Cargando…</p></Panel>

  return (
    <div className="flex flex-col gap-5">
      <SetupPanel status={status} onChanged={() => void load()} />
      <Panel
        title="Conversaciones"
        description={`${fmtNumber(total)} ${total === 1 ? 'persona escribió' : 'personas escribieron'} · sin leer: ${fmtNumber(status.unread)}`}
        bodyClassName="p-0"
      >
        <div className="grid lg:grid-cols-[20rem_1fr]">
          <div className="border-b border-ink-700/70 lg:border-r lg:border-b-0">
            <div className="flex gap-2 border-b border-ink-700/70 p-3">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-mist-500" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" className="pl-8" aria-label="Buscar conversación" />
              </div>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as ChatChannel | '')}
                className="h-9 rounded-lg bg-ink-950/60 px-2 text-[13px] text-mist-200 ring-1 ring-ink-600"
                aria-label="Canal"
              >
                <option value="">Todos</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="telegram">Telegram</option>
              </select>
            </div>
            {contacts.length === 0 ? (
              <EmptyState icon={<MessageCircle className="size-7" />} title="Todavía nadie ha escrito">
                Cuando alguien escriba desde los enlaces del correo, la conversación aparece aquí.
              </EmptyState>
            ) : (
              <ul className="max-h-[30rem] divide-y divide-ink-700/70 overflow-y-auto">
                {contacts.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(c)}
                      className={cn('flex w-full flex-col gap-0.5 px-4 py-2.5 text-left hover:bg-ink-800/60', selected?.id === c.id && 'bg-ink-800')}
                    >
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[13.5px] font-medium text-mist-100">{who(c)}</span>
                        <Tag tone={CHANNEL_TONE[c.channel]}>{CHANNEL_LABEL[c.channel]}</Tag>
                        {c.unread > 0 && <span className="ml-auto rounded-full bg-signal-400 px-1.5 text-[11px] font-semibold text-ink-950">{c.unread}</span>}
                      </span>
                      <span className="truncate text-[12.5px] text-mist-400">{c.last_text || '—'}</span>
                      <span className="text-[11.5px] text-mist-500">
                        {fmtRelative(c.last_inbound_at)}
                        {c.email ? ` · ${c.email}` : ''}
                        {c.opted_out_at ? ' · baja' : c.opted_in_at ? ' · aceptó' : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {selected ? (
            <Conversation key={selected.id} contact={selected} onChanged={() => void load()} />
          ) : (
            <div className="flex min-h-[16rem] items-center justify-center p-6 text-[13px] text-mist-500">Elige una conversación para verla y responder.</div>
          )}
        </div>
      </Panel>
    </div>
  )
}
