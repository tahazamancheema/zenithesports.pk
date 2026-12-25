/**
 * Zenith Legion Series rounds with a public group-selection page.
 * Shared by the public pages, the admin page and the server (no secrets here).
 *
 * Roadmap: Qualifiers → Quarterfinals → Semi-Finals → Pre-Finals → Grand Finals.
 * Qualifiers and Quarterfinals are finished and have no page any more; Grand
 * Finals slots are handed out by the organisers directly.
 */
export const ZLS_STAGES = ['sf', 'pf'] as const
export type ZlsStage = (typeof ZLS_STAGES)[number]

/**
 * Every round the admin code knows about. 'first' (Qualifiers) and 'qr'
 * (Quarterfinals, formerly "Qualifiers Round") remain only for old data helpers.
 */
export type ZlsRound = 'first' | 'qr' | ZlsStage

export const isZlsStage = (v: unknown): v is ZlsStage => typeof v === 'string' && (ZLS_STAGES as readonly string[]).includes(v)

type StageInfo = {
  /** "Semi-Finals" */
  name: string
  /** Two-line page heading. */
  title: [string, string]
  /** Public page path. */
  path: string
  /** The round whose teams usually qualify into this one. */
  previous: 'qr' | ZlsStage
  previousName: string
  /** A single group: qualified teams are placed in it as soon as they enter their key. */
  single: boolean
}

export const STAGE_INFO: Record<ZlsStage, StageInfo> = {
  sf: {
    name: 'Semi-Finals',
    title: ['Semi', 'Finals'],
    path: '/zenithlegionseries/semifinals',
    previous: 'qr',
    previousName: 'Quarterfinals',
    single: false,
  },
  pf: {
    name: 'Pre-Finals',
    title: ['Pre', 'Finals'],
    path: '/zenithlegionseries/prefinals',
    previous: 'sf',
    previousName: 'Semi-Finals',
    single: false,
  },
}

export const ROUND_NAME: Record<ZlsRound, string> = {
  first: 'Qualifiers',
  qr: 'Quarterfinals',
  sf: STAGE_INFO.sf.name,
  pf: STAGE_INFO.pf.name,
}

/** The public roadmap, in order. */
export const ROADMAP: { name: string; path?: string; stage?: ZlsStage }[] = [
  { name: 'Qualifiers' },
  { name: 'Quarterfinals' },
  { name: 'Semi-Finals', path: STAGE_INFO.sf.path, stage: 'sf' },
  { name: 'Pre-Finals', path: STAGE_INFO.pf.path, stage: 'pf' },
  { name: 'Grand Finals' },
]
