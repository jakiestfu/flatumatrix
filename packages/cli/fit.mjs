import { mkdirSync, writeFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { presets, settings, render, encodeWav } from '@flatumatrix/core'
import { load, events, distance, reel } from './compare.mjs'
import { readMono } from './acoustics.mjs'

// Search one event, never the best fragment of a longer candidate. The target
// contributes features only. A saved configuration is sufficient to resynthesize it.
export function fit(paths, options) {
  if (paths.length !== 1 || !statSync(paths[0]).isFile()) throw Error('Supply one reference WAV')
  const event = Number(options.event ?? 1),
    trials = Number(options.trials ?? 96)
  if (!Number.isInteger(trials) || trials < 16 || trials > 2048)
    throw Error('Choose 16–2048 trials')
  const target = load(paths[0])[event - 1]
  if (!target) throw Error('Event not found. Event numbers start at 1.')
  const seed = settings({ seed: Number(options.seed ?? 37) }).seed
  const rate = readMono(target.file).rate
  if (rate < 22050 || rate > 192000) throw Error('Fit requires a rate between 22050 and 192000 Hz')
  const folder = options.out ?? 'samples/fit'
  const file = join(folder, 'take.wav'),
    pair = join(folder, 'pair.wav')
  if ([file, pair].some((p) => resolve(p) === resolve(paths[0])))
    throw Error('Choose an output folder separate from the target')
  const duration = Math.min(30, Math.max(0.05, target.features.seconds))
  let state = seed
  function random() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
  const best = []
  function test(p) {
    // Match the quantization of the exported WAV before scoring.
    const wav = encodeWav(render(p, rate), rate)
    const view = new DataView(wav.buffer)
    const pcm = Float32Array.from(
      { length: (wav.length - 44) / 2 },
      (_, i) => view.getInt16(44 + i * 2, true) / 32768,
    )
    const rows = events(file, pcm, rate)
    if (rows.length !== 1) return
    const take = rows[0]
    const metric = distance(target.features, take.features)
    best.push({ params: p, take, ...metric })
    best.sort((a, b) => a.score - b.score)
    if (best.length > 5) best.pop()
  }
  for (const p of Object.values(presets).slice(0, trials))
    test(settings({ ...p, pulses: 1, duration, seed }))
  if (!best.length) throw Error('Could not generate isolated candidates')
  const initial = best[0].score
  const controls = [
    'pressure',
    'swell',
    'tension',
    'seal',
    'wetness',
    'viscosity',
    'irregularity',
    'damping',
    'contact',
    'oral',
    'muffling',
    'reverb',
    'duration',
  ]
  for (let i = Object.keys(presets).length; i < trials; i++) {
    const p = { ...best[Math.floor(random() ** 2 * best.length)].params }
    const amount = 0.04 + 0.36 * (1 - i / trials)
    const edits = 1 + Math.floor(random() * 4)
    for (let j = 0; j < edits; j++) {
      const k = controls[Math.floor(random() * controls.length)]
      const change = (random() * 2 - 1) * amount
      if (k === 'duration') p.duration = Math.min(30, Math.max(0.05, p.duration * (1 + change)))
      else
        p[k] =
          Math.round(Math.min(1, Math.max(k === 'pressure' ? 0.08 : 0, p[k] + change)) * 1000) /
          1000
    }
    test(p)
  }
  const winner = best[0]
  mkdirSync(folder, { recursive: true })
  writeFileSync(file, encodeWav(render(winner.params, rate), rate))
  writeFileSync(join(folder, 'settings.json'), JSON.stringify(winner.params, null, 2) + '\n')
  reel([[target, winner.take]], pair, rate)
  const report = { rate, trials, initial, target, ...winner }
  writeFileSync(join(folder, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log('Event', event, 'at', rate, 'Hz. Distance', initial, '→', winner.score, 'in', folder)
}
