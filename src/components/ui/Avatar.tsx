import { cn } from './cn'

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '')).toUpperCase() || '?'
}

/** Iniciales del usuario en un círculo. */
export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-ink-700 text-[12px] font-semibold text-mist-100',
        className,
      )}
      aria-hidden
    >
      {initials(name)}
    </span>
  )
}
