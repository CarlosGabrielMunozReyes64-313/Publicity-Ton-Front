import { ChevronDown, KeyRound, LogOut, UserRound } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { ApiError, api, errorMessage, getApiBase } from '../lib/api'
import { clientLog } from '../lib/clientLog'
import { fmtDateTime } from '../lib/format'
import { ROLE_DESCRIPTIONS, ROLE_LABELS, clearSession, startSession, useAuth } from '../lib/session'
import { Avatar } from './ui/Avatar'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
import { Modal } from './ui/Modal'
import { PasswordInput } from './ui/PasswordInput'
import { useToast } from './ui/Toast'
import { cn } from './ui/cn'

function AccountModal({ onClose }: { onClose: () => void }) {
  const { session } = useAuth()
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!session) return null
  const { user } = session

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (next !== confirm) {
      setError('Las contraseñas nuevas no coinciden.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await api.auth.changePassword({ current_password: current, new_password: next })
      startSession(result, getApiBase())
      clientLog('INFO', 'app', 'Contraseña cambiada')
      toast.success('Contraseña cambiada', 'Tus otras sesiones abiertas se cerraron.')
      onClose()
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === 'INVALID_CREDENTIALS' ? 'La contraseña actual no es correcta.' : errorMessage(err),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Mi cuenta"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cerrar
          </Button>
          <Button variant="primary" type="submit" form="change-password-form" icon={KeyRound} loading={busy}>
            Cambiar contraseña
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3 rounded-xl bg-ink-950/60 px-4 py-3 ring-1 ring-ink-700">
          <Avatar name={user.full_name} className="size-10 text-[13px]" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-mist-100">{user.full_name}</p>
            <p className="truncate text-[13px] text-mist-400">{user.email}</p>
          </div>
          <span className="rounded-md bg-ink-750 px-2 py-1 text-[12px] font-medium text-mist-200 ring-1 ring-ink-600">
            {ROLE_LABELS[user.role]}
          </span>
        </div>
        <p className="-mt-2 text-[12.5px] text-mist-400">
          {ROLE_DESCRIPTIONS[user.role]}
          {user.last_login_at ? ` Último acceso: ${fmtDateTime(user.last_login_at)}.` : ''}
        </p>

        <form id="change-password-form" onSubmit={(e) => void submit(e)} className="space-y-4">
          <p className="text-[13.5px] font-medium text-mist-200">Cambiar contraseña</p>
          {error && <p className="rounded-lg bg-bad-400/8 px-3 py-2 text-[13px] text-bad-400 ring-1 ring-bad-400/25">{error}</p>}
          <Field label="Contraseña actual" htmlFor="pw-current">
            <PasswordInput
              id="pw-current"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              required
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nueva contraseña" htmlFor="pw-new" hint="Mínimo 10 caracteres, con letras y números, sin incluir tu correo.">
              <PasswordInput
                id="pw-new"
                autoComplete="new-password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                minLength={10}
                required
              />
            </Field>
            <Field
              label="Repite la nueva"
              htmlFor="pw-confirm"
              hint={confirm && confirm !== next ? 'No coincide.' : undefined}
            >
              <PasswordInput
                id="pw-confirm"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
              />
            </Field>
          </div>
        </form>
      </div>
    </Modal>
  )
}

/** Menú de la cuenta en la barra superior: «Mi cuenta» y «Cerrar sesión». */
export function AccountMenu() {
  const auth = useAuth()
  const [open, setOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const user = auth.session?.user ?? null
  const name = user ? user.full_name : 'Clave de administración'
  const subtitle = user ? ROLE_LABELS[user.role] : 'Sin cuenta de usuario'

  const logout = () => {
    setOpen(false)
    clientLog('INFO', 'app', user ? `Sesión cerrada: ${user.email}` : 'Salida del modo clave de administración')
    clearSession(null)
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-xl py-1 pr-1.5 pl-1 transition-colors hover:bg-ink-850"
      >
        {user ? (
          <Avatar name={user.full_name} />
        ) : (
          <span className="inline-flex size-8 items-center justify-center rounded-full bg-signal-400/15 text-signal-300">
            <KeyRound className="size-4" aria-hidden />
          </span>
        )}
        <span className="hidden min-w-0 text-left leading-tight md:block">
          <span className="block max-w-[160px] truncate text-[13px] font-medium text-mist-100">{name}</span>
          <span className="block text-[11.5px] text-mist-500">{subtitle}</span>
        </span>
        <ChevronDown className={cn('size-4 text-mist-500 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl bg-ink-850 shadow-2xl ring-1 ring-ink-600"
        >
          <div className="border-b border-ink-700 px-4 py-3">
            <p className="truncate text-[13.5px] font-medium text-mist-100">{name}</p>
            <p className="truncate text-[12.5px] text-mist-400">{user ? user.email : 'Acceso con X-Admin-Key'}</p>
          </div>
          <div className="p-1.5">
            {user && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  setAccountOpen(true)
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] text-mist-200 hover:bg-ink-800"
              >
                <UserRound className="size-4 text-mist-400" aria-hidden />
                Mi cuenta y contraseña
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={logout}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] text-mist-200 hover:bg-ink-800"
            >
              <LogOut className="size-4 text-mist-400" aria-hidden />
              {user ? 'Cerrar sesión' : 'Salir'}
            </button>
          </div>
        </div>
      )}
      {/* Fuera de la barra superior: su backdrop-blur recortaría el modal */}
      {accountOpen && createPortal(<AccountModal onClose={() => setAccountOpen(false)} />, document.body)}
    </div>
  )
}
