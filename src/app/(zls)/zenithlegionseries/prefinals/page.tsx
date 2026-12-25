import type { Metadata } from 'next'
import { ZlsStagePage } from '@/components/zls-stage-page'

export const metadata: Metadata = {
  title: 'Zenith Legion Series — Pre-Finals',
  description: 'Qualified teams use their team key to pick their Pre-Finals group.',
  robots: { index: false },
}

export default function PreFinalsPage() {
  return <ZlsStagePage stage="pf" />
}
