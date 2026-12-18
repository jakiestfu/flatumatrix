import type { Patch, Modulation, Controls } from '@flatumatrix/core'
export type Command =
  | { type: 'rate'; value: 0.5 | 1 }
  | { type: 'release'; finish: boolean }
  | {
      type: 'start'
      held: boolean
      capture: boolean
      id: number
      observe: boolean
      settings: Patch
    }
  | { type: 'set'; patch: Partial<Controls> & { modulation?: Modulation } }
  | { type: 'stop' }
  | { type: 'dispose' }

export const processorName = 'flatumatrix-v1'
