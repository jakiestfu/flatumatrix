// The miniature scope uses the 2,048-sample output tap at 48 kHz. Split the
// signal before decimation so short, bright transients can excite the top trace.
const points = 141
const lowPass = 1 - Math.exp((-2 * Math.PI * 220) / 48000)
const midPass = 1 - Math.exp((-2 * Math.PI * 1200) / 48000)
const window = Float32Array.from(
  { length: points },
  (_, i) => Math.sin((Math.PI * i) / (points - 1)) ** 1.45,
)

export class WaveBands {
  private bands = Array.from({ length: 3 }, () => new Float32Array(2048))
  readonly lines = this.bands.map(() => new Float32Array(points))
  private speeds = this.lines.map(() => new Float32Array(points))
  private start = 0

  listen(samples: Float32Array) {
    const [low, mid, high] = this.bands
    let slow = 0,
      fast = 0
    for (let i = 0; i < samples.length; i++) {
      slow += lowPass * (samples[i] - slow)
      fast += midPass * (samples[i] - fast)
      low[i] = slow
      mid[i] = fast - slow
      high[i] = samples[i] - fast
    }
    // Trigger near a rising crossing so a steady tone stays legible across frames.
    let center = 1024
    for (let i = 750; i < 1298; i++) {
      if (low[i - 1] <= 0 && low[i] > 0) {
        center = i
        break
      }
    }
    this.start = center - 70 * 8
  }

  // Three damped strings with fixed ends, integrated at 120 Hz. Idle excitation
  // is deliberately gentle. A live, muted output drives the strings to rest.
  step(time: number, live: boolean) {
    for (let band = 0; band < 3; band++) {
      const y = this.lines[band],
        v = this.speeds[band]
      for (let i = 1; i < points - 1; i++) {
        const x = i / (points - 1)
        let force: number
        if (live) {
          let sum = 0
          for (let j = 0; j < 8; j++) sum += this.bands[band][this.start + i * 8 + j]
          force = -19 * Math.tanh(sum * (1.1 + band * 1.45))
        } else {
          const phase = time * 1.1 + 0.36 * band
          force = 9 * Math.sin(21 * x - phase) + 5 * Math.sin(35 * x + phase * 0.7)
        }
        const bend = y[i - 1] + y[i + 1] - 2 * y[i]
        v[i] = 0.68 * v[i] + 0.24 * bend + 0.12 * (window[i] * force - y[i])
      }
      for (let i = 1; i < points - 1; i++) y[i] += v[i]
    }
  }
}
