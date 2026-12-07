import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  KeyRound,
  LogIn,
  RefreshCw,
  Search,
  ShieldCheck,
  UserPlus,
  UserRoundCheck,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Avatar } from '../components/ui/Avatar'
import { Button, IconButton } from '../components/ui/Button'
import { Field, Input, Select } from '../components/ui/Field'
import { ConfirmDialog, Modal } from '../components/ui/Modal'
import { EmptyState, Panel, ViewHeader } from '../components/ui/Panel'
import { PasswordInput } from '../components/ui/PasswordInput'
import { useToast } from '../components/ui/Toast'
import { cn } from '../components/ui/cn'
import { useCopy } from '../hooks/useCopy'
import { useDebounced } from '../hooks/useDebounced'
import { ApiError, api, errorMessage } from '../lib/api'
import { fmtDateTime, fmtRelative } from '../lib/format'
import { ROLE_DESCRIPTIONS, ROLE_LABELS, clearSession, useAuth } from '../lib/session'
import type { AppUser, UserPage, UserRole, UserStatus, UserStatusFilter, UserWithPassword } from '../types/api'

const ROLES: UserRole[] = ['viewer', 'operator', 'admin']

const STATUS: Record<UserStatus, { label: string; className: string }> = {
  pending: { label: 'Pendiente', className: 'bg-signal-400/12 text-signal-300' },
  active: { label: 'Activo', className: 'bg-ok-400/12 text-ok-400' },
  disabled: { label: 'Suspendido', className: 'bg-bad-400/12 text-bad-400' },
}

const FILTERS: Array<{ id: UserStatusFilter; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'pending', label: 'Pendientes' },
  { id: 'active', label: 'Activos' },
  { id: 'disabled', label: 'Suspendidos' },
]

const PAGE_SIZE = 50

