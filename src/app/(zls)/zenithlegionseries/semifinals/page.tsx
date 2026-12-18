import type { Metadata } from 'next'
import { ZlsStagePage } from '@/components/zls-stage-page'

export const metadata: Metadata = {
  title: 'Zenith Legion Series — Semi Finals',
  description: 'Qualified teams use their team key to join their Semi Finals group.',
  robots: { index: false },
}

export default function SemiFinalsPage() {
  return <ZlsStagePage stage="sf" />
}
