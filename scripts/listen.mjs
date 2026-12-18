import { mkdirSync, writeFileSync } from 'node:fs'
import { Voice, encodeWav, presets, render } from '@flatumatrix/core'
import { reel } from '../packages/cli/compare.mjs'
import { readMono } from '../packages/cli/acoustics.mjs'

const root = 'samples/comparison'
mkdirSync(root, { recursive: true })
function take(name, audio) {
  const file = root + '/' + name + '.wav'
  writeFileSync(file, encodeWav(audio))
  return clip(file)
}
function clip(file) {
  const { samples, rate } = readMono(file)
  return { file, start: 0, end: samples.length / rate, event: 1 }
}
function write(name, groups) {
  const index = reel(groups, root + '/' + name + '.wav')
  writeFileSync(root + '/' + name + '.json', JSON.stringify(index, null, 2) + '\n')
}
write(
  'inspired',
  ['roll', 'glide', 'dribble', 'rockBottom'].map((name) => [take(name, render(presets[name]))]),
)
write(
  'sustain',
  ['wet', 'drone', 'rockBottom'].map((name) => {
    const voice = new Voice(presets[name])
    voice.hold()
    const out = new Float32Array(48000 * 3)
    voice.process(out.subarray(0, 48000))
    voice.set({ tension: presets[name].tension + 0.15 })
    voice.process(out.subarray(48000, 96000))
    voice.releaseHold()
    voice.process(out.subarray(96000))
    return [take(name + '-held', out.slice(0, voice.length))]
  }),
)
if (process.argv.includes('--before')) {
  write(
    'before-after',
    ['wet', 'drone', 'gurgle', 'sputter'].map((name) => [
      clip('samples/v02/' + name + '-37.wav'),
      take(name + '-37', render({ ...presets[name], seed: 37 })),
    ]),
  )
}
