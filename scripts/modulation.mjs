import { mkdirSync, writeFileSync } from 'node:fs'
import { Voice, presets, settings, encodeWav } from '@flatumatrix/core'

// Two performances with identical seed, starting conditions and gate length.
const out = new URL('../samples/modulation/', import.meta.url)
mkdirSync(out, { recursive: true })
const modulation = {
  pressure: { shape: 'drift', depth: 0.32, period: 0.64 },
  tension: { shape: 'sine', depth: 0.19, period: 1.73 },
  seal: { shape: 'drift', depth: 0.2, period: 0.38 },
  irregularity: { shape: 'triangle', depth: 0.2, period: 2.47 },
  wetness: { shape: 'rise', depth: 0.91, period: 3.5 },
}
for (const name of ['baseline', 'evolving']) {
  const patch = settings({
    ...presets.trumpet,
    modulation: name === 'evolving' ? modulation : undefined,
  })
  const voice = new Voice(patch)
  voice.hold()
  const held = new Float32Array(voice.sampleRate * 5)
  voice.process(held)
  voice.releaseHold()
  const audio = new Float32Array(voice.length)
  audio.set(held)
  voice.process(audio.subarray(held.length))
  writeFileSync(new URL(name + '.wav', out), encodeWav(audio))
  if (name === 'evolving')
    writeFileSync(new URL('evolving.json', out), JSON.stringify(patch, null, 2) + '\n')
}
