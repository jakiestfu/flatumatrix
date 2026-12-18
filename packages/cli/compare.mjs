import { readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, basename, resolve, dirname } from 'node:path'
import { encodeWav } from '@flatumatrix/core'
import { readMono, spectrum, pitch, attacks } from './acoustics.mjs'

export const edges = [125, 250, 500, 1000, 2000, 4000, 8000]
const db = (x) => 20 * Math.log10(Math.max(x, 1e-9))
const energy = (xs) => xs.reduce((sum, x) => sum + x * x, 0)
const peak = (xs) => xs.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
const average = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
const round = (x) => Number(x.toFixed(4))

// Segment on relative 2 ms energy. Short closures stay inside each event.
// Ignore isolated peaks far beneath the dominant event and constant silence.
export function segment(samples, rate) {
  const hop = Math.round(0.002 * rate)
  const env = []
  for (let i = 0; i < samples.length; i += hop)
    env.push(Math.sqrt(energy(samples.subarray(i, i + hop)) / hop))
  const top = peak(env)
  if (top < 1e-7) return []
  const ranges = []
  let start = -1,
    end = -1
  function commit() {
    if (start >= 0 && end - start >= 6 && peak(env.slice(start, end + 1)) >= 0.1 * top) {
      ranges.push([Math.max(0, (start - 2) * hop), Math.min(samples.length, (end + 3) * hop)])
    }
  }
  for (let i = 0; i < env.length; i++) {
    if (env[i] < top * 0.04) continue
    if (start < 0 || i - end >= 40) {
      commit()
      start = i
    }
    end = i
  }
  commit()
  return ranges
}

export function describe(samples, rate) {
  const sum = energy(samples)
  if (!sum) throw new Error('Silent audio')
  const rms = Math.sqrt(sum / samples.length)
  const hop = Math.round(rate * 0.002)
  const env = []
  let t50 = 0,
    cumulative = 0
  for (let i = 0; i < samples.length; i += hop) {
    const power = energy(samples.subarray(i, i + hop))
    if (cumulative < sum * 0.5) t50 = i / samples.length
    cumulative += power
    env.push(Math.sqrt(power / hop))
  }
  const max = peak(env)
  const onset = ((env.findIndex((x) => x >= max * 0.55) * hop) / rate) * 1000
  const rises = env
    .slice(3)
    .map((x, i) => Math.abs(db(x + max * 0.01) - db(env[i] + max * 0.01)))
    .sort((a, b) => a - b)
  const pitchInfo = pitch(samples, rate, rms)
  const { centerHz, bands } = spectrum(samples, rate, edges)
  return {
    seconds: round(samples.length / rate),
    rmsDb: round(db(rms)),
    crestDb: round(db(peak(samples) / rms)),
    onsetMs: round(onset),
    halfTime: round(t50),
    modulationDb: round(rises[Math.floor(rises.length * 0.9)] ?? 0),
    attacksHz: attacks(samples, rate),
    voiced: pitchInfo['voiced%'] / 100,
    pitchHz: Number(pitchInfo['F0 Hz (10/50/90%)'].split('/')[1]) || null,
    centerHz,
    bands: bands.map((x) => Number(x.toPrecision(6))),
  }
}

// A diagnostic distance, not a probability of realism. Keep the scales fixed across versions.
export function distance(a, b) {
  const components = {
    spectrum:
      Math.sqrt(
        a.bands.reduce((sum, x, i) => sum + (Math.sqrt(x) - Math.sqrt(b.bands[i])) ** 2, 0) / 2,
      ) / 0.25,
    duration: Math.abs(Math.log2(a.seconds) - Math.log2(b.seconds)) / 1.5,
    dynamics: Math.abs(a.crestDb - b.crestDb) / 6,
    attack: Math.abs(Math.log2(a.onsetMs + 6) - Math.log2(b.onsetMs + 6)) / 2,
    envelope: Math.abs(a.halfTime - b.halfTime) / 0.25,
    modulation: Math.abs(a.modulationDb - b.modulationDb) / 9,
    rate: Math.abs(Math.log2(10 + a.attacksHz) - Math.log2(10 + b.attacksHz)) / 1.8,
    periodicity: Math.abs(a.voiced - b.voiced) / 0.55,
    pitch:
      a.pitchHz && b.pitchHz
        ? Math.abs(Math.log2(a.pitchHz) - Math.log2(b.pitchHz)) * Math.sqrt(a.voiced * b.voiced)
        : 0,
  }
  const weights = {
    spectrum: 4,
    duration: 1,
    dynamics: 1,
    attack: 1,
    envelope: 1,
    modulation: 1,
    rate: 1,
    periodicity: 1,
    pitch: 1,
  }
  const score = Object.keys(components).reduce((sum, k) => sum + weights[k] * components[k], 0) / 12
  return { score: round(score), components }
}

