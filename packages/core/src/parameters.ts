import { validateMotion, type Patch } from './modulation.js'
import { spaces, type Space } from './room.js'
/** Unitless controls in [0, 1]. These are acoustic controls, not anatomical measurements. */
export interface Controls {
  pressure: number
  swell: number
  tension: number
  seal: number
  irregularity: number
  wetness: number
  viscosity: number
  damping: number
  contact: number
  muffling: number
  oral: number
  reverb: number
  reverbTone: number
  reverbDecay: number
  /** Linear output level after the room mix. */
  volume: number
}

export interface Settings extends Controls {
  space: Space
  /** Seconds, from 0.05 to 30. */
  duration: number
  /** Number of pressure pulses in the release, from 1 to 8. */
  pulses: number
  /** Unsigned 32-bit integer, including zero. */
  seed: number
}

const dry = {
  volume: 1,
  space: 'studio' as const,
  reverbTone: spaces.studio.tone,
  reverbDecay: 0.5,
  viscosity: 0.47,
  swell: 0,
  oral: 0,
  reverb: 0,
  pulses: 1,
  wetness: 0,
}
export const presets = {
  airy: {
    ...dry,
    pressure: 0.46,
    tension: 0.54,
    seal: 0.08,
    irregularity: 0.38,
    damping: 0.64,
    contact: 0.06,
    muffling: 0.06,
    duration: 0.43,
  },
  whisper: {
    ...dry,
    swell: 0.63,
    pressure: 0.33,
    tension: 0.38,
    seal: 0.07,
    irregularity: 0.34,
    damping: 0.86,
    contact: 0.08,
    muffling: 0.67,
    duration: 1.29,
  },
  puff: {
    ...dry,
    swell: 0.9,
    pressure: 0.78,
    tension: 0.4,
    seal: 0.52,
    irregularity: 0.44,
    damping: 0.63,
    contact: 0.09,
    muffling: 0.27,
    duration: 0.45,
  },
  flutter: {
    ...dry,
    swell: 0.39,
    pressure: 0.82,
    tension: 0.78,
    seal: 0.36,
    irregularity: 0.88,
    damping: 0.24,
    contact: 0.54,
    muffling: 0.42,
    duration: 0.57,
  },
  trumpet: {
    ...dry,
    pressure: 0.89,
    tension: 0.63,
    seal: 0.82,
    irregularity: 0.04,
    damping: 0.3,
    contact: 0.18,
    muffling: 0.34,
    duration: 0.32,
  },
  chirp: {
    ...dry,
    pressure: 0.89,
    tension: 0.89,
    seal: 0.77,
    irregularity: 0.37,
    damping: 0.14,
    contact: 0.2,
    muffling: 0.29,
    duration: 0.14,
  },
  drone: {
    ...dry,
    swell: 0.45,
    pressure: 0.87,
    tension: 0.48,
    seal: 0.68,
    irregularity: 0.7,
    damping: 0.02,
    contact: 0.2,
    muffling: 0.41,
    duration: 1.97,
  },
  double: {
    ...dry,
    pulses: 2,
    pressure: 0.88,
    tension: 0.73,
    seal: 0.73,
    irregularity: 0.71,
    damping: 0.23,
    contact: 0.6,
    muffling: 0.23,
    duration: 0.63,
  },
  clappy: {
    ...dry,
    pressure: 0.89,
    tension: 0.24,
    seal: 0.94,
    irregularity: 0.54,
    damping: 0.29,
    contact: 0.94,
    muffling: 0.18,
    duration: 0.42,
  },
  snap: {
    ...dry,
    pressure: 1,
    tension: 0.05,
    seal: 1,
    irregularity: 0.22,
    damping: 0.35,
    contact: 1,
    muffling: 0.24,
    duration: 0.07,
  },
  rattle: {
    ...dry,
    swell: 0.62,
    pressure: 0.66,
    tension: 0.6,
    seal: 0.99,
    irregularity: 1,
    damping: 0.05,
    contact: 0.93,
    muffling: 0.095,
    duration: 1.32,
  },
  staccato: {
    ...dry,
    swell: 0.78,
    pulses: 5,
    pressure: 0.88,
    tension: 0.52,
    seal: 0.68,
    irregularity: 0.44,
    damping: 0.37,
    contact: 0.78,
    muffling: 0.42,
    duration: 1.57,
  },
  wet: {
    ...dry,
    viscosity: 0.33,
    swell: 0,
    pulses: 1,
    wetness: 0.86,
    pressure: 0.9,
    tension: 0.63,
    seal: 0.62,
    irregularity: 0.93,
    damping: 0.44,
    contact: 0.33,
    muffling: 0.21,
    duration: 0.68,
  },
  crackle: {
    ...dry,
    viscosity: 0.14,
    swell: 0.34,
    pulses: 1,
    wetness: 0.51,
    pressure: 0.99,
    tension: 0.73,
    seal: 0.81,
    irregularity: 0.83,
    damping: 0.12,
    contact: 0.88,
    muffling: 0.05,
    duration: 0.33,
  },
  gurgle: {
    ...dry,
    viscosity: 0.75,
    swell: 0.11,
    pulses: 1,
    wetness: 1,
    pressure: 0.97,
    tension: 0.16,
    seal: 0.81,
    irregularity: 0.81,
    damping: 0.26,
    contact: 0.73,
    muffling: 0.25,
    duration: 0.66,
  },
  sputter: {
    ...dry,
    viscosity: 0.11,
    swell: 0.18,
    pulses: 3,
    wetness: 0.79,
    pressure: 0.82,
    tension: 0.64,
    seal: 0.84,
    irregularity: 0.78,
    damping: 0.17,
    contact: 0.7,
    muffling: 0.21,
    duration: 1.35,
  },
  warble: {
    ...dry,
    viscosity: 0.27,
    swell: 0.61,
    pulses: 1,
    wetness: 0.86,
    pressure: 0.72,
    tension: 0.78,
    seal: 0.51,
    irregularity: 0.34,
    damping: 0.23,
    contact: 0.95,
    muffling: 0.41,
    duration: 0.98,
  },
  ripple: {
    ...dry,
    swell: 0.04,
    duration: 0.48,
    tension: 0.27,
    viscosity: 0.04,
    contact: 0.16,
    pressure: 0.94,
    irregularity: 0.76,
    damping: 0.25,
    seal: 0.7,
    muffling: 0.05,
    wetness: 1,
  },
  splat: {
    ...dry,
    swell: 0.04,
    duration: 0.38,
    tension: 0.17,
    viscosity: 0.3,
    contact: 0.91,
    pressure: 1,
    irregularity: 0.51,
    damping: 0.33,
    seal: 0.8,
    muffling: 0.12,
    wetness: 0.84,
  },
  rockBottom: {
    ...dry,
    pressure: 0.94,
    seal: 0.82,
    oral: 0.77,
    tension: 0.19,
    contact: 0.81,
    damping: 0.22,
    irregularity: 0.54,
    wetness: 0.47,
    muffling: 0.14,
    duration: 0.22,
  },
  roll: {
    ...dry,
    pressure: 0.96,
    seal: 0.92,
    tension: 0.3,
    irregularity: 0.66,
    damping: 0.22,
    contact: 0.86,
    muffling: 0.2,
    duration: 0.55,
  },
  glide: {
    ...dry,
    pressure: 0.92,
    seal: 0.82,
    tension: 0.68,
    irregularity: 0.33,
    damping: 0.21,
    contact: 0.65,
    muffling: 0.22,
    duration: 1.29,
  },
  dribble: {
    ...dry,
    viscosity: 0.9,
    swell: 0.29,
    pulses: 3,
    wetness: 0.98,
    pressure: 0.88,
    seal: 0.55,
    tension: 0.56,
    irregularity: 0.65,
    damping: 0.49,
    contact: 0.7,
    muffling: 0.24,
    duration: 0.57,
  },
  squeaker: {
    ...dry,
    pressure: 0.93,
    swell: 0.61,
    tension: 0.44,
    seal: 0.52,
    irregularity: 0.09,
    damping: 0.16,
    contact: 0.14,
    muffling: 0.17,
    duration: 0.68,
    modulation: {
      seal: { shape: 'pinch', depth: 0.46, period: 0.25 },
      tension: { shape: 'pinch', depth: 0.56, period: 0.26 },
    },
  },
  blip: {
    ...dry,
    duration: 0.105,
    pressure: 0.99,
    tension: 1,
    oral: 0.82,
    seal: 0.63,
    irregularity: 0.04,
    damping: 0.12,
    contact: 0.22,
    muffling: 0.17,
    volume: 0.32,
    modulation: { tension: { shape: 'fall', depth: 0.045, period: 0.105 } },
  },
  handshake: {
    ...dry,
    duration: 0.26,
    pulses: 2,
    pressure: 0.98,
    tension: 0.88,
    oral: 0.92,
    seal: 0.62,
    irregularity: 0.07,
    damping: 0.13,
    contact: 0.25,
    muffling: 0.12,
    volume: 0.32,
    modulation: { tension: { shape: 'rise', depth: 0.12, period: 0.21 } },
  },
  ignition: {
    ...dry,
    duration: 4.8,
    pressure: 0.97,
    swell: 0.45,
    tension: 0.26,
    seal: 0.52,
    wetness: 0.35,
    irregularity: 0.38,
    damping: 0.19,
    contact: 0.42,
    muffling: 0.44,
    volume: 0.23,
    modulation: {
      tension: { shape: 'rise', depth: 0.74, period: 4.45 },
      swell: { shape: 'sine', period: 1.47, depth: 0.21 },
      irregularity: { shape: 'fall', depth: 0.34, period: 3.1 },
      muffling: { shape: 'fall', depth: 0.32, period: 4.15 },
      seal: { shape: 'pinch', depth: 0.48, period: 0.87 },
      volume: { shape: 'fade', depth: 0.23, period: 0.92 },
    },
  },
  bellows: {
    ...dry,
    pressure: 0.91,
    tension: 0.48,
    seal: 0.34,
    irregularity: 0.26,
    damping: 0.31,
    contact: 0.21,
    muffling: 0.26,
    duration: 1.12,
    modulation: { pressure: { shape: 'bell', depth: 0.91, period: 1.12 } },
  },
} as const satisfies Record<string, Omit<Patch, 'seed'>>
for (const preset of Object.values(presets)) {
  if ('modulation' in preset) {
    for (const lane of Object.values(preset.modulation)) Object.freeze(lane)
    Object.freeze(preset.modulation)
  }
  Object.freeze(preset)
}
Object.freeze(presets)
export type Preset = keyof typeof presets
export const defaults: Readonly<Settings> = Object.freeze({ ...presets.trumpet, seed: 37 })

