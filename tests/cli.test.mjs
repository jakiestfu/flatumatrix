import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { settings, presets, encodeWav, render } from '@flatumatrix/core'
import { analyze } from '../packages/cli/acoustics.mjs'
const run = (...args) =>
  execFileSync(process.execPath, ['packages/cli/flatumatrix.mjs', ...args], { encoding: 'utf8' })

test('JSON and CLI sweeps reproduce core renders without browser APIs', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'flatumatrix-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const config = settings({ ...presets.sputter, reverb: 0.2, seed: 0 })
  const input = join(dir, 'config.json'),
    file = join(dir, 'take.wav')
  writeFileSync(input, JSON.stringify(config))
  run('--config', input, '--out', file)
  assert.deepEqual(readFileSync(file), Buffer.from(encodeWav(render(config))))
  assert.match(run('--measure', file), /take.wav/)
  const batch = join(dir, 'sweep')
  run('airy', '--rate', '44100', '--sweep', 'pressure:0:1:3', '--out', batch)
  assert.equal(readdirSync(batch).length, 3)
  assert.deepEqual(
    readFileSync(join(batch, 'airy-002-pressure-0.5.wav')),
    Buffer.from(encodeWav(render({ ...presets.airy, pressure: 0.5 }, 44100), 44100)),
  )
})
test('default regimes remain distinct in offline diagnostics', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'flatumatrix-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  run('--all', '--out', dir)
  const rows = Object.fromEntries(
    Object.keys(presets).map((k) => [k, analyze(join(dir, k + '.wav'))]),
  )
  for (const row of Object.values(rows)) {
    assert.equal(row.fullScale, 0)
    assert.equal(row.edgeDBFS, -Infinity)
    assert(row.rmsDBFS > -45)
  }
  assert(rows.airy.centerHz > rows.trumpet.centerHz * 2)
  assert(rows.trumpet['voiced%'] > 80)
  assert(rows.wet['voiced%'] < 50)
  assert(rows.clappy.crestDB > rows.trumpet.crestDB + 3)
})

test('lab shell examples reproduce presets, room overrides, customized and cleared lanes', async (t) => {
  const { examples, install } = await import('../apps/lab/src/examples.ts')
  const { decode } = await import('../apps/lab/src/links.ts')
  const dir = mkdtempSync(join(tmpdir(), 'flatumatrix-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const query of [
    'preset=bellows',
    'preset=squeaker&m.tension=off&m.seal=off&reverb=0',
    'preset=wet&space=chamber&reverbTone=0.48&seed=0&m.wetness=rise_0.15_1.5&m.tension=bell_0.26_0.51',
  ]) {
    const { preset, config } = decode(query)
    const { CLI } = examples(preset, config, 'pnpm')
    // Parse the generated flags without invoking a shell or playing sound.
    const [first, ...lines] = CLI.split(' &&')[0].split('\\\n')
    assert.equal(first.trim(), 'pnpm exec flatumatrix ' + preset)
    const args = lines.flatMap((line) => {
      const [flag, value] = line.trim().split(' ')
      return [flag, flag === '--out' ? join(dir, value) : value.replace(/^'|'$/g, '')]
    })
    run(preset, ...args)
    assert.deepEqual(
      readFileSync(join(dir, preset + '.wav')),
      Buffer.from(encodeWav(render(config))),
    )
  }
  assert.match(install('CLI', 'pnpm'), /^pnpm add @flatumatrix\/cli@/)
  assert.match(install('TypeScript', 'npm'), /^npm install @flatumatrix\/web@/)
})

test('stream writes only WAV bytes with the exact patch, rate, volume and tail', async () => {
  const { examples } = await import('../apps/lab/src/examples.ts')
  const { labPreset } = await import('../apps/lab/src/links.ts')
  const input = labPreset('ignition')
  const { CLI, TypeScript } = examples('ignition', input, 'pnpm', true)
  assert.match(CLI, /--stream$/)
  assert.doesNotMatch(CLI, /afplay|--out/)
  assert.match(TypeScript, /await play\('ignition'/)
  assert.doesNotMatch(TypeScript, /createInstrument|AudioContext|synth/)
  const args = [
    'packages/cli/flatumatrix.mjs',
    'ignition',
    '--reverb',
    String(input.reverb),
    '--stream',
    '--rate',
    '24000',
  ]
  const { status, stdout, stderr } = spawnSync(process.execPath, args)
  assert.equal(status, 0)
  assert.equal(stderr.length, 0)
  assert(
    stdout.equals(Buffer.from(encodeWav(render(input, 24000), 24000))),
    'stream differs from the offline WAV',
  )
  for (const conflict of [
    ['--all'],
    ['--stats'],
    ['--out', 'test.wav'],
    ['--sweep', 'seal:0:1:2'],
  ]) {
    const bad = spawnSync(process.execPath, [...args, ...conflict])
    assert.notEqual(bad.status, 0)
    assert.equal(bad.stdout.length, 0)
  }
})
