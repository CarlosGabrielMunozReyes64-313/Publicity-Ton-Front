import { CircleAlert, MailPlus, Pencil, Plus, Route as RouteIcon, Trash, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button, IconButton } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/Modal'
import { EmptyState, Panel, ViewHeader } from '../components/ui/Panel'
import { Toggle } from '../components/ui/Toggle'
import { useToast } from '../components/ui/Toast'
import { cn } from '../components/ui/cn'
import { usePolling } from '../hooks/usePolling'
import { useApp } from '../lib/AppContext'
import { api, errorMessage } from '../lib/api'
import { countryName, flagOf, sectorName } from '../lib/classification'
import { fmtNumber, fmtRelative } from '../lib/format'
import type { MailRoute, MailRouteStats, MailSender, MailStatus } from '../types/mail'
import { ActivityPanel, PeoplePanel } from './envios/Activity'
import { ChatsPanel } from './envios/Chats'
import { RouteEditor } from './envios/RouteEditor'
import { SendersPanel } from './envios/Senders'
import { LEVEL_LABEL, OUTCOME_LABEL, targetName } from './envios/shared'

type Tab = 'rutas' | 'buzones' | 'actividad' | 'contactos' | 'chats'
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'rutas', label: 'Rutas' },
  { id: 'buzones', label: 'Buzones' },
  { id: 'actividad', label: 'Actividad' },
  { id: 'contactos', label: 'Contactos en ruta' },
  { id: 'chats', label: 'Chats' },
]

function Metric({ label, value, detail }: { label: string; value: number | undefined; detail: string }) {
  return (
    <div className="min-w-0 py-2 lg:px-5 lg:py-1 lg:first:pl-0">
      <p className="text-[13px] text-mist-400">{label}</p>
      <p className="tabular mt-1 text-[30px] leading-none font-semibold tracking-[-0.03em] text-mist-100">
        {value === undefined ? '—' : fmtNumber(value)}
      </p>
      <p className="mt-2 text-[12.5px] leading-snug text-mist-500 lg:truncate">{detail}</p>
    </div>
  )
}

function daysToCover(pending: number, capacity: number): string {
  if (!capacity) return 'sin buzones activos'
  const days = pending / capacity
  if (days < 1) return 'menos de un día al ritmo actual'
  if (days > 3650) return 'más de 10 años al ritmo actual'
  return `≈ ${fmtNumber(Math.ceil(days))} días al ritmo actual`
}

