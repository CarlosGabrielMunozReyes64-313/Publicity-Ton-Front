import { useEffect, useRef } from 'react'

/** Ejecuta `callback` cada `interval` ms mientras `enabled` sea true (y la pestaña esté visible). */
export function usePolling(callback: () => unknown, interval: number, enabled: boolean): void {
  const saved = useRef(callback)

  useEffect(() => {
    saved.current = callback
  }, [callback])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const tick = async () => {
      if (cancelled) return
      if (document.visibilityState === 'visible') {
        try {
          await saved.current()
        } catch {
          /* los errores se muestran en el componente */
        }
      }
      if (!cancelled) timer = setTimeout(tick, interval)
    }

    timer = setTimeout(tick, interval)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [interval, enabled])
}
