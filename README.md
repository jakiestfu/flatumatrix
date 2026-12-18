[![Flatumatrix running the Wet preset with live airflow, waveform, and frequency readings](design/flight-console.png)](https://jakiestfu.github.io/flatumatrix/)

# Flatumatrix

A high-fidelity computational framework for nonlinear intergluteal aeroacoustics and rectopneumatics, written in typescript

**Institute of Applied Flatulence (IAF) · Division of Computational Flatulodynamics**

We can now reproduce the same emission in two different rooms. This allows us to establish which portion of the incident is attributable to the building.

[Open the Fluid Acoustics Research Terminal (F.A.R.T.)](https://jakiestfu.github.io/flatumatrix/) · [Operating manual](MANUAL.md) · [Experimental results](references/WET.md)

## Independent replication

Tap **Fire** once in each room. Leave the seed at 37.

| Trial | Source duration | Nominal room decay |
| --- | ---: | ---: |
| [A · Porta Potty](https://jakiestfu.github.io/flatumatrix/?preset=trumpet&space=studio&reverb=0.65) | 320 ms | 0.64 s |
| [B · The Flathedral](https://jakiestfu.github.io/flatumatrix/?preset=trumpet&space=longHall&reverb=0.65&reverbTone=0.36) | 320 ms | 4.50 s |

At IAF we call the interval between mechanical closure and acoustic clearance **post-emission occupancy**.

## Methods

Ancalle et al. [compared tissue vibration during flatulence to a trumpet player’s buzzing lips](https://acousticalsociety.org/wp-content/uploads/2021/11/Seattle_Program.pdf#page=169). Their 2021 study used high-speed video and acoustic recordings of humans, guinea pigs and whoopee cushions. In 2022, the group [reported a physical test apparatus called S.H.A.R.T.](https://meetings-archive.aps.org/dfd/2022/z07/6/)

In [lip reed acoustics](https://pubmed.ncbi.nlm.nih.gov/29390784/), pressure and airflow interact with the motion of the lips. We used Codex to implement a simplified version of this mechanism in TypeScript. **Sphinctron**, our pressure-driven “valve”, opens, makes contact and rebounds. **Flatumatrix** turns the resulting pulses of airflow into sound. In [Squeaker](https://jakiestfu.github.io/flatumatrix/?preset=squeaker&reverb=0), tension rises during closure. Press **L** to review the final 250 milliseconds at half speed.

We compared the model against a [reference collection](references/README.md) of 117 recordings from 46 uploaders. The engine synthesizes every sample. Perceptual realism remains an open question.

## Reproduce locally

Use Node.js 22.13 or newer and pnpm. From the repository root, run the following commands to render trial B without a browser.

```sh
pnpm install --frozen-lockfile
pnpm render trumpet --seed 37 --space longHall --reverb 0.65 --out incident.wav
```

Run `pnpm dev` for the terminal or `pnpm test` for the test suite.

[Web Audio](packages/web/README.md) · [Core synthesis](packages/core/README.md) · [CLI](packages/cli/README.md) · [Model and limits](MANUAL.md#model-and-limits)
