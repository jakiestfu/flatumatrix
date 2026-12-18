import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { presets, spaces, render, encodeWav } from '@flatumatrix/core'
import { reel } from '../packages/cli/compare.mjs'
import { readMono } from '../packages/cli/acoustics.mjs'

const dir = 'samples/wet'
mkdirSync(dir, { recursive: true })
function clip(file) {
  const { samples, rate } = readMono(file)
  return { file, start: 0, end: samples.length / rate, event: 1 }
}
function make(name, p) {
  const file = dir + '/' + name + '.wav'
  const data = render(p)
  writeFileSync(file, encodeWav(data))
  return clip(file)
}
function write(name, groups) {
  const index = reel(groups, dir + '/' + name + '.wav')
  writeFileSync(dir + '/' + name + '.json', JSON.stringify(index, null, 2) + '\n')
}
const names = ['wet', 'crackle', 'gurgle', 'sputter', 'dribble', 'warble', 'ripple', 'splat']
const clips = Object.fromEntries(names.map((k) => [k, make(k, presets[k])]))
write(
  'liquids',
  names.map((k) => [clips[k]]),
)
write('spaces', [
  [
    clips.ripple,
    ...Object.keys(spaces).map((space) =>
      make(space, { ...presets.ripple, space, reverb: 0.55, reverbTone: spaces[space].tone }),
    ),
  ],
])
if (process.argv.includes('--before')) {
  const baseline = JSON.parse(readFileSync('references/wet-0.3.json'))
  write(
    'before-after',
    baseline.bank.map((k) => [clip(dir + '/v03/' + k + '-37.wav'), clips[k]]),
  )
}
