import { Voice, type Settings } from '@flatumatrix/core'

self.onmessage = ({ data }: MessageEvent<Settings>) => {
  const voice = new Voice(data)
  const samples = new Float32Array(voice.length)
  const frames = [voice.inspect()]
  for (let i = 0; i < samples.length; i += 24) {
    voice.process(samples.subarray(i, i + 24))
    frames.push(voice.inspect())
  }
  const bins = 1000
  let peak = 0,
    power = 0
  const points = Array.from({ length: bins }, (_, j) => {
    let lo = 0,
      hi = 0
    const end = Math.floor((samples.length * (j + 1)) / bins)
    for (let i = Math.floor((samples.length * j) / bins); i < end; i++) {
      const v = samples[i]
      power += v * v
      lo = Math.min(v, lo)
      hi = Math.max(v, hi)
    }
    peak = Math.max(peak, hi, -lo)
    return {
      t: j / (bins - 1),
      pressure: frames[Math.round((j * (frames.length - 1)) / (bins - 1))].pressure,
      wave: [lo, hi],
    }
  })
  // Start at an open phase near the attack, before the room tail.
  const sourceFrames = Math.floor(voice.sourceLength / 24)
  let cursor = Math.floor(sourceFrames * 0.15)
  for (let i = cursor + 1; i < sourceFrames * 0.27; i++) {
    if (frames[i].flow > frames[cursor].flow) cursor = i
  }
  self.postMessage(
    {
      cursor: cursor / (frames.length - 1),
      samples,
      points,
      frames,
      peak,
      rms: Math.sqrt(power / samples.length),
      duration: samples.length / 48000,
    },
    { transfer: [samples.buffer] },
  )
}
