import { redirect } from 'next/navigation'
import { consoleHome } from '@/server/console-base'

/** /admin is the staff console. The Legion Series panel lives at /zenithlegionseries/admin. */
export default async function AdminRoot() {
  redirect(await consoleHome())
}
