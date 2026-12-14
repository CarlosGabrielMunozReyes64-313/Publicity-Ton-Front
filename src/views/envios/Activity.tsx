import { Download, Search, Users } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Input, Select } from '../../components/ui/Field'
import { EmptyState, Panel } from '../../components/ui/Panel'
import { useToast } from '../../components/ui/Toast'
import { cn } from '../../components/ui/cn'
import { usePolling } from '../../hooks/usePolling'
import { useApp } from '../../lib/AppContext'
import { api, downloadMailExport, errorMessage } from '../../lib/api'
import { countryName, flagOf, sectorName } from '../../lib/classification'
import { fmtDateTime, fmtNumber, fmtRelative } from '../../lib/format'
import type {
  EnrollmentStatus,
  MailEnrollment,
  MailEnrollmentQuery,
  MailEvent,
  MailEventKind,
  MailOutcome,
  MailRoute,
} from '../../types/mail'
import { EVENT_LABEL, EVENT_TONE, OUTCOME_LABEL, OUTCOME_TONE, STATUS_LABEL, STATUS_TONE } from './shared'

const PAGE = 50

function Pill({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={cn('inline-flex shrink-0 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap', tone)}>{children}</span>
}

export function ActivityPanel({ active, routes }: { active: boolean; routes: MailRoute[] }) {
  const [kind, setKind] = useState<MailEventKind | ''>('')
  const [routeId, setRouteId] = useState<number | ''>('')
  const [q, setQ] = useState('')
  const [items, setItems] = useState<MailEvent[]>([])
  const [total, setTotal] = useState(0)
  const [limit, setLimit] = useState(PAGE)
  const [error, setError] = useState<string | null>(null)
  const routeName = (id: number | null) => routes.find((r) => r.id === id)?.name ?? (id ? `Ruta ${id}` : '—')

  const load = useCallback(async () => {
    try {
      const page = await api.mail.events({ kind: kind || undefined, route_id: routeId || undefined, q: q.trim() || undefined, limit })
      setItems(page.items)
      setTotal(page.total)
      setError(null)
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [kind, routeId, q, limit])

  useEffect(() => {
    if (active) void load()
  }, [active, load])
  usePolling(load, 10_000, active)

  return (
    <Panel
      title="Actividad"
      description="Cada correo enviado, cada respuesta, baja, rebote o fallo de un buzón. Se actualiza sola."
      actions={
        <>
          <div className="relative w-52">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-mist-500" aria-hidden />
            <Input type="search" aria-label="Buscar correo" placeholder="Buscar correo" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
          <div className="w-44"><Select aria-label="Tipo" value={kind} onChange={(e) => setKind(e.target.value as MailEventKind | '')}>
            <option value="">Todo</option>
            {(Object.keys(EVENT_LABEL) as MailEventKind[]).map((k) => (
              <option key={k} value={k}>
                {EVENT_LABEL[k]}
              </option>
            ))}
          </Select></div>
          <div className="w-44"><Select aria-label="Ruta" value={routeId} onChange={(e) => setRouteId(Number(e.target.value) || '')}>
            <option value="">Todas las rutas</option>
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select></div>
        </>
      }
      bodyClassName="p-0 pt-3"
    >
      {error && <p className="px-5 pb-3 text-[13px] text-bad-400">{error}</p>}
      {items.length === 0 ? (
        <EmptyState title="Sin actividad todavía">Cuando el envío esté encendido verás aquí cada correo.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-[13px]">
            <thead className="border-y border-ink-700 text-[12px] text-mist-400">
              <tr>
                <th className="px-5 py-2 font-medium">Cuándo</th>
                <th className="px-3 py-2 font-medium">Qué</th>
                <th className="px-3 py-2 font-medium">Correo</th>
                <th className="px-3 py-2 font-medium">Ruta · paso</th>
                <th className="px-5 py-2 font-medium">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-700/60">
              {items.map((e) => (
                <tr key={e.id} className="align-top">
                  <td className="px-5 py-2 whitespace-nowrap text-mist-400" title={fmtDateTime(e.created_at)}>
                    {fmtRelative(e.created_at)}
                  </td>
                  <td className="px-3 py-2">
                    <Pill tone={EVENT_TONE[e.kind] ?? 'bg-ink-700 text-mist-300'}>{EVENT_LABEL[e.kind] ?? e.kind}</Pill>
                  </td>
                  <td className="px-3 py-2 text-mist-100">{e.email ?? '—'}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-mist-300">
                    {routeName(e.route_id)}
                    {e.step_key ? <span className="text-mist-500"> · {e.step_key}</span> : null}
                  </td>
                  <td className="max-w-[28rem] px-5 py-2 break-words text-mist-400">{e.detail ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 px-5 py-3 text-[12.5px] text-mist-400">
        <span>
          {fmtNumber(items.length)} de {fmtNumber(total)}
        </span>
        {items.length < total && (
          <Button size="sm" variant="ghost" onClick={() => setLimit((l) => Math.min(500, l + PAGE))} disabled={limit >= 500}>
            Ver más
          </Button>
        )}
      </div>
    </Panel>
  )
}

export function PeoplePanel({ active, routes, onChanged }: { active: boolean; routes: MailRoute[]; onChanged: () => void }) {
  const { meta } = useApp()
  const names = meta?.classification
  const toast = useToast()
  const [outcome, setOutcome] = useState<MailOutcome | ''>('interested')
  const [status, setStatus] = useState<EnrollmentStatus | ''>('')
  const [routeId, setRouteId] = useState<number | ''>('')
  const [q, setQ] = useState('')
  const [items, setItems] = useState<MailEnrollment[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [downloading, setDownloading] = useState(false)
  const routeName = (id: number) => routes.find((r) => r.id === id)?.name ?? `Ruta ${id}`

  const query: MailEnrollmentQuery = { outcome, status, route_id: routeId || undefined, q: q.trim() || undefined }
  const load = useCallback(async () => {
    try {
      const page = await api.mail.enrollments({ outcome, status, route_id: routeId || undefined, q: q.trim() || undefined, limit: PAGE, offset })
      setItems(page.items)
      setTotal(page.total)
    } catch (err) {
      toast.error('No se pudo cargar la lista', errorMessage(err))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcome, status, routeId, q, offset])

  useEffect(() => {
    if (active) void load()
  }, [active, load])
  useEffect(() => setOffset(0), [outcome, status, routeId, q])
  usePolling(load, 20_000, active)

  const mark = async (item: MailEnrollment, value: MailOutcome) => {
    try {
      await api.mail.mark(item.id, value)
      toast.success('Respuesta guardada', `${item.email}: ${OUTCOME_LABEL[value]}. Su ruta se detuvo.`)
      void load()
      onChanged()
    } catch (err) {
      toast.error('No se pudo guardar', errorMessage(err))
    }
  }

  const download = async () => {
    setDownloading(true)
    try {
      const name = await downloadMailExport(query)
      toast.success('CSV descargado', name)
    } catch (err) {
      toast.error('No se pudo descargar', errorMessage(err))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <Panel
      title="Contactos en ruta"
      description="Quién recibió qué y qué respondió. Si alguien te contesta por correo o por teléfono, márcalo aquí y su ruta se detiene."
      actions={
        <Button size="sm" icon={Download} onClick={download} loading={downloading} disabled={!total}>
          Descargar CSV
        </Button>
      }
      bodyClassName="p-0 pt-3"
    >
      <div className="flex flex-wrap gap-2 px-5 pb-3">
        <div className="relative w-56">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-mist-500" aria-hidden />
          <Input type="search" aria-label="Buscar correo" placeholder="Buscar correo" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
        <div className="w-44"><Select aria-label="Respuesta" value={outcome} onChange={(e) => setOutcome(e.target.value as MailOutcome | '')}>
          <option value="">Cualquier respuesta</option>
          {(Object.keys(OUTCOME_LABEL) as MailOutcome[]).map((o) => (
            <option key={o} value={o}>
              {OUTCOME_LABEL[o]}
            </option>
          ))}
        </Select></div>
        <div className="w-44"><Select aria-label="Estado" value={status} onChange={(e) => setStatus(e.target.value as EnrollmentStatus | '')}>
          <option value="">Cualquier estado</option>
          {(Object.keys(STATUS_LABEL) as EnrollmentStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </Select></div>
        <div className="w-44"><Select aria-label="Ruta" value={routeId} onChange={(e) => setRouteId(Number(e.target.value) || '')}>
          <option value="">Todas las rutas</option>
          {routes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select></div>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={<Users className="size-7" />} title={outcome === 'interested' ? 'Aún no hay interesados' : 'Nadie con estos filtros'}>
          Aquí aparecen los que pulsen un botón de «Interesado» o contesten el correo con interés.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-[13px]">
            <thead className="border-y border-ink-700 text-[12px] text-mist-400">
              <tr>
                <th className="px-5 py-2 font-medium">Correo</th>
                <th className="px-3 py-2 font-medium">País y sector</th>
                <th className="px-3 py-2 font-medium">Ruta · paso</th>
                <th className="px-3 py-2 font-medium">Estado</th>
                <th className="px-3 py-2 font-medium">Respuesta</th>
                <th className="px-3 py-2 font-medium">Último correo</th>
                <th className="px-5 py-2 font-medium">Marcar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-700/60">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-5 py-2">
                    <p className="text-mist-100">{item.email}</p>
                    {item.source_url && (
                      <a href={item.source_url} target="_blank" rel="noreferrer noopener" className="text-[12px] text-mist-500 hover:text-mist-300">
                        {item.source_url.replace(/^https?:\/\//, '').slice(0, 48)}
                      </a>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-mist-300">
                    {flagOf(item.country)} {item.country ? countryName(item.country, names) : 'Sin país'}
                    <span className="text-mist-500"> · {item.sector ? sectorName(item.sector, names) : 'Sin sector'}</span>
                    {item.prospect_level && <span className="text-mist-500"> · {item.prospect_level}</span>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-mist-300">
                    {routeName(item.route_id)} <span className="text-mist-500">· {item.step_key ?? '—'} · {item.steps_sent} enviado(s)</span>
                  </td>
                  <td className="px-3 py-2">
                    <Pill tone={STATUS_TONE[item.status]}>{STATUS_LABEL[item.status]}</Pill>
                  </td>
                  <td className="px-3 py-2">{item.outcome ? <Pill tone={OUTCOME_TONE[item.outcome]}>{OUTCOME_LABEL[item.outcome]}</Pill> : <span className="text-mist-500">—</span>}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-mist-400" title={fmtDateTime(item.last_sent_at)}>
                    {fmtRelative(item.last_sent_at)}
                  </td>
                  <td className="px-5 py-2">
                    <Select
                      aria-label={`Marcar respuesta de ${item.email}`}
                      value=""
                      onChange={(e) => e.target.value && void mark(item, e.target.value as MailOutcome)}
                      className="min-w-[9.5rem] text-[12.5px]"
                    >
                      <option value="">Respondió…</option>
                      {(Object.keys(OUTCOME_LABEL) as MailOutcome[]).map((o) => (
                        <option key={o} value={o}>
                          {OUTCOME_LABEL[o]}
                        </option>
                      ))}
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 px-5 py-3 text-[12.5px] text-mist-400">
        <span>
          {total ? `${fmtNumber(offset + 1)}–${fmtNumber(Math.min(offset + PAGE, total))} de ${fmtNumber(total)}` : '0'}
        </span>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - PAGE))}>
            Anterior
          </Button>
          <Button size="sm" variant="ghost" disabled={offset + PAGE >= total} onClick={() => setOffset((o) => o + PAGE)}>
            Siguiente
          </Button>
        </div>
      </div>
    </Panel>
  )
}
