/** Base low-frequency RT60 in seconds, relative reflection spacing and return brightness. */
export const spaces = {
  studio: { label: 'Porta Potty', seconds: 0.64, scale: 0.62, tone: 0.48 },
  chamber: { label: 'Gas Chamber', seconds: 1.65, scale: 1, tone: 0.62 },
  longHall: { label: 'The Flathedral', seconds: 4.5, scale: 1.68, tone: 0.36 },
} as const
for (const space of Object.values(spaces)) Object.freeze(space)
Object.freeze(spaces)
export type Space = keyof typeof spaces
export function decaySeconds(space: Space, decay: number) {
  return spaces[space].seconds * (0.5 + decay)
}
export function tailSeconds(space: Space, decay: number) {
  return decaySeconds(space, decay) + (0.21 * spaces[space].scale) / 0.62
}
/** Default studio tail, retained for consumers of v0.3. */
export const reverbTail = tailSeconds('studio', 0.5)

class Line {
  readonly data: Float32Array
  cursor = 0
  filtered = 0
  gain = 0
  target = 0
  constructor(length: number) {
    this.data = new Float32Array(Math.round(length))
  }
  push(value: number) {
    this.data[this.cursor] = value
    if (++this.cursor === this.data.length) this.cursor = 0
  }
  diffuse(x: number) {
    // Schroeder all-pass. Each reflection splits into a dense cluster.
    const out = this.data[this.cursor] - 0.61 * x
    this.push(x + 0.61 * out)
    return out
  }
}

const signs = [1, -1, 1, 1, -1, -1, 1, -1]
/** Eight unequal paths with orthogonal Householder feedback and
 * progressive loss of high frequencies. No allocations in tick(). */
export class Room {
  private lines: Line[]
  private diffusers: Line[]
  private alpha = 0
  private target = 0
  private slew: number
  tail: number
  private rate: number
  private space: Space
  constructor(rate: number, space: Space, decay: number, tone: number) {
    this.rate = rate
    this.space = space
    const scale = spaces[space].scale * rate
    this.lines = [0.0191, 0.02357, 0.02719, 0.03143, 0.0371, 0.04153, 0.04783, 0.05327].map(
      (t) => new Line(scale * t),
    )
    this.diffusers = [0.00153, 0.00373, 0.00641, 0.00971].map((t) => new Line(scale * t))
    this.slew = 1 - Math.exp(-1 / (0.01 * rate))
    this.tail = 0
    this.set(decay, tone)
    for (const l of this.lines) l.gain = l.target
    this.alpha = this.target
  }
  set(decay: number, tone: number) {
    const seconds = decaySeconds(this.space, decay)
    // A shorter setting must never put a live playhead beyond its buffer.
    this.tail = Math.max(this.tail, tailSeconds(this.space, decay))
    this.target = 1 - Math.exp((-2 * Math.PI * (1000 * 11 ** tone)) / this.rate)
    for (const l of this.lines) l.target = 10 ** ((-3 * l.data.length) / (this.rate * seconds))
  }
  tick(input: number) {
    this.alpha += this.slew * (this.target - this.alpha)
    let x = input
    for (let i = 0; i < 4; i++) x = this.diffusers[i].diffuse(x)
    let sum = 0,
      out = 0
    for (let i = 0; i < 8; i++) {
      const l = this.lines[i]
      const v = l.data[l.cursor]
      l.filtered += this.alpha * (v - l.filtered)
      sum += l.filtered
      out += (i % 2 === 0 ? 1 : -1) * l.filtered
    }
    for (let i = 0; i < 8; i++) {
      const l = this.lines[i]
      l.gain += this.slew * (l.target - l.gain)
      l.push(signs[i] * x + l.gain * (l.filtered - 0.25 * sum))
    }
    return out * 0.185
  }
}
