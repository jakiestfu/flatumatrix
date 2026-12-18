// Compare renders without audio drivers, external packages or a reference corpus.
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'

export function readMono(path) {
  const wav = readFileSync(path)
  const tag = (i) => wav.toString('ascii', i, i + 4)
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Expected a RIFF/WAVE file')
  let rate, data
  for (let i = 12; i + 8 <= wav.length;) {
    const length = wav.readUInt32LE(i + 4)
    const start = i + 8
    if (start + length > wav.length) throw new Error('Truncated WAV chunk')
    if (tag(i) === 'fmt ') {
      if (
        length < 16 ||
        wav.readUInt16LE(start) !== 1 ||
        wav.readUInt16LE(start + 2) !== 1 ||
        wav.readUInt16LE(start + 14) !== 16
      )
        throw new Error('Expected mono 16-bit PCM')
      rate = wav.readUInt32LE(start + 4)
    }
    if (tag(i) === 'data') data = wav.subarray(start, start + length)
    i = start + length + (length & 1)
  }
  if (!rate || rate > 768000 || !data?.length || data.length % 2)
    throw new Error('Invalid sample rate or PCM data')
  const samples = Float64Array.from(
    { length: data.length / 2 },
    (_, i) => data.readInt16LE(i * 2) / 32768,
  )
  return { rate, samples }
}

// Power-weighted spectral center and high band share across Hann-windowed frames.
export function spectrum(samples, rate, edges = []) {
  const bands = new Float64Array(edges.length + 1)
  const n = 2 ** Math.ceil(Math.log2(Math.max(16, rate * 0.04)))
  let total = 0,
    moment = 0,
    high = 0
  const re = new Float64Array(n),
    im = new Float64Array(n)
  for (let start = -n / 2; start < samples.length; start += n / 2) {
    im.fill(0)
    for (let i = 0, j = 0; i < n; i++) {
      // Bit-reversed input for a radix-2 FFT.
      re[j] = (samples[start + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))
      let bit = n >> 1
      while (j & bit) {
        j ^= bit
        bit >>= 1
      }
      j ^= bit
    }
    for (let size = 2; size <= n; size *= 2) {
      for (let k = 0; k < size / 2; k++) {
        const angle = (-2 * Math.PI * k) / size
        const c = Math.cos(angle),
          s = Math.sin(angle)
        for (let a = k; a < n; a += size) {
          const b = a + size / 2
          const x = c * re[b] - s * im[b],
            y = s * re[b] + c * im[b]
          re[b] = re[a] - x
          im[b] = im[a] - y
          re[a] += x
          im[a] += y
        }
      }
    }
    let band = 0
    for (let k = 1; k <= n / 2; k++) {
      const power = re[k] ** 2 + im[k] ** 2
      const hz = (k * rate) / n
      while (band < edges.length && hz >= edges[band]) band++
      bands[band] += power
      total += power
      moment += hz * power
      if (hz >= 1500) high += power
    }
  }
  if (edges.length)
    return {
      centerHz: Math.round(moment / total) || 0,
      bands: Array.from(bands, (power) => power / (total || 1)),
    }
  return { centerHz: Math.round(moment / total) || 0, '≥1.5k%': round((100 * high) / total) || 0 }
}

// Estimate local pitch via normalized autocorrelation. Reject unvoiced frames.
// The search range is an analysis choice, not a physiological constraint.
export function pitch(samples, rate, rms) {
  const step = Math.max(1, Math.floor(rate / 5000))
  const decimated = new Float64Array(Math.floor(samples.length / step))
  for (let i = 0; i < decimated.length * step; i++)
    decimated[Math.floor(i / step)] += samples[i] / step
  const hz = rate / step
  const width = Math.min(decimated.length, Math.round(0.105 * hz))
  const minLag = Math.max(1, Math.floor(hz / 240))
  const maxLag = Math.min(Math.floor(width / 2), Math.ceil(hz / 20))
  let active = 0
  const pitches = []
  for (
    let start = 0;
    start + width <= decimated.length;
    start += Math.max(1, Math.round(hz * 0.02))
  ) {
    const frame = decimated.subarray(start, start + width)
    const power = frame.reduce((sum, x) => sum + x * x, 0)
    if (power <= width * (0.12 * rms) ** 2) continue
    active++
    const peaks = []
    let previous = 1,
      rising = false
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      let product = 0,
        norm = 0
      for (let j = lag; j < width; j++) {
        const a = frame[j],
          b = frame[j - lag]
        product += a * b
        norm += a * a + b * b
      }
      const correlation = norm ? (2 * product) / norm : 0
      if (rising && correlation < previous) peaks.push([previous, lag - 1])
      rising = correlation > previous
      previous = correlation
    }
    const threshold = Math.max(0.52, ...peaks.map(([score]) => 0.9 * score))
    const fundamental = peaks.find(([score]) => score >= threshold)
    if (fundamental && fundamental[1] >= minLag) pitches.push(hz / fundamental[1])
  }
  pitches.sort((a, b) => a - b)
  const quantile = (p) => Math.round(pitches[Math.round((pitches.length - 1) * p)])
  return {
    'voiced%': Math.round((100 * pitches.length) / active) || 0,
    'F0 Hz (10/50/90%)': pitches.length ? [0.1, 0.5, 0.9].map(quantile).join('/') : 'N/A',
  }
}

// Count 4 ms RMS peaks separated by a fall of at least 8 dB.
export function attacks(samples, rate) {
  const hop = Math.max(1, Math.round(rate * 0.002))
  const envelope = []
  let previous = 0,
    peak = 0
  for (let i = 0; i < samples.length; i += hop) {
    const energy = samples.subarray(i, i + hop).reduce((sum, x) => sum + x * x, 0)
    const value = Math.sqrt(previous + energy)
    envelope.push(value)
    peak = Math.max(peak, value)
    previous = energy
  }
  let count = 0,
    top = 0,
    valley = 0
  for (const value of envelope) {
    if (value < top * 0.398) {
      top = 0
      valley = value
    }
    if (!top && value > Math.max(peak * 0.12, valley / 0.398)) {
      count++
      top = value
    }
    if (top) top = Math.max(top, value)
    else valley = Math.min(valley, value)
  }
  return round((count * rate) / samples.length)
}

const round = (value) => Math.round(value * 10) / 10
const db = (value) => round(20 * Math.log10(value))
export function analyze(path) {
  const { rate, samples } = readMono(path)
  const rms = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
  const peak = samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
  return {
    file: basename(path),
    rmsDBFS: db(rms),
    crestDB: rms ? db(peak / rms) : 0,
    fullScale: samples.reduce((sum, x) => sum + Number(x === -1 || x === 32767 / 32768), 0),
    dcDBFS: db(Math.abs(samples.reduce((sum, x) => sum + x, 0) / samples.length)),
    edgeDBFS: db(Math.max(Math.abs(samples[0]), Math.abs(samples.at(-1)))),
    'attacks/s': attacks(samples, rate),
    ...pitch(samples, rate, rms),
    ...spectrum(samples, rate),
  }
}
