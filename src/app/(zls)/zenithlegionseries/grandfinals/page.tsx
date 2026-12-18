import type { Metadata } from 'next'
import { ZlsStagePage } from '@/components/zls-stage-page'

export const metadata: Metadata = {
  title: 'Zenith Legion Series — Grand Finals',
  description: 'Qualified teams use their team key to join their Grand Finals group.',
  robots: { index: false },
}

export default function GrandFinalsPage() {
  return <ZlsStagePage stage="gf" />
}
