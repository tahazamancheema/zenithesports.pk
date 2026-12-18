/**
 * Zenith Legion Series knockout stages after the Qualifiers Round.
 * Shared by the public pages, the admin page and the server (no secrets here).
 */
export const ZLS_STAGES = ['qf', 'sf', 'gf'] as const
export type ZlsStage = (typeof ZLS_STAGES)[number]

/** Every round of the series: the first round, the Qualifiers Round and the knockout stages. */
export type ZlsRound = 'first' | 'qr' | ZlsStage

export const isZlsStage = (v: unknown): v is ZlsStage => typeof v === 'string' && (ZLS_STAGES as readonly string[]).includes(v)

type StageInfo = {
  /** "Quarter Finals" */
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
  qf: {
    name: 'Quarter Finals',
    title: ['Quarter', 'Finals'],
    path: '/zenithlegionseries/quarterfinals',
    previous: 'qr',
    previousName: 'Qualifiers Round',
    single: false,
  },
  sf: {
    name: 'Semi Finals',
    title: ['Semi', 'Finals'],
    path: '/zenithlegionseries/semifinals',
    previous: 'qf',
    previousName: 'Quarter Finals',
    single: false,
  },
  gf: {
    name: 'Grand Finals',
    title: ['Grand', 'Finals'],
    path: '/zenithlegionseries/grandfinals',
    previous: 'sf',
    previousName: 'Semi Finals',
    single: true,
  },
}

export const ROUND_NAME: Record<ZlsRound, string> = {
  first: 'Qualifiers (first round)',
  qr: 'Qualifiers Round',
  qf: STAGE_INFO.qf.name,
  sf: STAGE_INFO.sf.name,
  gf: STAGE_INFO.gf.name,
}
