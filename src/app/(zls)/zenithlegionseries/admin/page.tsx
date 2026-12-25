import type { Metadata } from 'next'
import Link from 'next/link'
import { ZlsAdminBoard, ZlsAdminLogin } from '@/components/zls-admin'
import { ZlsRoundManage } from '@/components/zls-qr-manage'
import { ZlsSchedule } from '@/components/zls-schedule'
import { isZlsStage, ROUND_NAME, ZLS_STAGES, type ZlsRound, type ZlsStage } from '@/lib/zls-stages'
import { scheduleData } from '@/server/services/zls-schedule'
import { allTeams, isAdmin, keysConfigured, stageAdminData, stageCandidates } from '@/server/services/zls-admin'
import { ZlsTeamDirectory } from '@/components/zls-team-directory'

export const metadata: Metadata = { title: 'Zenith Legion Series — admin', robots: { index: false, follow: false } }

const ROUNDS: readonly ZlsStage[] = ZLS_STAGES

export default async function ZlsAdminPage({ searchParams }: { searchParams: Promise<{ round?: string; tab?: string }> }) {
  if (!(await isAdmin())) {
    return (
      <div className="mx-auto flex min-h-[70svh] max-w-md flex-col justify-center px-5">
        <ZlsAdminLogin />
      </div>
    )
  }
  const sp = await searchParams
  const tab = (on: boolean) => `rounded-full px-4 py-1.5 text-sm ${on ? 'bg-[#d9b25f] font-semibold text-black' : 'border border-line text-fg-2 hover:text-fg'}`
  if (sp.tab === 'schedule') {
    const schedule = await scheduleData()
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
        <Nav current="schedule" tab={tab} />
        <ZlsSchedule rounds={schedule.rounds} adminEmail={schedule.adminEmail} />
      </div>
    )
  }
  if (sp.tab === 'teams') {
    const teams = await allTeams()
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
        <Nav current="teams" tab={tab} />
        <ZlsTeamDirectory teams={teams} />
      </div>
    )
  }
  const param = sp.round
  const round: ZlsStage = isZlsStage(param) ? param : 'sf'
  const data = await stageAdminData(round)
  const candidates = await stageCandidates(round)
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
      <Nav current={round} tab={tab} />
      <div className="mb-10">
        <ZlsRoundManage
          key={round}
          round={round}
          candidates={candidates}
          capacity={data.groups[0]?.capacity}
          schedule={data.groups.map((g) => `${g.name} — ${g.schedule}`)}
          removable={data.teams.filter((t) => t.groupId === null).map((t) => ({ id: t.id, team: t.team }))}
        />
      </div>
      <ZlsAdminBoard key={round} teams={data.teams} groups={data.groups} open={data.open} keysReady={keysConfigured()} round={round} />
    </div>
  )
}

function Nav({ current, tab }: { current: ZlsRound | 'schedule' | 'teams'; tab: (on: boolean) => string }) {
  return (
    <nav className="mb-8 flex flex-wrap gap-2" aria-label="Admin sections">
      {ROUNDS.map((r) => (
        <Link key={r} href={`/zenithlegionseries/admin?round=${r}`} className={tab(r === current)} aria-current={r === current ? 'page' : undefined}>
          {ROUND_NAME[r]}
        </Link>
      ))}
      <Link href="/zenithlegionseries/admin?tab=teams" className={tab(current === 'teams')} aria-current={current === 'teams' ? 'page' : undefined}>
        All teams
      </Link>
      <Link href="/zenithlegionseries/admin?tab=schedule" className={tab(current === 'schedule')} aria-current={current === 'schedule' ? 'page' : undefined}>
        Schedule &amp; settings
      </Link>
    </nav>
  )
}
