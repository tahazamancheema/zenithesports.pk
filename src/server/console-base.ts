import 'server-only'
import { hrefFor } from '@/lib/surfaces'
import { getLinkMode } from './link'

/**
 * The staff console's root: "/admin" on the main site, or an absolute link to it
 * from a product subdomain.
 */
export async function consoleBase() {
  return hrefFor(await getLinkMode(), 'hq', '/admin')
}

/** The staff console's overview page. Plain /admin is the Legion Series panel. */
export async function consoleHome() {
  return `${await consoleBase()}/console`
}