export default function EnviosView({ active }: { active: boolean }) {
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('rutas')
  const [status, setStatus] = useState<MailStatus | null>(null)
  const [senders, setSenders] = useState<MailSender[]>([])
  const [routes, setRoutes] = useState<MailRoute[]>([])
  const [stats, setStats] = useState<Record<number, MailRouteStats>>({})
  const [error, setError] = useState<string | null>(null)
  const [confirmOn, setConfirmOn] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [editing, setEditing] = useState<MailRoute | 'new' | null>(null)
  const [removing, setRemoving] = useState<MailRoute | null>(null)
  const [busy, setBusy] = useState(false)

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await api.mail.status())
      setError(null)
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  const loadAll = useCallback(async () => {
    try {
      const [s, snd, rts] = await Promise.all([api.mail.status(), api.mail.senders(), api.mail.routes()])
      setStatus(s)
      setSenders(snd)
      setRoutes(rts)
      setError(null)
      const entries = await Promise.all(rts.map(async (r) => [r.id, await api.mail.routeStats(r.id)] as const))
      setStats(Object.fromEntries(entries))
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  useEffect(() => {
    if (active) void loadAll()
  }, [active, loadAll])
  usePolling(loadStatus, 10_000, active)
  usePolling(loadAll, 30_000, active)

  const setEnabled = async (value: boolean) => {
    setSwitching(true)
    try {
      await api.mail.setEnabled(value)
      toast.success(value ? 'Envío encendido' : 'Envío apagado', value ? 'Los buzones empiezan a enviar dentro del horario de cada ruta.' : 'No sale ningún correo más hasta que lo enciendas.')
      setConfirmOn(false)
      await loadStatus()
    } catch (err) {
      toast.error('No se pudo cambiar', errorMessage(err))
    } finally {
      setSwitching(false)
    }
  }

  const toggleRoute = async (route: MailRoute, enabled: boolean) => {
    const { id, created_at: _c, updated_at: _u, ...input } = route
    try {
      const saved = await api.mail.updateRoute(id, { ...input, enabled })
      setRoutes((list) => list.map((r) => (r.id === id ? saved : r)))
      void loadStatus()
    } catch (err) {
      toast.error(enabled ? 'No se pudo activar la ruta' : 'No se pudo pausar la ruta', errorMessage(err))
    }
  }

  const removeRoute = async () => {
    if (!removing) return
    setBusy(true)
    try {
      await api.mail.removeRoute(removing.id)
      toast.success('Ruta eliminada', removing.name)
      setRemoving(null)
      void loadAll()
    } catch (err) {
      toast.error('No se pudo eliminar', errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const errors = status?.problems.filter((p) => p.level === 'error') ?? []
  const warnings = status?.problems.filter((p) => p.level === 'warn') ?? []
  const inRoute = (status?.by_status.active ?? 0) + (status?.by_status.waiting ?? 0)

  return (
    <div className="flex flex-col gap-6">
      <ViewHeader
        title="Envíos"
        description="Rutas de correo por sector. Cada contacto recibe el siguiente paso según el botón que pulse, o si no responde en los días que tú elijas."
        actions={
          <div className={cn('flex items-center gap-3 rounded-xl px-4 py-2.5 ring-1', status?.enabled ? 'bg-ok-400/10 ring-ok-400/40' : 'bg-ink-850 ring-ink-700')}>
            <div className="text-right">
              <p className="text-[13.5px] font-medium text-mist-100">{status?.enabled ? 'Envío encendido' : 'Envío apagado'}</p>
              <p className="text-[12px] text-mist-400">
                {status?.enabled
                  ? errors.length
                    ? 'Detenido: revisa los avisos'
                    : `Revisa cada ${status.tick_seconds} s · ${fmtRelative(status.last_tick_at)}`
                  : 'No sale ningún correo'}
              </p>
            </div>
            <Toggle
              checked={Boolean(status?.enabled)}
              disabled={!status || switching}
              ariaLabel="Encender o apagar el envío de correos"
              onChange={(value) => (value ? setConfirmOn(true) : void setEnabled(false))}
            />
          </div>
        }
      />

      {error && <p className="rounded-xl bg-bad-400/10 px-4 py-3 text-[13.5px] text-bad-400 ring-1 ring-bad-400/30">{error}</p>}

      <section className="grid grid-cols-2 gap-x-5 gap-y-3 rounded-2xl bg-ink-850 px-5 py-4 ring-1 ring-ink-700/80 lg:grid-cols-4 lg:gap-x-0 lg:divide-x lg:divide-ink-700/70 lg:py-5">
        <Metric label="Enviados (24 h)" value={status?.sent_24h} detail={status ? `de ${fmtNumber(status.capacity_24h)} posibles con tus buzones` : 'Cargando…'} />
        <Metric label="Por escribir" value={status?.pending_new} detail={status ? daysToCover(status.pending_new, status.capacity_24h) : ''} />
        <Metric label="En una ruta" value={status ? inRoute : undefined} detail={status ? `${fmtNumber(status.by_status.waiting ?? 0)} esperando respuesta` : ''} />
        <Metric
          label="Interesados"
          value={status?.by_outcome.interested ?? (status ? 0 : undefined)}
          detail={status ? `${fmtNumber(status.by_outcome.not_interested ?? 0)} no interesados · ${fmtNumber((status.by_status.unsubscribed ?? 0) + (status.by_status.bounced ?? 0))} bajas y rebotes` : ''}
        />
      </section>

      {(errors.length > 0 || warnings.length > 0 || status?.last_error) && (
        <div className="flex flex-col gap-1.5 rounded-2xl bg-ink-850 px-5 py-4 ring-1 ring-ink-700/80">
          {status?.last_error && (
            <p className="flex gap-2 text-[13.5px] text-bad-400">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> Error del motor: {status.last_error}
            </p>
          )}
          {errors.map((p) => (
            <p key={p.message} className="flex gap-2 text-[13.5px] text-bad-400">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {p.message}
            </p>
          ))}
          {warnings.map((p) => (
            <p key={p.message} className="flex gap-2 text-[13.5px] text-signal-300">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {p.message}
            </p>
          ))}
        </div>
      )}

      <div role="tablist" aria-label="Secciones de envíos" className="flex gap-1 overflow-x-auto border-b border-ink-700">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              '-mb-px border-b-2 px-3.5 py-2 text-[13.5px] font-medium whitespace-nowrap transition-colors',
              tab === t.id ? 'border-signal-400 text-mist-100' : 'border-transparent text-mist-400 hover:text-mist-200',
            )}
          >
            {t.label}
            {t.id === 'buzones' && senders.length > 0 && <span className="ml-1.5 text-mist-500">{senders.length}</span>}
            {t.id === 'rutas' && routes.length > 0 && <span className="ml-1.5 text-mist-500">{routes.length}</span>}
          </button>
        ))}
      </div>

      <div hidden={tab !== 'rutas'}>
        <RoutesPanel
          routes={routes}
          stats={stats}
          senders={senders}
          onNew={() => setEditing('new')}
          onEdit={(r) => setEditing(r)}
          onRemove={(r) => setRemoving(r)}
          onToggle={toggleRoute}
        />
      </div>
      <div hidden={tab !== 'buzones'}>
        <SendersPanel senders={senders} onChanged={() => void loadAll()} />
      </div>
      <div hidden={tab !== 'actividad'}>
        <ActivityPanel active={active && tab === 'actividad'} routes={routes} />
      </div>
      <div hidden={tab !== 'contactos'}>
        <PeoplePanel active={active && tab === 'contactos'} routes={routes} onChanged={() => void loadStatus()} />
      </div>
      <div hidden={tab !== 'chats'}>
        <ChatsPanel active={active && tab === 'chats'} />
      </div>

      <RouteEditor
        open={editing !== null}
        route={editing === 'new' ? null : editing}
        brand={status?.brand}
        senders={senders}
        variables={status?.variables ?? {}}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          void loadAll()
        }}
      />
      <ConfirmDialog
        open={confirmOn}
        title="¿Encender el envío de correos?"
        description={
          <>
            <p>
              Los buzones empezarán a enviar correos <strong>reales</strong> a los contactos de las rutas activas, dentro de su horario y
              hasta su límite diario.
            </p>
            <p className="mt-2 text-mist-400">Puedes apagarlo en cualquier momento; lo que ya salió no se puede deshacer.</p>
          </>
        }
        confirmLabel="Encender envío"
        busy={switching}
        onConfirm={() => setEnabled(true)}
        onClose={() => setConfirmOn(false)}
      />
      <ConfirmDialog
        open={removing !== null}
        title="¿Eliminar esta ruta?"
        description={
          <>
            <p>
              <strong>{removing?.name}</strong> deja de enviar y sus contactos en curso terminan. No volverán a entrar en otra ruta.
            </p>
            <p className="mt-2 text-mist-400">Si solo quieres detenerla un tiempo, mejor desactívala.</p>
          </>
        }
        confirmLabel="Eliminar ruta"
        busy={busy}
        onConfirm={removeRoute}
        onClose={() => setRemoving(null)}
      />
    </div>
  )
}

