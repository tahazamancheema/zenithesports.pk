import type { Metadata } from 'next'
import Link from 'next/link'
import { ZlsCountdown, ZlsReveal } from '@/components/zls-fx'
import { ROADMAP, STAGE_INFO, type ZlsStage } from '@/lib/zls-stages'
import { publicRounds, type ZlsPublicRound } from '@/server/services/zls-stage'

export const metadata: Metadata = {
  title: 'Zenith Legion Series',
  description: 'PUBG Mobile · Zenith Legion Series — roadmap, schedule and group selection for qualified teams.',
}

const GRAND_FINALS = { date: 'Mon 4 Jan', time: '10:40 PM' }

const PKT = (iso: string) => new Date(new Date(iso).getTime() + 5 * 3600_000)
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "27–30 Dec", "31 Dec – 1 Jan" or "Mon 4 Jan" from a round's groups. */
function dateRange(r?: ZlsPublicRound): string | null {
  const ts = (r?.groups ?? []).map((g) => g.startsAt).filter((x): x is string => !!x).sort()
  if (!ts.length) return null
  const a = PKT(ts[0])
  const b = PKT(ts[ts.length - 1])
  const fa = `${a.getUTCDate()} ${MON[a.getUTCMonth()]}`
  const fb = `${b.getUTCDate()} ${MON[b.getUTCMonth()]}`
  if (fa === fb) return fa
  if (a.getUTCMonth() === b.getUTCMonth()) return `${a.getUTCDate()}–${fb}`
  return `${fa} – ${fb}`
}

const STEPS: [string, string, string][] = [
  ['01', 'Find your key', 'Zenith sent your captain a team key like ZLS-AB2C-3DEF on WhatsApp or email. It never changes.'],
  ['02', 'Open your round', 'Tap the live round below and enter the key. Only qualified teams get in.'],
  ['03', 'Pick a group', 'See every group’s date, time, free slots and teams. Choose the day that suits your squad.'],
  ['04', 'Join WhatsApp', 'Confirm and you’re taken to your group’s WhatsApp. Room details are shared there.'],
]

const FAQ: [string, string][] = [
  ['Can I change my group later?', 'No. Once you confirm, your group is final — so check the date and time before you confirm.'],
  ['The page says my team is not qualified.', 'Only teams on the qualified list for that round can pick a group. If you think this is wrong, message a Zenith admin on WhatsApp.'],
  ['A group is full. What now?', 'Full groups are locked. Pick another open group — every group plays the same format.'],
  ['I lost the WhatsApp link.', 'Open the round page again and enter your key. It shows your group and its WhatsApp link again.'],
]

