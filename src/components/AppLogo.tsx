import { useMemo, useState } from 'react'
import { clientLog } from '../lib/clientLog'
import { logoCandidates, useLogoSettings } from '../lib/logo'
import { cn } from './ui/cn'

/** Marca de respaldo cuando no hay ningún logo disponible en public/. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('size-9 shrink-0', className)} role="img" aria-label="Publicity-Ton">
      <rect width="64" height="64" rx="14" fill="#162136" />
      <g fill="none" strokeWidth="5" strokeLinecap="round">
        <path d="M32 12a20 20 0 0 1 18.5 12.4" stroke="#f5b841" />
        <path d="M51.6 36A20 20 0 0 1 36 51.6" stroke="#8f8bff" />
        <path d="M24.4 50.5A20 20 0 0 1 12.4 28" stroke="#ea4b71" />
      </g>
      <circle cx="32" cy="32" r="7" fill="#e7ecf5" />
    </svg>
  )
}

function LogoImage({ candidates, className }: { candidates: string[]; className?: string }) {
  const [index, setIndex] = useState(0)
  if (index >= candidates.length) return <BrandMark className={className} />
  const src = candidates[index]
  return (
    <img
      src={src}
      alt="Publicity-Ton"
      className={cn('h-10 w-auto shrink-0 object-contain', className)}
      draggable={false}
      onError={() => {
        if (!src.startsWith('data:')) clientLog('DEBUG', 'ui', `Logo no disponible: ${src}`)
        if (index + 1 >= candidates.length) {
          clientLog('WARN', 'ui', 'No se encontró logo.svg, logo.png ni logo.jpg en public/: se usa la marca por defecto')
        }
        setIndex((i) => i + 1)
      }}
    />
  )
}

/** Logo de la página: prueba SVG, PNG y JPG (o el subido) en el orden elegido, con respaldo limpio. */
export function AppLogo({ className }: { className?: string }) {
  const settings = useLogoSettings()
  const candidates = useMemo(() => logoCandidates(settings), [settings])
  return <LogoImage key={candidates.join('|')} candidates={candidates} className={className} />
}
