import type { Settings } from './parameters.js'

export const shapes = [
  'drift',
  'sine',
  'triangle',
  'step',
  'rise',
  'fall',
  'bell',
  'pinch',
  'fade',
] as const
export function isEnvelope(shape: Lane['shape']) {
  return shape === 'bell' || shape === 'pinch' || shape === 'fade'
}
export interface Lane {
  shape: (typeof shapes)[number]
  /** Bipolar depth as a fraction of the control range. */
  depth: number
  /** Cycle or ramp length in seconds. */
  period: number
}
export type Modulation = Partial<Record<keyof Settings, Lane>>
export type Patch = Settings & { modulation?: Modulation }

export function validateMotion(motion: Modulation, base: Settings): Modulation {
  if (!motion || typeof motion !== 'object' || Array.isArray(motion))
    throw new RangeError('Expected a modulation map')
  const result: Modulation = {}
  for (const [key, lane] of Object.entries(motion)) {
    if (
      !Object.hasOwn(base, key) ||
      !lane ||
      !shapes.includes(lane.shape) ||
      !Number.isFinite(lane.depth) ||
      Math.abs(lane.depth) > 1 ||
      !Number.isFinite(lane.period) ||
      lane.period < 0.05 ||
      lane.period > 60
    )
      throw new RangeError('Invalid modulation for ' + key)
    if (lane.depth)
      result[key as keyof Settings] = { shape: lane.shape, period: lane.period, depth: lane.depth }
  }
  return result
}

// A counter-based noise source keeps drift independent of DSP block size,
// other assignments and the voice's random stream. Start at the base value.
function noise(i: number, salt: number) {
  if (i === 0) return 0
  let x = Math.imul(i, 0x9e3779b1) ^ salt
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d)
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b)
  return (x ^ (x >>> 16)) / 2147483648
}
/** Optional note clock anchors Pinch to release and Bell to the midpoint.
 * Ordinary lanes keep advancing in real time while the envelope is held. */
export function modulationAt(
  lane: Lane,
  time: number,
  seed: number,
  key: keyof Settings,
  duration = lane.period,
  phase = time,
) {
  const t = time / lane.period,
    i = Math.floor(t),
    u = t - i
  switch (lane.shape) {
    case 'bell': {
      // Attenuate the shoulders, leaving the original peak intact. In the
      // pressure path the square root converts sin^4 to a sin^2 jet speed.
      const span = Math.min(duration, lane.period)
      const position = (phase - (duration - span) / 2) / span
      return lane.depth * (Math.sin(Math.PI * Math.max(0, Math.min(1, position))) ** 4 - 1)
    }
    case 'fade': {
      const span = Math.min(duration, lane.period)
      const x = Math.max(0, Math.min(1, (phase - (duration - span)) / span))
      return -lane.depth * x * x * (3 - 2 * x)
    }
    case 'pinch': {
      const span = Math.min(duration, lane.period)
      const x = Math.max(0, Math.min(1, (phase - (duration - span)) / (span * 0.76)))
      return lane.depth * x * x * (3 - 2 * x)
    }
    case 'sine':
      return lane.depth * Math.sin(2 * Math.PI * u)
    case 'triangle':
      return lane.depth * (1 - 4 * Math.abs(((u + 0.25) % 1) - 0.5))
    case 'step':
      return lane.depth * (u < 0.5 ? 1 : -1)
    case 'rise':
      return lane.depth * Math.min(1, t)
    case 'fall':
      return -lane.depth * Math.min(1, t)
    case 'drift': {
      let salt = seed
      for (let k = 0; k < key.length; k++) salt = Math.imul(salt ^ key.charCodeAt(k), 16777619)
      const a = noise(i, salt)
      return lane.depth * (a + (noise(i + 1, salt) - a) * u * u * (3 - 2 * u))
    }
  }
}
