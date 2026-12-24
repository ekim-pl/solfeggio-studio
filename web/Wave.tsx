import { useEffect, useRef } from 'react'

// Decorative phase strands. The number of visible cycles follows the preset.
export function Wave({ hz, playing }: { hz: number; playing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const phase = useRef(0)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0,
      last = 0,
      width = 0,
      height = 0
    function draw() {
      const t = phase.current
      ctx.clearRect(0, 0, width, height)
      const gradient = ctx.createLinearGradient(0, 0, width, 0)
      for (const [stop, color] of [
        [0, '#5063ff'],
        [0.19, '#9476ff'],
        [0.37, '#cc8dff'],
        [0.52, '#965aff'],
        [0.68, '#787aff'],
        [0.85, '#5bceff'],
        [1, '#426aff'],
      ] as const)
        gradient.addColorStop(stop, color)
      ctx.strokeStyle = gradient
      ctx.globalCompositeOperation = 'lighter'
      const mid = height * 0.49
      const scale = height * (width < 560 ? 0.16 : 0.185)
      const cycles = (1.4 + hz / 500) * (width < 560 ? 0.72 : 1)
      for (let i = 0; i <= 68; i++) {
        const f = i / 68
        const a = f * 2 - 1
        ctx.beginPath()
        for (let x = 0; x <= width + 2; x += 2) {
          const u = x / width
          const env = 0.23 + 0.77 * Math.sin(Math.PI * u) ** 1.55
          const p = 2 * Math.PI * cycles * (u - 0.5) - 0.42 - t
          const offset = a * (1.25 + 0.78 * Math.cos(8 * u + t * 0.36)) + 0.45 * a * a
          const y =
            Math.sin(p + offset) * (0.93 + 0.25 * Math.cos(9 * u + 3 * a + t * 0.43)) +
            0.35 * Math.sin(10 * u - 1.6 * t - 3 * a) +
            0.17 * Math.sin(24 * u + 3 * f + t * 0.38)
          ctx.lineTo(x, mid + y * env * scale)
        }
        ctx.globalAlpha = i === 0 || i === 68 ? 0.8 : 0.17 + 0.14 * Math.abs(a)
        ctx.lineWidth = i === 0 || i === 68 ? 1.35 : 0.8
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
    function resize() {
      width = canvas.clientWidth
      height = canvas.clientHeight
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = width * dpr
      canvas.height = height * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      draw()
    }
    function tick(now: number) {
      if (now - last >= 32) {
        phase.current += Math.min(60, now - last) * 0.00145
        draw()
        last = now
      }
      frame = requestAnimationFrame(tick)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    if (playing && !motion.matches) frame = requestAnimationFrame(tick)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [hz, playing])
  return <canvas aria-hidden="true" ref={ref} />
}
