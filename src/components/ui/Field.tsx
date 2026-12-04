import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { cn } from './cn'

const CONTROL =
  'w-full rounded-lg bg-ink-950/60 text-mist-100 ring-1 ring-inset ring-ink-600 placeholder:text-mist-500 transition-shadow hover:ring-ink-500 focus:outline-none focus:ring-2 focus:ring-signal-400/80 disabled:opacity-50'

interface FieldProps {
  label: string
  htmlFor?: string
  hint?: ReactNode
  required?: boolean
  className?: string
  children: ReactNode
}

export function Field({ label, htmlFor, hint, required, className, children }: FieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-mist-200">
        {label}
        {required && <span className="ml-0.5 text-signal-400">*</span>}
      </label>
      {children}
      {hint && <p className="text-[12.5px] leading-snug text-mist-400">{hint}</p>}
    </div>
  )
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(CONTROL, 'h-9 px-3 text-[13.5px]', className)} {...props} />
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(CONTROL, 'h-9 cursor-pointer px-2.5 text-[13.5px]', className)} {...props}>
      {children}
    </select>
  )
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(CONTROL, 'px-3 py-2.5 text-[13px] leading-relaxed', className)} {...props} />
}
