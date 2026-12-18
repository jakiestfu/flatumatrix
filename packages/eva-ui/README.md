# EVA UI for F.A.R.T.

This private workspace package installs the [EVA UI shadcn registry](https://www.ff.bio/ui/evangelion) for the React lab. The upstream MIT components are vendored so development and playback work offline. The lab imports this package through pnpm. No EVA dependency is included in the audio packages.

The registry items are [ui](https://www.ff.bio/r/eva-ui.json), [progress](https://www.ff.bio/r/eva-progress.json), [level-bars](https://www.ff.bio/r/eva-level-bars.json), [emergency-hex](https://www.ff.bio/r/eva-emergency-hex.json) and [emergency](https://www.ff.bio/r/eva-emergency.json). Registry dependencies are pinned in package.json. The lab's components.json registers the @eva alias.

Vite loads local fonts in place of the Next.js font adapter. The original global rule that hides the host under a Radix dialog is removed. Palette and motion overrides live in the lab stylesheet.

The package exports setSfxEnabled with an optional host AudioContext. The lab supplies the unlocked context so the registry's alert and confirm cues can run after a sustained note. They connect separately from the instrument's capture path.
