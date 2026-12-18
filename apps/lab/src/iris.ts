// Two depth passes put the jet between the far and near lips of the iris.
// Every mark is attached to the moving geometry, including the index ticks.
type Point = { x: number; y: number; z: number }
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
type Ring = (x: number, r: number) => Point[]

export function iris(
  ctx: Context,
  ring: Ring,
  gap: number,
  film: number,
  zoom: number,
  near: boolean,
) {
  ctx.save()
  ctx.globalAlpha = zoom
  const r = gap + 1.2
  const outer = r + 13
  const front = ring(4, outer),
    back = ring(-4, outer)
  const right = front[0].z >= back[0].z
  const side = right ? 1 : -1
  const edge = right ? front : back,
    rear = right ? back : front
  const bore = ring(0, r),
    seal = ring(0, r + 2.1)
  const lip = ring(4 * side, r + 4.5),
    rail = ring(4 * side, outer - 2)
  const ticks = ring(0, outer + 5),
    tips = ring(0, outer + 7),
    major = ring(0, outer + 10)
  const liquid = ring(0, Math.max(0.35, r - 1.5 * film))
  function strip(a: Point[], b: Point[], i: number, color: string) {
    ctx.beginPath()
    ctx.moveTo(a[i].x, a[i].y)
    ctx.lineTo(a[i + 1].x, a[i + 1].y)
    ctx.lineTo(b[i + 1].x, b[i + 1].y)
    ctx.lineTo(b[i].x, b[i].y)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = '#060718'
    ctx.lineWidth = 0.34
    ctx.stroke()
  }
  for (let i = 0; i < edge.length - 1; i++) {
    if (ticks[i].z + ticks[i + 1].z >= 0 !== near) continue
    const top = edge[i].y < 0
    strip(rear, edge, i, i % 4 === 0 ? '#de472e' : top ? '#616897' : '#26284b')
    strip(rail, edge, i, i % 4 === 0 ? '#ffaf50' : top ? '#dbecff' : '#6785af')
    strip(lip, rail, i, top ? '#444975' : '#24203b')
    strip(seal, lip, i, top ? '#96acd2' : '#46597c')
    strip(bore, seal, i, gap ? '#ffc04e' : '#ff5133')
    if (film > 0.02 && gap) strip(liquid, bore, i, '#71dcff')
    const x = (lip[i].x + rail[i + 1].x) * 0.5,
      y = (lip[i].y + rail[i + 1].y) * 0.5
    ctx.fillStyle = i % 4 === 0 ? '#ffc35f' : '#06091a'
    ctx.beginPath()
    ctx.arc(x, y, i % 4 === 0 ? 1 : 0.62, 0, Math.PI * 2)
    ctx.fill()
    const end = i % 4 === 0 ? major : tips
    ctx.beginPath()
    ctx.moveTo(end[i].x, end[i].y)
    ctx.lineTo(ticks[i].x, ticks[i].y)
    ctx.lineTo(ticks[i + 1].x, ticks[i + 1].y)
    ctx.strokeStyle = i % 4 === 0 ? '#ffcf70' : '#7bffeda8'
    ctx.lineWidth = 0.5
    ctx.stroke()
  }
  ctx.restore()
}
