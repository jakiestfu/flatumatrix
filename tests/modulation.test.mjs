import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, Voice, presets, render, settings, shapes, modulationAt } from '@flatumatrix/core'

const lane = { shape: 'sine', period: 0.21, depth: 0.46 }
test('all 19 settings can change the audio over time, zero depth is a bypass', () => {
  const config = { ...presets.wet, duration: 0.31, reverb: 0.41, space: 'studio' }
  const original = render(config, 24000)
  for (const key of Object.keys(defaults)) {
    const audio = render({ ...config, modulation: { [key]: lane } }, 24000)
    assert(
      audio.every((x) => Number.isFinite(x) && Math.abs(x) <= 1),
      key,
    )
    assert(
      audio.subarray(0, 7000).some((x, i) => x !== original[i]),
      key,
    )
  }
  assert.deepEqual(
    render({ ...config, modulation: { duration: { ...lane, depth: 0 } } }, 24000),
    original,
  )
})
test('parallel automation gives identical offline, gated tap and irregular block renders', () => {
  const modulation = Object.fromEntries(
    Object.keys(defaults).map((k, i) => [k, { ...lane, shape: shapes[i % shapes.length] }]),
  )
  const input = { ...presets.wet, seed: 42, modulation, reverb: 0.12 }
  const expected = render(input, 24000)
  const v = new Voice(input, 24000)
  v.hold()
  const actual = new Float32Array(expected.length)
  v.process(actual.subarray(0, 317))
  v.releaseHold(true)
  assert.equal(v.length, expected.length)
  for (let i = 317; i < actual.length; i += 173) v.process(actual.subarray(i, i + 173))
  assert(v.done)
  assert.deepEqual(actual, expected)
})
test('hold automation stays on elapsed audio time across pressure cycles and can be removed live', () => {
  const voice = new Voice({ ...presets.double, wetness: 0, duration: 0.12 })
  voice.hold()
  voice.set({ modulation: { wetness: { shape: 'rise', period: 0.75, depth: 1 } } })
  const half = new Float32Array(24000)
  voice.process(half)
  assert(voice.inspect().wetness > 0.6 && voice.inspect().wetness < 0.7)
  voice.process(half)
  assert(voice.inspect().wetness > 0.99)
  voice.set({ modulation: {} })
  voice.process(half)
  assert.equal(voice.inspect().wetness, 0)
  voice.releaseHold()
  voice.process(half)
  assert(voice.done)
})
test('drift is reproducible and independent per control, invalid lanes fail immediately', () => {
  const drift = { ...lane, shape: 'drift' }
  const value = (k) => modulationAt(drift, 2.1, 37, k)
  assert.equal(value('pressure'), value('pressure'))
  assert.notEqual(value('pressure'), value('tension'))
  for (const bad of [{ period: 0 }, { depth: Infinity }, { shape: 'noise' }, { depth: -2 }])
    assert.throws(() => settings({ modulation: { seal: { ...lane, ...bad } } }), RangeError)
  assert.throws(() => settings({ modulation: { unknown: lane } }), RangeError)
})

test('Squeaker narrows and rises at note end and on release from a long hold', () => {
  for (const held of [false, true]) {
    const voice = new Voice(presets.squeaker, 48000)
    if (held) voice.hold()
    function read(seconds) {
      const samples = new Float32Array(Math.round(48000 * seconds))
      voice.process(samples)
      return { ...voice.inspect(), ...voice.readFlowWindow(), samples }
    }
    read(held ? 1.1 : 0.3)
    const before = read(0.05)
    if (held) voice.releaseHold()
    read(held ? 0.13 : 0.2)
    const after = read(0.05)
    assert(after.frequencyHz > before.frequencyHz * 2)
    assert(after.meanOpening < before.meanOpening * 0.75)
    assert(after.samples.some((x) => Math.abs(x) > 0.04))
    read(0.1)
    assert(voice.done)
  }
})

test('Bellows creates a single velocity crest and sustains the peak until release', () => {
  const voice = new Voice(presets.bellows)
  const speed = []
  for (let i = 0; i < 22; i++) {
    voice.process(new Float32Array(2400))
    const { meanFlow, meanOpening } = voice.readFlowWindow()
    speed.push(meanFlow / meanOpening)
  }
  assert(speed[10] > 0.18)
  assert(speed[10] > 5 * Math.max(speed[1], speed[19]))
  assert(speed[5] < speed[9] && speed[12] > speed[16])
  const held = new Voice(presets.bellows)
  held.hold()
  held.process(new Float32Array(96000))
  assert(held.inspect().pressure > 0.45)
  held.releaseHold()
  held.process(new Float32Array(9600))
  assert(held.inspect().pressure < 0.04)
})

test('short notes compress the closing span, longer notes center the bell and elapsed lanes ignore the held phase', () => {
  const pinch = presets.squeaker.modulation.seal
  const bell = presets.bellows.modulation.pressure
  assert.equal(modulationAt(pinch, 0, 37, 'seal', 0.1), 0)
  assert.equal(modulationAt(pinch, 1, 37, 'seal', 0.1, 0.09), pinch.depth)
  for (const duration of [0.1, 1.12, 2.24]) {
    assert.equal(modulationAt(bell, 6, 37, 'pressure', duration, duration / 2), 0)
    assert.equal(modulationAt(bell, 6, 37, 'pressure', duration, 0), -bell.depth)
  }
  assert.equal(
    modulationAt(lane, 0.3, 37, 'pressure', 0.68, 0.05),
    modulationAt(lane, 0.3, 37, 'pressure'),
  )
})

test('volume scales dry audio and the room return together without changing excitation', () => {
  const patch = { ...presets.trumpet, reverb: 0.45 }
  const full = render(patch, 24000)
  assert.deepEqual(
    render({ ...patch, volume: 0.5 }, 24000),
    full.map((x) => x * 0.5),
  )
  assert(render({ ...patch, volume: 0 }, 24000).every((x) => x === 0))
  const voice = new Voice(patch, 24000)
  voice.set({ volume: 0 })
  voice.process(new Float32Array(2400))
  assert.equal(voice.inspect().volume, 0)
  assert(voice.inspect().pressure > 0)
  const silent = new Float32Array(2400)
  voice.process(silent)
  assert(silent.every((x) => x === 0))
  assert.throws(() => voice.set({ volume: 1.01 }), RangeError)
})
test('Ignition accelerates, pinches and fades and the notification presets use short high bursts', () => {
  const v = new Voice(presets.ignition, 24000)
  const at = (t) => {
    v.process(new Float32Array(Math.round(t * 24000) - v.position))
    return v.inspect()
  }
  const start = at(0.4),
    mid = at(3),
    squeak = at(4.45),
    end = at(4.8)
  assert(start.volume <= 0.25 && start.volume > 0)
  assert(mid.frequencyHz > start.frequencyHz * 2)
  assert(squeak.frequencyHz > 200 && squeak.volume < mid.volume * 0.5)
  assert(end.volume < 0.001)
  for (const id of ['blip', 'handshake']) {
    const voice = new Voice(presets[id], 24000)
    let high = 0
    while (!voice.done) {
      voice.process(new Float32Array(240))
      high = Math.max(high, voice.inspect().frequencyHz)
    }
    assert(voice.length < 24000 * 0.3 && high > 400)
  }
})
