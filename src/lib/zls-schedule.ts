/**
 * Pure helpers for the Legion Series schedule editor, shared by the admin form and the server.
 * Pakistan has no daylight saving, so PKT is always UTC+05:00.
 */

/** Accepts a WhatsApp group invite in any form and keeps only https://chat.whatsapp.com/<code>. */
export function normalizeWhatsAppUrl(input: string): string | null {
  const m = input.trim().match(/^(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,40})(?:[/?#].*)?$/i)
  return m ? `https://chat.whatsapp.com/${m[1]}` : null
}

/** "2026-12-24T22:40" typed in Pakistan time → the instant. */
export function parsePktLocal(input: string): Date | null {
  const m = input.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/)
  if (!m) return null
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+05:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** The instant → "2026-12-24T22:40" in Pakistan time, for datetime-local inputs. */
export function toPktLocal(isoString: string | null): string {
  if (!isoString) return ''
  const d = new Date(new Date(isoString).getTime() + 5 * 3600_000)
  return d.toISOString().slice(0, 16)
}

/** "Thu 24 Dec · 10:40 PM PKT", the label style the pages already use. */
export function scheduleLabelFor(d: Date): string {
  const p = new Date(d.getTime() + 5 * 3600_000)
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][p.getUTCDay()]
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p.getUTCMonth()]
  const h = p.getUTCHours()
  const mm = String(p.getUTCMinutes()).padStart(2, '0')
  return `${day} ${p.getUTCDate()} ${mon} · ${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'} PKT`
}
