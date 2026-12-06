import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'

// On phones, panels (jukebox, timer, members) open as sheets from the bottom of the screen.
export const PHONE = '(max-width: 720px)'

export function usePhone() {
  const [phone, setPhone] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(PHONE).matches)
  useEffect(() => {
    const q = matchMedia(PHONE)
    const on = () => setPhone(q.matches)
    q.addEventListener('change', on)
    return () => q.removeEventListener('change', on)
  }, [])
  return phone
}

// How far a sheet must be pulled down before letting go closes it, in pixels.
const SWIPE_CLOSE = 70

// Pull-down-to-close. Spread `drag` on the parts that can be pulled (the handle, a header); put
// `style` on the sheet so it follows the finger.
export function useSheetPull(enabled: boolean, close: () => void) {
  const [pull, setPull] = useState(0)
  const from = useRef<number | null>(null)
  const onPointerDown = (e: PointerEvent) => {
    if (!enabled || (e.target as HTMLElement).closest('button, input, select, textarea, a')) return
    from.current = e.clientY
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: PointerEvent) => {
    if (from.current !== null) setPull(Math.max(0, e.clientY - from.current))
  }
  const onPointerUp = () => {
    if (from.current === null) return
    from.current = null
    if (pull > SWIPE_CLOSE) close()
    setPull(0)
  }
  const style: CSSProperties | undefined = pull ? { transform: `translateY(${pull}px)`, transition: 'none' } : undefined
  return { drag: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp }, style }
}
