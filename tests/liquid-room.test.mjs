import test from 'node:test'
import assert from 'node:assert/strict'
import {
  presets,
  render,
  Voice,
  settings,
  spaces,
  decaySeconds,
  tailSeconds,
  encodeWav,
} from '@flatumatrix/core'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const energy = (xs) => xs.reduce((s, x) => s + x * x, 0)

test('a liquid bridge persists into separation, obstructs flow, then vents', () => {
  for (const rate of [22050, 48000, 96000]) {
    const v = new Voice(presets.ripple, rate)
    const block = new Float32Array(8)
    let opened = false,
      blocked = false,
      vented = false,
      filled = false
    while (!v.done) {
      v.process(block)
      const x = v.inspect()
      for (const key of ['film', 'pocket', 'vent', 'obstruction', 'adhesion'])
        assert(x[key] >= 0 && x[key] <= 1)
      if (x.opening > 0.02 && x.adhesion > 0.04) opened = true
      if (x.obstruction > 0.07) blocked = true
      if (x.pocket > 0.1) filled = true
      if (filled && x.vent > 0.6) vented = true
    }
    assert(opened && blocked && vented)
  }
})
test('viscosity changes wet flow only and transitions clear the fluid state', () => {
  const p = presets.wet
  assert.notDeepEqual(render({ ...p, viscosity: 1 }), render({ ...p, viscosity: 0 }))
  assert.deepEqual(
    render({ ...p, wetness: 0, viscosity: 1 }),
    render({ ...p, wetness: 0, viscosity: 0 }),
  )
  const v = new Voice(p)
  v.hold()
  v.process(new Float32Array(9600))
  v.set({ wetness: 0 })
  v.process(new Float32Array(5000))
  for (const key of ['film', 'pocket', 'vent', 'obstruction', 'liquid', 'adhesion'])
    assert.equal(v.inspect()[key], 0)
})
test('spaces have distinct returns and predictable tails at multiple rates', () => {
  for (const rate of [22050, 48000, 96000]) {
    const input = { ...presets.splat, duration: 0.22 }
    const dry = render(input, rate)
    let prev = 0
    for (const space of Object.keys(spaces)) {
      assert.deepEqual(render({ ...input, space, reverbDecay: 1 }, rate), dry)
      const fx = { ...input, space, reverb: 0.8 }
      const signal = render(fx, rate)
      assert.equal(signal.length - dry.length, Math.round(rate * tailSeconds(space, 0.5)))
      assert(signal.length > prev)
      assert(energy(signal.slice(dry.length, dry.length + rate * 0.14)) > 1e-4)
      assert(energy(signal.slice(-Math.round(rate * 0.025))) < 1e-5)
      assert.equal(Math.abs(signal.at(-1)), 0)
      assert(signal.every((x) => Number.isFinite(x) && Math.abs(x) < 1))
      if (space === 'longHall') assert(energy(signal.slice(dry.length + 2 * rate)) > 0.00001)
      prev = signal.length
    }
  }
  assert.equal(decaySeconds('longHall', 0.5), 4.5)
  assert.throws(() => settings({ space: 'basement' }), RangeError)
  for (const key of ['reverbDecay', 'viscosity', 'reverbTone'])
    assert.throws(() => settings({ [key]: 1.1 }), RangeError)
})
test('live decay updates during the tail cannot rewind the playhead', () => {
  const v = new Voice({ ...presets.wet, reverb: 0.6, space: 'longHall', reverbDecay: 1 })
  v.process(new Float32Array(220000))
  v.set({ reverbDecay: 0, reverbTone: 0.2 })
  assert(v.length > v.position)
  const rest = new Float32Array(v.length - v.position)
  assert.equal(v.process(rest), rest.length)
  assert(v.done)
})
test('CLI hall export matches PCM from the settings including the full tail', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'flatumatrix-hall-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'hall.wav')
  execFileSync(process.execPath, [
    'packages/cli/flatumatrix.mjs',
    'ripple',
    '--space',
    'longHall',
    '--reverb',
    '.58',
    '--reverbDecay',
    '.72',
    '--reverbTone',
    '.43',
    '--out',
    file,
  ])
  const p = {
    ...presets.ripple,
    space: 'longHall',
    reverb: 0.58,
    reverbDecay: 0.72,
    reverbTone: 0.43,
  }
  assert.deepEqual(readFileSync(file), Buffer.from(encodeWav(render(p))))
})
