export {
  isEnvelope,
  shapes,
  modulationAt,
  type Patch,
  type Modulation,
  type Lane,
} from './modulation.js'
export { reverbTail, tailSeconds, decaySeconds, spaces, type Space } from './room.js'
export { Voice, render } from './engine.js'
export {
  presets,
  defaults,
  morph,
  settings,
  type Settings,
  type Controls,
  type Preset,
} from './parameters.js'
import { Voice } from './engine.js'
import type { Patch } from './modulation.js'
import { validateRate } from './parameters.js'

function header(view: DataView, length: number, sampleRate: number) {
  function tag(offset: number, text: string) {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }
  tag(0, 'RIFF')
  view.setUint32(4, 36 + 2 * length, true)
  tag(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, 2 * length, true)
}

function pcm16(view: DataView, offset: number, samples: Float32Array) {
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(offset + i * 2, Math.round(x * (x < 0 ? 32768 : 32767)), true)
  }
}

/** Encode mono samples as a little-endian, signed PCM16 RIFF/WAVE file. */
export function encodeWav(samples: Float32Array, sampleRate = 48000): Uint8Array<ArrayBuffer> {
  validateRate(sampleRate)
  const bytes = new Uint8Array(44 + samples.length * 2)
  const view = new DataView(bytes.buffer)
  header(view, samples.length, sampleRate)
  pcm16(view, 44, samples)
  return bytes
}

/** Yield a WAV header followed by independent PCM blocks, including the room tail. */
export function* streamWav(input: Partial<Patch> = {}, sampleRate = 48000) {
  const voice = new Voice(input, sampleRate)
  const first = new Uint8Array(44)
  header(new DataView(first.buffer), voice.length, sampleRate)
  yield first
  const samples = new Float32Array(2048)
  while (!voice.done) {
    const count = voice.process(samples)
    const bytes = new Uint8Array(2 * count)
    pcm16(new DataView(bytes.buffer), 0, samples.subarray(0, count))
    yield bytes
  }
}
