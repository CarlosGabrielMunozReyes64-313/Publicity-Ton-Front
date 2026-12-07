import { ArrowLeft, CircleAlert, CircleCheck, KeyRound, LogIn, Server, ShieldCheck, UserPlus } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError, api, errorMessage, getAdminKey, getApiBase, setAdminKey, setApiBase, useApiConfig } from '../lib/api'
import { clientLog } from '../lib/clientLog'
import { ROLE_LABELS, dismissNotice, enterKeyMode, startSession, useAuth } from '../lib/session'
import type { MetaOut } from '../types/api'
import { AppLogo } from './AppLogo'
import { Button } from './ui/Button'
import { Field, Input } from './ui/Field'
import { PasswordInput } from './ui/PasswordInput'
import { cn } from './ui/cn'

type Mode = 'login' | 'register' | 'requested' | 'bootstrap' | 'key'

const PASSWORD_HINT = 'Mínimo 10 caracteres, combinando letras y números, sin incluir tu correo.'

function Notice({ tone, children }: { tone: 'error' | 'warn' | 'ok' | 'info'; children: ReactNode }) {
  const Icon = tone === 'ok' ? CircleCheck : CircleAlert
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex gap-2.5 rounded-xl px-3.5 py-3 text-[13px] leading-snug ring-1',
        tone === 'error' && 'bg-bad-400/8 text-bad-400 ring-bad-400/25',
        tone === 'warn' && 'bg-signal-400/8 text-signal-300 ring-signal-400/25',
        tone === 'ok' && 'bg-ok-400/8 text-ok-400 ring-ok-400/25',
        tone === 'info' && 'bg-info-400/8 text-info-400 ring-info-400/25',
      )}
    >
      <Icon className="mt-px size-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function loginError(error: unknown): { tone: 'error' | 'warn'; text: string } {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'INVALID_CREDENTIALS':
        return { tone: 'error', text: 'Correo o contraseña incorrectos.' }
      case 'PENDING_APPROVAL':
        return {
          tone: 'warn',
          text: 'Tu cuenta todavía no está aprobada. Podrás entrar cuando el administrador la acepte.',
        }
      case 'ACCOUNT_DISABLED':
        return { tone: 'error', text: 'Tu acceso fue suspendido por un administrador.' }
      default:
        break
    }
    if (error.status === 422) return { tone: 'error', text: 'Escribe un correo válido.' }
  }
  return { tone: 'error', text: errorMessage(error) }
}

