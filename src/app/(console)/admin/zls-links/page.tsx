import { permanentRedirect } from 'next/navigation'

/** The Legion Series panel moved to /admin. Old links and bookmarks keep working. */
export default async function OldZlsLinks({ searchParams }: { searchParams: Promise<{ round?: string; tab?: string }> }) {
  const sp = await searchParams
  const q = new URLSearchParams()
  if (sp.round) q.set('round', sp.round)
  if (sp.tab) q.set('tab', sp.tab)
  const s = q.toString()
  permanentRedirect(s ? `/admin?${s}` : '/admin')
}
