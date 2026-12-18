import { ZlsPortal } from '@/components/zls-portal'
import { STAGE_INFO, type ZlsStage } from '@/lib/zls-stages'
import { issueFormToken } from '@/server/crypto'

const STEPS: Record<ZlsStage, [string, string, string][]> = {
  qf: [
    ['01', 'Enter your team key', 'The same key you used in the earlier rounds.'],
    ['02', 'Choose a group', 'Four groups, each on its own date. See which teams are in.'],
    ['03', 'Confirm & join', 'Get your group’s WhatsApp link.'],
  ],
  sf: [
    ['01', 'Enter your team key', 'The same key you used in the earlier rounds.'],
    ['02', 'Choose a group', 'Two groups, each on its own date. See which teams are in.'],
    ['03', 'Confirm & join', 'Get your group’s WhatsApp link.'],
  ],
  gf: [
    ['01', 'Enter your team key', 'The same key you used in the earlier rounds.'],
    ['02', 'You’re placed', 'Every finalist plays in the one Grand Finals lobby.'],
    ['03', 'Join the WhatsApp', 'Get the Grand Finals WhatsApp link.'],
  ],
}

const INTRO: Record<ZlsStage, string> = {
  qf: 'Congratulations on reaching the Quarter Finals. Use the same team key as before and pick your Quarter Finals group — each plays on its own date.',
  sf: 'Congratulations on reaching the Semi Finals. Use the same team key as before and pick your Semi Finals group — each plays on its own date.',
  gf: 'Congratulations on reaching the Grand Finals. Enter the same team key as before to get your slot and the Grand Finals WhatsApp group.',
}

/** Public page of a knockout stage (/zenithlegionseries/quarterfinals, /semifinals, /grandfinals). */
export function ZlsStagePage({ stage }: { stage: ZlsStage }) {
  const [a, b] = STAGE_INFO[stage].title
  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8">
      <section className="pb-10 pt-14 text-center sm:pt-20">
        <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-[#d9b25f]">Zenith Legion Series</p>
        <h1 className="mt-5 font-display text-[clamp(2.1rem,7vw,4.6rem)] uppercase leading-[0.95] tracking-[0.04em]">
          <span className="block text-fg">{a}</span>
          <span className="block bg-gradient-to-r from-[#f3dc9b] via-[#d9b25f] to-[#a8823a] bg-clip-text text-transparent">{b}</span>
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-fg-2">{INTRO[stage]}</p>
        <ol className="mx-auto mt-8 grid max-w-3xl gap-3 text-left sm:grid-cols-3">
          {STEPS[stage].map(([n, t, d]) => (
            <li key={n} className="rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3 backdrop-blur-sm">
              <span className="font-mono text-xs text-[#d9b25f]">{n}</span>
              <p className="mt-1 text-sm font-semibold text-fg">{t}</p>
              <p className="text-xs text-fg-3">{d}</p>
            </li>
          ))}
        </ol>
      </section>
      <ZlsPortal token={issueFormToken(`zls-${stage}`)} round={stage} />
    </div>
  )
}
