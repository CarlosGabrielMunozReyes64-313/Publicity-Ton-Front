import type { ReactNode } from 'react'
import { cn } from './cn'

interface PanelProps {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}

export function Panel({ title, description, actions, children, className, bodyClassName }: PanelProps) {
  return (
    <section className={cn('rounded-2xl bg-ink-850 ring-1 ring-ink-700/80', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-mist-100">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-mist-400">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={bodyClassName ?? cn('p-5', Boolean(title) && 'pt-4')}>{children}</div>
    </section>
  )
}

export function ViewHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-2xl">
        <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.02em] text-mist-100">{title}</h1>
        {description && <p className="mt-1.5 text-[14px] leading-relaxed text-mist-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon && <div className="mb-1 text-mist-500">{icon}</div>}
      <p className="text-[14.5px] font-medium text-mist-200">{title}</p>
      {children && <div className="max-w-md text-[13px] text-mist-400">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, value))
  return (
    <div
      className={cn('h-2 overflow-hidden rounded-full bg-ink-700', className)}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="h-full rounded-full bg-signal-400 transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </div>
  )
}
