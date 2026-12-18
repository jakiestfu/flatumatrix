import {
  presets,
  type Preset,
  settings,
  type Patch,
  type Modulation,
  type Controls,
  type Voice,
} from '@flatumatrix/core'
import { processorName, type Command } from './messages.js'

const registrations = new WeakMap<BaseAudioContext, Promise<void>>()

export type PlaybackRate = 0.5 | 1
function checkRate(value: PlaybackRate) {
  if (value !== 1 && value !== 0.5) throw new RangeError('Playback rate must be 0.5 or 1')
}

export interface Instrument {
  /** Mono output, initially disconnected. Routing and context lifetime belong to the caller. */
  readonly node: AudioWorkletNode
  /** Start a release, replacing any current voice. */
  play(input?: Partial<Patch>): void
  /** Start a sustained release using live controls. */
  hold(input?: Partial<Patch>): void
  /** Fade out, or finish the pressure envelope when finish is true. */
  release(finish?: boolean): void
  /** Switch between normal and half speed without restarting the voice. */
  setPlaybackRate(rate: PlaybackRate): void
  /** Change timbre on the current release. Duration, pulses and seed are fixed at start. */
  set(patch: Partial<Controls> & { modulation?: Modulation }): void
  stop(): void
  /** Set before play for ~60 Hz snapshots, including interval averages for fast openings. */
  onframe:
    ((state: ReturnType<Voice['inspect']> & ReturnType<Voice['readFlowWindow']>) => void) | null
  /** Optional blocks of the actual mono output, delivered before onended.
   * Set before starting. An interrupted voice may leave a partial take. */
  onchunk: ((samples: Float32Array) => void) | null
  /** Called on natural completion, including the room decay. */
  onended: (() => void) | null
  dispose(): void
}

/** Register once per context. Supply a URL if your bundler serves worklets separately. */
export async function createInstrument(
  context: BaseAudioContext,
  processorUrl?: string | URL,
): Promise<Instrument> {
  if (!context.audioWorklet)
    throw new Error('AudioWorklet requires HTTPS or localhost and a supporting browser.')
  if (context.sampleRate < 22050 || context.sampleRate > 192000)
    throw new RangeError('Unsupported sample rate')
  let registered = registrations.get(context)
  if (!registered) {
    registered = context.audioWorklet
      .addModule(processorUrl ?? new URL('./processor.js', import.meta.url))
      .catch((error) => {
        registrations.delete(context)
        throw error
      })
    registrations.set(context, registered)
  }
  await registered
  const node = new AudioWorkletNode(context, processorName, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  })
  let id = 0,
    disposed = false
  function send(command: Command) {
    if (disposed) throw new Error('Instrument disposed')
    node.port.postMessage(command)
  }
  function start(input: Partial<Patch> | undefined, held: boolean) {
    const values = settings(input)
    send({
      type: 'start',
      held,
      id: ++id,
      capture: !!instrument.onchunk,
      observe: !!instrument.onframe,
      settings: values,
    })
  }
  const instrument: Instrument = {
    node,
    onended: null,
    onframe: null,
    onchunk: null,
    play(input) {
      start(input, false)
    },
    hold(input) {
      start(input, true)
    },
    release(finish = false) {
      send({ type: 'release', finish })
    },
    setPlaybackRate(value) {
      checkRate(value)
      send({ type: 'rate', value })
    },
    set(patch) {
      settings(patch)
      send({ type: 'set', patch })
    },
    stop() {
      id++
      send({ type: 'stop' })
    },
    dispose() {
      if (disposed) return
      send({ type: 'dispose' })
      disposed = true
      instrument.onended = null
      instrument.onframe = null
      instrument.onchunk = null
      node.port.onmessage = null
      node.port.close()
      node.disconnect()
    },
  }
  node.port.onmessage = (event) => {
    if (event.data === id) instrument.onended?.()
    else if (event.data.id === id) {
      if (event.data.chunk) instrument.onchunk?.(event.data.chunk)
      else instrument.onframe?.(event.data.frame)
    }
  }
  return instrument
}

export type PlayOptions = Partial<Patch> & {
  playbackRate?: PlaybackRate
  signal?: AbortSignal
  onframe?: Instrument['onframe']
  processorUrl?: string | URL
}

// Overlapping calls (e.g. a sound with short notification cues) share the
// unlocked device and worklet registration. A pending autoplay attempt must
// never prevent a fresh user gesture from opening audio.
let output: { context: AudioContext; users: number } | undefined
function acquireOutput(processorUrl?: string | URL) {
  if (!processorUrl && output?.context.state === 'running') {
    output.users++
    return output
  }
  const device = { context: new AudioContext({ sampleRate: 48000 }), users: 1 }
  if (!processorUrl) output = device
  return device
}

/** Play a preset or patch once. Call from a user gesture to unlock browser audio.
 * Resolves after the room tail. Abort with an optional AbortController. */
export async function play(
  sound: Preset | Partial<Patch> = 'trumpet',
  options: PlayOptions = {},
): Promise<void> {
  const { signal, onframe, processorUrl, playbackRate = 1, ...overrides } = options
  signal?.throwIfAborted()
  checkRate(playbackRate)
  if (typeof sound === 'string' && !Object.hasOwn(presets, sound))
    throw new RangeError('Unknown preset ' + sound)
  const patch = settings({ ...(typeof sound === 'string' ? presets[sound] : sound), ...overrides })
  const device = acquireOutput(processorUrl)
  const { context } = device
  let instrument: Instrument | undefined
  let abort: () => void
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal?.reason)
    signal?.addEventListener('abort', abort, { once: true })
  })
  try {
    // A blocked resume may remain pending until user interaction. Cancellation
    // must also close that context, so it can never unexpectedly play later.
    await Promise.race([context.resume(), cancelled])
    instrument = await Promise.race([createInstrument(context, processorUrl), cancelled])
    const voice = instrument
    voice.node.connect(context.destination)
    voice.onframe = onframe ?? null
    if (playbackRate !== 1) voice.setPlaybackRate(playbackRate)
    const finished = new Promise<void>((resolve, reject) => {
      voice.node.onprocessorerror = () => reject(new Error('Audio processing failed'))
      voice.onended = resolve
    })
    voice.play(patch)
    await Promise.race([finished, cancelled])
    // Let the device consume its last queued audio block before closing.
    await new Promise((resolve) =>
      setTimeout(resolve, 1000 * (context.baseLatency + context.outputLatency || 0.05)),
    )
  } finally {
    signal?.removeEventListener('abort', abort!)
    instrument?.dispose()
    if (--device.users === 0) {
      if (output === device) output = undefined
      await context.close()
    }
  }
}