function RoutesPanel({
  routes,
  stats,
  senders,
  onNew,
  onEdit,
  onRemove,
  onToggle,
}: {
  routes: MailRoute[]
  stats: Record<number, MailRouteStats>
  senders: MailSender[]
  onNew: () => void
  onEdit: (route: MailRoute) => void
  onRemove: (route: MailRoute) => void
  onToggle: (route: MailRoute, enabled: boolean) => void
}) {
  const { meta } = useApp()
  const names = meta?.classification
  return (
    <Panel
      title="Rutas"
      description="Se atienden por prioridad. Un contacto entra en una sola ruta: la primera que lo incluya."
      actions={
        <Button size="sm" variant="primary" icon={Plus} onClick={onNew}>
          Nueva ruta
        </Button>
      }
      bodyClassName="p-0"
    >
      {routes.length === 0 ? (
        <EmptyState
          icon={<RouteIcon className="size-7" />}
          title="Todavía no hay rutas"
          action={
            <Button variant="primary" icon={MailPlus} onClick={onNew}>
              Crear la primera ruta
            </Button>
          }
        >
          Una ruta trae un ejemplo de 3 pasos (presentación, información y recordatorio) que puedes cambiar.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-ink-700/70">
          {routes.map((route) => {
            const s = stats[route.id]
            const sent = s?.steps.reduce((sum, step) => sum + step.sent, 0) ?? 0
            const senderNames = route.sender_ids.length
              ? route.sender_ids.map((id) => senders.find((x) => x.id === id)?.name ?? `#${id}`).join(', ')
              : 'todos los buzones'
            const countriesText = route.countries.length
              ? route.countries.map((c) => (c === 'unknown' ? 'Sin país' : `${flagOf(c)} ${countryName(c, names)}`)).join(', ')
              : 'todos los países'
            return (
              <li key={route.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start gap-3">
                  <Toggle checked={route.enabled} onChange={(v) => onToggle(route, v)} ariaLabel={`Activar ruta ${route.name}`} size="sm" />
                  <div className="min-w-[16rem] flex-1">
                    <p className="text-[14.5px] font-medium text-mist-100">
                      {route.name} <span className="text-[12px] font-normal text-mist-500">prioridad {route.priority}</span>
                      {route.language === 'en' && (
                        <span className="ml-2 rounded bg-info-400/15 px-1.5 py-0.5 align-middle text-[11px] font-semibold text-info-400">Inglés</span>
                      )}
                    </p>
                    <p className="mt-0.5 text-[12.5px] text-mist-400">
                      {route.sector ? (route.sector === 'unknown' ? 'Sin sector' : sectorName(route.sector, names)) : 'Todos los sectores'} · {countriesText} ·{' '}
                      {route.levels.map((lv) => LEVEL_LABEL[lv] ?? lv).join(', ')}
                    </p>
                    <p className="text-[12.5px] text-mist-500">
                      {senderNames} · {String(route.start_hour).padStart(2, '0')}:00–{String(route.end_hour).padStart(2, '0')}:00
                      {route.timezone !== 'America/Bogota' ? ` (${route.timezone.split('/').pop()?.replace('_', ' ')})` : ''}
                      {route.weekdays_only ? ' de lunes a viernes' : ' todos los días'}
                    </p>
                  </div>
                  <div className="flex gap-5 text-right">
                    <div>
                      <p className="tabular text-[18px] font-semibold text-mist-100">{fmtNumber(s?.pending_new)}</p>
                      <p className="text-[11.5px] text-mist-500">por escribir</p>
                    </div>
                    <div>
                      <p className="tabular text-[18px] font-semibold text-mist-100">{fmtNumber(sent)}</p>
                      <p className="text-[11.5px] text-mist-500">enviados</p>
                    </div>
                    <div>
                      <p className="tabular text-[18px] font-semibold text-ok-400">{fmtNumber(s?.by_outcome.interested ?? 0)}</p>
                      <p className="text-[11.5px] text-mist-500">interesados</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <IconButton icon={Pencil} label="Editar ruta" onClick={() => onEdit(route)} />
                    <IconButton icon={Trash} label="Eliminar ruta" tone="danger" onClick={() => onRemove(route)} />
                  </div>
                </div>
                <ol className="mt-3 flex flex-col gap-1.5 pl-12">
                  {route.steps.map((step, index) => {
                    const st = s?.steps.find((x) => x.key === step.key)
                    return (
                      <li key={step.key} className="text-[12.5px] text-mist-300">
                        <span className="mr-1.5 inline-flex size-5 items-center justify-center rounded bg-ink-750 text-[11px] font-semibold text-mist-200">
                          {index + 1}
                        </span>
                        <span className="text-mist-100">{step.name || step.subject}</span>
                        {st && <span className="text-mist-500"> · {fmtNumber(st.sent)} enviados</span>}
                        {step.buttons.map((b) => {
                          const clicks = st?.clicks.filter((c) => c.label.startsWith(`${b.label} (`)).reduce((n, c) => n + c.count, 0) ?? 0
                          return (
                            <span key={b.key} className="text-mist-400">
                              {' '}
                              · [{b.label}] <span className="text-mist-500">({OUTCOME_LABEL[b.outcome].toLowerCase()}, {fmtNumber(clicks)})</span> →{' '}
                              {targetName(b.next, route.steps)}
                            </span>
                          )
                        })}
                        {(step.buttons.length > 0 || step.no_action_next) && (
                          <span className="text-mist-400">
                            {' '}
                            · {step.buttons.length ? 'sin clic' : 'después de'} {step.wait_days} d → {targetName(step.no_action_next, route.steps)}
                          </span>
                        )}
                      </li>
                    )
                  })}
                </ol>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}
