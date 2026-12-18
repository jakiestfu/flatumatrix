# Local reference set and evaluation

See the [v0.4 wet study](WET.md) for the nine new recordings, updated benchmarks and listening reels. The following section documents the v0.3 corpus and historical results. Running the commands again uses the current renderer.

The [manifest](manifest.json) contains 108 recordings from 41 Freesound uploaders, with 225 detected events. The pages identified 73 recordings as CC0 and 35 as CC BY. The [credits](CREDITS.md) include source links and license versions. Keep them with any comparison reel. Public high-quality MP3 previews were decoded to mono 48 kHz PCM16. Only recordings with a source page and a successful decode were included. The uploaded descriptions and titles guided selection. Authenticity, background sound and microphone processing are uncontrolled. Some recordings include other sounds. The engine generates all samples procedurally. The reference corpus stays outside the distributed packages.

## Local audio files

The repository includes measurements and source metadata. The reference WAVs stay local. For a particular split, use the preview URLs and license information in [the main manifest](manifest.json) or [the wet study manifest](wet-blind.json). Decode each preview to 48 kHz mono PCM16 and place it under `references/<group>/<id>.wav`, for example `references/development/803577.wav`. Check the WAV against the recorded SHA-256 before benchmarking. Different decoders can produce different bytes.

## Evaluation history

| Folder | Files | Uploaders within split | Role |
| --- | ---: | ---: | --- |
| development | 13 | 4 | Original examples |
| holdout | 4 | 4 | Held out for v0.2, subsequently known |
| expanded | 42 | 13 | Development for v0.3 |
| unseen | 14 | 11 | First v0.3 test, subsequently used for tuning |
| validation | 33 | 12 | Second independent test, subsequently used for two wet presets |
| wetcheck | 2 | 1 | New recordings by a known validation uploader |

Each blind split was selected by uploader before measuring or listening. SHA-256 checks reject changed WAVs and exact duplicates. Uploader comparisons use decoded, case-normalized Freesound paths. All recordings in this report are now known. A new blind test needs fresh uploaders.

The first pass on **unseen** reduced forward distance by 1.7% but increased sustained and wet distance by 9.5% and 6.6%. See the [archived report](first-unseen.json). That prompted pressure swell, a search over bounded preset variations on known clips and listening tests. The **validation** test then used the [frozen trial settings](validation-settings.json), excluding all five new presets. The results below compare with [v0.2](baseline-0.2.json) on the same 16 preset names and seeds 37, 127 and 809. The fixed column changes the DSP only. The trial changes both DSP and settings. After the trial, Wet and Low gurgle were retuned against known wet examples, including validation. Wet swell preserves the trial's Wet settings. The last column is a retest.

| Validation, lower distance is better | v0.2 | Fixed controls | Blind trial | Final retest |
| --- | ---: | ---: | ---: | ---: |
| Reference to bank, 47 events | 0.7514 | 0.7343 | 0.7079 | 0.7026 |
| Bank to reference | 0.4969 | 0.4987 | 0.5297 | 0.5262 |
| Sustained, 27 events at least 750 ms | 0.8071 | 0.7931 | 0.7571 | 0.7461 |
| Wet labels, 3 clips to full bank | 0.6148 | 0.6312 | 0.6652 | 0.6474 |
| Wet labels to four liquid presets | 0.7233 | 0.9308 | 0.8209 | 0.7727 |

Eight of the twelve uploaders improved in the blind trial. The full bank covered the sustained examples better, while the reverse direction worsened. Wet labels come from uploader descriptions or names such as wet, juicy or liquid. The liquid-only diagnostic was added after the trial to test whether the natural wet clips actually matched Wet, Gurgle, Crackle or Sputter. A label applies to every detected event in that file.

