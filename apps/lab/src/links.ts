import {
  defaults,
  presets,
  settings,
  spaces,
  type Modulation,
  type Patch,
  type Lane,
  type Preset,
  type Settings,
  type Space,
} from '@flatumatrix/core'
import { topPresets } from './bank.ts'

export const keys = Object.keys(defaults) as (keyof Settings)[]
// The listening room belongs to the console. Keep the core presets dry.
const roomKeys = ['space', 'reverb', 'reverbTone', 'reverbDecay'] as const
export const portaPottyMix = 0.45
export function labPreset(id: Preset, previous?: Patch): Patch {
  const next = settings({
    ...presets[id],
    space: 'studio',
    reverb: portaPottyMix,
    reverbDecay: 0.5,
    reverbTone: spaces.studio.tone,
  })
  if (!previous) return next
  const motion: Modulation = { ...next.modulation }
  for (const k of roomKeys) {
    if (k === 'space') next.space = previous.space
    else next[k] = previous[k]
    const lane = previous.modulation?.[k]
    if (lane) motion[k] = lane
  }
  if (Object.keys(motion).length) next.modulation = motion
  return next
}
export function decode(search: string) {
  const q = new URLSearchParams(search)
  const id = q.get('preset')
  const preset = id && Object.hasOwn(presets, id) ? (id as Preset) : topPresets[0]
  const config = labPreset(preset)
  for (const key of keys) {
    const mod = q.get('m.' + key)
    if (mod === 'off') {
      if (config.modulation) delete config.modulation[key]
    } else if (mod) {
      const [shape, depth, period, ...extra] = mod.split('_')
      if (!extra.length)
        try {
          const lane = {
            shape: shape as Lane['shape'],
            depth: Number(depth),
            period: Number(period),
          }
          const checked = settings({ modulation: { [key]: lane } }).modulation
          if (checked) config.modulation = { ...config.modulation, ...checked }
        } catch {
          /* Discard malformed lanes independently. */
        }
    }
    const raw = q.get(key)
    if (!raw?.trim()) continue
    if (key === 'space') {
      if (Object.hasOwn(spaces, raw)) config.space = raw as Space
      continue
    }
    if (!/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) continue
    const v = Number(raw)
    try {
      settings({ [key]: v })
      config[key] = v
    } catch {
      /* Ignore just the invalid control. */
    }
  }
  if (config.modulation && !Object.keys(config.modulation).length) delete config.modulation
  return {
    preset,
    config,
    autoTension: q.get('autoTension') !== '0',
    explicit: !id && keys.some((k) => q.has(k) || q.has('m.' + k)),
  }
}

export function encode(preset: Preset, config: Patch, explicit = false, autoTension = true) {
  const q = new URLSearchParams()
  if (!explicit) q.set('preset', preset)
  if (!autoTension) q.set('autoTension', '0')
  const base = labPreset(preset)
  for (const key of keys) if (explicit || config[key] !== base[key]) q.set(key, String(config[key]))
  for (const key of keys) {
    const lane = config.modulation?.[key]
    const original = explicit ? undefined : base.modulation?.[key]
    if (!lane && original) q.set('m.' + key, 'off')
    if (
      lane &&
      (lane.shape !== original?.shape ||
        lane.depth !== original.depth ||
        lane.period !== original.period)
    )
      q.set('m.' + key, [lane.shape, lane.depth, lane.period].join('_'))
  }
  return '?' + q
}

// Push once per gesture. Commit its final value on release so a long drag
// cannot flood session history or exhaust browser history-write quotas.
export function urlEditor() {
  let gesture = ''
  let pending = ''
  function commit(query: string, replace = false) {
    if (location.search === query) return
    history[replace ? 'replaceState' : 'pushState'](
      null,
      '',
      location.pathname + query + location.hash,
    )
  }
  function cancel() {
    gesture = ''
    pending = ''
  }
  function finish() {
    if (pending) commit(pending, true)
    cancel()
  }
  return {
    cancel,
    finish,
    write(query: string, control = '') {
      if (control && gesture === control) {
        if (control === 'seed') commit(query, true)
        else pending = query
        return
      }
      finish()
      if (location.search === query) return
      commit(query)
      gesture = control
    },
  }
}
