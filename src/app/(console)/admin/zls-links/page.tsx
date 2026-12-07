import type { Metadata } from 'next'
import { ZlsAdminBoard, ZlsAdminLogin } from '@/components/zls-admin'
import { adminData, isAdmin, keysConfigured } from '@/server/services/zls-admin'

export const metadata: Metadata = { title: 'Legion Series — send keys', robots: { index: false, follow: false } }

export default async function ZlsLinksPage() {
  if (!(await isAdmin())) {
    return (
      <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center px-5">
        <ZlsAdminLogin />
      </main>
    )
  }
  const data = await adminData()
  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
      <ZlsAdminBoard teams={data.teams} groups={data.groups} open={data.open} keysReady={keysConfigured()} />
    </main>
  )
}
