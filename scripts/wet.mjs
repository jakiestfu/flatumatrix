// Previously known liquids are for tuning. Evaluate new recordings after freezing the model.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { presets, render, encodeWav } from '@flatumatrix/core'
import { load, edges, summary, matches, reel } from '../packages/cli/compare.mjs'
const read = (name) => JSON.parse(readFileSync('references/' + name + '.json'))
const known = read('manifest'),
  baseline = read('wet-0.3')
const blind = process.argv.includes('blind')
const clips = blind ? read('wet-blind') : known.filter((m) => m.wet)
const author = (m) => decodeURIComponent(m.source.split('/')[4]).toLowerCase()
const path = (m) => 'references/' + m.group + '/' + m.id + '.wav'
if (JSON.stringify(edges) !== JSON.stringify(baseline.edges))
  throw Error('Band definitions changed')
const seen = new Set(known.map(author))
if (blind) {
  if (new Set([...known, ...clips].map((m) => m.sha256)).size !== known.length + clips.length)
    throw Error('Duplicate audio')
  if (clips.some((m) => m.newUploader === seen.has(author(m))))
    throw Error('Incorrect uploader flag')
}
const files = new Map(clips.map((m) => [path(m), m]))
const refs = clips.flatMap((m) => {
  const file = path(m)
  if (createHash('sha256').update(readFileSync(file)).digest('hex') !== m.sha256)
    throw Error('Changed WAV ' + file)
  return load(file)
})
const root = 'samples/wet'
const label = blind ? 'blind' : 'development'
const { bank, seeds } = baseline
function generate(config, dir) {
  mkdirSync(root + '/' + dir, { recursive: true })
  return seeds.map((seed) =>
    bank.flatMap((name) => {
      const file = root + '/' + dir + '/' + name + '-' + seed + '.wav'
      writeFileSync(file, encodeWav(render({ ...config[name], seed })))
      return load(file)
    }),
  )
}
const versions = {
  v03: baseline.renders,
  fixed: generate(baseline.settings, 'fixed'),
  current: generate(presets, 'current'),
}
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length
const four = bank.slice(0, 4)
const filters = {
  all: () => true,
  ...(blind
    ? {
        newUploader: (m) => m.newUploader,
        previousUploader: (m) => !m.newUploader,
        withoutUncertain: (m) => !m.uncertain,
      }
    : {}),
}
const results = [],
  detail = {}
for (const [subset, filter] of Object.entries(filters)) {
  const target = refs.filter((r) => filter(files.get(r.file)))
  for (const size of [4, 6]) {
    const key = subset + size
    const trials = {}
    for (const [version, runs] of Object.entries(versions)) {
      trials[version] = runs.map((run) => {
        const takes =
          size === 6 ? run : run.filter((t) => four.includes(t.file.split('/').pop().split('-')[0]))
        const groups = Object.groupBy(matches(target, takes), (r) => author(files.get(r.ref.file)))
        const byCreator = Object.fromEntries(
          Object.entries(groups).map(([name, xs]) => [name, summary(xs).meanNearest]),
        )
        return {
          byCreator,
          forward: mean(Object.values(byCreator)),
          reverse: summary(matches(takes, target)).meanNearest,
        }
      })
    }
    detail[key] = trials
    for (const direction of ['forward', 'reverse']) {
      const averages = Object.fromEntries(
        Object.entries(trials).map(([v, xs]) => [v, +mean(xs.map((x) => x[direction])).toFixed(4)]),
      )
      results.push({
        subset,
        size,
        direction,
        ...averages,
        improvement: +(100 * (1 - averages.current / averages.v03)).toFixed(1),
      })
    }
  }
}
console.table(results)
const rows = matches(refs, versions.current[0])
const index = reel(
  rows.map((r) => [r.ref, r.take]),
  root + '/' + label + '.wav',
)
writeFileSync(
  root + '/' + label + '.json',
  JSON.stringify({ bank, seeds, results, detail, index, rows }, null, 2) + '\n',
)
writeFileSync(root + '/CREDITS.md', readFileSync('references/CREDITS.md'))
console.log(label, clips.length, 'files', refs.length, 'events')
