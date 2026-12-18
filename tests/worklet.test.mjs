import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { settings, presets, render } from '@flatumatrix/core'

function worklet() {
  let Processor
  const reports = []
  runInNewContext(
    readFileSync(new URL(import.meta.resolve('@flatumatrix/web/processor.js')), 'utf8'),
    {
      sampleRate: 48000,
      AudioWorkletProcessor: class {
        port = {
          postMessage(m) {
            reports.push(structuredClone(m))
          },
        }
      },
      registerProcessor(name, ctor) {
        Processor = ctor
      },
    },
  )
  const processor = new Processor()
  const send = (data) => processor.port.onmessage({ data })
  return { processor, send, reports }
}

test('shipped worklet matches offline audio and reports completion only once', () => {
  const { processor, send, reports } = worklet()
  const input = settings({ ...presets.sputter, reverb: 0.38, seed: 507 })
  const expected = render(input)
  send({ type: 'start', settings: input, id: 7, observe: true, capture: true })
  const audio = new Float32Array(Math.ceil(expected.length / 128) * 128 + 128)
  for (let i = 0; i < audio.length; i += 128)
    assert(processor.process([], [[audio.subarray(i, i + 128)]]))
  const mismatch = expected.findIndex((sample, i) => !Object.is(sample, audio[i]))
  const captured = Float32Array.from(reports.filter((m) => m.chunk).flatMap((m) => [...m.chunk]))
  assert.deepEqual(captured, expected)
  assert.equal(mismatch, -1, 'First divergent frame: ' + mismatch)
  assert(audio.slice(expected.length).every((x) => x === 0))
  assert.deepEqual(
    reports.filter((x) => typeof x === 'number'),
    [7],
  )
  assert(reports.some((x) => x.frame?.pressure > 0))
  send({ type: 'start', settings: input, id: 8 })
  send({ type: 'set', patch: { seal: 0.01 } })
  processor.process([], [[audio.subarray(0, 128)]])
  send({ type: 'stop' })
  const tail = new Float32Array(512)
  processor.process([], [[tail]])
  assert(tail.slice(-256).every((v) => v === 0))
  send({ type: 'start', settings: settings(presets.rockBottom), id: 9, held: true, observe: true })
  for (let n = 0; n < 90; n++) processor.process([], [[tail]])
  assert(!reports.includes(9))
  assert(reports.some((m) => m.id === 9 && m.frame.time > 0.75 && m.frame.pressure > 0))
  send({ type: 'release', finish: false })
  for (let n = 0; n < 12; n++) processor.process([], [[tail]])
  assert.equal(reports.filter((m) => m === 9).length, 1)
  assert(tail.every((x) => x === 0))
  send({ type: 'dispose' })
  assert.equal(processor.process([], [[tail]]), false)
})

test('half speed doubles the entire take, including reverb, and keeps live reports at 60 Hz', () => {
  const { processor, send, reports } = worklet()
  const input = settings({ ...presets.trumpet, duration: 0.2, reverb: 0.4 })
  const normal = render(input)
  send({ type: 'rate', value: 0.5 })
  send({ type: 'start', settings: input, id: 1, observe: true, capture: true })
  // Odd blocks split interpolation pairs and exercise the pending final sample.
  const block = new Float32Array(127)
  for (let i = 0; i < normal.length * 2 + 127; i += block.length) processor.process([], [[block]])
  const take = Float32Array.from(reports.filter((m) => m.chunk).flatMap((m) => [...m.chunk]))
  assert.equal(take.length, 2 * normal.length)
  for (let i = 0; i < normal.length; i++) {
    assert.equal(take[2 * i], Math.fround(((normal[i - 1] ?? 0) + normal[i]) * 0.5))
    assert.equal(take[2 * i + 1], normal[i])
  }
  const frames = reports.filter((m) => m.frame)
  assert(Math.abs(frames.length - (60 * take.length) / 48000) < 2)
  assert(Math.abs(frames.at(-1).frame.time - normal.length / 48000) < 0.01)
  assert.equal(reports.filter((m) => m === 1).length, 1)
})

