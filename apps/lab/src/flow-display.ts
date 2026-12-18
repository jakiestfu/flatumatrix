import type { Frame } from './Membrane'
import { glint, impact, inkPlate } from './cel'
import { iris } from './iris'
import { ParticleLight } from './particle-light'
import { Flow, cell, axis, seat, wall, boundary } from './flow'

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const tau = Math.PI * 2
const N = 32
const cos = Array.from({ length: N + 1 }, (_, i) => Math.cos((tau * i) / N))
const sin = Array.from({ length: N + 1 }, (_, i) => Math.sin((tau * i) / N))
type Point = { x: number; y: number; z: number }
type Ring = Point[]

// Perspective camera looking at a lathed assembly. Section mode aligns the
// optical axis normal to the bore. All parts and tracers share world space.
function draw(
  ctx: Context,
  view: View,
  gas: Flow,
  light: ParticleLight,
  angle: number,
  pitch: number,
  gap: number,
  travel: number,
  zoom: number,
) {
  const f = view.f
  const cw = ctx.canvas.width,
    ch = ctx.canvas.height
  ctx.resetTransform()
  ctx.clearRect(0, 0, cw, ch)
  if (view.playing && !view.still) impact(ctx, f.time, f.pressure)
  const detailScale = Math.min(cw / 262, ch / 151)
  const ca = Math.cos(angle),
    sa = Math.sin(angle),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch)
  function project(x: number, y: number, z: number): Point {
    const u = ca * x - sa * z,
      depth = sa * x + ca * z
    const d = cp * depth + sp * y,
      k = 1450 / (1450 - d)
    return { x: u * k, y: (cp * y - sp * depth) * k, z: d }
  }
  function ring(x: number, r: number): Ring {
    return cos.map((c, i) => project(x, c * r, sin[i] * r))
  }
  // Fit the projected end rings and both moving flanges, even when orbiting
  // almost end-on in a shallow viewport. Keep labels in screen coordinates.
  let halfWidth = 517,
    halfHeight = 196
  for (const side of [-1, 1]) {
    for (const p of [...ring(500 * side, 94), ...ring(340 * side, 126)]) {
      halfWidth = Math.max(halfWidth, Math.abs(p.x) + 10)
      halfHeight = Math.max(halfHeight, Math.abs(p.y) + 18)
    }
  }
  const scale =
    Math.min(cw / (2 * halfWidth), ch / (2 * halfHeight)) * (1 - zoom) + detailScale * zoom
  ctx.setTransform(scale, 0, 0, scale, cw * 0.5, ch * 0.5)
  function stroke(color: string, width = 1) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  function line(points: Point[], color: string, width = 1) {
    ctx.beginPath()
    for (const p of points) ctx.lineTo(p.x, p.y)
    stroke(color, width)
  }
  if (view.perspective) {
    // World-space datum planes and guides. Batch the fine lines into paths
    // behind the cutaway so the metal naturally obscures the construction.
    function segment(a: Point, b: Point) {
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
    }
    const compact = cw < 660 || ch < 290
    ctx.save()
    ctx.globalAlpha = (compact ? 0.56 : 1) * (1 - 0.62 * zoom)
    ctx.beginPath()
    const spacing = compact ? 100 : 50
    for (let x = -700; x <= 700; x += spacing) {
      segment(project(x, 160, -350), project(x, 160, 350))
      segment(project(x, -160, -200), project(x, -160, 200))
    }
    for (let z = -350; z <= 350; z += spacing) {
      segment(project(-700, 160, z), project(700, 160, z))
      if (Math.abs(z) <= 200) segment(project(-700, -160, z), project(700, -160, z))
    }
    stroke('#6cccd531', 0.85)
    ctx.beginPath()
    for (const y of [-160, 160]) {
      for (const z of [-100, 100]) {
        segment(project(-600, y, z), project(600, y, z))
        for (let x = -500; x <= 500; x += 200) {
          segment(project(x, y, z - 7), project(x, y, z + 7))
          segment(project(x, y - 5, z), project(x, y + 5, z))
        }
      }
    }
    stroke('#88d8ed73', 1.1)
    ctx.setLineDash([11, 6, 2, 6])
    for (const x of [-500, 0, 500]) {
      line([project(x, -205, 0), project(x, 205, 0)], '#73c8c47a')
      line([project(x, 0, -220), project(x, 0, 220)], '#73c8c47a')
    }
    ctx.setLineDash([])
    // Graduated collars at the two sensor stations. Their apparent ellipticity
    // and tick spacing follow the orbit, unlike the screen-space reticle.
    for (const side of [-1, 1]) {
      const x = side * 188
      const station = ring(x, 127)
      const ticks = ring(x, 133)
      const major = ring(x, 140)
      line(station, '#69ebcc68', 1.2)
      ctx.beginPath()
      for (let i = 0; i < N; i++) segment(station[i], i % 4 ? ticks[i] : major[i])
      stroke('#96ffda9c', 1.4)
    }
    // Both rails are in the same depth plane. Integrating speed keeps the
    // highlights continuous across changes in pressure and camera position.
    for (const y of [-142, 142]) {
      ctx.beginPath()
      segment(project(-500, y, 0), project(500, y, 0))
      for (let i = -40; i <= 40; i++) {
        const at = i * 12.5
        segment(project(at, y, 0), project(at, y + Math.sign(y) * (i % 4 ? 3 : 7), 0))
      }
      stroke('#8cecd28c', 1)
      ctx.beginPath()
      for (let i = -4; i < 4; i++) {
        const at = i * 125 + travel
        segment(project(at, y, 0), project(Math.min(500, at + 12), y, 0))
      }
      stroke(gap ? '#ffd27b' : '#9fcbeaac', 2.4)
    }
    ctx.restore()
  }
  function facet(a: Point, b: Point, c: Point, d: Point, fill: string) {
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.lineTo(c.x, c.y)
    ctx.lineTo(d.x, d.y)
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
    stroke(fill, 0.55)
  }
  // Hard bands of light pick out the bevels on the clamp and flange.
  const alloy = ['#191631', '#38365f', '#64719e', '#9dbbd5', '#fff0ca']
  const oxide = ['#57152a', '#ae1a29', '#fc4129', '#ff7840', '#ffe08d']
  const rubber = ['#090b19', '#101526', '#161c37', '#313755', '#575e78']
  const faces: {
    a: Point
    b: Point
    c: Point
    d: Point
    fill: string
    sector: number
    tone: number
    plate: boolean
    inner: boolean
    distance: number
    front: boolean
  }[] = []
  function casing(x: number, r: number, x2: number, r2: number, palette: string[], ribs = false) {
    const a = ring(x, r),
      b = ring(x2, r2)
    // Wider facets on plain metal. Retain the fine ridges on the heat sink.
    const stride = ribs ? 1 : 2
    for (let i = 0; i < N; i += stride) {
      // Expose a longitudinal slot on the front of each sleeve, so that
      // the stream remains visible at any camera distance.
      if (i >= 6 && i < 10) continue
      // Rotate the facet normal into camera space before quantizing the light.
      const mid = i + (ribs ? 0 : 1)
      const ny = cp * cos[mid] - sp * ca * sin[mid]
      const nz = sp * cos[mid] + cp * ca * sin[mid]
      const light = -0.72 * ny + 0.54 * nz + 0.2 * Math.sign((r - r2) * (x2 - x)) * sa
      const tone = light < -0.36 ? 0 : light < 0.18 ? 1 : light < 0.65 ? 2 : light < 0.87 ? 3 : 4
      const fill = palette[ribs && i % 2 ? 0 : tone]
      faces.push({
        a: a[i],
        b: b[i],
        c: b[i + stride],
        d: a[i + stride],
        fill,
        sector: i,
        tone,
        plate: palette === alloy && r === r2,
        inner: r === 124,
        front: i < N / 2,
        distance: a[i].z + b[i + stride].z,
      })
    }
  }
  if (zoom < 1)
    for (const side of [-1, 1]) {
      const dx = side * (234 + gap * 0.22 + f.recoil * 5)
      const profiles = [
        [0, 90, 6, 112, alloy],
        [6, 112, 20, 112, rubber],
        [20, 112, 27, 124, alloy],
        [27, 124, 47, 124, alloy],
        [47, 124, 53, 124, oxide],
        [53, 124, 60, 120, rubber],
        [60, 120, 64, 111, alloy],
        [64, 111, 94, 104, alloy, true],
        [94, 104, 104, 101, rubber],
        [104, 101, 110, 108, oxide],
        [110, 108, 128, 108, alloy],
        [128, 108, 139, 92, rubber],
      ] as const
      for (const [start, r, end, r2, palette, ribs] of profiles)
        casing(dx + side * start, r, dx + side * end, r2, palette, ribs)
    }
  faces.sort((a, b) => a.distance - b.distance)
  const paint = (near: boolean) => {
    ctx.globalAlpha = 1 - zoom
    for (const face of faces) {
      if (face.front !== near) continue
      const { a, b, c, d, fill } = face
      facet(a, b, c, d, fill)
      if (near && face.plate) inkPlate(ctx, face, face.inner)
    }
    ctx.globalAlpha = 1
  }
  paint(false)
  // Finite-volume boundary, plus a pair of transparent sight tubes.
  const rings: Ring[] = []
  for (let x = -500; x <= 500; x += 12.5) rings.push(ring(x, wall(x + 500, gap)))
  ctx.globalAlpha = 1 - zoom * 0.55
  for (let i = 0; i < rings.length; i += 4) line(rings[i], '#64bfa94d', 0.8)
  for (let i = 0; i < N; i += 2)
    line(
      rings.map((row) => row[i]),
      '#4bcda562',
      0.8,
    )
  for (const side of [-1, 1]) {
    const end = ring(side * 464, 92)
    line(end, '#a6e7c9ae', 1.3)
    line(ring(side * 459, 93), '#a6e7c969')
    const tips = ring(side * 475, 92)
    for (let i = 0; i < N; i += 2) line([end[i], tips[i]], '#88b2a5')
  }
  ctx.globalAlpha = 1
  if (zoom) iris(ctx, ring, gap, f.film, zoom, false)
  if (gas.detail && zoom > 0)
    light.draw(ctx, gas.detail, project, scale, clamp(f.film + f.vent), zoom)
  ctx.globalAlpha = 1 - zoom * 0.55
  // Vorticity, depth and speed modulate the tracer palette. Pixel heads and
  // short fading tails keep the local direction of advection legible.
  for (let layer = 0; layer < 5; layer++) {
    ctx.beginPath()
    for (let i = 0; i < gas.particles.length; i++) {
      const t = gas.particles[i]
      const wet = f.film + f.vent > 0.04 && i % 10 === 0 && t.x > seat - 4
      const band = wet ? 4 : t.curl > 10 ? 3 : t.z < axis - 1 ? 0 : t.z < axis + 2 ? 1 : 2
      if (band !== layer) continue
      const x = (t.x - seat) * cell,
        y = (t.y - axis) * cell,
        z = (t.z - axis) * cell
      const a = project(x, y, z)
      if (wet) {
        const r = (1.6 + 3 * f.film + f.vent * 3) * (1 - 0.35 * zoom)
        ctx.moveTo(a.x + r, a.y)
        ctx.arc(a.x, a.y, r, 0, tau)
      } else {
        const tail = 18 - zoom * 10
        const b = project(x - tail * t.dx, y - tail * t.dy, z - tail * t.dz)
        ctx.moveTo(b.x - 1.9, b.y)
        ctx.lineTo(a.x + 1, a.y)
      }
    }
    if (layer >= 2) stroke(['', '#f3841516', '#ffba3f1c', '#ff4c262b', '#2aafff38'][layer], 7)
    stroke(
      ['#d4875a91', '#ffb442', '#fff4b0', '#fa776b', '#7ad6ff'][layer],
      [1.5, 2, 2.25, 2.4, 1.4][layer] * (1 - zoom * 0.62),
    )
  }
  ctx.globalAlpha = 1 - zoom * 0.37
  // Transparent cutaway of the convergent and divergent sections.
  // One strip per band rather than a separate draw per transparent quad.
  for (let i = 0; i < N / 2; i++) {
    if (i > 4 && i < 12) continue
    ctx.beginPath()
    for (let j = 20; j <= 60; j++) ctx.lineTo(rings[j][i].x, rings[j][i].y)
    for (let j = 60; j >= 20; j--) ctx.lineTo(rings[j][i + 1].x, rings[j][i + 1].y)
    // Hard reflected bands curve with the membrane as its aperture opens.
    ctx.fillStyle =
      i === 13 ? '#99ffea85' : i === 2 ? '#49efdf55' : i < 5 ? '#1986ae30' : '#31e5bf44'
    ctx.fill()
  }
  for (let j = 20; j <= 60; j += 2) line(rings[j].slice(0, 17), '#80ebc6aa', 1 - zoom * 0.6)
  for (let i = 0; i <= 16; i += 2)
    line(
      rings.slice(20, 61).map((row) => row[i]),
      i % 16 ? '#87f8d192' : '#b2ffda',
      (i % 16 ? 1 : 2) * (1 - zoom * 0.52),
    )
  ctx.globalAlpha = 1
  // The seat is a closed disk until a positive aperture is reported.
  const rim = ring(0, Math.max(4, gap + 4))
  if (gap && view.active) {
    const energy = clamp(f.flow * 1.5)
    ctx.globalAlpha = energy
    line(rim, '#ffa33229', 18)
    stroke('#ffb02759', 7)
    ctx.globalAlpha = 1
  }
  ctx.globalAlpha = 1 - zoom
  line(rim, gap ? '#ffe595' : '#ff765b', 2.6 + 2 * clamp(f.contact))
  if (f.film) line(ring(0, gap + 8), '#6aa8ff', 2 + 4 * f.film)
  ctx.globalAlpha = 1
  if (zoom) iris(ctx, ring, gap, f.film, zoom, true)
  if (gap && view.playing && !view.still) glint(ctx, rim[10], 36 * clamp(f.flow), true)
  paint(true)
  ctx.globalAlpha = 1 - zoom
  if (zoom < 1)
    for (const side of [-1, 1]) {
      const x = side * (234 + gap * 0.22 + f.recoil * 5)
      const flange = ring(x + side * 27, 124).slice(0, 17)
      line(ring(x + side * 6, 112).slice(0, 17), '#090920', 4)
      stroke('#b1ceee', 1.35)
      line(flange, '#090920', 3)
      stroke('#deefff', 1)
      line(ring(x + side * 47, 124).slice(0, 17), '#ff9961', 1.6)
      // Cut edges of the inspection windows.
      for (const i of [6, 10]) {
        const edge = [
          [0, 90],
          [6, 112],
          [20, 112],
          [27, 124],
          [53, 124],
          [64, 111],
          [104, 101],
          [110, 108],
          [128, 108],
          [139, 92],
        ].map(([d, r]) => project(x + side * d, r * cos[i], r * sin[i]))
        line(edge, '#080820', 5)
        stroke(i === 10 ? '#fff1ba' : '#9aafcf', 1.5)
      }
      if (view.perspective) {
        const reflection = clamp(1 - Math.abs(angle - side * 0.4) / 0.2)
        glint(ctx, flange[13], 30 * reflection ** 2)
      }
    }
  ctx.globalAlpha = 1
  for (const side of [-1, 1]) {
    const a = project(0, side * gap, 0)
    const y = (side * ch * 0.26) / scale
    line(
      [
        a,
        { x: side * Math.min(48, (cw * 0.07) / scale), y, z: 0 },
        { x: (side * cw * 0.12) / scale, y, z: 0 },
      ],
      '#fff0c3',
      1.4 - 0.72 * zoom,
    )
    ctx.beginPath()
    ctx.arc(a.x, a.y, 3 - zoom * 1.4, 0, tau)
    ctx.fillStyle = '#080913'
    ctx.fill()
    stroke('#fff3c6', 1.4 - 0.72 * zoom)
  }
}
export interface View {
  f: Frame
  rate: 0.5 | 1
  macro: boolean
  playing: boolean
  active: boolean
  paused: boolean
  viscosity: number
  charge: number
  yaw: number
  pitch: number
  perspective: boolean
  still: boolean
}
export type Update = View | { width: number; height: number } | { visible: boolean }
export function startDisplay(canvas: HTMLCanvasElement | OffscreenCanvas) {
  const gas = new Flow()
  const light = new ParticleLight()
  const ctx = canvas.getContext('2d') as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
  let view: View | undefined,
    id = 0,
    last = 0,
    elapsed = 0,
    focus = 0,
    travel = 0,
    angle = 0.44,
    pitch = 0.23,
    visible = true,
    dirty = true
  const dt = 1 / 60
  function tick(now: number) {
    id = 0
    if (!view || !visible || !canvas.width || !canvas.height) return
    const { f, active, perspective, still } = view
    if (!still) id = requestAnimationFrame(tick)
    const delta = Math.min(0.05, (now - last) / 1000)
    elapsed += delta
    focus = still ? Number(view.macro) : clamp(focus + ((view.macro ? 1 : -1) * delta) / 0.32)
    last = now
    if (!dirty && !still && elapsed < dt - 0.0005) return
    const blend = still ? 1 : 0.34
    angle += ((perspective ? view.yaw : 0) - angle) * blend
    pitch += ((perspective ? view.pitch : 0) - pitch) * blend
    const { gap, speed } = boundary(f, active)
    gas.setDetail(focus > 0, gap)
    for (let i = 0; i < 3 && elapsed >= dt - 0.0005; i++) {
      if (!view.paused) {
        // Keep drawing at full cadence while the jet advances on the audio clock.
        const modelStep = dt * view.rate
        gas.step(modelStep, gap, speed, view.viscosity, active ? f.pressure : view.charge)
        if (!still) travel = (travel + speed * cell * modelStep * 0.36) % 125
      }
      elapsed -= dt
    }
    const zoom = focus * focus * (3 - 2 * focus)
    draw(ctx, view, gas, light, angle, pitch, gap, travel, zoom)
    dirty = false
  }
  function update(message: Update) {
    if ('width' in message) {
      canvas.width = message.width
      canvas.height = message.height
      ctx.setTransform(canvas.width / 1000, 0, 0, canvas.height / 500, 0, 0)
      dirty = true
    } else if ('visible' in message) visible = message.visible
    else view = message
    if (!id) id = requestAnimationFrame(tick)
  }
  return { update, dispose: () => cancelAnimationFrame(id) }
}