export const controlKeys: (keyof Controls)[] = [
  'pressure',
  'swell',
  'tension',
  'seal',
  'irregularity',
  'wetness',
  'viscosity',
  'damping',
  'contact',
  'muffling',
  'oral',
  'reverb',
  'reverbTone',
  'reverbDecay',
  'volume',
]

export function validateControls(values: Partial<Controls>) {
  for (const key of controlKeys) {
    const v = values[key]
    if (v !== undefined && (!Number.isFinite(v) || v < 0 || v > 1))
      throw new RangeError(key + ' must be in [0, 1]')
  }
}

export function settings(input: Partial<Patch> = {}): Patch {
  validateControls(input)
  const out = { ...defaults }
  for (const key of controlKeys) out[key] = input[key] ?? defaults[key]
  const space = input.space === undefined ? defaults.space : input.space
  if (typeof space !== 'string' || !Object.hasOwn(spaces, space))
    throw new RangeError('Unknown reverb space')
  out.space = space
  if (input.reverbTone === undefined) out.reverbTone = spaces[space].tone
  const { pulses = defaults.pulses, seed = defaults.seed, duration = defaults.duration } = input
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('seed must be a uint32')
  if (!Number.isFinite(duration) || duration < 0.05 || duration > 30)
    throw new RangeError('duration must be 0.05–30 seconds')
  if (!Number.isInteger(pulses) || pulses < 1 || pulses > 8)
    throw new RangeError('pulses must be an integer from 1 to 8')
  const patch: Patch = { ...out, duration, pulses, seed }
  if (input.modulation !== undefined) {
    const motion = validateMotion(input.modulation, defaults)
    if (Object.keys(motion).length) patch.modulation = motion
  }
  return patch
}

/** Linearly interpolate the acoustic controls and duration. Keep the first take's seed. */
export function morph(a: Partial<Settings>, b: Partial<Settings>, amount: number): Settings {
  if (!Number.isFinite(amount) || amount < 0 || amount > 1)
    throw new RangeError('amount must be in [0, 1]')
  const x = settings(a),
    y = settings(b)
  for (const key of [...controlKeys, 'duration'] as const)
    x[key] = (1 - amount) * x[key] + amount * y[key]
  if (amount >= 0.5) x.space = y.space
  x.pulses = Math.round(x.pulses * (1 - amount) + y.pulses * amount)
  return x
}

export function validateRate(rate: number) {
  if (!Number.isInteger(rate) || rate < 22050 || rate > 192000)
    throw new RangeError('sampleRate must be an integer from 22050 to 192000 Hz')
}
