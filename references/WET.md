# Wet audio study, v0.4

We added [nine wet-labelled recordings](wet-blind.json) to the 108 previously collected, bringing the collection to 117 recordings from 46 uploaders. The [credits](CREDITS.md) record links and license versions. Two new recordings are CC BY-NC and stay in the local noncommercial study. The blind listening reel contains excerpts and needs the same care. The core, CLI and browser packages contain no recordings.

## Design

- The development set contains all 15 wet-labelled files from the previous collection. We chose nine additional files by metadata before listening or measuring. Five uploaders had no earlier files. Four contributors had earlier recordings. Each new file is from a different uploader. The SHA-256 check rejects exact duplicates across sets.
- One upload, 320779, describes a realistic effect without a clear recording method. The report includes a sensitivity check excluding it. Some other recordings include room reflections or incidental noise. Descriptions cannot independently verify the source.
- The [baseline](wet-0.3.json) freezes v0.3 preset values and measured events. The fixed run applies the new engine to the old settings, using the new default viscosity of 0.47. The current run uses the new engine and revised wet settings. All audio is dry at 48 kHz. We tuned on older recordings, including candidate searches with separate seed triples and listening checks. The benchmark keeps seeds 37, 127 and 809 throughout.
- The four-preset group contains Wet, Fine crackle, Low gurgle and Split sputter. The six-preset group adds Liquid trail and Wet swell. Both versions have the same choices. The new Liquid ripple and Wet snap were developed after listening to the evaluation clips and are excluded.
- The [original distance](../packages/cli/compare.mjs) combines band energy, timing, modulation, periodicity and pitch. Forward means matching each recorded event to the nearest synthesized event, averaging within files, then within uploaders, then across uploaders. Reverse matches each synthesized event to the closest recording and averages within each preset before averaging across presets. Both scores average three independent runs. Lower is closer.

## First evaluation

The nine files yielded twelve events. Improvements compare v0.4 with v0.3.

| Coverage | Direction | v0.3 | Fixed settings | v0.4 | Improvement |
| --- | --- | ---: | ---: | ---: | ---: |
| All nine, six presets | Forward | 0.9567 | 0.9047 | 0.9145 | 4.4% |
| All nine, six presets | Reverse | 0.6788 | 0.5840 | 0.5823 | 14.2% |
| Five new uploaders, six presets | Forward | 0.9350 | 0.8888 | 0.8983 | 3.9% |
| Five new uploaders, six presets | Reverse | 0.7157 | 0.6327 | 0.6725 | 6.0% |
| All nine, four presets | Forward | 0.9667 | 0.9230 | 0.9270 | 4.1% |
| All nine, four presets | Reverse | 0.6305 | 0.5509 | 0.5617 | 10.9% |

In the six-preset comparison, six of nine uploaders improved. Excluding 320779 reduced the forward improvement to 2.7% and left the reverse improvement at 14.2%. The new engine with old settings had the lowest forward distance. The revised presets had slightly better reverse distance overall. Very bright spray and rooms with a strong echo remain difficult. Acoustic distances do not establish perceptual realism. These recordings are now known, so another independent test needs fresh files.

## Reproduce locally

```sh
pnpm wet
pnpm wet blind
pnpm showcase --before
```

Find full reports, seed-37 listening pairs and credits under samples/wet. The development and blind reels play reference first. Their matches use all six previously available liquid presets. The synthetic-only before-after reel uses the local v0.3 renders in samples/wet/v03. The liquids reel plays Wet, Fine crackle, Low gurgle, Split sputter, Liquid trail, Wet swell, Liquid ripple and Wet snap. The spaces reel plays Liquid ripple dry, then Small studio, Chamber and Long hall at 55% mix.
