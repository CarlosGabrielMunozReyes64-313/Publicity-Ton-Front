import { useId, type ReactNode } from 'react'
import { cn } from './cn'

interface ToggleProps {
  checked: boolean
  onChange: (value: boolean) => void
  label?: ReactNode
  description?: ReactNode
  disabled?: boolean
  size?: 'sm' | 'md'
  id?: string
  ariaLabel?: string
}

export function Toggle({ checked, onChange, label, description, disabled, size = 'md', id, ariaLabel }: ToggleProps) {
  const autoId = useId()
  const controlId = id ?? autoId
  const track = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11'
  const knob = size === 'sm' ? 'size-4' : 'size-5'
  const shift = size === 'sm' ? 'translate-x-4' : 'translate-x-5'
  const button = (
    <button
      id={controlId}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel ?? (typeof label === 'string' ? label : undefined)}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full p-0.5 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        track,
        checked ? 'bg-signal-400' : 'bg-ink-600',
      )}
    >
      <span
        className={cn(
          'rounded-full bg-mist-100 shadow transition-transform',
          knob,
          checked ? shift : 'translate-x-0',
        )}
      />
    </button>
  )
  if (!label) return button
  return (
    <div className="flex items-start gap-3">
      <div className="pt-0.5">{button}</div>
      <div className="min-w-0">
        <label htmlFor={controlId} className="block cursor-pointer text-[13.5px] font-medium text-mist-100">
          {label}
        </label>
        {description && <p className="text-[12.5px] leading-snug text-mist-400">{description}</p>}
      </div>
    </div>
  )
}
