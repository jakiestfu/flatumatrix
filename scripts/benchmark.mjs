// Frozen seed list and 16 common presets. See references/README.md for split history.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { presets, render, encodeWav } from '@flatumatrix/core'
import { load, matches, summary, edges, reel } from '../packages/cli/compare.mjs'
const root = 'samples/comparison'
const manifest = JSON.parse(readFileSync('references/manifest.json'))
const group = process.argv[2] ?? 'development'
const expanded = ['expanded', 'unseen', 'validation', 'wetcheck'].includes(group)
if (!expanded && !['development', 'holdout'].includes(group))
  throw Error('Use development, holdout, expanded, unseen, validation or wetcheck')
const metadata = new Map(manifest.map((m) => [join('references', m.group, m.id + '.wav'), m]))
const uploader = (m) => decodeURIComponent(m.source.split('/')[4]).toLowerCase()
for (const split of ['unseen', 'validation']) {
  // The later wet-only follow-up intentionally reuses one validation contributor.
  const known = manifest.filter((m) => m.group !== split && m.group !== 'wetcheck')
  if (
    manifest.some(
      (m) =>
        m.group === split &&
        known.some((x) => x.sha256 === m.sha256 || uploader(m) === uploader(x)),
    )
  )
    throw Error('Unseen split overlaps a known uploader or recording')
}
if (new Set(manifest.map((m) => m.sha256)).size !== manifest.length)
  throw Error('Duplicate recording')
const refs = manifest
  .filter((m) => m.group === group)
  .flatMap((m) => {
    const file = join('references', m.group, m.id + '.wav')
    if (createHash('sha256').update(readFileSync(file)).digest('hex') !== m.sha256)
      throw Error('Reference fingerprint changed: ' + file)
    return load(file)
  })
mkdirSync(root, { recursive: true })
const seeds = [37, 127, 809]
const baseline = JSON.parse(
  readFileSync(expanded ? 'references/baseline-0.2.json' : 'references/baseline.json'),
)
const fixed = process.argv.includes('--fixed')
if (fixed && !baseline.settings) throw Error('Use --fixed with a v0.2 baseline')
const trial = process.argv.includes('--trial')
if (trial && fixed) throw Error('Choose either --trial or --fixed')
const prefix = fixed ? 'fixed-' : trial ? 'trial-' : ''
const label = group + (prefix ? '-' + prefix.slice(0, -1) : '')
const trialSettings = JSON.parse(readFileSync('references/validation-settings.json'))
const bank = Object.entries(fixed ? baseline.settings : trial ? trialSettings : presets).filter(
  ([name]) =>
    !['roll', 'glide', 'dribble', 'rockBottom', 'warble', 'ripple', 'splat'].includes(name),
)
const renders = seeds.map((seed) =>
  bank.flatMap(([name, preset]) => {
    const file = join(root, prefix + name + '-' + seed + '.wav')
    const wav = encodeWav(render({ ...preset, seed }))
    writeFileSync(file, wav)
    return load(file)
  }),
)
if (
  JSON.stringify([baseline.seeds, baseline.edges, baseline.bank]) !==
  JSON.stringify([seeds, edges, bank.map(([name]) => name)])
)
  throw Error('Bank, seed or band definitions changed')
const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length
const score = (runs) =>
  runs.map((bank) => {
    const forward = matches(refs, bank),
      reverse = matches(bank, refs)
    const byCreator = Object.groupBy(forward, (r) => uploader(metadata.get(r.ref.file)))
    // A bright noisy clip can be closer to Airy than to any liquid preset.
    // Report restricted-family coverage separately so the two cannot be confused.
    const wetBank = bank.filter((r) =>
      /(?:^|[-/])(wet|gurgle|sputter|crackle)-[0-9]+[.]wav$/.test(r.file),
    )
    const wetRefs = refs.filter((r) => metadata.get(r.file).wet)
    const wetRows = wetRefs.length && wetBank.length ? matches(wetRefs, wetBank) : []
    function subset(predicate, candidates = forward) {
      const rows = candidates.filter((r) => predicate(r.ref))
      if (!rows.length) return null
      return mean(
        Object.values(Object.groupBy(rows, (r) => uploader(metadata.get(r.ref.file)))).map(
          (group) => summary(group).meanNearest,
        ),
      )
    }
    return {
      sustained: subset((r) => r.features.seconds >= 0.75),
      wetOnly: subset(() => true, wetRows),
      wet: subset((r) => metadata.get(r.file).wet === true),
      byCreator: Object.fromEntries(
        Object.entries(byCreator).map(([key, rows]) => [key, summary(rows).meanNearest]),
      ),
      reference: mean(Object.values(byCreator).map((rows) => summary(rows).meanNearest)),
      bank: summary(reverse).meanNearest,
    }
  })
const before = score(baseline.renders),
  after = score(renders)
const results = ['reference', 'bank', 'sustained', 'wet', 'wetOnly']
  .filter((k) => before[0][k] !== null)
  .map((key) => {
    const base = mean(before.map((r) => r[key])),
      now = mean(after.map((r) => r[key]))
    return {
      direction: {
        reference: 'Reference → bank',
        bank: 'Bank → reference',
        sustained: '≥750 ms → bank',
        wet: 'Wet-labelled → bank',
        wetOnly: 'Wet-labelled → liquid',
      }[key],
      baseline: +base.toFixed(4),
      current: +now.toFixed(4),
      reductionPercent: +(100 * (1 - now / base)).toFixed(1),
    }
  })
console.table(results)
const rows = matches(refs, renders[0])
const index = reel(
  rows.map((row) => [row.ref, row.take]),
  join(root, label + '.wav'),
)
writeFileSync(
  join(root, label + '.json'),
  JSON.stringify(
    {
      group,
      fixed,
      trial,
      baseline: baseline.version,
      seeds,
      edges,
      results,
      before,
      after,
      index,
      rows,
    },
    null,
    2,
  ) + '\n',
)
console.log(group, refs.length, 'events. Detailed JSON and matched WAV in', root)

writeFileSync(join(root, 'CREDITS.md'), readFileSync('references/CREDITS.md'))
