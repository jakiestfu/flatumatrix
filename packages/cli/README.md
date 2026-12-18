# @flatumatrix/cli

## Stream or save a sound

Run Flatumatrix offline with the `flatumatrix` command. Use Node 22.13 or newer. Install the CLI in your project, then play a preset or render a WAV.

```sh
pnpm add @flatumatrix/cli
pnpm exec flatumatrix ignition --stream
pnpm exec flatumatrix wet --seed 47 --out wet.wav
```

## Batch rendering

These examples use the executable directly. Prefix it with `pnpm exec` when installed locally.

```sh
flatumatrix --list
flatumatrix ignition --stream
flatumatrix handshake --stream | ffplay -nodisp -autoexit -i pipe:0
flatumatrix flutter --seed 123 --duration 1.5 --reverb 0.1 --out take.wav --stats
flatumatrix --config settings.json --out take.wav
flatumatrix trumpet --modulation '{"seal":{"shape":"pinch","depth":0.22,"period":0.2}}' --out pinch.wav
flatumatrix wet --sweep tension:0.2:0.8:7 --out comparisons --stats
flatumatrix --all --out samples
flatumatrix --measure samples/*.wav
```

In an interactive terminal, `--stream` plays through ffplay from FFmpeg. When piped or redirected, it writes a complete mono PCM16 WAV to stdout, starting with the header and continuing in blocks as synthesis runs. Piping requires no external player dependency in Flatumatrix. A stream accepts one sound and its settings. It cannot be combined with `--out`, batch, analysis or report flags. Set the final level with `--volume` between 0 and 1.

Use `--modulation` with a JSON object to replace all modulation lanes. Passing `--modulation '{}'` clears the preset's lanes. The quotes in these examples work in POSIX shells.

Use --help for flags. Input precedence runs from the named preset (default trumpet) to a JSON settings object to individual flags, with the sweep applied last. Supply a filename for a single output or directory for sweeps and batches. Matching paths are overwritten. In file mode with no --out flag the destination is samples/. Rendered files are mono PCM16 at 48000 Hz unless you set --rate.

Diagnostics measure levels, edge samples, DC, attacks, pitch, periodicity and spectral distribution. The estimates depend on the analysis windows. Very short or noisy takes can have no pitch estimate. The number of detected attacks can exceed the number of physical closures.

## Reference comparisons

```sh
flatumatrix --compare reference.wav candidates/ --json result.json --reel pairs.wav
flatumatrix --fit reference.wav --event 1 --seed 37 --trials 96 --out fit/
flatumatrix --config fit/settings.json --out reproduced.wav
```

Compare accepts a file or flat directory of mono PCM16 WAVs followed by one or more candidate files or directories. Use separate output paths outside the input folders. Analysis requires at least 16 kHz. The optional listening reel requires a shared sample rate supported by core. It alternates the reference and nearest candidate at matched RMS. JSON includes feature values, distance terms, event boundaries, closest matches, both directional scores and a reel index. Lower distance means closer on these features. Several events may match the same candidate.

Fit takes one file at 22050–192000 Hz. It tries the bank with one pulse and the detected event duration, then mutates the five strongest candidates. The fixed seed makes the search reproducible. Only isolated single-event candidates qualify. The default of 96 trials includes the initial bank. Event numbering starts at one. The output directory receives take.wav, pair.wav, settings.json and report.json. Reusing that directory overwrites those files. Use the rate from report.json with --rate when reproducing a fit made at a rate other than 48000 Hz.

For a short tongue flutter use `flatumatrix rockBottom --oral 0.78 --duration 0.23 --out tongue.wav`. Try `flatumatrix wet --swell 0.65 --duration 1.3 --out swell.wav` for a late pressure peak. Both controls range from 0 through 1.

Use `flatumatrix ripple --viscosity 0.28 --space longHall --reverb 0.48 --reverbDecay 0.5 --reverbTone 0.36 --out ripple.wav`. Room choices are studio, chamber and longHall. The default mix is dry. The WAV includes the full decay when the mix is positive.
