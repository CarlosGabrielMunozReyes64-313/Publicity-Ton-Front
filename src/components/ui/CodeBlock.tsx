import { Check, Copy } from 'lucide-react'
import { useCopy } from '../../hooks/useCopy'
import { cn } from './cn'

interface CodeBlockProps {
  code: string
  title?: string
  language?: string
  className?: string
  maxHeight?: number
}

export function CodeBlock({ code, title, language, className, maxHeight = 360 }: CodeBlockProps) {
  const [copied, copy] = useCopy()
  return (
    <figure className={cn('overflow-hidden rounded-xl bg-ink-950 ring-1 ring-ink-700', className)}>
      <figcaption className="flex items-center justify-between gap-3 border-b border-ink-700/80 py-1.5 pr-1.5 pl-3.5">
        <span className="truncate text-[12.5px] text-mist-400">
          {title}
          {language && <span className="ml-2 text-mist-500">{language}</span>}
        </span>
        <button
          type="button"
          onClick={() => copy(code)}
          className={cn(
            'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium transition-colors',
            copied ? 'text-ok-400' : 'text-mist-300 hover:bg-ink-800 hover:text-mist-100',
          )}
        >
          {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      </figcaption>
      <pre className="overflow-auto p-3.5 font-mono text-[12.5px] leading-[1.6] text-mist-200" style={{ maxHeight }}>
        <code>{code}</code>
      </pre>
    </figure>
  )
}

export function CopyField({ value, display, label }: { value: string; display?: string; label: string }) {
  const [copied, copy] = useCopy()
  return (
    <div className="flex min-w-0 items-center gap-1 rounded-lg bg-ink-950/70 py-1 pr-1 pl-3 ring-1 ring-ink-700">
      <code className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-mist-100" title={value}>
        {display ?? value}
      </code>
      <button
        type="button"
        onClick={() => copy(value)}
        aria-label={`Copiar ${label}`}
        title={`Copiar ${label}`}
        className={cn(
          'inline-flex size-7 shrink-0 items-center justify-center rounded-md transition-colors',
          copied ? 'text-ok-400' : 'text-mist-400 hover:bg-ink-800 hover:text-mist-100',
        )}
      >
        {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      </button>
    </div>
  )
}
