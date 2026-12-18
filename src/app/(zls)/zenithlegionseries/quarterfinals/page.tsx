import type { Metadata } from 'next'
import { ZlsStagePage } from '@/components/zls-stage-page'

export const metadata: Metadata = {
  title: 'Zenith Legion Series — Quarter Finals',
  description: 'Qualified teams use their team key to join their Quarter Finals group.',
  robots: { index: false },
}

export default function QuarterFinalsPage() {
  return <ZlsStagePage stage="qf" />
}
