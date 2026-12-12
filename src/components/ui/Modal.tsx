import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { IconButton } from './Button'
import { cn } from './cn'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  width?: 'md' | 'lg'
}

// Diálogos abiertos, del más antiguo al más reciente: Escape solo cierra el de arriba
const openStack: string[] = []

export function Modal({ open, onClose, title, description, children, footer, width = 'md' }: ModalProps) {
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  // onClose suele ser una función nueva en cada render: guardarla aparte evita que el efecto se
  // repita (y robe el foco al primer campo) cada vez que el componente padre se vuelve a pintar
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    openStack.push(titleId)
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && openStack[openStack.length - 1] === titleId) closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    const first = panel.current?.querySelector<HTMLElement>('input, select, textarea, button:not([data-close])')
    first?.focus()
    return () => {
      const at = openStack.lastIndexOf(titleId)
      if (at !== -1) openStack.splice(at, 1)
      document.removeEventListener('keydown', onKey)
      if (!openStack.length) document.body.style.overflow = ''
      previous?.focus?.()
    }
  }, [open, titleId])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6" role="presentation">
      <div className="absolute inset-0 bg-ink-950/75 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          'relative flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-ink-850 ring-1 ring-ink-600 sm:rounded-2xl',
          width === 'lg' ? 'sm:max-w-3xl' : 'sm:max-w-lg',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-ink-700 px-5 py-4">
          <div>
            <h2 id={titleId} className="text-[16px] font-semibold text-mist-100">
              {title}
            </h2>
            {description && <p className="mt-0.5 text-[13px] text-mist-400">{description}</p>}
          </div>
          <IconButton icon={X} label="Cerrar" onClick={onClose} data-close />
        </div>
        <div className="overflow-y-auto px-5 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-ink-700 px-5 py-3.5">{footer}</div>}
      </div>
    </div>
  )
}

interface ConfirmDialogProps {
  open: boolean
  title: string
  description: ReactNode
  confirmLabel: string
  onConfirm: () => void | Promise<void>
  onClose: () => void
  busy?: boolean
}

export function ConfirmDialog({ open, title, description, confirmLabel, onConfirm, onClose, busy }: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg px-3.5 text-[13.5px] font-medium text-mist-300 hover:bg-ink-800 hover:text-mist-100"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className="h-9 rounded-lg bg-bad-400 px-3.5 text-[13.5px] font-medium text-ink-950 hover:bg-bad-400/90 disabled:opacity-60"
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="text-[14px] leading-relaxed text-mist-300">{description}</div>
    </Modal>
  )
}
