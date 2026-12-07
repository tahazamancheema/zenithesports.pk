import type { ZlsChosen, ZlsGroup } from '@/server/services/zls'

/** UI state of the Zenith Legend Series group portal (see app/actions/zls.ts). */
export type ZlsState =
  | { step: 'key'; error?: string; key?: string }
  | { step: 'pick'; key: string; team: string; groups: ZlsGroup[]; error?: string }
  | { step: 'done'; team: string; group: ZlsChosen; fresh: boolean }

export const ZLS_START: ZlsState = { step: 'key' }
