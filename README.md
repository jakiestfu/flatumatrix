# Flatumatrix

[![Flatumatrix running the Wet preset with live airflow, waveform, and frequency readings](design/flight-console.png)](https://jakiestfu.github.io/flatumatrix/)

The **Institute of Applied Flatulence (IAF)** built **Flatumatrix**, a procedural audio synthesis engine, to answer one question. How much can you tell about a seal by listening to it close?

Open **F.A.R.T.** (Fluid Acoustics Research Terminal), the [interactive demo](https://jakiestfu.github.io/flatumatrix/), and select **Squeaker**. Listen to the last instant of the note. The rise in pitch comes from **Sphinctron**, the engine’s pressure-driven “valve” simulation. Press **L** to inspect the release at half speed.

## Packages

The npm packages use the `@flatumatrix` scope and the command is `flatumatrix`. The engine has no browser, recording, network or UI dependency. The lab, CLI and browser integration use the same TypeScript renderer.

| Package | Entry point |
| --- | --- |
| [@flatumatrix/core](packages/core/README.md) | Synthesis, presets, interpolation, inspection and PCM16 WAV export |
| [@flatumatrix/web](packages/web/README.md) | Browser AudioWorklet and live changes |
| [@flatumatrix/cli](packages/cli/README.md) | Headless rendering, parameter sweeps and acoustic analysis |
| [F.A.R.T.](apps/lab/src/main.tsx) | Interactive demo and signal inspector |

## Play your first sound

For command-line playback, install the CLI and stream a preset. An interactive terminal uses ffplay. Redirecting the stream sends a WAV to standard output.

```sh
pnpm add @flatumatrix/cli
pnpm exec flatumatrix squeaker --stream
```

Install the browser package and call `play` from a user gesture on HTTPS or localhost.

```sh
pnpm add @flatumatrix/web
```

```ts
import { play } from '@flatumatrix/web'

document.querySelector('button')?.addEventListener('click', () => {
  void play('trumpet', { duration: 0.8, volume: 0.4 })
})
```

Press **H** in the lab to open the [code reference](design/api-reference.png) and browse the [Web API](packages/web/README.md), [Core](packages/core/README.md) and [CLI](packages/cli/README.md) guides. Vite compiles these same GitHub Markdown files with MDX and loads each guide on demand. The copy buttons use the source code blocks verbatim.

## GitHub Pages

[The Pages workflow](.github/workflows/pages.yml) tests and builds the workspace on every push to `main` and deploys only `apps/lab/dist`. Use **Actions → Deploy F.A.R.T. to GitHub Pages → Run workflow** to redeploy the current commit. GitHub supplies the site path, so assets and workers load under the project URL or a custom domain. See [GitHub’s Pages setup guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Local use

Use Node 22.13 or newer and the pnpm version in package.json. Run pnpm install --frozen-lockfile on a fresh checkout. After installation the following commands work offline.

```sh
pnpm render --list
pnpm render wet --seed 47 --pressure 0.75 --reverb 0.45 --out samples/take.wav --stats
pnpm render clappy --sweep tension:0.1:0.7:7 --out samples/sweep --stats
pnpm render --config settings.json --out samples/from-lab.wav
pnpm measure samples/from-lab.wav
pnpm analyze
pnpm dev
```

The render command rebuilds stale engine sources before synthesis. Use pnpm reel to audition the entire bank in one WAV with a printed time index, pnpm samples to write every preset under samples/ or pnpm analyze to render and measure the bank. Outputs overwrite matching filenames. Change one variable with the seed held fixed, compare metrics, then repeat across seeds. At the same rate a fixed preset and seed should reproduce the same waveform. Changing a control can also change when random events occur.

## Audio export and room presets

**Export WAV** renders the current settings with the complete room tail. **Save last take** downloads the most recent completed playback including held time, live control movements and the actual room decay. A stopped or replaced take does not replace the last completed take. Live capture is limited to three minutes. Both exports are mono 48 kHz PCM16. Copy JSON includes the space, mix, decay and brightness.

```sh
pnpm render ripple --space longHall --reverb 0.45 --reverbDecay 0.5 --reverbTone 0.36 --out samples/ripple-hall.wav
pnpm wet blind
pnpm showcase --before
```

The [wet study](references/WET.md) adds nine new recordings. It reports the old engine, new engine with old settings, and revised presets on the same unseen clips. The full local collection contains 117 recordings from 46 uploaders.

## Compare and fit recordings

[Reference set, methodology and benchmark results](references/README.md) covers the original 108 recordings from 41 uploaders, including [credits and licenses](references/CREDITS.md). The benchmark commands below require local recordings. See the [reference setup](references/README.md#local-audio-files) for the expected format and paths. The demo, engine and test suite run without them.

```sh
pnpm benchmark
pnpm benchmark holdout
pnpm benchmark expanded
pnpm benchmark validation --trial
pnpm benchmark validation --fixed
pnpm benchmark validation
pnpm benchmark wetcheck
pnpm noise
pnpm listen
pnpm compare references/development/803577.wav samples/rattle.wav samples/crackle.wav --json samples/report.json --reel samples/pairs.wav
pnpm fit references/development/803577.wav --out samples/fit2
```

The CLI writes a reference-first listening pair, the synthetic WAV, settings and a report for each fit. Use the saved settings to reproduce the sound independently of the reference. See the [CLI usage](packages/cli/README.md) for rates, directory comparisons and search options.

## Preset bank

| Behavior | Presets |
| --- | --- |
| Airflow | airy, whisper, puff, flutter |
| Sustained and pitched | trumpet, chirp, drone, double, glide |
| Contact and impacts | clappy, snap, rattle, staccato, roll |
| Adhesion and liquid modes | wet, crackle, gurgle, sputter, dribble, warble, ripple, splat |
| Tongue flutter | rockBottom |

Run `pnpm listen` for two short demonstrations under `samples/comparison`. The first reel, `inspired.wav`, plays Low roll, Falling glide, Liquid trail and Rock Bottom. The first three interpret the short pulses in [Real fart sounds](https://www.youtube.com/watch?v=vAuA4E83ZzE) and the longer pitch drop and wet release in [Fart Sounds](https://www.youtube.com/watch?v=ZKacHpM8yTc). The fourth uses the [mouth sound reference](https://www.youtube.com/watch?v=LkNuo1P7M0s). These are listening impressions of excerpts with some overlapping audio. No YouTube audio is sampled or scored. The second reel, `sustain.wav`, changes tension after one second of each hold.

## Lab

The flight console runs locally with bundled fonts. [Flight components](apps/lab/src/components/flight.tsx) wrap the shadcn controls and share the instrument styling in [style.css](apps/lab/src/style.css). The [local EVA UI package](packages/eva-ui/README.md) supplies the shell, meters and emergency overlay. The console sizes itself to the viewport. On compact screens, select one of the four control banks above the sliders. Reduced motion disables the decorative animation while preserving live measurements.

The demo runs independently of GitHub. Its Source code dialog includes the core, web and CLI source files. The persistent **Star on GitHub** button and the link in Source both use the `repository.url` field in the root `package.json`. The display names Porta Potty, Gas Chamber and The Flathedral map to the stable room IDs `studio`, `chamber` and `longHall`.

The console opens on **Wet** with **Porta Potty** at **45% mix**. Selecting a sound carries over your room, mix, brightness, decay and any room modulation. Library presets default to a dry render.

Press **P** for [Top presets](design/top-presets.png). The arrows cycle through Wet, Clappy, Low gurgle, Falling glide, Squeaker, Low drone and Breathy flutter. Edit `topPresets` in [bank.ts](apps/lab/src/bank.ts) to change the order and starting sound. The console shows the rank while the archive keeps each sound’s permanent FL number.

Select a sound from **All** or a family to cycle through the [full archive](design/preset-archive.png). Typing in search from Top presets searches all 28 sounds. Use ↓ to move from search into the grid, arrow keys to browse and Enter to select. Each graphic is generated from the acoustic settings.

The [startup sequence](design/boot.png) opens automatically on the first visit. It stays open until you choose **Enter console** or press Esc. If the browser blocks autoplay, select **Enable sound**. Use **B** to replay anytime. Ignition plays a single 4.8-second acceleration with a 23% output level and a fading squeak. This uses the same `play()` API as the code panel, with its own copy of the Ignition preset and the default room. It leaves the loaded patch, moisture meter and recordings untouched. Ignition plays alone. Blip and Handshake remain available in the preset archive. [Hear the full sequence](samples/poot-sequence.wav).

Underlined letters activate controls. **F** fires, **S** stops it, **M** opens Mod, **R** resets parameters, **E** exports WAV and **H** opens [Help](design/help.png) for a quick install and a peek at the research. **A** toggles auto-rotation, **L** toggles slow motion and **D** drains moisture.

Use **← / →** to select and audition presets with their default seeds. Tap **Space**, **F** or **Fire** to play the current settings. Hold any of them to sustain and release the same key or pointer to finish. A press under 150 ms finishes the envelope. A longer press releases over 90 ms, or 220 ms for a Bell, Fade or Pinch envelope, plus room decay. A single push sustains the moving “valve”. Multiple pushes repeat their pressure pattern. A focused slider keeps its arrow controls, and text fields and buttons keep their native shortcuts.

[**Auto Tension**](design/auto-tension.png) is on by default. Hold Space, F or the Fire button for one second, then tension rises by eight percentage points per second up to 100%. Release to restore the base setting. At the 75% red line, every press adds tension immediately, including short takes. Each additional percentage point of moisture closes the same fraction of the remaining tension range. Even a downward tension lane eases out so the alarm begins at 100% tension. The increase carries over until Drain or disabling Auto Tension. The live fader shows the temporary base. Other modulation lanes continue to run. Shared links remember the checkbox with `autoTension=0` when off. The live increase stays out of the link, JSON and preset export.

Release **Fire**, **Space** or **F** to rearm immediately. The envelope and room decay finish audibly. Fire again to replace the tail with a new take, or press **S** to silence it.

Enable **Loop**, then tap **Fire**, **Space** or **F** to sustain hands-free. The same voice keeps running across the preset duration, including modulation, Auto Tension and moisture. Tap again or press **S** to stop. Turning Loop off releases the note with its normal decay. A held key or pointer keeps sustaining until released. Enabling Loop during a one-shot starts a held take.

The shuffle button changes only the seed. **Reset params** keeps the selected preset, restores its factory seed and modulation, and resets the room to Porta Potty at 45%. Use browser Back to recover the previous edits. Reverb is the only room effect. Changing room preset, duration, seed or the number of pressure pulses stops the current take. Other changes ramp in the playing voice.

### Installation and examples

Press **I** for [Install](design/install.png). Choose pnpm or npm and switch between the CLI and TypeScript. The examples use the package names and versions in this workspace and assume registry publication. To install from local archives, use the pack command below. The full SHA-1 in the dialog is the checksum of the locally packed core tarball. The lab packs it at startup and production build time. Restart the lab after rebuilding the engine.

The desktop code panel follows the selected sound, including seed, modulation and room overrides. On compact screens use the same controls in Install. **Stream** uses `--stream` to play through ffplay in a terminal or write WAV blocks to a pipe. Turn it off to see the file export example for macOS. TypeScript uses `await play('ignition')` inside a user gesture. See the [Web Audio adapter](packages/web/README.md) for worklet hosting.

### Sharing and modulation

**Copy link** includes the preset ID and only the controls that differ from its defaults. For example, `?preset=wet&seed=47&pressure=0.75` changes two values. Switching sounds includes any room edits in the new link. A slider gesture adds one history entry. Back and Forward restore the sound. A URL with only control keys uses Trumpet defaults for unspecified values. Editing or copying such a URL writes every base setting without a preset. The local link requires a running lab at the same address. No settings are uploaded.

Open **Mod**, choose **Evolve**, then hold Space. Pressure and seal drift independently while tension and irregularity cycle. Choose Wetness, select Rise and set the period to hear a gradual transition. Assign uses the previewed lane. Changing shape, period or depth also assigns it. Remove or zero depth disables the selected lane. Clear all disables every lane. Done returns to the main controls. The footer Volume fader sets the final level, including the room. To fade out, open Mod, select Volume and choose Fade. Set depth to the base volume for a complete fade. Span controls the fade length in seconds.

**Squeaker** uses Pinch on Seal and Tension for a rising squeak as the “valve” closes. **Bellows** shapes pressure to give the jet a single rounded peak. Hold Space to sustain the middle of either sound and release to hear the ending. Adjust Span in Mod to change how much of the note each envelope occupies. The other shapes continue on elapsed audio time while held.

Preset links omit unchanged factory lanes. Clearing an assignment on Squeaker adds a key like `m.seal=off`. A new assignment adds a key such as `m.wetness=rise_0.91_3.5`. See the [core documentation](packages/core/README.md) for timing and depth semantics.

Run `node scripts/modulation.mjs` after building to reproduce two five-second holds under `samples/modulation/`. Both use the same seed. The second applies Evolve and a gradual wetness rise. Copy JSON includes the assignments for offline playback. Export WAV uses the pressure envelope's duration. Save last take includes the actual hold and any edits made while playing.

### Display and inspection

The tank fills after 12 cumulative seconds of active pressure at full wetness, or 24 seconds at half wetness. Caution starts at 25%, critical at 75% and meltdown at 100%. Drain early to avoid the alarm. At capacity, a temporary single push uses the current tension, volume and wetness, with at least 55% pressure. A Rise lane ramps the mix to 100% in The Flathedral over four seconds unless the mix is already full. After 1.5 seconds at full mix, the warning beeps cease and Volume fades the entire output over two seconds. The gauge switches from mix to output level. The [alarm](design/emergency.png) stays visible and silent until you drain. [Hear the synthesized fade](samples/meltdown.wav) without the warning cues. **Shut down & drain**, Escape or hiding the tab ends the emergency early. The interrupted performance and the alarm leave the last completed take, preset, URL and offline export unchanged.

In the 3D view, drag to orbit the chamber. The reference planes, section rings and rulers share the chamber’s projection. The illuminated marks travel with the simulated inlet speed and stop when the aperture closes. Switch off **3D** for the uncluttered cross-section. Double-click to recenter.

Click the center target or press **Z** for a [containment audit](design/seal-section.png). Drag to orbit the moving seal in 3D, or let **Auto** carry the camera around it. The close-up adds 32,768 fine tracers to the 650 in the wide view. Both sets move in the same velocity field. The display refreshes tracer dye upstream during flow to keep fast jets visible. Blue highlights show film load. Try **Wet** in slow motion and scrub the waveform to check exactly when containment failed. Click the cutaway, select **Wide** or press **Z** again to return to the wide view. If you started in 2D, the wide view restores that setting.

The header’s **OSC–01** display splits a 2,048-sample window of the console output into low, mid and high bands using 220 Hz and 1,200 Hz filters. Each band drives a damped string simulation. The gold trace picks up bright transients. At rest a slow excitation keeps the traces moving unless reduced motion is enabled.

The peak-normalized mint waveform and dashed orange pressure curve show a fresh render of the current settings. Peak and RMS describe that complete render. The spectrum measures a 2,048-sample Hann window at the cursor or on the live output. It shows a relative 72 dB range with a reference floor of −48 dBFS. During sustain the cursor follows the pressure envelope. The elapsed time and wireframe follow the live voice. Use the scrubber or its focused arrow keys to inspect a frame every 0.5 ms. **Slow motion** (**L**) selects half-speed playback. Switch it before firing or during a take. The sound drops an octave, and the animation, playhead and room decay advance at half speed. The time display follows the source. Save last take includes speed changes. Export WAV uses the original speed. During playback the wireframe and signal readouts use snapshots from the live worklet. All signals reveals the extra channels. Export WAV renders the current settings from the start, so it omits held extensions and live knob movements. Copy JSON gives the settings for the CLI. The lab uses 48 kHz and offers a four-second slider by default. Links can specify up to 30 seconds.

## Model and limits

A pressure envelope draws on a shared reservoir. Sphinctron models a nonlinear self-excited “valve” with one-sided contact to control the gap. A second damped mode feeds tissue recoil back into the opening and oscillation rate. Compression builds during closure and produces a weaker pulse when the seal reopens. The resulting volume flow, flow derivative, filtered turbulence and impact transients excite broad resonances. Pressure swell shifts peak effort later in a push. A changing gap shifts the cavity resonance. A wet film resists separation, stretches and ruptures. Gas collects in a pocket and vents through an opening whose changing size shifts the resonance. Viscosity changes drainage, adhesion and the balance of drops and lower resonances. The oral control blends in tongue flutter and brighter cavity resonances. Four all-pass diffusers and eight feedback paths create the optional room decay.

The [3D display](apps/lab/src/flow-display.ts) projects a cutaway and 650 tracers in the same coordinate system. Drag to orbit, double-click to recenter, toggle Auto for a slow sweep, or disable 3D for a section view. At rest the throat is sealed. Manual waveform inspection shows an offline frame. Return the cursor to zero to seal the throat.

The [display solver](apps/lab/src/flow.ts) runs a coarse 64 × 12 × 12 staggered grid with semi-Lagrangian advection, pressure projection and a fixed 1/60-second step. The display averages live aperture and volume flow over each audio report to capture sub-frame openings. The worker uses those averages, pressure and viscosity to drive the flow. Coral marks high local curl, and blue marks liquid activity. The audio engine solves modal motion and scalar flow independently of the graphics. The geometry and tracer speeds are illustrative. Drive Hz represents the instantaneous oscillator drive. Other model values use relative units unless labeled.

The research bulletin points to Ancalle et al., [Physics of flatulence](https://doi.org/10.1121/10.0007996), JASA 150, A164 (2021). The meeting abstract describes a tissue oscillation mechanism and a brass mouthpiece analogy. It provides context for the oscillator. It does not establish the accuracy of this implementation.

The measurements support regression testing. The reference reels support level-matched listening. A blinded listener study would be needed to establish perceptual realism.

## Development and distribution

```sh
pnpm test
pnpm build
pnpm run pack:libs
```

Tests exercise the shipped worklet, streaming boundaries, CLI reproduction, presets, stability and room tails. Rebuild the libraries and reload the browser after changing DSP source. The pack command writes three local package archives to dist/. Install the core archive alongside the web or CLI archive in another project. No registry publication is involved.