function RolePicker({ value, onChange }: { value: UserRole; onChange: (role: UserRole) => void }) {
  return (
    <div className="grid gap-2" role="radiogroup" aria-label="Rol">
      {ROLES.map((role) => {
        const selected = value === role
        return (
          <button
            key={role}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(role)}
            className={cn(
              'flex items-start gap-3 rounded-xl px-3.5 py-3 text-left transition-colors',
              selected ? 'bg-ink-750 ring-2 ring-signal-400/70' : 'ring-1 ring-ink-600 hover:bg-ink-800',
            )}
          >
            <span
              className={cn(
                'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full ring-2',
                selected ? 'ring-signal-400' : 'ring-ink-500',
              )}
              aria-hidden
            >
              {selected && <span className="size-2 rounded-full bg-signal-400" />}
            </span>
            <span className="min-w-0">
              <span className="block text-[13.5px] font-medium text-mist-100">{ROLE_LABELS[role]}</span>
              <span className="block text-[12.5px] leading-snug text-mist-400">{ROLE_DESCRIPTIONS[role]}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

function TemporaryPasswordModal({ result, onClose }: { result: UserWithPassword; onClose: () => void }) {
  const [copied, copy] = useCopy()
  return (
    <Modal
      open
      onClose={onClose}
      title="Contraseña temporal"
      description={`Para ${result.user.full_name} (${result.user.email})`}
      footer={
        <Button variant="primary" onClick={onClose}>
          Listo
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2 rounded-xl bg-ink-950/70 px-3.5 py-3 ring-1 ring-ink-600">
          <code className="min-w-0 flex-1 truncate font-mono text-[15px] text-mist-100">{result.temporary_password}</code>
          <Button size="sm" icon={copied ? Check : Copy} onClick={() => void copy(result.temporary_password ?? '')}>
            {copied ? 'Copiada' : 'Copiar'}
          </Button>
        </div>
        <p className="text-[13px] leading-relaxed text-mist-400">
          Se muestra <span className="text-mist-200">una sola vez</span>. Entrégasela a la persona por un canal privado;
          al entrar puede cambiarla en «Mi cuenta». Sus sesiones abiertas se cerraron.
        </p>
      </div>
    </Modal>
  )
}

function ApproveModal({
  user,
  onClose,
  onDone,
}: {
  user: AppUser
  onClose: () => void
  onDone: (user: AppUser) => void
}) {
  const toast = useToast()
  const [role, setRole] = useState<UserRole>('viewer')
  const [busy, setBusy] = useState(false)

  const approve = async () => {
    setBusy(true)
    try {
      const updated = await api.users.approve(user.id, role)
      toast.success('Cuenta aprobada', `${updated.email} ya puede entrar como ${ROLE_LABELS[updated.role].toLowerCase()}.`)
      onDone(updated)
    } catch (error) {
      toast.error('No se pudo aprobar', errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Aprobar acceso"
      description={`${user.full_name} · ${user.email}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" icon={UserRoundCheck} loading={busy} onClick={() => void approve()}>
            Aprobar como {ROLE_LABELS[role].toLowerCase()}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[13.5px] text-mist-300">Elige qué podrá hacer en el panel. Puedes cambiarlo cuando quieras.</p>
        <RolePicker value={role} onChange={setRole} />
      </div>
    </Modal>
  )
}

function CreateUserModal({ onClose, onCreated }: { onClose: () => void; onCreated: (result: UserWithPassword) => void }) {
  const toast = useToast()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<UserRole>('viewer')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await api.users.create({
        full_name: fullName.trim(),
        email: email.trim(),
        role,
        password: password || undefined,
      })
      toast.success('Usuario creado', `${result.user.email} (${ROLE_LABELS[result.user.role].toLowerCase()}) ya puede entrar.`)
      onCreated(result)
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 422 && !err.code
          ? 'Revisa los datos: nombre (mínimo 2 letras) y un correo válido.'
          : errorMessage(err),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Crear usuario"
      description="La cuenta queda aprobada al momento."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="create-user-form" icon={UserPlus} loading={busy}>
            Crear usuario
          </Button>
        </>
      }
    >
      <form id="create-user-form" onSubmit={(e) => void submit(e)} className="space-y-4">
        {error && <p className="rounded-lg bg-bad-400/8 px-3 py-2 text-[13px] text-bad-400 ring-1 ring-bad-400/25">{error}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre completo" htmlFor="new-user-name">
            <Input id="new-user-name" value={fullName} onChange={(e) => setFullName(e.target.value)} minLength={2} required />
          </Field>
          <Field label="Correo" htmlFor="new-user-email">
            <Input
              id="new-user-email"
              type="email"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>
        </div>
        <Field
          label="Contraseña"
          htmlFor="new-user-password"
          hint="Déjala vacía para generar una contraseña temporal (se muestra una sola vez)."
        >
          <PasswordInput
            id="new-user-password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Opcional"
          />
        </Field>
        <Field label="Rol">
          <RolePicker value={role} onChange={setRole} />
        </Field>
      </form>
    </Modal>
  )
}

type Pending =
  | { kind: 'reject'; user: AppUser }
  | { kind: 'deactivate'; user: AppUser }
  | { kind: 'reset'; user: AppUser }
  | { kind: 'role'; user: AppUser; role: UserRole }

function KeyModeNotice() {
  return (
    <div className="space-y-6">
      <ViewHeader title="Usuarios" description="Aprueba quién entra al panel y con qué permisos." />
      <Panel>
        <EmptyState
          icon={<ShieldCheck className="size-7" />}
          title="Entraste con la clave de administración"
          action={
            <Button variant="primary" icon={LogIn} onClick={() => clearSession(null)}>
              Ir a iniciar sesión
            </Button>
          }
        >
          Para aprobar usuarios inicia sesión con tu cuenta de administrador. Si todavía no la tienes, en la pantalla de
          inicio elige «Crear la cuenta de administrador».
        </EmptyState>
      </Panel>
    </div>
  )
}

export default function UsersView({ active, onPendingChange }: { active: boolean; onPendingChange: (count: number) => void }) {
  const auth = useAuth()
  const me = auth.session?.user ?? null
  const toast = useToast()
  const [filter, setFilter] = useState<UserStatusFilter>('all')
  const [query, setQuery] = useState('')
  const q = useDebounced(query.trim(), 300)
  const [page, setPage] = useState(1)
  const [data, setData] = useState<UserPage | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [approving, setApproving] = useState<AppUser | null>(null)
  const [creating, setCreating] = useState(false)
  const [confirm, setConfirm] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const [temporary, setTemporary] = useState<UserWithPassword | null>(null)

  const load = useCallback(async () => {
    if (!me) return
    setLoading(true)
    try {
      const result = await api.users.list({ status: filter, q: q || undefined, page, page_size: PAGE_SIZE })
      setData(result)
      setError(null)
      onPendingChange(result.pending)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [me, filter, q, page, onPendingChange])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- carga la lista al abrir la vista o cambiar filtros
    if (active) void load()
  }, [active, load])

  if (!me) return <KeyModeNotice />

  const changeFilter = (next: UserStatusFilter) => {
    setFilter(next)
    setPage(1)
  }

  const runConfirm = async () => {
    if (!confirm) return
    setBusy(true)
    const { user } = confirm
    try {
      if (confirm.kind === 'reject') {
        await api.users.reject(user.id)
        toast.success('Solicitud rechazada', `${user.email} no tendrá acceso.`)
      } else if (confirm.kind === 'deactivate') {
        await api.users.deactivate(user.id)
        toast.success('Acceso suspendido', `${user.email} ya no puede entrar. Su sesión se cerró.`)
      } else if (confirm.kind === 'reset') {
        setTemporary(await api.users.resetPassword(user.id))
      } else {
        const updated = await api.users.update(user.id, { role: confirm.role })
        toast.success('Rol cambiado', `${updated.email} ahora es ${ROLE_LABELS[updated.role].toLowerCase()}. Debe volver a iniciar sesión.`)
      }
      setConfirm(null)
      await load()
    } catch (err) {
      toast.error('No se pudo completar', errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const activate = async (user: AppUser) => {
    try {
      await api.users.activate(user.id)
      toast.success('Acceso reactivado', `${user.email} puede volver a entrar.`)
      await load()
    } catch (err) {
      toast.error('No se pudo reactivar', errorMessage(err))
    }
  }

  const items = data?.items ?? []
  const pendingCount = data?.pending ?? 0

  const confirmCopy: Record<Pending['kind'], { title: string; label: string }> = {
    reject: { title: 'Rechazar solicitud', label: 'Rechazar' },
    deactivate: { title: 'Suspender acceso', label: 'Suspender' },
    reset: { title: 'Restablecer contraseña', label: 'Generar contraseña' },
    role: { title: 'Cambiar rol', label: 'Cambiar rol' },
  }

  return (
    <div className="space-y-6">
      <ViewHeader
        title="Usuarios"
        description="Solo un administrador aprueba quién entra al panel. Todos los usuarios aprobados ven los mismos agentes IA y servicios."
        actions={
          <>
            <Button icon={RefreshCw} loading={loading} onClick={() => void load()}>
              Actualizar
            </Button>
            <Button variant="primary" icon={UserPlus} onClick={() => setCreating(true)}>
              Crear usuario
            </Button>
          </>
        }
      />

      {pendingCount > 0 && filter !== 'pending' && (
        <button
          type="button"
          onClick={() => changeFilter('pending')}
          className="flex w-full items-center gap-3 rounded-xl bg-signal-400/8 px-4 py-3 text-left text-[13.5px] text-signal-300 ring-1 ring-signal-400/25 hover:bg-signal-400/12"
        >
          <UserRoundCheck className="size-4 shrink-0" aria-hidden />
          {pendingCount === 1 ? 'Hay 1 solicitud de acceso pendiente.' : `Hay ${pendingCount} solicitudes de acceso pendientes.`}
          <span className="ml-auto font-medium">Revisar</span>
        </button>
      )}

      <Panel bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-ink-700/70 px-5 py-3.5">
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Estado">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={filter === item.id}
                onClick={() => changeFilter(item.id)}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium',
                  filter === item.id ? 'bg-ink-750 text-mist-100 ring-1 ring-ink-600' : 'text-mist-400 hover:bg-ink-800',
                )}
              >
                {item.label}
                {item.id === 'pending' && pendingCount > 0 && (
                  <span className="rounded-md bg-signal-400/15 px-1.5 text-[11.5px] text-signal-300">{pendingCount}</span>
                )}
              </button>
            ))}
          </div>
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-mist-500" aria-hidden />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
              placeholder="Buscar por nombre o correo"
              className="pl-9"
              aria-label="Buscar usuarios"
            />
          </div>
        </div>

        {error ? (
          <EmptyState icon={<Users className="size-7" />} title="No se pudo cargar la lista">
            {error}
          </EmptyState>
        ) : !data && loading ? (
          <p className="px-5 py-10 text-center text-[13.5px] text-mist-400">Cargando usuarios…</p>
        ) : items.length === 0 ? (
          <EmptyState icon={<Users className="size-7" />} title={filter === 'pending' ? 'No hay solicitudes pendientes' : 'Sin usuarios'}>
            {filter === 'pending'
              ? 'Cuando alguien pida una cuenta desde la pantalla de inicio aparecerá aquí para que la apruebes.'
              : 'Ninguna cuenta coincide con el filtro.'}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-[13.5px]">
              <thead>
                <tr className="text-left text-[12.5px] text-mist-400">
                  <th className="py-3 pr-3 pl-5 font-medium">Usuario</th>
                  <th className="py-3 pr-3 font-medium">Rol</th>
                  <th className="py-3 pr-3 font-medium">Estado</th>
                  <th className="py-3 pr-3 font-medium">Último acceso</th>
                  <th className="py-3 pr-3 font-medium">Solicitud</th>
                  <th className="py-3 pr-5">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((user) => {
                  const self = user.id === me.id
                  const status = STATUS[user.status]
                  return (
                    <tr key={user.id} className="border-t border-ink-700/60 align-middle">
                      <td className="max-w-[320px] py-3 pr-3 pl-5">
                        <div className="flex items-center gap-3">
                          <Avatar name={user.full_name} />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-mist-100">
                              {user.full_name}
                              {self && <span className="ml-1.5 text-[12px] font-normal text-mist-500">(tú)</span>}
                            </p>
                            <p className="truncate text-[12.5px] text-mist-400">{user.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        {user.status === 'pending' ? (
                          <span className="text-mist-500">—</span>
                        ) : (
                          <Select
                            value={user.role}
                            disabled={self}
                            title={self ? 'No puedes cambiar tu propio rol' : undefined}
                            onChange={(e) => setConfirm({ kind: 'role', user, role: e.target.value as UserRole })}
                            className="h-8 w-[150px] text-[13px]"
                            aria-label={`Rol de ${user.email}`}
                          >
                            {ROLES.map((role) => (
                              <option key={role} value={role}>
                                {ROLE_LABELS[role]}
                              </option>
                            ))}
                          </Select>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <span className={cn('inline-flex h-6 items-center rounded-md px-2 text-[12px] font-medium', status.className)}>
                          {status.label}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-mist-300" title={fmtDateTime(user.last_login_at)}>
                        {user.last_login_at ? fmtRelative(user.last_login_at) : <span className="text-mist-500">nunca</span>}
                      </td>
                      <td className="py-3 pr-3 text-mist-400" title={fmtDateTime(user.created_at)}>
                        {fmtRelative(user.created_at)}
                      </td>
                      <td className="py-3 pr-5">
                        <div className="flex justify-end gap-1">
                          {user.status === 'pending' && (
                            <>
                              <Button size="sm" variant="primary" icon={Check} onClick={() => setApproving(user)}>
                                Aprobar
                              </Button>
                              <IconButton
                                icon={X}
                                label="Rechazar solicitud"
                                tone="danger"
                                onClick={() => setConfirm({ kind: 'reject', user })}
                              />
                            </>
                          )}
                          {user.status === 'active' && (
                            <>
                              <IconButton
                                icon={KeyRound}
                                label="Restablecer contraseña"
                                disabled={self}
                                onClick={() => setConfirm({ kind: 'reset', user })}
                              />
                              <IconButton
                                icon={Ban}
                                label={self ? 'No puedes suspender tu propia cuenta' : 'Suspender acceso'}
                                tone="danger"
                                disabled={self}
                                onClick={() => setConfirm({ kind: 'deactivate', user })}
                              />
                            </>
                          )}
                          {user.status === 'disabled' && (
                            <Button size="sm" icon={UserRoundCheck} onClick={() => void activate(user)}>
                              Reactivar
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {data && data.pages > 1 && (
          <div className="flex items-center justify-end gap-2 border-t border-ink-700/70 px-5 py-3 text-[13px] text-mist-400">
            Página {data.page} de {data.pages}
            <IconButton icon={ChevronLeft} label="Página anterior" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} />
            <IconButton
              icon={ChevronRight}
              label="Página siguiente"
              disabled={page >= data.pages}
              onClick={() => setPage((p) => p + 1)}
            />
          </div>
        )}
      </Panel>

      {approving && (
        <ApproveModal
          user={approving}
          onClose={() => setApproving(null)}
          onDone={() => {
            setApproving(null)
            void load()
          }}
        />
      )}
      {creating && (
        <CreateUserModal
          onClose={() => setCreating(false)}
          onCreated={(result) => {
            setCreating(false)
            if (result.temporary_password) setTemporary(result)
            void load()
          }}
        />
      )}
      {confirm && (
        <ConfirmDialog
          open
          busy={busy}
          title={confirmCopy[confirm.kind].title}
          confirmLabel={confirmCopy[confirm.kind].label}
          onClose={() => setConfirm(null)}
          onConfirm={runConfirm}
          description={
            confirm.kind === 'reject' ? (
              <>
                Se elimina la solicitud de <b className="text-mist-100">{confirm.user.email}</b>. Podrá volver a pedir una
                cuenta.
              </>
            ) : confirm.kind === 'deactivate' ? (
              <>
                <b className="text-mist-100">{confirm.user.email}</b> no podrá entrar y su sesión se cerrará al momento.
                Puedes reactivarlo después.
              </>
            ) : confirm.kind === 'reset' ? (
              <>
                Se genera una contraseña temporal para <b className="text-mist-100">{confirm.user.email}</b> y se cierran
                sus sesiones. La verás una sola vez.
              </>
            ) : (
              <>
                <b className="text-mist-100">{confirm.user.email}</b> pasará a{' '}
                <b className="text-mist-100">{ROLE_LABELS[confirm.role].toLowerCase()}</b>:{' '}
                {ROLE_DESCRIPTIONS[confirm.role].toLowerCase()} Su sesión actual se cerrará.
              </>
            )
          }
        />
      )}
      {temporary && <TemporaryPasswordModal result={temporary} onClose={() => setTemporary(null)} />}
    </div>
  )
}
