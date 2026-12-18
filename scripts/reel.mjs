// One listening pass in preset order. Keep the original levels and leave a short gap.
import { mkdirSync, writeFileSync } from 'node:fs'
import { encodeWav, presets, render } from '@flatumatrix/core'

const rate = 48000
const gap = Math.round(rate * 0.45)
const takes = Object.entries(presets).map(([name, options]) => [name, render(options, rate)])
const reel = new Float32Array(takes.reduce((n, [, take]) => n + take.length + gap, 0) - gap)
let frame = 0
for (const [name, take] of takes) {
  console.log((frame / rate).toFixed(2) + ' s', name)
  reel.set(take, frame)
  frame += take.length + gap
}
mkdirSync('samples', { recursive: true })
writeFileSync('samples/preset-bank.wav', encodeWav(reel, rate))
