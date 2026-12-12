import type { Metadata } from 'next'
import Link from 'next/link'
import { ZlsAdminBoard, ZlsAdminLogin } from '@/components/zls-admin'
import { ZlsQrManage } from '@/components/zls-qr-manage'
import { adminData, isAdmin, keysConfigured, qrAdminData, qrCandidates } from '@/server/services/zls-admin'

export const metadata: Metadata = { title: 'Legion Series — send keys', robots: { index: false, follow: false } }

export default async function ZlsLinksPage({ searchParams }: { searchParams: Promise<{ round?: string }> }) {
  if (!(await isAdmin())) {
    return (
      <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center px-5">
        <ZlsAdminLogin />
      </main>
    )
  }
  const qr = (await searchParams).round === 'qr'
  const data = qr ? await qrAdminData() : await adminData()
  const candidates = qr ? await qrCandidates() : []
  const tab = (on: boolean) => `rounded-full px-4 py-1.5 text-sm ${on ? 'bg-[#d9b25f] font-semibold text-black' : 'border border-line text-fg-2 hover:text-fg'}`
  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
      <nav className="mb-8 flex flex-wrap gap-2" aria-label="Round">
        <Link href="/admin/zls-links" className={tab(!qr)} aria-current={!qr ? 'page' : undefined}>
          Qualifiers (first round)
        </Link>
        <Link href="/admin/zls-links?round=qr" className={tab(qr)} aria-current={qr ? 'page' : undefined}>
          Qualifiers Round
        </Link>
      </nav>
      {qr && (
        <div className="mb-10">
          <ZlsQrManage candidates={candidates} removable={data.teams.filter((t) => t.groupId === null).map((t) => ({ id: t.id, team: t.team }))} />
        </div>
      )}
      <ZlsAdminBoard key={qr ? 'qr' : 'first'} teams={data.teams} groups={data.groups} open={data.open} keysReady={keysConfigured()} round={qr ? 'qr' : 'first'} />
    </main>
  )
}
