import type { Metadata } from 'next'
import { ZlsPortal } from '@/components/zls-portal'
import { issueFormToken } from '@/server/crypto'

export const metadata: Metadata = {
  title: 'Zenith Legion Series — Choose your group',
  description: 'Registered teams use their team key to choose their Zenith Legion Series group.',
  robots: { index: false },
}

export default function ZenithLegionSeriesPage() {
  return (
    <section className="shell grid gap-10 py-16 md:py-24 lg:grid-cols-12">
      <div className="lg:col-span-4">
        <p className="t-label flex items-center gap-3">
          <span className="node node-fill" />
          Zenith Legion Series
        </p>
        <h1 className="t-display mt-6 text-[clamp(1.6rem,3.6vw,2.6rem)]">Choose your group</h1>
        <p className="t-lede mt-6">Every registered team picks its own group. Each group has its own date and time.</p>
        <ol className="mt-8 grid gap-3 text-sm text-fg-2">
          <li>1. Enter the team key we sent to your WhatsApp and email.</li>
          <li>2. Pick a group that fits your whole team.</li>
          <li>3. Confirm, then join that group’s WhatsApp.</li>
        </ol>
        <p className="mt-8 text-sm text-fg-3">
          Only the team captain should use the key. A group choice is final and cannot be changed afterwards.
        </p>
      </div>
      <div className="lg:col-span-8">
        <ZlsPortal token={issueFormToken('zls')} />
      </div>
    </section>
  )
}
