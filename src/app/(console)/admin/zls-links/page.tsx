import type { Metadata } from 'next'
import Link from 'next/link'
import { ZlsAdminBoard, ZlsAdminLogin } from '@/components/zls-admin'
import { ZlsRoundManage } from '@/components/zls-qr-manage'
import { isZlsStage, ROUND_NAME, type ZlsRound } from '@/lib/zls-stages'
import { adminData, isAdmin, keysConfigured, qrAdminData, qrCandidates, stageAdminData, stageCandidates } from '@/server/services/zls-admin'

export const metadata: Metadata = { title: 'Legion Series — send keys', robots: { index: false, follow: false } }

const ROUNDS: ZlsRound[] = ['first', 'qr', 'qf', 'sf', 'gf']

export default async function ZlsLinksPage({ searchParams }: { searchParams: Promise<{ round?: string }> }) {
  if (!(await isAdmin())) {
    return (
      <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center px-5">
        <ZlsAdminLogin />
      </main>
    )
  }
  const param = (await searchParams).round
  const round: ZlsRound = param === 'qr' || isZlsStage(param) ? param : 'first'
  const data = round === 'first' ? await adminData() : round === 'qr' ? await qrAdminData() : await stageAdminData(round)
  const candidates = round === 'first' ? [] : round === 'qr' ? await qrCandidates() : await stageCandidates(round)
  const tab = (on: boolean) => `rounded-full px-4 py-1.5 text-sm ${on ? 'bg-[#d9b25f] font-semibold text-black' : 'border border-line text-fg-2 hover:text-fg'}`
  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
      <nav className="mb-8 flex flex-wrap gap-2" aria-label="Round">
        {ROUNDS.map((r) => (
          <Link key={r} href={r === 'first' ? '/admin/zls-links' : `/admin/zls-links?round=${r}`} className={tab(r === round)} aria-current={r === round ? 'page' : undefined}>
            {ROUND_NAME[r]}
          </Link>
        ))}
      </nav>
      {round !== 'first' && (
        <div className="mb-10">
          <ZlsRoundManage
            key={round}
            round={round}
            candidates={candidates}
            capacity={data.groups[0]?.capacity}
            removable={data.teams.filter((t) => t.groupId === null).map((t) => ({ id: t.id, team: t.team }))}
          />
        </div>
      )}
      <ZlsAdminBoard key={round} teams={data.teams} groups={data.groups} open={data.open} keysReady={keysConfigured()} round={round} />
    </main>
  )
}
