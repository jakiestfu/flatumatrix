// Fixed examples spanning periodic, percussive and wet events.
// Each pair is matched in RMS. Fits are demonstrations, separate from evaluation.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { load, reel } from '../packages/cli/compare.mjs'

const groups = []
const cases = [
  [803576, 2],
  [803577, 1],
  [818387, 1],
]
for (const [id, event] of cases) {
  const input = 'references/development/' + id + '.wav'
  const out = 'samples/audition/' + id
  execFileSync(
    process.execPath,
    ['packages/cli/flatumatrix.mjs', '--fit', input, '--event', String(event), '--out', out],
    { stdio: 'inherit' },
  )
  groups.push([load(input)[event - 1], load(out + '/take.wav')[0]])
}
const index = reel(groups, 'samples/audition/pairs.wav')
writeFileSync('samples/audition/pairs.json', JSON.stringify(index, null, 2) + '\n')
