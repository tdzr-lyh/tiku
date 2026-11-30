import { useEffect, useRef } from 'react'

export default function Magnet({
  children,
  disabled = false,
  magnetStrength = 12,
  wrapperClassName = '',
  innerClassName = '',
  style,
  ...props
}) {
  const wrapperRef = useRef(null)
  const innerRef = useRef(null)
  const pending = useRef(null)
  const frame = useRef(0)

  useEffect(() => {
    const inner = innerRef.current
    return () => {
      cancelAnimationFrame(frame.current)
      frame.current = 0
      inner?.style.removeProperty('transform')
    }
  }, [disabled])

  function reset() {
    cancelAnimationFrame(frame.current)
    frame.current = 0
    innerRef.current?.style.removeProperty('transform')
  }

  function move(event) {
    if (disabled || event.pointerType !== 'mouse') return
    pending.current = { x: event.clientX, y: event.clientY }
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !wrapperRef.current || !innerRef.current) return
      const rect = wrapperRef.current.getBoundingClientRect()
      const offset = (value, center) => Math.max(-6, Math.min(6, (value - center) / magnetStrength))
      const x = offset(pending.current.x, rect.left + rect.width / 2)
      const y = offset(pending.current.y, rect.top + rect.height / 2)
      innerRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`
    })
  }

  return (
    <div
      ref={wrapperRef}
      className={wrapperClassName}
      style={{ position: 'relative', display: 'inline-block', ...style }}
      onPointerMove={move}
      onPointerLeave={reset}
      {...props}
    >
      <div ref={innerRef} className={`magnet-inner ${innerClassName}`}>{children}</div>
    </div>
  )
}
