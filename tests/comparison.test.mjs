import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { render, encodeWav, presets } from '@flatumatrix/core'
import { segment, events, distance, matches, summary } from '../packages/cli/compare.mjs'

const cli = (...args) => execFileSync(process.execPath, ['packages/cli/flatumatrix.mjs', ...args])
const fixture = () => render({ ...presets.crackle, duration: 0.22 })
const directory = (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'comparison-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return folder
}

test('split long pauses, keep brief closures and reject silence', () => {
  assert.deepEqual(segment(new Float32Array(4800), 48000), [])
  const pair = new Float32Array(48000)
  pair.set(fixture(), 2400)
  pair.set(fixture(), 24000)
  const cuts = events('pair', pair, 48000)
  assert.equal(cuts.length, 2)
  assert(cuts[0].end < cuts[1].start)
  assert.equal(distance(cuts[0].features, cuts[1].features).score, 0)
})
test('distances are symmetric, insensitive to constant gain, and identify the nearest candidate', () => {
  const ref = events('a', fixture(), 48000)[0]
  const same = events(
    'b',
    fixture().map((x) => x * 0.25),
    48000,
  )[0]
  const other = events('c', render(presets.trumpet), 48000)[0]
  assert.equal(distance(ref.features, same.features).score, 0)
  assert(distance(ref.features, other.features).score > 0)
  assert.deepEqual(distance(ref.features, other.features), distance(other.features, ref.features))
  const rows = matches([ref], [other, same])
  assert.equal(rows[0].take.file, 'b')
  assert.equal(summary(rows).meanNearest, 0)
})
test('CLI outputs a replayable fitted configuration and an indexed pair', (t) => {
  const dir = directory(t)
  const ref = join(dir, 'target.wav'),
    file = join(dir, 'take.wav')
  writeFileSync(ref, encodeWav(fixture()))
  cli('--fit', ref, '--out', dir, '--trials', '21')
  const config = JSON.parse(readFileSync(join(dir, 'settings.json')))
  const report = JSON.parse(readFileSync(join(dir, 'report.json')))
  assert(report.score <= report.initial)
  assert(readFileSync(file).equals(Buffer.from(encodeWav(render(config)))))
  const json = join(dir, 'comparison.json'),
    reel = join(dir, 'listening.wav')
  cli('--compare', ref, file, '--json', json, '--reel', reel)
  const data = JSON.parse(readFileSync(json))
  assert.equal(data.rows[0].score, report.score)
  assert.equal(data.index.length, 2)
  assert(readFileSync(reel).equals(readFileSync(join(dir, 'pair.wav'))))
})