export function events(file, samples, rate) {
  if (rate < 16000) throw new Error('Comparison needs a sample rate of at least 16 kHz')
  return segment(samples, rate).map(([start, end], index) => {
    const cut = samples.subarray(start, end)
    return {
      file,
      event: index + 1,
      start: start / rate,
      end: end / rate,
      features: describe(cut, rate),
    }
  })
}

export function files(path) {
  if (!statSync(path).isDirectory()) return [path]
  return readdirSync(path)
    .filter((n) => /\.wav$/i.test(n))
    .sort()
    .map((n) => join(path, n))
}
export function load(path) {
  const rows = files(path).flatMap((file) => {
    const { samples, rate } = readMono(file)
    const rows = events(file, samples, rate)
    if (!rows.length) throw new Error('No usable events in ' + file)
    return rows
  })
  if (!rows.length) throw new Error('No WAV files in ' + path)
  return rows
}
export function matches(references, candidates) {
  return references.map((ref) => {
    const ranked = candidates
      .map((take) => ({ ...distance(ref.features, take.features), take }))
      .sort((a, b) => a.score - b.score)
    return { ref, ...ranked[0] }
  })
}
export function summary(rows) {
  const files = Map.groupBy(rows, (r) => r.ref.file)
  const fileMeans = Array.from(files.values(), (group) => average(group.map((r) => r.score)))
  return { events: rows.length, files: files.size, meanNearest: round(average(fileMeans)) }
}

export function reel(groups, path, rate = 48000) {
  const chunks = [],
    index = []
  let cursor = 0
  for (const group of groups) {
    const clips = group.map((row) => {
      const wav = readMono(row.file)
      if (wav.rate !== rate)
        throw new Error('The listening reel needs all files at ' + rate + ' Hz')
      const s = wav.samples.slice(Math.round(row.start * rate), Math.round(row.end * rate))
      for (let i = 0; i < s.length; i++)
        s[i] *= Math.min(1, i / (rate * 0.002), (s.length - 1 - i) / (rate * 0.002))
      return s
    })
    const rms = clips.map((s) => Math.sqrt(energy(s) / s.length))
    const level = Math.min(0.085, ...clips.map((s, i) => (0.88 * rms[i]) / peak(s)))
    for (const [i, s] of clips.entries()) {
      for (let k = 0; k < s.length; k++) s[k] *= level / rms[i]
      chunks.push(s)
      index.push({ time: round(cursor / rate), file: group[i].file, event: group[i].event })
      const pad = new Float32Array(Math.round((i === clips.length - 1 ? 0.72 : 0.32) * rate))
      chunks.push(pad)
      cursor += s.length + pad.length
    }
  }
  const mix = new Float32Array(cursor)
  let offset = 0
  for (const chunk of chunks) {
    mix.set(chunk, offset)
    offset += chunk.length
  }
  writeFileSync(path, encodeWav(mix, rate))
  return index
}

export function compare(paths, options) {
  if (paths.length < 2)
    throw new Error('Supply a reference WAV or folder and one or more candidates')
  const refs = load(paths[0]),
    takes = paths.slice(1).flatMap(load)
  const used = new Set([...refs, ...takes].map((r) => resolve(r.file)))
  for (const path of [options.json, options.reel].filter(Boolean)) {
    if (used.has(resolve(path))) throw Error('Choose distinct input and output paths')
    used.add(resolve(path))
    mkdirSync(dirname(path), { recursive: true })
  }
  const rows = matches(refs, takes)
  const result = { edges, reference: summary(rows), candidate: summary(matches(takes, refs)), rows }
  if (options.reel)
    result.index = reel(
      rows.map((r) => [r.ref, r.take]),
      options.reel,
      readMono(refs[0].file).rate,
    )
  if (options.json) writeFileSync(options.json, JSON.stringify(result, null, 2) + '\n')
  const id = (r) => basename(r.file) + '#' + r.event
  console.table(
    rows.map(({ ref, take, score }) => ({
      reference: id(ref),
      closest: id(take),
      distance: score,
      'center Hz': ref.features.centerHz + ' / ' + take.features.centerHz,
      'crest dB': ref.features.crestDb.toFixed(1) + ' / ' + take.features.crestDb.toFixed(1),
      'duration ms':
        Math.round(ref.features.seconds * 1000) + ' / ' + Math.round(take.features.seconds * 1000),
    })),
  )
  console.log('Reference → synthesis', result.reference, 'Synthesis → reference', result.candidate)
}
