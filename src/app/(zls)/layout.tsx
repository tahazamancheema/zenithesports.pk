/**
 * Zenith Legion Series has its own standalone look: no site header, menu or
 * sign-in button, so captains only see what they need to pick a group.
 */
export default function ZlsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-svh overflow-hidden bg-[#05060a]" data-surface="hq">
      {/* Backdrop: a faint gold grid and two light blooms. Decorative only. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #d9b25f 1px, transparent 1px), linear-gradient(to bottom, #d9b25f 1px, transparent 1px)',
          backgroundSize: '56px 56px',
          maskImage: 'radial-gradient(ellipse at 50% 0%, black 30%, transparent 75%)',
        }}
      />
      <div aria-hidden className="pointer-events-none absolute -top-48 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(217,178,95,0.22),transparent)]" />
      <div aria-hidden className="pointer-events-none absolute -bottom-64 -right-40 h-[520px] w-[620px] rounded-full bg-[radial-gradient(closest-side,rgba(120,90,255,0.10),transparent)]" />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 pt-6 sm:px-8">
        <div className="flex items-center gap-3">
          <img src="/brand/zenith-mark-160.webp" alt="" width={36} height={36} className="h-9 w-9 drop-shadow-[0_6px_18px_rgba(217,178,95,0.35)]" />
          <span className="font-display text-[12px] tracking-[0.28em] text-fg">ZENITH ESPORTS</span>
        </div>
        <span className="hidden rounded-full border border-[rgba(217,178,95,0.35)] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.2em] text-[#d9b25f] sm:inline">
          Group selection
        </span>
      </header>

      <main id="main" className="relative z-10">
        {children}
      </main>

      <footer className="relative z-10 mx-auto max-w-6xl px-5 pb-10 pt-16 text-center text-xs text-fg-3 sm:px-8">
        Zenith Esports · Zenith Legion Series · Need help? Message a Zenith admin on WhatsApp.
      </footer>
    </div>
  )
}
