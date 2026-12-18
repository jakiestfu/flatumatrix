import { modulationAt, spaces, type Patch } from '@flatumatrix/core'

// Only active, wet source time counts toward overflow.
const fillSeconds = 12
const redLine = 75
export const phases = ['Standby', 'Caution', 'Critical', 'Overflow']
export const phaseOf = (value: number) =>
  value >= 100 ? 3 : value >= redLine ? 2 : value >= 25 ? 1 : 0

export const fadeSeconds = 2
const mixSeconds = 4

// A finite note lets the ordinary Fade envelope reach its endpoint. Holding
// would park the envelope halfway through the note until a manual release.
export function meltdownPatch(source: Patch, mix: number, wetness: number): Patch {
  return {
    ...source,
    pulses: 1,
    duration: (mix === 1 ? 0 : mixSeconds) + 1.5 + fadeSeconds,
    pressure: Math.max(source.pressure, 0.55),
    wetness,
    space: 'longHall',
    reverb: mix,
    reverbTone: spaces.longHall.tone,
    reverbDecay: 1,
    modulation: {
      reverb: { shape: 'rise', depth: 1 - mix, period: mixSeconds },
      volume: { shape: 'fade', depth: source.volume, period: fadeSeconds },
    },
  }
}

// One performance control per console. Only the temporary base changes, so
// existing modulation keeps its phase and neither links nor exports drift.
const rise = { shape: 'rise', period: 12.5, depth: 1 } as const
export class AutoTension {
  enabled = true
  critical = false
  private held = false
  private playing = false
  private last = 0
  private value = 0
  private level = redLine
  start(base: number, held: boolean) {
    this.last = 0
    this.held = held
    this.playing = true
    this.value = this.critical && this.enabled ? Math.max(base, this.value) : base
    return this.value
  }
  tap() {
    this.held = false
  }
  end(base: number) {
    this.playing = false
    if (!this.critical || !this.enabled) this.reset(base)
    return this.value
  }
  reset(base: number) {
    this.value = base
    this.level = redLine
  }

  // Preserve every lane. Fade the tension lane's excursion as the available
  // headroom vanishes, so even a negative swing reaches unity at overflow.
  controls(source: Patch, tension: number) {
    const lane = source.modulation?.tension
    if (!this.critical || !this.enabled || !lane) return { tension }
    const depth = lane.depth * ((100 - this.level) / (100 - redLine))
    return { tension, modulation: { ...source.modulation, tension: { ...lane, depth } } }
  }

  sample(time: number, base: number, active: boolean, fill = this.level) {
    const from = this.last
    this.last = time
    if (!this.enabled) return
    if (this.critical && fill >= 100) {
      this.level = 100
      this.value = 1
      return 1
    }
    if (!this.playing || !active || (!this.critical && !this.held)) return
    if (this.critical && fill > this.level) {
      // Spend the same fraction of the remaining tension as the remaining
      // tank. This also works across taps, wetness edits and changing presets.
      const share = (fill - this.level) / (100 - this.level)
      this.level = fill
      const start = Math.max(base, this.value)
      this.value = start + (1 - start) * share
      return this.value
    }
    const elapsed = time - (this.critical ? from : Math.max(1, from))
    if (elapsed <= 0 || this.value === 1) return
    const delta = modulationAt(rise, elapsed, 0, 'tension')
    this.value = Math.min(1, Math.max(base, this.value) + delta)
    return this.value
  }
}

export class Tank {
  private time = 0
  private level = 0
  get fill() {
    return this.level
  }
  start() {
    this.time = 0
  }
  sample(seconds: number, wetness: number) {
    const dt = Math.max(0, seconds - this.time)
    this.time = Math.max(this.time, seconds)
    this.level = Math.min(100, this.level + dt * wetness * (100 / fillSeconds))
    return Math.floor(this.level)
  }
  drain() {
    this.level = 0
  }
}