export default async function ZenithLegionSeries() {
  const rounds = await publicRounds()
  const byStage = (s: ZlsStage) => rounds.find((r) => r.stage === s)
  const live = rounds.find((r) => r.open) ?? null
  const nextUp = rounds.find((r) => r.groups.length > 0) ?? null
  const focus = live ?? nextUp

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-8">
      <ZlsReveal />

      {/* ─── hero ─── */}
      <section className="relative pb-14 pt-6 text-center sm:pt-10">
        <div className="relative mx-auto w-[min(78vw,380px)]">
          <div aria-hidden className="zls-halo absolute -inset-12 rounded-full" />
          <img
            src="/zls/crest.webp"
            alt="PUBG Mobile Zenith Legion Series"
            width={596}
            height={573}
            fetchPriority="high"
            className="zls-crest relative h-auto w-full drop-shadow-[0_30px_50px_rgba(0,0,0,0.65)]"
          />
        </div>
        <p className="zls-label zls-rise mt-8 text-[13px] text-[var(--zls-ice)]" style={{ animationDelay: '300ms' }}>
          PUBG Mobile · Zenith Esports
        </p>
        <h1 className="zls-display zls-chrome zls-rise mt-2 text-[clamp(2.4rem,9vw,5.4rem)] leading-[0.92]" style={{ animationDelay: '420ms' }}>
          Road to the Grand Finals
        </h1>
        <div className="zls-rise mt-7 flex justify-center" style={{ animationDelay: '540ms' }}>
          <div className="zls-plate px-8 py-3">
            <span className="zls-label block text-[12px] text-[var(--zls-ice)]">Prize pool</span>
            <span className="zls-display zls-chrome block text-[clamp(2rem,7vw,3.2rem)] leading-none">
              80,000 <span className="text-[0.45em]">PKR</span>
            </span>
          </div>
        </div>
        {focus && (
          <div className="zls-rise mt-9 flex flex-col items-center gap-3" style={{ animationDelay: '660ms' }}>
            <Link href={STAGE_INFO[focus.stage].path} className="zls-btn">
              {focus.open ? `Pick your ${STAGE_INFO[focus.stage].name} group →` : `${STAGE_INFO[focus.stage].name} — see the groups →`}
            </Link>
            <span className="zls-label flex items-center gap-2 text-[12px] text-[rgba(216,239,255,0.7)]">
              {focus.open ? (
                <>
                  <span className="zls-live-dot h-2 w-2 rounded-full bg-[#4ff08f]" /> Group selection is live
                </>
              ) : (
                'Group selection opens soon'
              )}
            </span>
          </div>
        )}
      </section>

      {/* ─── roadmap ─── */}
      <section className="zls-reveal pb-16" aria-labelledby="zls-roadmap">
        <h2 id="zls-roadmap" className="zls-display text-center text-[clamp(1.8rem,5vw,2.6rem)] text-white">
          The roadmap
        </h2>
        <ol className="relative mx-auto mt-10 grid max-w-5xl gap-4 md:grid-cols-5">
          <span aria-hidden className="absolute left-[22px] top-3 bottom-3 w-px bg-[var(--zls-line)] md:left-[10%] md:right-[10%] md:top-[22px] md:bottom-auto md:h-px md:w-auto" />
          {ROADMAP.map((r, i) => {
            const rd = r.stage ? byStage(r.stage) : undefined
            const state = r.stage ? (rd?.open ? 'live' : 'next') : r.name === 'Grand Finals' ? 'next' : 'done'
            const when = r.stage ? dateRange(rd) : r.name === 'Grand Finals' ? `${GRAND_FINALS.date} · ${GRAND_FINALS.time}` : null
            const inner = (
              <>
                <span className="zls-node-dot zls-label relative z-10 grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--zls-navy-800)] text-[14px] text-[var(--zls-navy-900)]">
                  {state === 'done' ? <span className="text-white">✓</span> : <span className={state === 'live' ? '' : 'text-[var(--zls-ice)]'}>{i + 1}</span>}
                </span>
                <span className="md:mt-4">
                  <span className={`zls-display block text-[1.25rem] leading-tight ${state === 'done' ? 'text-[rgba(216,239,255,0.55)]' : 'text-white'}`}>{r.name}</span>
                  <span className="zls-label mt-1 block text-[12px] text-[var(--zls-ice)]">
                    {state === 'done' ? 'Completed' : state === 'live' ? 'Live — pick your group' : when ?? 'Coming up'}
                  </span>
                  {state === 'live' && when && <span className="zls-label block text-[12px] text-[rgba(216,239,255,0.6)]">{when}</span>}
                </span>
              </>
            )
            return (
              <li key={r.name} className="zls-node relative" data-state={state}>
                {r.path ? (
                  <Link href={r.path} className="flex items-center gap-4 rounded-sm p-1 md:flex-col md:text-center">
                    {inner}
                  </Link>
                ) : (
                  <div className="flex items-center gap-4 p-1 md:flex-col md:text-center">{inner}</div>
                )}
              </li>
            )
          })}
        </ol>
      </section>

      {/* ─── live round groups ─── */}
      {focus && focus.groups.length > 0 && (
        <section className="zls-reveal pb-16" aria-labelledby="zls-live">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="zls-live" className="zls-display text-[clamp(1.8rem,5vw,2.6rem)] text-white">
              {STAGE_INFO[focus.stage].name} groups
            </h2>
            <Link href={STAGE_INFO[focus.stage].path} className="zls-label text-[14px] text-[var(--zls-ice)] hover:text-white">
              Pick yours →
            </Link>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {focus.groups.map((g) => {
              const [date, time] = g.schedule.split(' · ')
              const left = g.capacity - g.teamCount
              return (
                <div key={g.id} className="zls-panel zls-cut p-5">
                  <p className="zls-display text-[1.45rem] leading-none text-white">{g.name}</p>
                  <p className="zls-label mt-3 text-[1.15rem] text-white">{date}</p>
                  <p className="zls-label text-[14px] text-[var(--zls-ice)]">{time}</p>
                  <div className="mt-4 flex gap-1" aria-hidden>
                    {Array.from({ length: g.capacity }, (_, k) => (
                      <span key={k} className="zls-slot" data-on={k < g.teamCount} />
                    ))}
                  </div>
                  <p className="zls-label mt-2 text-[12px] text-[rgba(216,239,255,0.7)]">{left > 0 ? `${left} of ${g.capacity} slots open` : 'Full'}</p>
                  {g.startsAt && (
                    <p className="zls-label mt-1 text-[12px] text-[rgba(216,239,255,0.55)]">
                      in <ZlsCountdown at={g.startsAt} className="text-white" />
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* ─── how it works ─── */}
      <section className="zls-reveal pb-16" aria-labelledby="zls-how">
        <h2 id="zls-how" className="zls-display text-center text-[clamp(1.8rem,5vw,2.6rem)] text-white">
          How it works
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-sm text-[rgba(216,239,255,0.7)]">Four steps, two minutes. Only the team captain needs to do this.</p>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([n, t, d], i) => (
            <li key={n} className="zls-panel zls-cut zls-reveal p-6" style={{ transitionDelay: `${i * 90}ms` }}>
              <span className="zls-display zls-chrome text-[2.6rem] leading-none">{n}</span>
              <p className="zls-label mt-3 text-[1.1rem] text-white">{t}</p>
              <p className="mt-2 text-sm leading-relaxed text-[rgba(216,239,255,0.72)]">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ─── FAQ ─── */}
      <section className="zls-reveal mx-auto max-w-3xl pb-10" aria-labelledby="zls-faq">
        <h2 id="zls-faq" className="zls-display text-center text-[clamp(1.6rem,4.5vw,2.2rem)] text-white">
          Questions
        </h2>
        <div className="mt-6 grid gap-3">
          {FAQ.map(([q, a]) => (
            <details key={q} className="zls-panel zls-cut group p-5">
              <summary className="zls-label flex cursor-pointer list-none items-center justify-between gap-4 text-[1.05rem] text-white">
                {q}
                <span aria-hidden className="text-[var(--zls-ice)] transition group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-[rgba(216,239,255,0.75)]">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  )
}
