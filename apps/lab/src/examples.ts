import {
  defaults,
  presets,
  settings,
  type Settings,
  type Patch,
  type Preset,
} from '@flatumatrix/core'
import core from '../../../packages/core/package.json' with { type: 'json' }
import web from '../../../packages/web/package.json' with { type: 'json' }
import cli from '../../../packages/cli/package.json' with { type: 'json' }

export type Language = 'CLI' | 'TypeScript'
export type Manager = 'pnpm' | 'npm'
export const engine = core.name + '@' + core.version

export function install(language: Language, manager: Manager) {
  const action = manager === 'pnpm' ? 'pnpm add' : 'npm install'
  const packages = language === 'CLI' ? [cli] : [web]
  return [action, ...packages.map((p) => p.name + '@' + p.version)].join(' ')
}

const keys = Object.keys(defaults) as (keyof Settings)[]
export function examples(id: Preset, patch: Patch, manager: Manager, stream = false) {
  const base = settings(presets[id])
  const flags: string[] = []
  const properties: string[] = []
  for (const key of keys) {
    const value = patch[key]
    // The CLI picks room-specific brightness on a space override. Preserve
    // an explicit return to the original brightness in that case too.
    if (value !== base[key] || (key === 'reverbTone' && patch.space !== base.space)) {
      flags.push('--' + key + ' ' + value)
      properties.push(key + ': ' + JSON.stringify(value))
    }
  }
  const lanes = patch.modulation ?? {}
  const original = base.modulation ?? {}
  if (
    keys.some((key) => {
      const a = lanes[key],
        b = original[key]
      return a?.shape !== b?.shape || a?.period !== b?.period || a?.depth !== b?.depth
    })
  ) {
    // Only settings validated by the engine reach the command. A lane map
    // replaces the preset's map, including an intentional empty object.
    flags.push("--modulation '" + JSON.stringify(lanes) + "'")
    properties.push('modulation: ' + JSON.stringify(lanes, null, 2))
  }
  const file = id + '.wav'
  const bin = Object.keys(cli.bin)[0]
  const run = manager === 'pnpm' ? 'pnpm exec' : 'npx'
  const command = [
    run + ' ' + bin + ' ' + id,
    ...flags,
    stream ? '--stream' : '--out ' + file,
  ].join(' \\\n  ')
  const args = properties.join(',\n').replaceAll('\n', '\n  ')
  const overrides = properties.length ? ', {\n  ' + args + '\n}' : ''
  return {
    CLI: stream ? command : command + ' &&\n  afplay ' + file,
    TypeScript: `import { play } from '${web.name}'

await play('${id}'${overrides})`,
  }
}
