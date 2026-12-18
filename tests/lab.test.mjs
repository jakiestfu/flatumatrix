import { test } from 'node:test'
import assert from 'node:assert/strict'
import { presets, Voice, settings } from '@flatumatrix/core'
import { decode, encode, keys, labPreset } from '../apps/lab/src/links.ts'
import { order, topPresets } from '../apps/lab/src/bank.ts'
import { Flow, boundary, axis, seat, cell, wall, detailCount } from '../apps/lab/src/flow.ts'
import { WaveBands } from '../apps/lab/src/wave-bands.ts'
import { AutoTension, Tank, phaseOf, meltdownPatch } from '../apps/lab/src/reservoir.ts'

test('the console opens on the first top pick with Porta Potty at 45% unless overridden', () => {
  const { preset, config } = decode('')
  assert.equal(preset, topPresets[0])
  assert.equal(preset, 'wet')
  assert.equal(config.space, 'studio')
  assert.equal(config.reverb, 0.45)
  assert.equal(encode(preset, config), '?preset=wet')
  assert.equal(decode('?reverb=0').config.reverb, 0)
  const shared = decode('?preset=trumpet&reverb=0.18')
  assert.equal(shared.preset, 'trumpet')
  assert.equal(shared.config.reverb, 0.18)
  assert.equal(encode(shared.preset, shared.config), '?preset=trumpet&reverb=0.18')
})

test('short preset URLs, sparse changes and complete preset-free patches round-trip', () => {
  for (const id of Object.keys(presets)) {
    const p = labPreset(id)
    assert.equal(encode(id, p), '?preset=' + id)
    assert.deepEqual(decode(encode(id, p)).config, p)
  }
  const p = settings({
    ...labPreset('wet'),
    seed: 0,
    pressure: 0.12,
    modulation: { wetness: { shape: 'triangle', depth: -0.72, period: 0.57 } },
  })
  const brief = encode('wet', p)
  assert.equal(new URLSearchParams(brief).size, 4)
  assert.deepEqual(decode(brief).config, p)
  const explicit = encode('wet', p, true)
  assert.equal(new URLSearchParams(explicit).size, keys.length + 1)
  assert(!explicit.includes('preset='))
  assert.deepEqual(decode(explicit).config, p)
  assert(decode(explicit).explicit)
  assert.deepEqual(
    decode('?preset=__proto__&space=nope&pressure=-10&seed=1.5&wetness=.25&m.pressure=sine_0.5_0')
      .config,
    settings({ ...labPreset('wet'), wetness: 0.25 }),
  )
})

test('moisture integrates only wet seconds, critical and full are distinct', () => {
  const tank = new Tank()
  assert.equal(tank.sample(10, 0), 0)
  assert.equal(tank.sample(16, 0.5), 25)
  tank.start()
  assert.equal(tank.sample(6, 1), 75)
  assert.equal(tank.sample(6, 1), 75)
  assert.equal(tank.sample(8.99, 1), 99)
  assert.equal(tank.sample(9, 1), 100)
  assert.deepEqual([0, 25, 75, 99, 100].map(phaseOf), [0, 1, 2, 2, 3])
  tank.drain()
  assert.equal(tank.sample(10, 0), 0)
  assert.equal(tank.sample(22, 1), 100)
})

test('Auto Tension starts after one held second and leaves ordinary taps alone', () => {
  const ramp = new AutoTension()
  const patch = labPreset('trumpet')
  assert.equal(encode('trumpet', patch), '?preset=trumpet')
  assert(decode('?preset=trumpet').autoTension)
  const link = encode('trumpet', patch, false, false)
  assert.equal(link, '?preset=trumpet&autoTension=0')
  assert(!decode(link).autoTension)
  assert.deepEqual(decode(link).config, patch)
  ramp.start(0.1, true)
  ramp.tap()
  assert.equal(ramp.sample(2, 0.1, true), undefined)
  ramp.start(0.1, true)
  assert.equal(ramp.sample(1, 0.1, true), undefined)
  assert.equal(ramp.sample(2.25, 0.1, true), 0.2)
  assert.equal(ramp.sample(14, 0.1, true), 1)
  assert.equal(ramp.end(0.1), 0.1)
  assert.equal(ramp.sample(15, 0.1, true), undefined)
})

