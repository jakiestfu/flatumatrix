import { axis, seat, cell, type Flow } from './flow'

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
type Project = (x: number, y: number, z: number) => { x: number; y: number; z: number }

// Accumulate subpixel points in one additive layer. One upload per frame,
// independent of how many tracers overlap in the constriction.
export class ParticleLight {
  private surface?: OffscreenCanvas | HTMLCanvasElement
  private pen?: Context
  private image?: ImageData

  draw(
    ctx: Context,
    points: Flow['particles'],
    project: Project,
    scale: number,
    wet: number,
    zoom: number,
  ) {
    const { width, height } = ctx.canvas
    const ratio = Math.min(1, 1400 / width, 800 / height)
    const w = Math.ceil(width * ratio),
      h = Math.ceil(height * ratio)
    if (
      !this.surface ||
      !this.pen ||
      !this.image ||
      w !== this.surface.width ||
      h !== this.surface.height
    ) {
      this.surface =
        typeof OffscreenCanvas === 'function'
          ? new OffscreenCanvas(w, h)
          : document.createElement('canvas')
      this.surface.width = w
      this.surface.height = h
      this.pen = this.surface.getContext('2d') as Context
      this.image = this.pen.createImageData(w, h)
    }
    const data = this.image.data
    data.fill(0)
    const s = scale * ratio
    const exposure = Math.min(1, w / 850) * Math.min(1, h / 330)
    function pixel(offset: number, r: number, g: number, b: number, energy: number) {
      data[offset] += energy * r
      data[offset + 1] += energy * g
      data[offset + 2] += energy * b
      data[offset + 3] += energy * 620
    }
    for (let i = 0; i < points.length; i++) {
      const t = points[i]
      const x = (t.x - seat) * cell
      const p = project(x, (t.y - axis) * cell, (t.z - axis) * cell)
      const u = p.x * s + w * 0.5,
        v = p.y * s + h * 0.5
      if (u < 2 || v < 2 || u >= w - 3 || v >= h - 3) continue
      const ix = u | 0,
        iy = v | 0,
        a = u - ix,
        b = v - iy
      const offset = 4 * (ix + iy * w)
      const foreground = Math.min(1, Math.max(0, 0.5 + p.z / 260))
      const hot = Math.min(1, t.curl * 0.038)
      const blue = x > -60 && i % 23 < wet * 7
      const star = i % 53 === 0
      const energy =
        (0.43 + 0.7 * foreground) * (0.3 + exposure * 0.7) * (star ? 2.4 : i % 5 === 0 ? 1.3 : 0.58)
      const red = blue ? 45 : 255,
        green = blue ? 198 : 118 + 80 * foreground - 60 * hot,
        violet = blue ? 255 : 58 + 90 * hot + 45 * foreground
      pixel(offset, red, green, violet, energy * (1 - a) * (1 - b))
      pixel(offset + 4, red, green, violet, energy * a * (1 - b))
      pixel(offset + w * 4, red, green, violet, energy * (1 - a) * b)
      pixel(offset + w * 4 + 4, red, green, violet, energy * a * b)
      if (star) {
        pixel(offset, 200, 210, 255, energy)
        for (const d of [-4, 4, -w * 4, w * 4]) {
          pixel(offset + d, red, green, violet, 0.26 * energy)
          pixel(offset + d * 2, red, green, violet, 0.09 * energy)
        }
      }
    }
    this.pen.putImageData(this.image, 0, 0)
    ctx.save()
    ctx.resetTransform()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = zoom
    ctx.drawImage(this.surface, 0, 0, width, height)
    ctx.restore()
  }
}