function ServerLine({ meta, metaError }: { meta: MetaOut | null; metaError: string | null }) {
  const { base } = useApiConfig()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(base)
  const [error, setError] = useState<string | null>(null)
  const label = base ? base.replace(/^https?:\/\//, '') : window.location.host

  const save = (event: FormEvent) => {
    event.preventDefault()
    try {
      setApiBase(value)
      setError(null)
      setEditing(false)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  if (editing) {
    return (
      <form onSubmit={save} className="space-y-2">
        <Field label="URL del backend" htmlFor="login-api-base" hint={error ?? 'Ejemplo: https://tu-backend.up.railway.app'}>
          <Input
            id="login-api-base"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            inputMode="url"
            spellCheck={false}
            autoComplete="off"
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
            Cancelar
          </Button>
          <Button variant="secondary" size="sm" type="submit">
            Usar este servidor
          </Button>
        </div>
      </form>
    )
  }
  return (
    <div className="flex items-center gap-2 text-[12.5px] text-mist-500">
      <Server className="size-3.5 shrink-0" aria-hidden />
      <span className={cn('size-1.5 shrink-0 rounded-full', meta ? 'bg-ok-400' : metaError ? 'bg-bad-400' : 'bg-mist-500')} aria-hidden />
      <span className="min-w-0 truncate" title={metaError ?? undefined}>
        {label}
        {meta ? ` · v${meta.version}` : metaError ? ' · sin conexión' : ''}
      </span>
      <button
        type="button"
        onClick={() => {
          setValue(base)
          setEditing(true)
        }}
        className="ml-auto shrink-0 text-mist-400 underline-offset-2 hover:text-mist-200 hover:underline"
      >
        Cambiar
      </button>
    </div>
  )
}

export function LoginScreen() {
  const auth = useAuth()
  const { base } = useApiConfig()
  const [mode, setMode] = useState<Mode>('login')
  const [meta, setMeta] = useState<MetaOut | null>(null)
  const [metaError, setMetaError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ tone: 'error' | 'warn'; text: string } | null>(null)

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [adminKeyInput, setAdminKeyInput] = useState(getAdminKey())
  const [requestedMessage, setRequestedMessage] = useState('')

  useEffect(() => {
    let cancelled = false
    api
      .meta()
      .then((m) => {
        if (cancelled) return
        setMeta(m)
        setMetaError(null)
      })
      .catch((err) => {
        if (cancelled) return
        setMeta(null)
        setMetaError(errorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [base])

  const go = (next: Mode) => {
    setMode(next)
    setError(null)
    setPassword('')
    setConfirm('')
    dismissNotice()
  }

  const selfRegistration = meta?.user_auth?.self_registration !== false
  const adminKeyEnabled = Boolean(meta?.admin_auth_enabled)

  const submitLogin = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await api.auth.login(email.trim(), password)
      clientLog('INFO', 'app', `Sesión iniciada: ${result.user.email} (${ROLE_LABELS[result.user.role]})`)
      startSession(result, getApiBase())
    } catch (err) {
      setError(loginError(err))
    } finally {
      setBusy(false)
    }
  }

  const passwordsMatch = password === confirm

  const submitRegister = async (event: FormEvent) => {
    event.preventDefault()
    if (!passwordsMatch) {
      setError({ tone: 'error', text: 'Las contraseñas no coinciden.' })
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await api.auth.register({ full_name: fullName.trim(), email: email.trim(), password })
      clientLog('INFO', 'app', `Solicitud de cuenta enviada para ${email.trim()}`)
      setRequestedMessage(result.message)
      setPassword('')
      setConfirm('')
      setMode('requested')
    } catch (err) {
      if (err instanceof ApiError && err.code === 'REGISTRATION_CLOSED') {
        setError({ tone: 'warn', text: 'El registro está cerrado: pide al administrador que cree tu cuenta.' })
      } else if (err instanceof ApiError && err.status === 422 && !err.code) {
        setError({ tone: 'error', text: 'Revisa los datos: nombre (mínimo 2 letras) y un correo válido.' })
      } else {
        setError({ tone: 'error', text: errorMessage(err) })
      }
    } finally {
      setBusy(false)
    }
  }

  const submitBootstrap = async (event: FormEvent) => {
    event.preventDefault()
    if (!passwordsMatch) {
      setError({ tone: 'error', text: 'Las contraseñas no coinciden.' })
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await api.auth.bootstrapAdmin(
        { full_name: fullName.trim(), email: email.trim(), password },
        adminKeyInput.trim(),
      )
      clientLog('INFO', 'app', `Cuenta de administrador creada: ${result.user.email}`)
      startSession(result, getApiBase())
    } catch (err) {
      const code = err instanceof ApiError ? err.code : null
      if (code === 'INVALID_ADMIN_KEY') {
        setError({
          tone: 'error',
          text: 'La clave de administración no es correcta. Es el valor de ADMIN_API_KEY del backend (Railway → Variables).',
        })
      } else if (code === 'ADMIN_EXISTS') {
        setError({ tone: 'warn', text: 'Ya existe una cuenta de administrador. Inicia sesión con su correo y contraseña.' })
      } else if (err instanceof ApiError && err.status === 422 && !err.code) {
        setError({ tone: 'error', text: 'Revisa los datos: nombre (mínimo 2 letras) y un correo válido.' })
      } else {
        setError({ tone: 'error', text: errorMessage(err) })
      }
    } finally {
      setBusy(false)
    }
  }

  const submitKey = async (event: FormEvent) => {
    event.preventDefault()
    const key = adminKeyInput.trim()
    if (!key) return
    setBusy(true)
    setError(null)
    try {
      await api.auth.checkAdminKey(key)
      setAdminKey(key)
      clientLog('WARN', 'app', 'Entrada al panel con la clave de administración (sin cuenta de usuario)')
      enterKeyMode()
    } catch (err) {
      setError({
        tone: 'error',
        text: err instanceof ApiError && err.status === 401 ? 'La clave de administración no es correcta.' : errorMessage(err),
      })
    } finally {
      setBusy(false)
    }
  }

  const heading: Record<Mode, { title: string; text: string }> = {
    login: { title: 'Iniciar sesión', text: 'Entra con tu correo y contraseña.' },
    register: {
      title: 'Solicitar una cuenta',
      text: 'Tu cuenta quedará pendiente hasta que el administrador la apruebe.',
    },
    requested: { title: 'Solicitud enviada', text: '' },
    bootstrap: {
      title: 'Crear la cuenta de administrador',
      text: 'Solo la primera vez: crea tu cuenta de admin para aprobar a los demás usuarios.',
    },
    key: {
      title: 'Entrar con la clave de administración',
      text: 'Acceso de emergencia con la ADMIN_API_KEY del backend, sin cuenta de usuario.',
    },
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-7 flex flex-col items-center gap-3 text-center">
          <AppLogo className="h-14 max-w-[160px]" />
          <div>
            <p className="text-[20px] font-semibold tracking-[-0.02em] text-mist-100">Publicity-Ton</p>
            <p className="text-[13px] text-mist-500">Contactos públicos</p>
          </div>
        </div>

        <div className="rounded-2xl bg-ink-850 p-6 ring-1 ring-ink-700/80 sm:p-7">
          {mode !== 'login' && mode !== 'requested' && (
            <button
              type="button"
              onClick={() => go('login')}
              className="mb-4 flex items-center gap-1.5 text-[12.5px] text-mist-400 hover:text-mist-200"
            >
              <ArrowLeft className="size-3.5" aria-hidden />
              Volver a iniciar sesión
            </button>
          )}
          <h1 className="text-[19px] font-semibold tracking-[-0.01em] text-mist-100">{heading[mode].title}</h1>
          {heading[mode].text && <p className="mt-1 text-[13.5px] text-mist-400">{heading[mode].text}</p>}

          <div className="mt-5 space-y-4">
            {mode === 'login' && auth.notice && <Notice tone="warn">{auth.notice}</Notice>}
            {error && <Notice tone={error.tone}>{error.text}</Notice>}
            {metaError && !meta && (
              <Notice tone="error">
                No hay conexión con el backend ({metaError}). Revisa el servidor abajo.
              </Notice>
            )}

            {mode === 'login' && (
              <form onSubmit={(e) => void submitLogin(e)} className="space-y-4">
                <Field label="Correo" htmlFor="login-email">
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoFocus
                  />
                </Field>
                <Field label="Contraseña" htmlFor="login-password">
                  <PasswordInput
                    id="login-password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </Field>
                <Button variant="primary" type="submit" icon={LogIn} loading={busy} className="w-full">
                  Iniciar sesión
                </Button>
              </form>
            )}

            {mode === 'register' && (
              <form onSubmit={(e) => void submitRegister(e)} className="space-y-4">
                <Field label="Nombre completo" htmlFor="reg-name">
                  <Input
                    id="reg-name"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    minLength={2}
                    required
                    autoFocus
                  />
                </Field>
                <Field label="Correo" htmlFor="reg-email">
                  <Input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </Field>
                <Field label="Contraseña" htmlFor="reg-password" hint={PASSWORD_HINT}>
                  <PasswordInput
                    id="reg-password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={10}
                    required
                  />
                </Field>
                <Field
                  label="Repite la contraseña"
                  htmlFor="reg-confirm"
                  hint={confirm && !passwordsMatch ? 'No coincide con la contraseña.' : undefined}
                >
                  <PasswordInput
                    id="reg-confirm"
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    required
                  />
                </Field>
                <Button variant="primary" type="submit" icon={UserPlus} loading={busy} className="w-full">
                  Enviar solicitud
                </Button>
              </form>
            )}

            {mode === 'requested' && (
              <div className="space-y-4">
                <Notice tone="ok">
                  {requestedMessage ||
                    'Solicitud recibida. Podrás iniciar sesión cuando un administrador apruebe tu cuenta.'}
                </Notice>
                <p className="text-[13px] text-mist-400">
                  Cuando el administrador la apruebe, entra con <span className="text-mist-200">{email.trim()}</span> y
                  la contraseña que elegiste.
                </p>
                <Button variant="secondary" icon={ArrowLeft} className="w-full" onClick={() => go('login')}>
                  Volver a iniciar sesión
                </Button>
              </div>
            )}

            {mode === 'bootstrap' && (
              <form onSubmit={(e) => void submitBootstrap(e)} className="space-y-4">
                <Field label="Tu nombre" htmlFor="boot-name">
                  <Input
                    id="boot-name"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    minLength={2}
                    required
                    autoFocus
                  />
                </Field>
                <Field label="Correo" htmlFor="boot-email">
                  <Input
                    id="boot-email"
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </Field>
                <Field label="Contraseña" htmlFor="boot-password" hint={PASSWORD_HINT}>
                  <PasswordInput
                    id="boot-password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={10}
                    required
                  />
                </Field>
                <Field
                  label="Repite la contraseña"
                  htmlFor="boot-confirm"
                  hint={confirm && !passwordsMatch ? 'No coincide con la contraseña.' : undefined}
                >
                  <PasswordInput
                    id="boot-confirm"
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    required
                  />
                </Field>
                <Field
                  label="Clave de administración del backend"
                  htmlFor="boot-key"
                  hint="Es la variable ADMIN_API_KEY de Railway. Solo se usa para crear esta cuenta; no se guarda."
                >
                  <PasswordInput
                    id="boot-key"
                    autoComplete="off"
                    value={adminKeyInput}
                    onChange={(e) => setAdminKeyInput(e.target.value)}
                    required
                  />
                </Field>
                <Button variant="primary" type="submit" icon={ShieldCheck} loading={busy} className="w-full">
                  Crear cuenta de administrador
                </Button>
              </form>
            )}

            {mode === 'key' && (
              <form onSubmit={(e) => void submitKey(e)} className="space-y-4">
                <Field label="Clave de administración (X-Admin-Key)" htmlFor="key-only">
                  <PasswordInput
                    id="key-only"
                    autoComplete="off"
                    value={adminKeyInput}
                    onChange={(e) => setAdminKeyInput(e.target.value)}
                    required
                    autoFocus
                  />
                </Field>
                <Button variant="primary" type="submit" icon={KeyRound} loading={busy} className="w-full">
                  Entrar con la clave
                </Button>
              </form>
            )}
          </div>

          {mode === 'login' && (
            <div className="mt-6 space-y-2 border-t border-ink-700 pt-5 text-[13px]">
              {selfRegistration ? (
                <p className="text-mist-400">
                  ¿No tienes cuenta?{' '}
                  <button type="button" onClick={() => go('register')} className="font-medium text-signal-400 hover:text-signal-300">
                    Solicitar una cuenta
                  </button>
                </p>
              ) : (
                <p className="text-mist-400">¿No tienes cuenta? Pide al administrador que la cree.</p>
              )}
              {adminKeyEnabled && (
                <p className="text-mist-500">
                  ¿Primera vez?{' '}
                  <button type="button" onClick={() => go('bootstrap')} className="text-mist-300 hover:text-mist-100">
                    Crear la cuenta de administrador
                  </button>
                  <span className="px-1.5" aria-hidden>
                    ·
                  </span>
                  <button type="button" onClick={() => go('key')} className="text-mist-300 hover:text-mist-100">
                    Entrar con la clave
                  </button>
                </p>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 px-1">
          <ServerLine meta={meta} metaError={metaError} />
        </div>
      </div>
    </div>
  )
}
