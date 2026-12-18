// A coarse staggered grid for the display only. Each cell stores velocities
// on its positive faces. Units are cells and seconds, independent of the DSP.
const X = 64,
  Y = 12,
  Z = 12,
  W = X + 2,
  D = W * (Y + 2),
  size = D * (Z + 2)
export const cell = 1000 / X,
  axis = (Y + 1) / 2,
  seat = (X + 1) / 2
const field = () => new Float32Array(size)
const limit = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const index = (x: number, y: number, z: number) => x + W * y + D * z
export const bell = (x: number) => Math.exp(-(((x - 500) / (x < 500 ? 135 : 168)) ** 2))
export const wall = (x: number, gap: number) => 90 - (90 - gap) * bell(x)
const profile = Float32Array.from({ length: W }, (_, x) => bell((x - 0.5) * cell))

// The synthesized opening is an area. Convert to a circular throat radius
// and drive the inlet with the combined jet and bypass flux.
export function boundary(
  f: { opening: number; flow: number; leakage: number; pressure: number },
  active: boolean,
) {
  if (!active || f.opening <= 0 || f.pressure <= 0) return { gap: 0, speed: 0 }
  const gap = limit(55 * Math.sqrt(f.opening / 2.8), 4, 66)
  const speed = 62 * limit(f.flow + f.leakage, 0, 1) * Math.sqrt(limit(f.pressure, 0, 1))
  return { gap, speed }
}

function sample(a: Float32Array, x: number, y: number, z: number) {
  x = limit(x, 0, X + 0.99)
  y = limit(y, 0, Y + 0.99)
  z = limit(z, 0, Z + 0.99)
  const i = index(x | 0, y | 0, z | 0)
  x -= x | 0
  y -= y | 0
  z -= z | 0
  return (
    (1 - z) *
      ((1 - y) * ((1 - x) * a[i] + x * a[i + 1]) + y * ((1 - x) * a[i + W] + x * a[i + W + 1])) +
    z *
      ((1 - y) * ((1 - x) * a[i + D] + x * a[i + D + 1]) +
        y * ((1 - x) * a[i + D + W] + x * a[i + D + W + 1]))
  )
}

// The close-up samples a shorter stretch of the same velocity field.
export const detailCount = 32768,
  wideCount = 650
const reach = 16 // grid cells on either side of the seat
function tracers(count: number, length: number, gap: number) {
  return Array.from({ length: count }, (_, i) => {
    const angle = i * 2.399963
    const x = seat - length * (1 - ((i * 0.75487766) % 1))
    const r = (0.9 * Math.sqrt((i * 0.56984) % 1) * wall((x - 0.5) * cell, gap)) / cell
    return {
      x,
      y: axis + r * Math.cos(angle),
      z: axis + r * Math.sin(angle),
      dx: 0,
      dy: 0,
      dz: 0,
      curl: 0,
    }
  })
}

export class Flow {
  private u = field()
  private v = field()
  private w = field()
  private nextU = field()
  private nextV = field()
  private nextW = field()
  private open = field()
  private pressure = field()
  private divergence = field()
  private inverse = field()
  private radius = new Float32Array(W)
  private time = 0
  private spin = new Float32Array(W)
  private cells = new Uint16Array(size)
  readonly particles = tracers(wideCount, X / 2, 0)
  detail?: typeof this.particles
  private injection = 0

  setDetail(enabled: boolean, gap: number) {
    if (!enabled) this.detail = undefined
    else if (!this.detail) {
      this.detail = tracers(detailCount, reach, gap)
      // When zooming into an existing jet, seed the occupied downstream
      // region from the wide-view particles, never from empty space.
      const jet = this.particles.filter((t) => t.x > seat && t.x < seat + reach)
      const count = Math.floor((this.detail.length * jet.length) / this.particles.length)
      for (let i = 0; i < count; i++) {
        const t = jet[i % jet.length]
        const p = this.detail[i]
        p.x = t.x
        const a = i * 2.399963
        const r = Math.hypot(t.y - axis, t.z - axis)
        p.y = axis + r * Math.cos(a)
        p.z = axis + r * Math.sin(a)
      }
    }
  }