test('at the red line, short presses build on the previous hold until drain or disable', () => {
  const ramp = new AutoTension()
  ramp.start(0.1, true)
  ramp.sample(2.25, 0.1, true)
  ramp.critical = true
  assert.equal(ramp.end(0.1), 0.2)
  assert.equal(ramp.start(0.1, false), 0.2)
  assert.equal(ramp.sample(0.25, 0.1, true), 0.22)
  assert.equal(ramp.sample(0.8, 0.1, false), undefined)
  assert.equal(ramp.end(0.1), 0.22)
  ramp.reset(0.1)
  assert.equal(ramp.start(0.1, true), 0.1)
  assert(ramp.sample(0.1, 0.1, true) > 0.1)
  ramp.enabled = false
  assert.equal(ramp.end(0.1), 0.1)
  ramp.start(0.1, true)
  assert.equal(ramp.sample(3, 0.1, true), undefined)
})

test('the last quarter of the tank closes the remaining tension range across releases', () => {
  const source = settings({
    tension: 0.1,
    modulation: {
      tension: { shape: 'fall', period: 1, depth: 0.2 },
      pressure: { shape: 'sine', period: 2, depth: 0.2 },
    },
  })
  const original = structuredClone(source)
  const ramp = new AutoTension()
  ramp.critical = true
  ramp.start(source.tension, true)
  const half = ramp.sample(1, source.tension, true, 87.5)
  assert.equal(half, 0.55)
  const halfway = ramp.controls(source, half)
  assert.equal(halfway.modulation.tension.depth, 0.1)
  assert.deepEqual(halfway.modulation.pressure, source.modulation.pressure)
  assert.equal(ramp.end(source.tension), half)
  assert.equal(ramp.start(source.tension, false), half)
  assert.equal(ramp.sample(0.2, source.tension, true, 93.75), 0.775)
  assert.equal(ramp.sample(0.5, source.tension, true, 100), 1)
  assert.equal(ramp.controls(source, 1).modulation.tension.depth, 0)
  assert.equal(ramp.end(source.tension), 1)
  ramp.enabled = false
  assert.equal(ramp.start(source.tension, true), 0.1)
  assert.equal(ramp.sample(5, source.tension, true, 100), undefined)
  assert.deepEqual(source, original)
})

test('overflow reaches full Flathedral mix, holds, then fades the whole room to silence', () => {
  const source = settings({
    ...presets.wet,
    pulses: 3,
    volume: 0.6,
    space: 'chamber',
    reverb: 0.2,
    modulation: { reverb: { shape: 'sine', period: 0.8, depth: 0.3 } },
  })
  const original = structuredClone(source)
  const patch = meltdownPatch(source, 0.32, 0.87)
  assert.equal(patch.space, 'longHall')
  assert.equal(patch.pulses, 1)
  const voice = new Voice(patch, 24000)
  assert.equal(voice.sourceLength / 24000, 7.5)
  assert.equal(meltdownPatch(source, 1, 1).duration, 3.5)
  assert.equal(voice.inspect().reverbMix, 0.32)
  for (const target of [0.49, 0.66, 0.83, 1, 1]) {
    const audio = new Float32Array(24000)
    voice.process(audio)
    assert(audio.every(Number.isFinite))
    assert(audio.some((sample) => Math.abs(sample) > 0.005))
    assert(Math.abs(voice.inspect().reverbMix - target) < 0.01)
    assert(!voice.done)
  }
  const half = new Float32Array(12000)
  voice.process(half)
  assert.equal(voice.inspect().volume, 0.6)
  for (const gain of [0.506, 0.3, 0.094, 0]) {
    voice.process(half)
    assert(Math.abs(voice.inspect().volume - gain) < 0.01)
    assert(voice.inspect().reverbMix > 0.999)
    assert(half.some((v) => Math.abs(v) > 0.0001))
  }
  voice.process(half)
  assert(half.every((v) => Math.abs(v) < 0.0001))
  assert.deepEqual(source, original)
})

test('short releases move tracers through the throat and closure isolates both sides', () => {
  for (const preset of [presets.trumpet, presets.wet, presets.snap, presets.rockBottom]) {
    const gas = new Flow(),
      voice = new Voice(preset)
    const step = (gap, speed) => {
      gas.step(1 / 60, gap, speed)
      for (const p of gas.particles) {
        assert(Number.isFinite(p.curl))
        assert(Math.hypot(p.y - axis, p.z - axis) <= wall((p.x - 0.5) * cell, gap) / cell + 1e-7)
      }
    }
    for (let i = 0; i < 10; i++) step(0, 62)
    assert(gas.particles.every((t) => t.x < seat))
    while (!voice.done) {
      voice.process(new Float32Array(800))
      const { meanOpening, meanFlow } = voice.readFlowWindow()
      const f = { ...voice.inspect(), flow: meanFlow, opening: meanOpening }
      assert.deepEqual(boundary(f, false), { gap: 0, speed: 0 })
      const { gap, speed } = boundary(f, true)
      step(gap, speed)
    }
    const side = gas.particles.map((t) => t.x < seat)
    assert(side.includes(true) && side.includes(false))
    for (let i = 0; i < 30; i++) step(0, 0)
    assert.deepEqual(
      gas.particles.map((t) => t.x < seat),
      side,
    )
  }
})

