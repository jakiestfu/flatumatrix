// Measure the level between bright transients independently of the attacks.
// The frozen and current banks both use 48 kHz PCM16, with reverb off.
import { readFileSync, writeFileSync } from 'node:fs'
import { readMono } from '../packages/cli/acoustics.mjs'
import { join } from 'node:path'

function filter(xs, hz, high) {
  const w = (2 * Math.PI * hz) / 48000,
    c = Math.cos(w),
    a = Math.sin(w) / Math.SQRT2
  const b = (1 + (high ? c : -c)) / 2
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0
  return xs.map((x) => {
    const y = (b * (x + (high ? -2 : 2) * x1 + x2) + 2 * c * y1 - (1 - a) * y2) / (1 + a)
    x2 = x1
    x1 = x
    y2 = y1
    y1 = y
    return y
  })
}
const percentile = (xs, p) => xs.slice().sort((a, b) => a - b)[Math.floor((xs.length - 1) * p)]
function measure(file) {
  const { samples, rate } = readMono(file)
  if (rate !== 48000) throw Error('Expected 48 kHz')
  let band = samples
  for (let i = 0; i < 2; i++) band = filter(filter(band, 2000, true), 8000, false)
  function power(xs) {
    const out = []
    for (let i = 0; i + 48 <= xs.length; i += 48)
      out.push(xs.subarray(i, i + 48).reduce((s, x) => s + x * x, 0) / 48)
    return out
  }
  const full = power(samples),
    hi = power(band)
  const env = full.map((_, i) => {
    const win = full.slice(Math.max(0, i - 15), i + 15)
    return win.reduce((s, x) => s + x, 0) / win.length
  })
  const gate = percentile(env, 0.95) * 10 ** -2.4
  const active = hi.filter((_, i) => env[i] > gate)
  const ref = full.reduce((s, x, i) => s + (env[i] > gate ? x : 0), 0) / active.length
  const db = (p) => 10 * Math.log10(Math.max(percentile(active, p) / ref, 1e-12))
  return { floor: db(0.2), attack: db(0.95) }
}
const { bank, seeds } = JSON.parse(readFileSync('references/baseline-0.2.json'))
const scan = (dir) =>
  Object.fromEntries(
    bank.map((name) => [name, seeds.map((seed) => measure(join(dir, name + '-' + seed + '.wav')))]),
  )
const baseline = 'references/noise-0.2.json'
if (process.argv[2] === '--capture-v02')
  writeFileSync(baseline, JSON.stringify(scan('samples/v02'), null, 2) + '\n', { flag: 'wx' })
else {
  const old = JSON.parse(readFileSync(baseline)),
    now = scan('samples/comparison')
  const rows = bank.map((name) => {
    const median = (data, key) =>
      +percentile(
        data[name].map((x) => x[key]),
        0.5,
      ).toFixed(1)
    return {
      name,
      floorBefore: median(old, 'floor'),
      floorNow: median(now, 'floor'),
      attackBefore: median(old, 'attack'),
      attackNow: median(now, 'attack'),
    }
  })
  console.table(rows)
  writeFileSync(
    'samples/comparison/noise.json',
    JSON.stringify({ seeds, rows, old, now }, null, 2) + '\n',
  )
}
