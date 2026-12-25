'use client'

import { useEffect, useRef, useState } from 'react'

/** Drifting ice particles and glints behind the Legion Series pages. Decorative only. */
export function ZlsParticles() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let w = 0
    let h = 0
    let raf = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const count = window.innerWidth < 640 ? 38 : 70
    type P = { x: number; y: number; r: number; vy: number; vx: number; a: number; tw: number }
    const ps: P[] = []
    const resize = () => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const spawn = (anywhere: boolean): P => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : h + 10,
      r: Math.random() * 1.6 + 0.4,
      vy: -(Math.random() * 0.35 + 0.12),
      vx: (Math.random() - 0.5) * 0.15,
      a: Math.random() * 0.6 + 0.25,
      tw: Math.random() * Math.PI * 2,
    })
    resize()
    for (let i = 0; i < count; i++) ps.push(spawn(true))
    const tick = () => {
      ctx.clearRect(0, 0, w, h)
      for (const p of ps) {
        p.y += p.vy
        p.x += p.vx
        p.tw += 0.03
        if (p.y < -10) Object.assign(p, spawn(false))
        const a = p.a * (0.6 + 0.4 * Math.sin(p.tw))
        ctx.beginPath()
        ctx.fillStyle = `rgba(200,232,255,${a})`
        ctx.shadowColor = 'rgba(90,160,255,0.9)'
        ctx.shadowBlur = 8
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
        ctx.fill()
        if (p.r > 1.7) {
          ctx.fillStyle = `rgba(220,240,255,${a * 0.5})`
          ctx.fillRect(p.x - p.r * 4, p.y - 0.3, p.r * 8, 0.6)
          ctx.fillRect(p.x - 0.3, p.y - p.r * 4, 0.6, p.r * 8)
        }
      }
      raf = requestAnimationFrame(tick)
    }
    const onVis = () => {
      cancelAnimationFrame(raf)
      if (!document.hidden) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
}

/** Fades sections in as they scroll into view (elements with the zls-reveal class). */
export function ZlsReveal() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('.zls-reveal'))
    if (!('IntersectionObserver' in window)) {
      els.forEach((e) => e.classList.add('is-in'))
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in')
            io.unobserve(e.target)
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    )
    els.forEach((e) => io.observe(e))
    return () => io.disconnect()
  })
  return null
}

/** Live countdown to a match start ("2d 04h 12m"), or "Live now" once it starts. */
export function ZlsCountdown({ at, className = '' }: { at: string; className?: string }) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  if (now === null) return <span className={className}>&nbsp;</span>
  const ms = new Date(at).getTime() - now
  if (ms <= 0) return <span className={className}>Match day</span>
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    <span className={className} suppressHydrationWarning>
      {d > 0 ? `${d}d ` : ''}
      {pad(h)}h {pad(m)}m {pad(sec)}s
    </span>
  )
}