test('sound selection replaces source lanes but preserves even muted room controls and automation', () => {
  const fresh = labPreset('squeaker')
  assert.equal(fresh.space, 'studio')
  assert.equal(fresh.reverb, 0.45)
  assert.equal(presets.squeaker.reverb, 0)
  const room = { space: 'longHall', reverb: 0, reverbTone: 0.61, reverbDecay: 0.94 }
  const lane = { shape: 'rise', period: 2.2, depth: 0.65 }
  const current = settings({
    ...labPreset('bellows'),
    ...room,
    modulation: { pressure: lane, reverb: lane, space: lane },
  })
  const changed = labPreset('squeaker', current)
  assert.deepEqual(changed, {
    ...fresh,
    ...room,
    modulation: { ...fresh.modulation, reverb: lane, space: lane },
  })
  for (const explicit of [false, true]) {
    assert.deepEqual(decode(encode('squeaker', changed, explicit)).config, changed)
  }
  const cleared = settings({ ...fresh, modulation: {} })
  const link = encode('squeaker', cleared)
  assert.equal(new URLSearchParams(link).get('m.seal'), 'off')
  assert.equal(new URLSearchParams(link).get('m.tension'), 'off')
  assert.deepEqual(decode(link).config, cleared)
  assert.deepEqual(labPreset('squeaker'), fresh)
})

test('curated presets are distinct entries from the complete, unranked bank', () => {
  assert.deepEqual([...order].sort(), Object.keys(presets).sort())
  assert.equal(new Set(topPresets).size, topPresets.length)
  for (const id of topPresets) assert(order.includes(id), id)
})

test('OSC–01 separates bands, settles on a muted signal and moves when idle', () => {
  const scope = new WaveBands()
  for (const [expected, hz] of [60, 500, 2200].entries()) {
    scope.listen(
      Float32Array.from(
        { length: 2048 },
        (_, i) => 0.05 * Math.sin((2 * Math.PI * hz * i) / 48000),
      ),
    )
    for (let i = 0; i < 60; i++) scope.step(i / 120, true)
    const peaks = scope.lines.map((line) => Math.max(...line))
    assert.equal(peaks.indexOf(Math.max(...peaks)), expected)
    for (const line of scope.lines) {
      assert.equal(line[0], 0)
      assert.equal(line.at(-1), 0)
    }
  }
  scope.listen(new Float32Array(2048))
  for (let i = 0; i < 120; i++) scope.step(i / 120, true)
  for (const line of scope.lines) assert(line.every((value) => Math.abs(value) < 0.001))
  for (let i = 0; i < 120; i++) scope.step(i / 120, false)
  for (const line of scope.lines) assert(Math.max(...line) > 1)
})

test('zoom adds passive 3D tracers, respects closure and leaves the wide simulation unchanged', () => {
  const close = new Flow()
  const wide = new Flow()
  const step = (gap, speed, n) => {
    for (let i = 0; i < n; i++) {
      close.step(1 / 60, gap, speed)
      wide.step(1 / 60, gap, speed)
    }
    assert.deepEqual(close.particles, wide.particles)
    assert(
      close.detail.every(
        (p) =>
          Number.isFinite(p.curl) &&
          Math.hypot(p.y - axis, p.z - axis) <= wall((p.x - 0.5) * cell, gap) / cell + 1e-7,
      ),
    )
  }
  assert.equal(close.detail, undefined)
  close.setDetail(true, 0)
  assert.equal(close.detail.length, detailCount)
  step(0, 62, 6)
  assert(close.detail.every((p) => p.x < seat))
  step(30, 41, 18)
  const sides = close.detail.map((t) => t.x < seat)
  assert(sides.includes(true) && sides.includes(false))
  assert(close.detail.some((p) => p.z > axis + 1 && p.x > seat))
  step(0, 0, 12)
  assert.deepEqual(
    close.detail.map((t) => t.x < seat),
    sides,
  )
  close.setDetail(false, 0)
  assert.equal(close.detail, undefined)
  close.setDetail(true, 0)
  step(0, 0, 2)
})
