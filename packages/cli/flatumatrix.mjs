#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { once } from 'node:events'
import { parseArgs } from 'node:util'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { streamWav, render, settings, defaults, encodeWav, presets } from '@flatumatrix/core'
import { fit } from './fit.mjs'
import { compare } from './compare.mjs'
import { analyze } from './acoustics.mjs'

const help =
  `flatumatrix [preset] [--out take.wav] [--rate 48000] [--stats]
  --stream                       Play via ffplay in a terminal, pipe WAV on stdout otherwise
  --list                         Show available presets
  --all --out samples            Render every preset
  --config settings.json         Load overrides, including lab JSON
  --modulation JSON              Replace modulation lanes ({} clears them)
  --sweep tension:0.1:0.9:5      Render five evenly spaced values into --out directory
  --fit REF.wav                  Search settings [--event 1] [--trials 96] [--seed 37] [--out folder]
  --compare REF SYNTH [...]      Compare WAVs or folders [--json report.json] [--reel pairs.wav]
  --measure file.wav [...]       Analyze existing mono PCM16 files
  --stats                        Analyze newly rendered files
  --space studio|chamber|longHall
  --seed N --duration SECONDS --pulses N
  Unit interval flags: ` +
  Object.keys(defaults)
    .filter((k) => !['seed', 'duration', 'pulses', 'space'].includes(k))
    .map((k) => '--' + k)
    .join(' ')

function numeric(value) {
  if (!String(value).trim() || !Number.isFinite(Number(value)))
    throw new Error('Expected numeric value, got ' + value)
  return Number(value)
}
async function stream(input, rate) {
  const blocks = streamWav(input, rate)
  if (!process.stdout.isTTY) {
    try {
      await pipeline(blocks, process.stdout)
    } catch (error) {
      if (error.code !== 'EPIPE') throw error
    }
    return
  }
  const player = spawn(
    'ffplay',
    ['-nodisp', '-autoexit', '-loglevel', 'error', '-f', 'wav', '-i', 'pipe:0'],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  try {
    const [[status]] = await Promise.all([once(player, 'close'), pipeline(blocks, player.stdin)])
    if (status !== 0) throw new Error('ffplay stopped before playback completed')
  } catch (error) {
    player.kill()
    if (error.code === 'ENOENT')
      throw new Error(
        'Terminal playback requires ffplay. Install FFmpeg or pipe --stream to a WAV player.',
      )
    throw error
  }
}

async function main() {
  const options = {}
  for (const k of [
    ...Object.keys(defaults),
    'config',
    'modulation',
    'rate',
    'out',
    'sweep',
    'json',
    'reel',
    'event',
    'trials',
  ])
    options[k] = { type: 'string' }
  for (const k of ['stream', 'all', 'stats', 'list', 'measure', 'compare', 'fit', 'help'])
    options[k] = { type: 'boolean' }
  const { values: v, positionals } = parseArgs({ options, allowPositionals: true })
  if (v.help) return console.log(help)
  if (
    v.stream &&
    ['all', 'stats', 'sweep', 'out', 'fit', 'measure', 'compare', 'list', 'json', 'reel'].some(
      (k) => v[k] !== undefined,
    )
  )
    throw new Error('--stream requires a single sound without file or reporting options')
  if (v.list) return console.log(Object.keys(presets).join('  '))
  if (v.fit) return fit(positionals, v)
  if (v.compare) return compare(positionals, v)
  if (v.measure) {
    if (!positionals.length) throw new Error('Supply at least one WAV file')
    return console.table(positionals.map(analyze))
  }
  if (positionals.length > 1 || (v.all && (v.sweep || positionals.length)))
    throw new Error('Choose one preset or --all')
  const name = positionals[0] ?? 'trumpet'
  if (!Object.hasOwn(presets, name)) throw new Error('Unknown preset ' + name + '. Use --list')
  const overrides = v.config ? JSON.parse(readFileSync(v.config, 'utf8')) : {}
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides))
    throw new Error('Expected a JSON object')
  for (const key of Object.keys(overrides))
    if (key !== 'modulation' && !Object.hasOwn(defaults, key))
      throw new Error('Unknown control ' + key)
  if (v.modulation !== undefined) overrides.modulation = JSON.parse(v.modulation)
  for (const key of Object.keys(defaults))
    if (v[key] !== undefined) overrides[key] = key === 'space' ? v[key] : numeric(v[key])
  if (overrides.space !== undefined && overrides.reverbTone === undefined)
    overrides.reverbTone = settings({ space: overrides.space }).reverbTone
  const rate = numeric(v.rate ?? 48000)
  if (v.stream) return stream(settings({ ...presets[name], ...overrides }), rate)
  const jobs = []
  const folder = v.out ?? 'samples'
  if (v.sweep !== undefined) {
    const [key, a, b, n, ...rest] = v.sweep.split(':')
    if (key === 'space' || !Object.hasOwn(defaults, key) || rest.length)
      throw new Error('Use --sweep parameter:start:end:count')
    const start = numeric(a),
      end = numeric(b),
      count = numeric(n)
    if (!Number.isInteger(count) || count < 2 || count > 256) throw new Error('Choose 2–256 steps')
    for (let i = 0; i < count; i++) {
      const value = Number((start + ((end - start) * i) / (count - 1)).toFixed(9))
      const point = ['seed', 'pulses'].includes(key) ? Math.round(value) : value
      const config = settings({ ...presets[name], ...overrides, [key]: point })
      jobs.push([
        join(
          folder,
          name + '-' + String(i + 1).padStart(3, '0') + '-' + key + '-' + point + '.wav',
        ),
        config,
      ])
    }
  } else {
    for (const k of v.all ? Object.keys(presets) : [name]) {
      jobs.push([
        v.all ? join(folder, k + '.wav') : (v.out ?? join('samples', k + '.wav')),
        settings({ ...presets[k], ...overrides }),
      ])
    }
  }
  for (const [path, input] of jobs) {
    const samples = render(input, rate)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, encodeWav(samples, rate))
    console.log(path, (samples.length / rate).toFixed(3) + ' s', rate + ' Hz', 'seed ' + input.seed)
  }
  if (v.stats) console.table(jobs.map(([file]) => analyze(file)))
}
try {
  await main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
