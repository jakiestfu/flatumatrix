# @flatumatrix/core

Flatumatrix synthesizes mono audio in Node or a browser. Its Sphinctron “valve” model turns pressure into pulses of airflow. ESM with TypeScript declarations and no runtime dependencies. All audio comes from the model. A take is reproducible with the same settings, engine version, sample rate and runtime.

## Render a WAV

```sh
pnpm add @flatumatrix/core
```

```js
import { writeFileSync } from 'node:fs'
import { presets, render, encodeWav, morph } from '@flatumatrix/core'

const settings = { ...morph(presets.flutter, presets.rattle, 0.4), seed: 329, reverb: 0.15 }
const samples = render(settings, 48000)
writeFileSync('take.wav', encodeWav(samples, 48000))
```

For a progressive WAV stream, iterate over `streamWav(patch, sampleRate)`. The first chunk is a 44-byte WAV header. Each subsequent chunk holds up to 2,048 frames of mono PCM16. The renderer advances only as the consumer requests blocks.

## Interface

- `settings(partial)` validates and fills missing values from `defaults` (trumpet, seed 37).
- `render(partial?, sampleRate?)` returns mono Float32Array samples. Rates are integer Hz from 22050 through 192000, default 48000.
- `encodeWav(samples, sampleRate?)` returns a Uint8Array containing signed PCM16 audio. Pass the same sample rate to both functions.
- `morph(a, b, amount)` blends controls for amount in [0, 1], retains the first seed, and rounds the pulse count.
- `new Voice(partial?, sampleRate?)` exposes the same renderer for streaming. Read `position`, `sourceLength`, `length` in frames and `done` for completion. Each call to `process(output)` fills a mono Float32Array, zeroes any unused tail and returns the frame count before padding. `set(partialControls)` smooths changes during playback. Enabling reverb adds a tail to length for the rest of that voice. `inspect()` returns a snapshot after the last processed sample.
- For sustained streaming, call `voice.hold()` before processing. While held, length and sourceLength are infinite, so use finite blocks. A single push keeps the oscillator running. Multiple pushes cycle the pressure pattern. Call `voice.releaseHold()` for a 90 ms release (220 ms with Bell, Fade or Pinch) plus any room tail, or `voice.releaseHold(true)` to finish the current nominal envelope. Continue processing until done.
- Types include `Settings`, `Controls` and `Preset`. The engine accepts partial settings, so spread a preset before specifying overrides.

```js
import { Voice, presets } from '@flatumatrix/core'
const voice = new Voice({ ...presets.drone, duration: 2 })
const block = new Float32Array(128)
while (!voice.done) {
  if (voice.position === 24064) voice.set({ tension: 0.76 })
  const frames = voice.process(block)
  // Consume block.subarray(0, frames) before the next iteration.
}
```

## Controls

Continuous controls range from 0 to 1. They are relative sound design parameters.

| Key | Effect |
| --- | --- |
| volume | Linear master gain after the room, from silent at 0 to unity at 1 (default) |
| pressure | Initial driving pressure, loudness and oscillation threshold |
| swell | Moves peak effort later in the push |
| tension | Restoring frequency of the “valve” |
| seal | Resting gap, leakage and likelihood of closure |
| damping | Dissipation of the moving “valve” |
| contact | Strength and sharpness of contact thumps |
| irregularity | Slow drift and cycle-to-cycle variations |
| wetness | Adhesion, intermittent flow and film loading on closure and damped liquid modes on separation |
| muffling | High-frequency attenuation at the outlet |
| oral | Blends in a tongue-like articulation, short jets and oral resonances |
| viscosity | Film drainage, adhesion and pocket release. Has no effect when wetness is zero |
| reverb | Equal-power room mix from dry at 0 to room return alone at 1 |
| reverbDecay | Relative decay, from half to 1.5 times the base RT60. Default 0.5 |
| reverbTone | Return brightness, with a darker high-frequency rolloff at low values |

Per-release settings are duration (0.05–30 seconds before room decay), pulses (integer 1–8) and seed (unsigned 32-bit integer). Time in snapshots is in seconds. The `tension` reading includes live changes, smoothing and modulation. `envelopeTime` follows the nominal envelope while `time` advances continuously. `resonanceHz` is the moving cavity frequency. `film` describes the relative liquid load. `frequencyHz` is the oscillator drive frequency, which can differ from measured pitch. Other fields use relative units. Small gaps, different pressures and abrupt parameter changes can change the oscillation regime. This is a reduced acoustic model with no diagnostic or quantitative physiological interpretation.

