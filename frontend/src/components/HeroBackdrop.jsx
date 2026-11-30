import { useEffect, useRef } from 'react'

const palette = ['#ffffff', '#86d9ff', '#6ebfff', '#a89aff', '#ffb6d9', '#ffe59a']

export default function HeroBackdrop({ className = '' }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined

    const context = canvas.getContext('2d')
    if (!context) return undefined

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const particles = Array.from({ length: 42 }, (_, index) => ({
      x: 0.08 + ((index * 17) % 84) / 100,
      y: 0.1 + ((index * 29) % 76) / 100,
      vx: ((index % 7) - 3) * 0.0042,
      vy: (((index + 3) % 7) - 3) * 0.0034,
      r: 1.2 + (index % 5) * 0.55,
      hue: index % palette.length
    }))

    const pointer = { x: 0.66, y: 0.28, active: false }
    let frame = 0
    let animationId = 0
    let width = 0
    let height = 0

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      width = rect.width
      height = rect.height
      const ratio = window.devicePixelRatio || 1
      canvas.width = Math.max(1, Math.round(width * ratio))
      canvas.height = Math.max(1, Math.round(height * ratio))
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
    }

    const onPointerMove = event => {
      const rect = canvas.getBoundingClientRect()
      pointer.x = (event.clientX - rect.left) / rect.width
      pointer.y = (event.clientY - rect.top) / rect.height
      pointer.active = true
    }

    const onPointerLeave = () => {
      pointer.active = false
    }

    const drawRibbon = (yBase, amplitude, speed, color, alpha) => {
      context.save()
      context.globalAlpha = alpha
      context.strokeStyle = color
      context.lineWidth = 2.2
      context.shadowBlur = 24
      context.shadowColor = color
      context.beginPath()
      const step = Math.max(18, width / 20)
      for (let x = -20; x <= width + 20; x += step) {
        const offset = Math.sin((x / width) * Math.PI * 2 + frame * speed) * amplitude
        const focus = pointer.active ? Math.cos((x / width - pointer.x) * Math.PI * 3.2) * amplitude * 0.28 : 0
        const y = yBase + offset + focus
        if (x === -20) context.moveTo(x, y)
        else context.lineTo(x, y)
      }
      context.stroke()
      context.restore()
    }

    const drawBeam = (x1, y1, x2, y2, colorA, colorB, alpha = 0.22) => {
      const gradient = context.createLinearGradient(x1, y1, x2, y2)
      gradient.addColorStop(0, colorA)
      gradient.addColorStop(0.5, colorB)
      gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
      context.save()
      context.globalAlpha = alpha
      context.strokeStyle = gradient
      context.lineWidth = Math.max(6, Math.min(width, height) * 0.012)
      context.shadowBlur = 30
      context.shadowColor = colorB
      context.beginPath()
      context.moveTo(x1, y1)
      context.lineTo(x2, y2)
      context.stroke()
      context.restore()
    }

    const draw = () => {
      frame += 1
      context.clearRect(0, 0, width, height)

      const base = context.createLinearGradient(0, 0, width, height)
      base.addColorStop(0, 'rgba(248, 252, 255, 0.98)')
      base.addColorStop(0.35, 'rgba(232, 245, 255, 0.92)')
      base.addColorStop(1, 'rgba(213, 235, 255, 0.82)')
      context.fillStyle = base
      context.fillRect(0, 0, width, height)

      const glow = context.createRadialGradient(
        width * (pointer.active ? pointer.x : 0.68),
        height * (pointer.active ? pointer.y : 0.3),
        0,
        width * (pointer.active ? pointer.x : 0.68),
        height * (pointer.active ? pointer.y : 0.3),
        Math.max(width, height) * 0.82
      )
      glow.addColorStop(0, 'rgba(124, 210, 255, 0.38)')
      glow.addColorStop(0.26, 'rgba(97, 182, 255, 0.22)')
      glow.addColorStop(0.55, 'rgba(161, 137, 255, 0.16)')
      glow.addColorStop(1, 'rgba(161, 137, 255, 0)')
      context.fillStyle = glow
      context.fillRect(0, 0, width, height)

      context.save()
      context.globalCompositeOperation = 'screen'
      drawBeam(width * 0.04, height * 0.2, width * 0.86, height * 0.08, 'rgba(108, 204, 255, 0)', 'rgba(108, 204, 255, 0.48)', 0.3)
      drawBeam(width * 0.14, height * 0.82, width * 0.88, height * 0.46, 'rgba(161, 137, 255, 0)', 'rgba(161, 137, 255, 0.38)', 0.24)
      drawBeam(width * 0.24, height * 0.04, width * 0.94, height * 0.62, 'rgba(255, 176, 215, 0)', 'rgba(255, 176, 215, 0.32)', 0.18)
      context.restore()

      context.save()
      context.globalAlpha = 0.22
      context.strokeStyle = 'rgba(90, 184, 255, 0.18)'
      context.lineWidth = 1
      for (let x = 0; x <= width; x += 38) {
        context.beginPath()
        context.moveTo(x, 0)
        context.lineTo(x, height)
        context.stroke()
      }
      for (let y = 0; y <= height; y += 38) {
        context.beginPath()
        context.moveTo(0, y)
        context.lineTo(width, y)
        context.stroke()
      }
      context.restore()

      context.save()
      context.globalCompositeOperation = 'lighter'
      drawRibbon(height * 0.24, 18, 0.018, 'rgba(104, 209, 255, 0.58)', 0.8)
      drawRibbon(height * 0.39, 26, -0.014, 'rgba(161, 137, 255, 0.42)', 0.68)
      drawRibbon(height * 0.56, 20, 0.012, 'rgba(255, 176, 215, 0.3)', 0.54)
      drawRibbon(height * 0.72, 14, -0.02, 'rgba(255, 229, 154, 0.22)', 0.38)
      context.restore()

      particles.forEach((particle, index) => {
        if (!prefersReducedMotion) {
          particle.x += particle.vx * 0.72
          particle.y += particle.vy * 0.72
          if (particle.x > 1.15) particle.x = -0.15
          if (particle.x < -0.15) particle.x = 1.15
          if (particle.y > 1.15) particle.y = -0.15
          if (particle.y < -0.15) particle.y = 1.15
        }

        const px = particle.x * width + Math.sin((frame + index * 8) * 0.01) * 12
        const py = particle.y * height + Math.cos((frame + index * 11) * 0.012) * 9
        const distance = pointer.active ? Math.hypot(pointer.x * width - px, pointer.y * height - py) : width
        const hoverBoost = pointer.active ? Math.max(0, 1 - distance / (width * 0.45)) : 0
        const radius = particle.r + hoverBoost * 5.5
        const color = palette[particle.hue]

        const orb = context.createRadialGradient(px, py, 0, px, py, radius * 10)
        orb.addColorStop(0, `rgba(255, 255, 255, ${0.46 + hoverBoost * 0.18})`)
        orb.addColorStop(0.2, `rgba(255, 255, 255, ${0.2 + hoverBoost * 0.08})`)
        orb.addColorStop(0.42, color + '88')
        orb.addColorStop(1, 'rgba(255, 255, 255, 0)')
        context.fillStyle = orb
        context.beginPath()
        context.arc(px, py, radius * 7.8, 0, Math.PI * 2)
        context.fill()

        if (index % 4 === 0) {
          context.save()
          context.strokeStyle = color + '88'
          context.lineWidth = 1
          context.beginPath()
          context.arc(px, py, radius * 3.2, 0, Math.PI * 2)
          context.stroke()
          context.restore()
        }
      })

      if (!prefersReducedMotion) {
        animationId = requestAnimationFrame(draw)
      }
    }

    resize()
    draw()

    window.addEventListener('resize', resize)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerleave', onPointerLeave)

    return () => {
      if (animationId) {
        cancelAnimationFrame(animationId)
      }
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
    }
  }, [])

  return <canvas ref={canvasRef} className={`hero-backdrop ${className}`} aria-hidden="true" />
}
