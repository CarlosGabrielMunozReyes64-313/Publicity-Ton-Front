import { catalog } from '../../lib/catalog'
import { cn } from './cn'

interface OriginChipProps {
  value: string | null | undefined
  size?: 'sm' | 'md'
  withIcon?: boolean
  className?: string
}

export function OriginChip({ value, size = 'sm', withIcon = false, className }: OriginChipProps) {
  const entry = catalog(value)
  const Icon = entry.icon
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-md font-medium whitespace-nowrap',
        size === 'sm' ? 'h-6 px-2 text-[12px]' : 'h-7 px-2.5 text-[13px]',
        className,
      )}
      style={{
        color: entry.color,
        backgroundColor: `color-mix(in oklab, ${entry.color} 13%, transparent)`,
      }}
    >
      {withIcon ? (
        <Icon className={size === 'sm' ? 'size-3.5' : 'size-4'} aria-hidden />
      ) : (
        <span className="size-1.5 rounded-full" style={{ backgroundColor: entry.color }} aria-hidden />
      )}
      <span className="truncate">{entry.label}</span>
    </span>
  )
}

export function ServiceGlyph({ value, size = 36 }: { value: string | null | undefined; size?: number }) {
  const entry = catalog(value)
  const Icon = entry.icon
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-xl"
      style={{
        width: size,
        height: size,
        color: entry.color,
        background:
          value === 'gemini'
            ? 'linear-gradient(135deg, color-mix(in oklab, #4f8bff 26%, transparent), color-mix(in oklab, #c07bff 26%, transparent))'
            : `color-mix(in oklab, ${entry.color} 16%, transparent)`,
      }}
      aria-hidden
    >
      <Icon style={{ width: size * 0.5, height: size * 0.5 }} />
    </span>
  )
}