  step(dt: number, gap: number, drive: number, viscosity = 0.4, pressure = 0) {
    this.time += dt
    const {
      u,
      v,
      w,
      nextU: a,
      nextV: b,
      nextW: c,
      open,
      divergence,
      pressure: p,
      inverse,
      radius,
    } = this
    let count = 0
    for (let x = 0; x < W; x++) {
      radius[x] = (90 - (90 - gap) * profile[x]) / cell
      this.spin[x] = dt * (0.45 + pressure * 2) * Math.sin(this.time * 1.3 + x * 0.09)
    }
    for (let z = 1; z <= Z; z++)
      for (let y = 1; y <= Y; y++)
        for (let x = 1; x <= X; x++) {
          const i = index(x, y, z)
          // Leave one central voxel pair for subgrid apertures, then apply
          // the exact radial boundary to tracers below.
          const r = gap > 0 ? Math.max(0.72, radius[x]) : radius[x]
          const inside = Number((y - axis) ** 2 + (z - axis) ** 2 <= r * r)
          open[i] = inside
          if (!inside) p[i] = 0
          else this.cells[count++] = i
        }
    // Semi-Lagrangian backtrace. Maintain the inlet and vent the last column.
    const speed = gap > 0 ? drive : 0
    // Continuity sets a throat velocity target. Bound sub-grid jets so
    // advection stays within a few cells per step even as the seat pinches.
    const jet = Math.min(145, speed * (90 / Math.max(12, gap)) ** 2)
    const response = 1 - Math.exp(-dt * 60)
    const drag = Math.exp(-dt * (0.24 + viscosity * 1.6))
    for (let z = 1; z <= Z; z++)
      for (let y = 1; y <= Y; y++)
        for (let x = 1; x <= X; x++) {
          const i = index(x, y, z)
          if (!open[i]) {
            a[i] = b[i] = c[i] = 0
            continue
          }
          const tx = x - dt * (u[i] + u[i - 1]) * 0.5,
            ty = y - dt * (v[i] + v[i - W]) * 0.5,
            tz = z - dt * (w[i] + w[i - D]) * 0.5
          const inlet = speed * (1 - (0.72 * ((y - axis) ** 2 + (z - axis) ** 2)) / 36)
          const advected = sample(u, tx, ty, tz)
          if (x === 1) a[i - 1] = inlet
          a[i] = x === X ? Math.max(advected, 0) : open[i + 1] * advected * drag
          b[i] = open[i + W] * sample(v, tx, ty, tz) * drag
          c[i] = open[i + D] * sample(w, tx, ty, tz) * drag
          // Short accelerating jet. Its shear layer rolls up in the expansion.
          // The static upstream reservoir has no inlet or through-flow.
          if (x < seat) {
            const spin = this.spin[x]
            b[i] -= open[i + W] * spin * (z - axis)
            c[i] += open[i + D] * spin * (y - axis)
          }
          if (speed > 0 && x >= seat - 4 && x <= seat + 5) {
            const shear = Math.exp(
              -((y - axis) ** 2 + (z - axis) ** 2) / (1 + radius[x] ** 2 * 0.52),
            )
            a[i] += open[i + 1] * response * shear * (jet - a[i])
            c[i] += open[i + D] * dt * speed * 0.3 * Math.sin(this.time * 15 + x) * shear
          }
        }
    // Pressure projection, solid walls have zero normal velocity. An open
    // downstream boundary fixes the pressure reference. Warm-start each solve.
    for (let z = 1; z <= Z; z++)
      for (let y = 1; y <= Y; y++)
        for (let x = 1; x <= X; x++) {
          const i = index(x, y, z)
          if (!open[i]) continue
          divergence[i] = a[i] - a[i - 1] + b[i] - b[i - W] + c[i] - c[i - D]
          inverse[i] =
            1 /
            (open[i - 1] +
              open[i + 1] +
              open[i - W] +
              open[i + W] +
              open[i - D] +
              open[i + D] +
              Number(x === X))
          p[i] *= 0.92
        }
    for (let k = 0; k < 8; k++) {
      for (let j = 0; j < count; j++) {
        const i = this.cells[j]
        const target =
          (p[i - 1] + p[i + 1] + p[i - W] + p[i + W] + p[i - D] + p[i + D] - divergence[i]) *
          inverse[i]
        p[i] += 1.45 * (target - p[i])
      }
    }
    for (let z = 1; z <= Z; z++)
      for (let y = 1; y <= Y; y++)
        for (let x = 1; x <= X; x++) {
          const i = index(x, y, z)
          if (!open[i]) continue
          if (open[i + 1] || x === X) a[i] = limit(a[i] + p[i] - p[i + 1], -160, 160)
          if (open[i + W]) b[i] = limit(b[i] + p[i] - p[i + W], -80, 80)
          if (open[i + D]) c[i] = limit(c[i] + p[i] - p[i + D], -60, 60)
        }
    this.u = a
    this.v = b
    this.w = c
    this.nextU = u
    this.nextV = v
    this.nextW = w
    this.advect(this.particles, X / 2, dt, gap)
    if (this.detail) {
      this.advect(this.detail, reach, dt, gap)
      // Fast jets empty the sampled volume much faster than the upstream
      // reservoir can refill it. Refresh a subset as tracer dye just inside
      // the inlet, proportional to swept distance. Never seed across the seal.
      if (speed > 0) {
        const added = Math.min(1800, Math.floor(dt * jet * 800))
        const pool = detailCount / 2
        for (let j = 0; j < added; j++) {
          const k = this.injection++
          const t = this.detail[k % pool]
          const angle = k * 2.399963
          t.x = seat - 0.2 - 3.65 * ((k * 0.75487766) % 1)
          const r = (Math.sqrt((k * 0.56984) % 1) * 0.94 * wall((t.x - 0.5) * cell, gap)) / cell
          t.y = axis + r * Math.cos(angle)
          t.z = axis + r * Math.sin(angle)
          t.dx = t.dy = t.dz = t.curl = 0
        }
      }
    }
  }

