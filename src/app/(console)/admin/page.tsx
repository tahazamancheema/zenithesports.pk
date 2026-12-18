import type { Metadata } from 'next'
import Link from 'next/link'
import { ZlsAdminBoard, ZlsAdminLogin } from '@/components/zls-admin'
import { ZlsRoundManage } from '@/components/zls-qr-manage'
import { ZlsSchedule } from '@/components/zls-schedule'
import { isZlsStage, ROUND_NAME, type ZlsRound } from '@/lib/zls-stages'
import { scheduleData } from '@/server/services/zls-schedule'
import { adminData, isAdmin, keysConfigured, qrAdminData, qrCandidates, stageAdminData, stageCandidates } from '@/server/services/zls-admin'

export const metadata: Metadata = { title: 'Legion Series admin', robots: { index: false, follow: false } }

const ROUNDS: ZlsRound[] = ['first', 'qr', 'qf', 'sf', 'gf']

export default async function ZlsAdminPage({ searchParams }: { searchParams: Promise<{ round?: string; tab?: string }> }) {
  if (!(await isAdmin())) {
    return (
      <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center px-5">
        <ZlsAdminLogin />
      </main>
    )
  }
  const sp = await searchParams
  const tab = (on: boolean) => `rounded-full px-4 py-1.5 text-sm ${on ? 'bg-[#d9b25f] font-semibold text-black' : 'border border-line text-fg-2 hover:text-fg'}`
  if (sp.tab === 'schedule') {
    const schedule = await scheduleData()
    return (
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
        <Nav current="schedule" tab={tab} />
        <ZlsSchedule rounds={schedule.rounds} adminEmail={schedule.adminEmail} />
      </main>
    )
  }
  const param = sp.round
  const round: ZlsRound = param === 'qr' || isZlsStage(param) ? param : 'first'
  const data = round === 'first' ? await adminData() : round === 'qr' ? await qrAdminData() : await stageAdminData(round)
  const candidates = round === 'first' ? [] : round === 'qr' ? await qrCandidates() : await stageCandidates(round)
  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
      <Nav current={round} tab={tab} />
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

function Nav({ current, tab }: { current: ZlsRound | 'schedule'; tab: (on: boolean) => string }) {
  return (
    <nav className="mb-8 flex flex-wrap gap-2" aria-label="Admin sections">
      {ROUNDS.map((r) => (
        <Link key={r} href={r === 'first' ? '/admin' : `/admin?round=${r}`} className={tab(r === current)} aria-current={r === current ? 'page' : undefined}>
          {ROUND_NAME[r]}
        </Link>
      ))}
      <Link href="/admin?tab=schedule" className={tab(current === 'schedule')} aria-current={current === 'schedule' ? 'page' : undefined}>
        Schedule &amp; settings
      </Link>
    </nav>
  )
}
