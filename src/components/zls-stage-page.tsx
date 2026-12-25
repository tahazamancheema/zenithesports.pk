import Link from 'next/link'
import { ZlsPortal } from '@/components/zls-portal'
import { ZlsReveal } from '@/components/zls-fx'
import { STAGE_INFO, type ZlsStage } from '@/lib/zls-stages'
import { issueFormToken } from '@/server/crypto'
import { publicRounds } from '@/server/services/zls-stage'

/** Public group-selection page of a round (/zenithlegionseries/semifinals, /prefinals). */
export async function ZlsStagePage({ stage }: { stage: ZlsStage }) {
  const info = STAGE_INFO[stage]
  const round = (await publicRounds()).find((r) => r.stage === stage)
  const groups = round?.groups ?? []
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-8">
      <ZlsReveal />
      <section className="relative pb-8 pt-8 text-center sm:pt-12">
        <div className="relative mx-auto w-[150px] sm:w-[180px]">
          <div aria-hidden className="zls-halo absolute -inset-10 rounded-full" />
          <img src="/zls/crest.webp" alt="Zenith Legion Series" width={596} height={573} className="zls-crest relative h-auto w-full drop-shadow-[0_20px_40px_rgba(0,0,0,0.6)]" />
        </div>
        <p className="zls-label zls-rise mt-6 text-[13px] text-[var(--zls-ice)]" style={{ animationDelay: '250ms' }}>
          Zenith Legion Series · Group selection
        </p>
        <h1 className="zls-display zls-chrome zls-rise mt-2 text-[clamp(3rem,13vw,6.5rem)] leading-[0.9]" style={{ animationDelay: '350ms' }}>
          {info.name}
        </h1>
        {groups.length > 0 && (
          <div className="zls-rise mx-auto mt-6 flex max-w-3xl flex-wrap justify-center gap-2" style={{ animationDelay: '480ms' }}>
            {groups.map((g) => {
              const [date, time] = g.schedule.split(' · ')
              return (
                <span key={g.id} className="zls-plate zls-label px-4 py-1.5 text-[13px] text-white">
                  <span className="text-[var(--zls-ice)]">{g.name}</span> · {date}
                  {time ? ` · ${time.replace(' PKT', '')}` : ''}
                </span>
              )
            })}
          </div>
        )}
      </section>

      <ZlsPortal token={issueFormToken(`zls-${stage}`)} stage={stage} />

      <p className="mt-10 text-center text-sm text-[rgba(216,239,255,0.6)]">
        <Link href="/zenithlegionseries" className="zls-label text-[13px] text-[var(--zls-ice)] hover:text-white">
          ← Full roadmap &amp; how it works
        </Link>
      </p>
    </div>
  )
}