  private advect(points: typeof this.particles, length: number, dt: number, gap: number) {
    const { u: a, v: b, w: c } = this
    for (const t of points) {
      const dx = dt * sample(a, t.x - 0.5, t.y, t.z)
      const dy = dt * sample(b, t.x, t.y - 0.5, t.z)
      const dz = dt * sample(c, t.x, t.y, t.z - 0.5)
      // A sealed seat is a hard topological boundary even if a single
      // integration step would cross several cells. Never respawn on closure.
      let x = limit(t.x + dx, seat - length, seat + length)
      if (gap === 0) x = t.x < seat ? Math.min(x, seat - 0.01) : Math.max(x, seat + 0.01)
      let y = t.y + dy - axis,
        z = t.z + dz - axis
      const r = wall((x - 0.5) * cell, gap) / cell
      const scale = Math.min(1, (0.975 * r) / Math.max(1e-6, Math.sqrt(y * y + z * z)))
      y = axis + y * scale
      z = axis + z * scale
      const i = index(Math.round(x), Math.round(y), Math.round(z))
      const cx = c[i + W] - c[i - W] - b[i + D] + b[i - D]
      const cy = a[i + D] - a[i - D] - c[i + 1] + c[i - 1]
      const cz = b[i + 1] - b[i - 1] - a[i + W] + a[i - W]
      t.curl = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz)
      if (x >= seat + length && gap > 0) {
        t.x = seat - length + 0.05
        t.y = axis + 3.6 * Math.sin(this.time * 9 + t.z * 11)
        t.z = axis + 3.6 * Math.cos(this.time * 3 + t.y)
        t.dx = t.dy = t.dz = 0
      } else {
        t.dx = x - t.x
        t.dy = y - t.y
        t.dz = z - t.z
        t.x = x
        t.y = y
        t.z = z
      }
    }
  }
}
