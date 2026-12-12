import type { Metadata } from 'next'
import { ZlsPortal } from '@/components/zls-portal'
import { issueFormToken } from '@/server/crypto'

export const metadata: Metadata = {
  title: 'Zenith Legion Series — Qualifiers Round',
  description: 'Qualified teams use their team key to choose their Qualifiers Round group.',
  robots: { index: false },
}

export default function QualifiersRoundPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8">
      <section className="pb-10 pt-14 text-center sm:pt-20">
        <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-[#d9b25f]">Zenith Legion Series</p>
        <h1 className="mt-5 font-display text-[clamp(2.1rem,7vw,4.6rem)] uppercase leading-[0.95] tracking-[0.04em]">
          <span className="block text-fg">Qualifiers</span>
          <span className="block bg-gradient-to-r from-[#f3dc9b] via-[#d9b25f] to-[#a8823a] bg-clip-text text-transparent">Round</span>
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-fg-2">
          Congratulations on qualifying. Use the same team key as before and pick your Qualifiers Round group — each plays on its own date.
        </p>
        <ol className="mx-auto mt-8 grid max-w-3xl gap-3 text-left sm:grid-cols-3">
          {[
            ['01', 'Enter your team key', 'The same key you used in the first round.'],
            ['02', 'Choose a group', 'See dates, times and which teams are in.'],
            ['03', 'Confirm & join', 'Get your group’s WhatsApp link.'],
          ].map(([n, t, d]) => (
            <li key={n} className="rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3 backdrop-blur-sm">
              <span className="font-mono text-xs text-[#d9b25f]">{n}</span>
              <p className="mt-1 text-sm font-semibold text-fg">{t}</p>
              <p className="text-xs text-fg-3">{d}</p>
            </li>
          ))}
        </ol>
      </section>
      <ZlsPortal token={issueFormToken('zls-qr')} round="qr" />
    </div>
  )
}
