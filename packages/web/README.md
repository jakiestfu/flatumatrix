# @flatumatrix/web

Play Flatumatrix in the browser using the same Web Audio adapter as the Fluid Acoustics Research Terminal (F.A.R.T.).

## Play a sound

Call `play` from a click or key handler on HTTPS or localhost.

```sh
pnpm add @flatumatrix/web
```

```ts
import { play } from '@flatumatrix/web'

document.querySelector('button')?.addEventListener('click', () => {
  void play('trumpet', { duration: 0.8, volume: 0.4 })
})
```

`play(preset, options)` streams the preset through Web Audio and resolves after its room tail. Overlapping calls share the running audio context when using the default processor. Each sound ends independently, and the last one closes the context. The first argument also accepts a settings object from the lab. The second accepts any patch overrides, an optional AbortSignal in `signal`, a telemetry callback in `onframe` and a custom `processorUrl` for bundlers that serve the worklet separately. An aborted call rejects with the signal's reason.

```ts
import { play } from '@flatumatrix/web'

const controller = new AbortController()
const playback = play('trumpet', {
  duration: 2,
  volume: 0.45,
  modulation: { volume: { shape: 'fade', depth: 0.45, period: 0.6 } },
  signal: controller.signal,
})
// A stop button can call controller.abort().
await playback
```

## Half-speed playback

Use `playbackRate: 0.5` to hear the complete sound, including the room decay, at half speed and one octave lower. The default rate is `1`.

```ts
import { play } from '@flatumatrix/web'

await play('wet', { playbackRate: 0.5 })
```

For a live instrument, call `synth.setPlaybackRate(0.5)` during playback and `synth.setPlaybackRate(1)` to resume normal speed. The rate applies to subsequent notes until changed. Telemetry reports source time and frequencies. Captured audio includes the speed changes.

## Fade the whole room

The lab uses a single timed note for its moisture alarm. Rise takes the current mix (45% by default) to 100% in four seconds. After 1.5 seconds at full mix, Fade reduces the output over the final two seconds. Volume includes the room return. The `play` promise also waits for the remaining silent room tail.

```ts
import { play } from '@flatumatrix/web'

await play('wet', {
  duration: 7.5, pulses: 1, volume: 0.4,
  space: 'longHall', reverb: 0.45, reverbDecay: 1,
  modulation: {
    reverb: { shape: 'rise', depth: 0.55, period: 4 },
    volume: { shape: 'fade', depth: 0.4, period: 2 },
  },
})
```

## Advanced instrument controls

For held notes and live edits, install `@flatumatrix/core` alongside the web package. Pass an AudioContext owned by your app. Call the following from a user gesture.

```js
import { createInstrument } from '@flatumatrix/web'
import { presets } from '@flatumatrix/core'

const context = new AudioContext({ sampleRate: 48000 })
await context.resume()
const synth = await createInstrument(context)
synth.node.connect(context.destination)
synth.onended = () => console.log('Finished')
synth.play({ ...presets.flutter, seed: 78 })
setTimeout(() => synth.set({ tension: 0.6, wetness: 0.2 }), 200)
```

Each instrument has one voice. Calling play again replaces it. Create multiple instruments for overlapping releases. The processor registers once per context. Attach `onframe` before play to opt into approximately 60 model snapshots per second. Use `stop()` to interrupt, `dispose()` when finished, then close the context if your application owns it. The completion callback runs only on natural completion.

The module resolves a bundled processor relative to its own URL. If the bundler rewrites that URL, copy the exported `@flatumatrix/web/processor.js` to a same-origin static URL and pass that URL as the second argument to `createInstrument`. With Vite, importing that file with a `?url` suffix also works. No server-side audio processing is required.

For a held gesture use `synth.hold(presets.rockBottom)` on key down, `synth.set({ tension: 0.32 })` while sounding, then `synth.release()` on key up. Use `release(true)` for taps that should finish their pressure envelope. Release also works on multi-pulse gestures. Call `stop()` if the page loses focus while holding a key. The normal completion callback includes room decay.

Set `instrument.onchunk = samples => chunks.push(samples)` before starting to capture output from the worklet. The mono Float32Array chunks arrive at the context rate, including live edits, sustain and the actual decay. Concatenate them in order when `onended` fires and pass the result to `encodeWav(samples, context.sampleRate)`. Clear the accumulation on retrigger or stop. Leave onchunk null to avoid capture. Each start fixes the room geometry with `space`. Mix, brightness, decay and viscosity can change with `set`.

## Hold and release

The lab's Auto Tension control uses the audio clock, `modulationAt` and live updates. This simplified version uses a button and starts climbing one second into a hold. The original patch stays unchanged.

```ts
import { modulationAt, presets } from '@flatumatrix/core'
import { createInstrument } from '@flatumatrix/web'

const button = document.querySelector('button')!
const context = new AudioContext()
const synth = await createInstrument(context)
synth.node.connect(context.destination)
const patch = { ...presets.trumpet, seed: 37 }
const rise = { shape: 'rise', depth: 1, period: 12.5 } as const

button.onpointerdown = (event) => {
  button.setPointerCapture(event.pointerId)
  void context.resume()
  synth.onframe = ({ time }) => {
    if (time <= 1) return
    const offset = modulationAt(rise, time - 1, patch.seed, 'tension')
    synth.set({ tension: Math.min(1, patch.tension + offset) })
  }
  synth.hold(patch)
}
button.onlostpointercapture = () => {
  synth.onframe = null
  synth.release()
}
```

The optional core modulation map works for both play and hold. Replace it during playback with `synth.set({ modulation: next })` or clear it with `synth.set({ modulation: {} })`. The starting room stays the base for any automated space blend. Snapshots include `tension`, `meanFlow` and `meanOpening` over the preceding audio window as well as instantaneous controls.