In v0.3, `swell` and `oral` default to zero. Existing partial settings still work. TypeScript callers constructing complete Controls or Settings objects should supply both keys or call `settings(partial)`. Use `presets.rockBottom` for a short tongue flutter.

## Spaces and fluid state in v0.4

```js
import { presets, render, encodeWav, spaces, decaySeconds } from '@flatumatrix/core'

const space = 'longHall'
const patch = { ...presets.ripple, space, reverb: 0.55, reverbDecay: 0.5, reverbTone: spaces[space].tone }
const wav = encodeWav(render(patch))
console.log(decaySeconds(space, patch.reverbDecay))
```

Set `space` at voice creation. The choices are `studio` (0.64 s), `chamber` (1.65 s), and `longHall` (4.5 s). The time is the nominal low-frequency 60 dB decay, with extra time allowed for reflection delays and fading. Use `tailSeconds(space, reverbDecay)` for the tail when mix is positive. The legacy `reverbTail` describes the default studio. Live changes extend the allocated tail when necessary. Reducing decay leaves the scheduled end in place. A take created dry has no extra frames unless the room is activated.

The numeric controls support live changes. `settings(partial)` fills the four new fields for older callers. An explicit reverbTone value takes precedence over the room default, including when spreading an existing preset. The model exposes pocket, vent and obstruction in `Voice.inspect()`. Fluid values are relative and the model is a sound design approximation.

## Modulating a voice

A `Patch` contains the ordinary settings plus an optional `modulation` map. Every setting can have one independent lane. The following patch works with `render`, `new Voice`, and the browser instrument's `play` and `hold` methods.

```js
import { presets, render } from '@flatumatrix/core'

const patch = {
  ...presets.trumpet,
  duration: 3,
  modulation: {
    wetness: { shape: 'rise', depth: 0.9, period: 2.4 },
    tension: { shape: 'sine', depth: 0.14, period: 1.73 },
    pressure: { shape: 'drift', depth: 0.22, period: 0.61 },
  },
}
const audio = render(patch)
```

The control clock advances every 128 audio samples and continues through repeated pushes. Controls ramp toward their targets. A live `voice.set({ modulation })` replaces the map. Pass an empty map to clear it. Setting a base control preserves its assignment. The clock starts at note onset. During room decay, automation holds its final targets.

Depth ranges from −1 to 1. Zero bypasses the lane. Period ranges from 0.05 to 60 seconds. Sine, triangle and step oscillate in both directions. Rise and fall travel once and hold. Drift interpolates independently seeded points at each period. Use `modulationAt(lane, seconds, seed, key)` to read the signed offset.

Three shapes follow the pressure envelope. `fade` subtracts depth over the final period with a smooth start and finish. Use it on Volume with depth equal to the initial volume to reach silence, including the room return. `presets.ignition` combines a rising tension lane with closing Seal and fading Volume. `presets.blip` and `presets.handshake` use high-tension oral articulation for one or two short bursts. `pinch` ramps up at the end of the note. On Seal it also shortens the vibrating span as the opening narrows. `presets.squeaker` pairs this with increasing tension. The `bell` shape subtracts depth at the edges and returns to the base value at the center. In `presets.bellows` this shapes pressure for a rounded jet velocity profile. Set period to the note duration for a full-width bell. Shorter spans center the bell or delay the pinch. Longer spans are limited to the note length.

For these shapes, use `modulationAt(lane, seconds, seed, key, duration, envelopeTime)` to follow the note clock. With a single sustained push and fixed timing the clock waits at the midpoint, then completes on release. Oscillators and drift continue while held.

- Normalized controls add the offset to their base and clamp to [0, 1].
- Duration multiplies the pressure envelope length by two raised to the offset, within 0.05–30 seconds. The renderer computes the changing length before allocation. The sample rate and pitch clock stay fixed.
- Pulses varies the push rate between one and eight per nominal cycle. Timing assignments allow the envelope to cycle during holds.
- Seed steps through deterministic offsets of the random stream. It leaves existing oscillator and fluid state intact.
- Space crossfades adjacent room returns in order of increasing size. Set a positive reverb mix or automate it. The renderer reserves the longest reachable tail.

`inspect()` returns the instantaneous model state. `readFlowWindow()` returns meanOpening and meanFlow since the previous read and starts a new averaging interval. Neither changes the audio.