test('switching speed mid-note preserves position, sound and sustain', () => {
  const { processor, send, reports } = worklet()
  const input = settings({ ...presets.trumpet, duration: 0.4, reverb: 0 })
  const normal = render(input)
  send({ type: 'start', settings: input, id: 2, observe: true })
  const block = new Float32Array(1600)
  processor.process([], [[block]])
  assert.deepEqual(block, normal.slice(0, 1600))
  send({ type: 'rate', value: 0.5 })
  processor.process([], [[block]])
  assert.equal(block[1], normal[1600])
  assert.equal(block.at(-1), normal[2399])
  send({ type: 'rate', value: 1 })
  processor.process([], [[block]])
  assert.deepEqual(block, normal.slice(2400, 4000))
  assert.equal(reports.at(-1).frame.time, 4000 / 48000)
  send({ type: 'start', settings: input, held: true, id: 3, observe: true })
  send({ type: 'rate', value: 0.5 })
  for (let i = 0; i < 36; i++) processor.process([], [[block]])
  assert.equal(reports.at(-1).frame.time, 0.6)
  assert(!reports.includes(3))
  send({ type: 'release', finish: false })
  for (let i = 0; i < 10; i++) processor.process([], [[block]])
  assert.equal(reports.filter((m) => m === 3).length, 1)
})

test('one-call play validates early and cancellation during blocked autoplay closes audio', async (t) => {
  const { play } = await import('@flatumatrix/web')
  let closed = 0
  const original = globalThis.AudioContext
  globalThis.AudioContext = class {
    resume() {
      return new Promise(() => {})
    }
    close() {
      closed++
    }
  }
  t.after(() => {
    if (original) globalThis.AudioContext = original
    else delete globalThis.AudioContext
  })
  await assert.rejects(play('missing'), RangeError)
  await assert.rejects(play('trumpet', { playbackRate: 0 }), RangeError)
  await assert.rejects(play('trumpet', { volume: 2 }), RangeError)
  const control = new AbortController()
  const pending = play('blip', { signal: control.signal })
  control.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(closed, 1)
})

test('overlapping cues reuse the active output until the last sound ends', async (t) => {
  const { play } = await import('@flatumatrix/web')
  const { AudioContext, AudioWorkletNode } = globalThis
  t.after(() => {
    if (AudioContext) globalThis.AudioContext = AudioContext
    else delete globalThis.AudioContext
    if (AudioWorkletNode) globalThis.AudioWorkletNode = AudioWorkletNode
    else delete globalThis.AudioWorkletNode
  })
  const nodes = []
  let registrations = 0
  let closed = 0
  globalThis.AudioContext = class {
    state = 'running'
    sampleRate = 48000
    baseLatency = 0.001
    outputLatency = 0
    audioWorklet = {
      addModule: async () => {
        registrations++
      },
    }
    async resume() {}
    async close() {
      closed++
    }
  }
  globalThis.AudioWorkletNode = class {
    constructor() {
      nodes.push(this)
    }
    commands = []
    port = { postMessage: (command) => this.commands.push(command), close() {} }
    connect() {}
    disconnect() {}
  }
  const main = play('ignition')
  const cue = play('blip', { playbackRate: 0.5 })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(registrations, 1)
  assert.equal(nodes.length, 2)
  assert.equal(nodes[0].commands[0].type, 'start')
  assert.deepEqual(nodes[1].commands[0], { type: 'rate', value: 0.5 })
  assert.equal(nodes[1].commands[1].type, 'start')
  nodes[1].port.onmessage({ data: 1 })
  await cue
  assert.equal(closed, 0)
  nodes[0].port.onmessage({ data: 1 })
  await main
  assert.equal(closed, 1)
})
