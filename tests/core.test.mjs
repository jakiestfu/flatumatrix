import test from 'node:test'
import assert from 'node:assert/strict'
import { Voice, render, presets, morph, encodeWav, settings, reverbTail } from '@flatumatrix/core'

test('offline and arbitrarily partitioned blocks are identical, including room and terminal padding', () => {
  for (const [i, preset] of Object.values(presets).entries()) {
    const p = { ...preset, seed: i, reverb: i % 2 ? 0.72 : 0 }
    const rate = i % 3 ? 48000 : 44100
    const v = new Voice(p, rate)
    const full = render(p, rate)
    assert.equal(
      full.length,
      Math.round(p.duration * rate) + (p.reverb ? Math.round(rate * reverbTail) : 0),
    )
    assert(full.every((x) => Number.isFinite(x) && Math.abs(x) < 1))
    assert(full.some((x) => Math.abs(x) > 0.01))
    assert(Math.abs(full[0]) === 0 && Math.abs(full.at(-1)) === 0)
    let off = 0
    while (!v.done) {
      const block = new Float32Array([1, 127, 337, 256][off % 4]).fill(1)
      const n = v.process(block)
      assert.deepEqual(block.subarray(0, n), full.subarray(off, off + n))
      assert(block.subarray(n).every((x) => x === 0))
      off += n
      assert.equal(v.position, off)
      assert(Object.values(v.inspect()).every(Number.isFinite))
    }
    assert.equal(v.process(new Float32Array(5)), 0)
  }
})

test('repeatability, zero pressure and sealed-contact gating', () => {
  assert.deepEqual(render({ seed: 0 }), render({ seed: 0 }))
  assert.notDeepEqual(render({ seed: 0 }), render({ seed: 1 }))
  for (const p of Object.values(presets))
    assert(render({ ...p, pressure: 0, reverb: 1 }).every((x) => x === 0))
  const open = { seal: 0, pressure: 1, damping: 0 }
  assert.deepEqual(
    render({ ...open, contact: 1, wetness: 1 }),
    render({ ...open, contact: 0, wetness: 0 }),
  )
})

test('room decays independently after excitation stops', () => {
  const a = render(presets.wet)
  const b = render({ ...presets.wet, reverb: 0.7 })
  const energy = (x) => x.reduce((s, v) => s + v * v, 0)
  assert(energy(b.slice(a.length, a.length + 4800)) > 0.001)
  assert(energy(b.slice(-4800)) < 0.0001)
  const v = new Voice()
  const length = v.length
  v.set({ reverb: 1 })
  assert(v.length > length)
  v.process(new Float32Array(length + 128))
  assert.equal(v.inspect().pressure, 0)
  assert.notEqual(v.inspect().reverb, 0)
})

test('controls stay finite across extremes and live changes', () => {
  for (const rate of [22050, 44100, 48000, 96000, 192000]) {
    const v = new Voice({ pressure: 1, seed: 0xffffffff, pulses: 8, duration: 1.2 }, rate)
    const block = new Float32Array(128)
    let i = 0
    while (!v.done) {
      if (i++ % 27 === 0) {
        const hi = Number(i % 2)
        v.set({
          pressure: hi,
          tension: hi,
          seal: hi,
          wetness: 1,
          damping: 1 - hi,
          irregularity: 1,
          contact: 1,
          muffling: hi,
        })
      }
      v.process(block)
      assert(block.every((x) => Number.isFinite(x) && Math.abs(x) < 1))
    }
  }
})

test('validated settings, preset interpolation and PCM16 header', () => {
  for (const bad of [
    { duration: 0 },
    { seed: -1 },
    { pressure: NaN },
    { wetness: 1.3 },
    { pulses: 1.5 },
    { reverb: Infinity },
  ]) {
    assert.throws(() => render(bad), RangeError)
  }
  assert.throws(() => render({}, 1000), RangeError)
  assert.throws(() => new Voice().set({ damping: -0.5 }), RangeError)
  assert.deepEqual(morph(presets.airy, presets.wet, 1), settings(presets.wet))
  assert.equal(morph(presets.airy, presets.staccato, 0.5).pulses, 3)
  const b = Buffer.from(encodeWav(Float32Array.of(-1, 0, 1), 44100))
  assert.equal(b.toString('ascii', 0, 4), 'RIFF')
  assert.equal(b.readUInt32LE(4), 42)
  assert.equal(b.readUInt32LE(24), 44100)
  assert.equal(b.readUInt32LE(40), 6)
  assert.equal(b.readInt16LE(44), -32768)
  assert.equal(b.readInt16LE(48), 32767)
})

test('sustain keeps oscillating, follows live control changes, and releases into the room', () => {
  for (const p of [presets.drone, presets.rockBottom, presets.sputter, presets.wet]) {
    const v = new Voice({ ...p, duration: 0.24, reverb: 0.1 })
    v.hold()
    const block = new Float32Array(48000)
    assert.equal(v.length, Infinity)
    v.process(block)
    const second = block.slice()
    v.process(second)
    assert(!v.done)
    assert(second.every(Number.isFinite))
    assert(second.some((x) => Math.abs(x) > 0.03))
    assert.notDeepEqual(block, second)
    assert(v.inspect().envelopeTime <= 0.24)
    v.set({ pressure: 0 })
    v.process(block)
    assert.equal(v.inspect().pressure, 0)
    v.set({ pressure: 0.92 })
    v.process(block)
    assert(block.slice(10000).some((x) => Math.abs(x) > 0.01))
    v.releaseHold()
    assert.equal(v.sourceLength - v.position, 4320)
    assert.equal(v.length - v.sourceLength, Math.round(reverbTail * 48000))
    const tail = new Float32Array(v.length - v.position + 1)
    assert.equal(v.process(tail), tail.length - 1)
    assert(v.done)
    assert.equal(tail.at(-1), 0)
    assert.throws(() => v.hold())
  }
})
test('a brief tap finishes the same envelope and sample sequence as a normal take', () => {
  const v = new Voice(presets.drone)
  const out = new Float32Array(v.length)
  v.hold()
  v.process(out.subarray(0, 2400))
  v.releaseHold(true)
  v.process(out.subarray(2400))
  assert.deepEqual(out, render(presets.drone))
})
test('oral resonance is tunable and a dry “valve” never excites the film', () => {
  assert.notDeepEqual(render(presets.rockBottom), render({ ...presets.rockBottom, oral: 0 }))
  for (const wetness of [0, 1]) {
    const voice = new Voice({ ...presets.wet, wetness })
    let film = 0,
      liquid = 0
    const block = new Float32Array(24)
    while (!voice.done) {
      voice.process(block)
      const state = voice.inspect()
      film = Math.max(film, state.film)
      liquid = Math.max(liquid, Math.abs(state.liquid))
    }
    assert.equal(film > 0, !!wetness)
    assert.equal(liquid > 0, !!wetness)
  }
})
