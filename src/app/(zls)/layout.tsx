import Link from 'next/link'
import { ZlsParticles } from '@/components/zls-fx'
import { zlsFontVariables } from '@/lib/zls-fonts'
import './zls.css'

/**
 * Zenith Legion Series has its own standalone look, matched to the tournament
 * poster: no site header, menu or sign-in button, so captains only see what
 * they need.
 */
export default function ZlsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`zls relative min-h-svh overflow-hidden ${zlsFontVariables}`} data-surface="hq">
      {/* Backdrop: the poster scene, a faint HUD grid, light beams and drifting ice. Decorative only. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="zls-scene" />
        <div className="zls-scene-tint" />
        <div className="zls-grid" />
        <span className="zls-beam" style={{ left: '0%', animationDelay: '0s' }} />
        <span className="zls-beam" style={{ left: '0%', animationDelay: '4.5s', opacity: 0.2 }} />
        <ZlsParticles />
      </div>

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 pt-5 sm:px-8">
        <Link href="/zenithlegionseries" className="flex items-center gap-3">
          <img src="/brand/zenith-mark-160.webp" alt="" width={40} height={40} className="h-10 w-10 drop-shadow-[0_6px_18px_rgba(61,139,255,0.55)]" />
          <span className="zls-label text-[13px] text-white">Zenith Esports</span>
        </Link>
        <span className="zls-plate zls-label hidden px-4 py-1 text-[12px] text-[var(--zls-ice-2)] sm:inline">PUBG Mobile</span>
      </header>

      <main id="main" className="relative z-10">
        {children}
      </main>

      <footer className="relative z-10">
        <div className="zls-water" aria-hidden />
        <div className="-mt-24 px-5 pb-10 text-center sm:px-8">
          <p className="zls-label text-[13px] text-[var(--zls-ice-2)]">Zenith Legion Series · Zenith Esports</p>
          <p className="mt-2 text-xs text-[rgba(216,239,255,0.55)]">Need help? Message a Zenith admin on WhatsApp.</p>
        </div>
      </footer>
    </div>
  )
}
