// Hand-inked details use the corners of the actual projected facets. The
// shadows and stripes stay on the metal when the camera swings around it.
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
type Point = { x: number; y: number }
type Plate = { a: Point; b: Point; c: Point; d: Point; sector: number; tone: number }

export function inkPlate(ctx: Context, { a, b, c, d, sector, tone }: Plate, inner: boolean) {
  // Skip edge-on slivers.
  const area = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x)
  if (Math.abs(area) < 48) return
  function mark(u: number, v: number) {
    const x = a.x + (b.x - a.x) * u,
      y = a.y + (b.y - a.y) * u
    ctx.lineTo(x + (d.x + (c.x - d.x) * u - x) * v, y + (d.y + (c.y - d.y) * u - y) * v)
  }
  function stripe(
    left: number,
    right: number,
    top: number,
    bottom: number,
    skew: number,
    color: string,
  ) {
    ctx.beginPath()
    mark(left, top)
    mark(right, top + skew)
    mark(right, bottom + skew)
    mark(left, bottom)
    ctx.fillStyle = color
    ctx.fill()
  }
  const lit = tone > 2
  stripe(0, 1, 0, 0.035, 0, '#090c23')
  stripe(0, 0.105, 0, 1, 0, lit ? '#fff9da' : '#a1c7ff91')
  stripe(0.84, 1, 0, 1, 0, '#070a237d')
  if (inner && (sector === 4 || sector === 10)) {
    // Painted hazard stripe beside the inspection slot.
    stripe(0.15, 0.85, 0.08, 0.95, 0, '#13102b')
    for (let i = 0; i < 4; i++) stripe(0.15, 0.85, 0.09 + i * 0.2, 0.19 + i * 0.2, 0.11, '#ffad45')
  } else {
    // Recessed fasteners with a thin reflected lip.
    for (const v of [0.14, 0.82]) {
      stripe(0.32, 0.64, v, v + 0.085, 0, '#a8ceff')
      stripe(0.29, 0.63, v, v + 0.06, 0, '#0b0c25')
    }
    if (lit) {
      stripe(0.11, 0.84, 0.31, 0.51, 0.14, '#fffbe698')
      stripe(0.11, 0.84, 0.55, 0.58, 0.14, '#fffbe6')
    } else if (sector % 4 === 0) {
      for (let i = 0; i < 3; i++)
        stripe(0.26, 0.71, 0.32 + i * 0.11, 0.37 + i * 0.11, 0.04, '#050723b0')
    }
  }
}

// A few drawings on twos (12 fps) at the onset. Keep the middle clear of
// speed lines and never flash the whole panel.
export function impact(ctx: Context, time: number, pressure: number) {
  if (time <= 0 || time >= 0.42 || pressure <= 0) return
  const frame = Math.floor(time * 12)
  const strength = Math.min(1, pressure * 1.8) * (1 - frame / 5)
  const w = ctx.canvas.width / 2,
    h = ctx.canvas.height / 2
  ctx.save()
  ctx.resetTransform()
  ctx.translate(w, h)
  ctx.scale(w, h)
  ctx.globalAlpha = strength
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath()
    for (let i = pass; i < 88; i += 2) {
      const t = i * 2.39996 + 0.027 * frame
      const x = Math.cos(t),
        y = Math.sin(t)
      const outer = 1.04 / Math.max(Math.abs(x), Math.abs(y))
      const inner = outer * (0.66 + 0.24 * Math.sin(47 * i + frame * 4) + frame * 0.05)
      const width = pass ? 0.004 : 0.012
      ctx.moveTo(x * inner, y * inner)
      ctx.lineTo(x * outer - y * width, y * outer + x * width)
      ctx.lineTo(x * outer + y * width, y * outer - x * width)
      ctx.closePath()
    }
    ctx.fillStyle = pass ? '#fff0b4b3' : '#67d9ff54'
    ctx.fill()
  }
  ctx.restore()
}

// Optical star with a hard white core and a softer anamorphic streak.
export function glint(ctx: Context, p: Point, span: number, warm = false) {
  if (span < 2) return
  ctx.save()
  ctx.translate(p.x, p.y)
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, span)
  glow.addColorStop(0, warm ? '#ffbe55d9' : '#a1fcffba')
  glow.addColorStop(1, warm ? '#ff4c1800' : '#3199ff00')
  ctx.scale(1, 0.36)
  ctx.fillStyle = glow
  ctx.fillRect(-span, -span, 2 * span, 2 * span)
  ctx.scale(1, 1 / 0.36)
  ctx.beginPath()
  ctx.moveTo(-span, 0)
  ctx.lineTo(-1.3, -1)
  ctx.lineTo(span * 0.11, -span * 0.48)
  ctx.lineTo(1.6, -1)
  ctx.lineTo(span, 0)
  ctx.lineTo(1.3, 1)
  ctx.lineTo(-span * 0.11, span * 0.48)
  ctx.lineTo(-1.6, 1)
  ctx.fillStyle = warm ? '#fff9bd' : '#edffff'
  ctx.fill()
  ctx.restore()
}
