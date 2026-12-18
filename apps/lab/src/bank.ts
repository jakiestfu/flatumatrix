import type { Preset } from '@flatumatrix/core'
export const families = {
  Airflow: ['airy', 'whisper', 'puff', 'flutter'],
  Tonal: ['trumpet', 'chirp', 'squeaker', 'drone', 'double', 'glide', 'bellows', 'ignition'],
  Contact: ['clappy', 'snap', 'rattle', 'staccato', 'roll'],
  Liquid: ['wet', 'crackle', 'gurgle', 'sputter', 'dribble', 'warble', 'ripple', 'splat'],
  'Tongue flutter': ['rockBottom', 'blip', 'handshake'],
} as const
export const modes: Record<Preset, string> = {
  airy: 'Airy',
  whisper: 'Soft whisper',
  puff: 'Short puff',
  flutter: 'Breathy flutter',
  trumpet: 'Trumpet',
  chirp: 'High chirp',
  squeaker: 'Squeaker',
  drone: 'Low drone',
  double: 'Double tone',
  glide: 'Falling glide',
  bellows: 'Bellows',
  clappy: 'Clappy',
  snap: 'Single snap',
  rattle: 'Loose rattle',
  staccato: 'Staccato',
  roll: 'Low roll',
  wet: 'Wet',
  crackle: 'Fine crackle',
  gurgle: 'Low gurgle',
  sputter: 'Split sputter',
  dribble: 'Liquid trail',
  warble: 'Wet swell',
  ripple: 'Liquid ripple',
  splat: 'Wet snap',
  rockBottom: 'Rock Bottom',
  ignition: 'Ignition',
  blip: 'Blip',
  handshake: 'Handshake',
}

// Display numbers stay stable when a new preset joins an existing family.
export const order = Object.keys(modes) as Preset[]

// The first pick opens the console. Ranking never changes archive numbers.
export const topPresets: readonly [Preset, ...Preset[]] = [
  'wet',
  'clappy',
  'gurgle',
  'glide',
  'squeaker',
  'drone',
  'flutter',
]
