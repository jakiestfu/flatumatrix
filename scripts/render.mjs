// Keep the in-repo CLI current after DSP edits without invoking tsc on each render.
import { statSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const core = fileURLToPath(new URL('../packages/core/', import.meta.url))
const stale = readdirSync(join(core, 'src')).some((name) => {
  const output = statSync(join(core, 'dist', name.replace(/\.ts$/, '.js')), {
    throwIfNoEntry: false,
  })
  return !output || output.mtimeMs < statSync(join(core, 'src', name)).mtimeMs
})
if (stale) execFileSync('tsc', ['-p', core], { stdio: 'inherit' })
await import('../packages/cli/flatumatrix.mjs')
