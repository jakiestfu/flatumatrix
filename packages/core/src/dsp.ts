const tau = 2 * Math.PI

/** Constant-peak band-pass biquad. */
export class Band {
  private a: number
  private b: number
  private c: number
  private x1 = 0
  private x2 = 0
  private y1 = 0
  private y2 = 0
  constructor(rate: number, f: number, q: number) {
    const w = (tau * f) / rate,
      alpha = Math.sin(w) / (2 * q)
    this.a = alpha / (1 + alpha)
    this.b = (2 * Math.cos(w)) / (1 + alpha)
    this.c = (1 - alpha) / (1 + alpha)
  }
  tick(x: number) {
    const y = this.a * (x - this.x2) + this.b * this.y1 - this.c * this.y2
    this.x2 = this.x1
    this.x1 = x
    this.y2 = this.y1
    this.y1 = y
    return y
  }
}

/** Trapezoidal state-variable bandpass for a moving cavity resonance.
 * Normalized cutoff is in cycles per sample. Damping is reciprocal Q. */
export class Cavity {
  private band = 0
  private low = 0
  reset() {
    this.band = this.low = 0
  }
  tick(input: number, cutoff: number, damping: number) {
    const g = Math.tan(Math.PI * cutoff)
    const band = (this.band + g * (input - this.low)) / (1 + g * (g + damping))
    const low = this.low + g * band
    this.band = 2 * band - this.band
    this.low = 2 * low - this.low
    return band * damping
  }
}