The final **wetcheck** involved two more [short](https://freesound.org/people/Fartmaster666/sounds/338898/) and [long](https://freesound.org/people/Fartmaster666/sounds/338892/) wet recordings from a previously seen contributor. Full-bank distance fell from 0.7875 to 0.7033. Liquid-only distance increased from 0.8491 to 0.9476. At seed 37 the closest choices were Airy and Soft whisper. The available evidence does not establish a general improvement in wet realism. These measurements are feature distances. Perceptual realism still needs blinded listening.

## Reproduce offline

```sh
pnpm benchmark expanded
pnpm benchmark unseen
pnpm benchmark validation --fixed
pnpm benchmark validation --trial
pnpm benchmark validation
pnpm benchmark wetcheck
pnpm noise
pnpm listen --before
```

The JSON reports and listening reels in samples/comparison use seed 37 for individual examples. Each reference event plays first, followed by its closest synthesized event. Gain matching uses RMS with common peak headroom and 2 ms edge fades. The analysis operates on unmodified WAVs. The optional --before reel requires the local v0.2 bank under samples/v02. It alternates the old and current Wet, Low drone, Low gurgle and Split sputter. Plain pnpm listen regenerates the new examples and held notes from source.

## Background noise and transients

The [noise check](../scripts/noise.mjs) uses a 30 ms power envelope to gate active audio at 24 dB below its 95th percentile. It estimates 2–8 kHz energy in 1 ms windows, relative to active broadband RMS. The table reports the median over three seeds. The 20th percentile measures quieter intervals and the 95th percentile tracks bright attacks. These proxies include harmonics and clicks as well as hiss.

| Preset | Quiet dB v0.2 | Quiet dB v0.3 | Attack dB v0.2 | Attack dB v0.3 |
| --- | ---: | ---: | ---: | ---: |
| Wet | −29.2 | −59.9 | −6.8 | −6.9 |
| Low drone | −34.1 | −63.5 | −12.6 | −17.3 |
| Low gurgle | −34.6 | −69.4 | −11.9 | −9.6 |
| Split sputter | −42.8 | −69.9 | −7.6 | −6.3 |

## Original benchmark

The development and holdout commands still use the [original v0.1 baseline](baseline.json) with the current renderer. The v0.2 results below are historical.

## Reproduce the measurement

From the workspace root, run the following offline.

```sh
pnpm benchmark
pnpm benchmark holdout
pnpm audition
pnpm compare references/development/803577.wav samples/rattle.wav samples/crackle.wav --json samples/report.json --reel samples/pairs.wav
pnpm fit references/development/803577.wav --out samples/fit2
pnpm render --config samples/fit2/settings.json --out samples/recreated.wav
```

## Interpreting distance

1. Find active 2 ms windows above 4% of peak window RMS. Split at about 80 ms of quiet, pad by 4 ms and reject very short or weak isolated peaks. A recording can contain several events. Incidental sounds can also pass the gate.
2. Estimate duration, peak-to-RMS ratio, time to 55% peak window RMS, fractional half-energy time, 90th percentile 6 ms envelope change, attacks per second, periodic-frame fraction and approximate pitch. The pitch estimate uses normalized autocorrelation. Irregular pulses may register as subharmonics or have no stable pitch.
3. Compare energy in eight frequency bands bounded at 125, 250, 500, 1000, 2000, 4000 and 8000 Hz. A Hann-windowed FFT with 50% overlap supplies band powers. The [scoring function](../packages/cli/compare.mjs) gives normalized spectral distance one third of the total weight. The other eight terms have equal weight. Pitch contributes only when detected in both clips. Absolute amplitude is excluded.
4. For each reference event take the nearest candidate and average within each recording, then across recordings and finally across uploaders for the benchmark. The reverse direction averages across preset files to check how much of the bank resembles the references. The standalone compare command uses file averages without uploader metadata.

| Split | Direction | v0.1.0 | v0.2.0 | Distance reduction |
| --- | --- | ---: | ---: | ---: |
| Development | Reference to bank | 0.6856 | 0.4688 | 31.6% |
| Development | Bank to reference | 0.6763 | 0.3955 | 41.5% |
| Holdout | Reference to bank | 0.7864 | 0.7546 | 4.0% |
| Holdout | Bank to reference | 0.8157 | 0.6912 | 15.3% |

These are heuristic acoustic distances. The figures cover both the DSP and preset changes, including duration. They cannot establish perceptual realism. The holdout has only four clips and 13 of its 16 detected events came from one wet recording. The equal-uploader average limits that recording's weight in the forward metric. Very bright clicks, reverberant releases and noisy backgrounds remain difficult.

The audition command builds samples/audition/pairs.wav with three reference-first fitted pairs and a JSON time index. The fit command is separate from this benchmark. It uses the target event to tune continuous settings and duration through a seeded search. A fitted error estimates how well the model can imitate that example. It does not predict performance on unseen recordings.
