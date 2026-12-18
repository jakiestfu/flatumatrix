import {
  isEnvelope,
  modulationAt,
  validateMotion,
  type Modulation,
  type Patch,
} from './modulation.js'
import { Room, spaces, type Space } from './room.js'
import { Liquid } from './liquid.js'
import { Band, Cavity } from './dsp.js'
import {
  controlKeys,
  defaults,
  settings,
  validateControls,
  validateRate,
  type Settings,
  type Controls,
} from './parameters.js'

const clamp = (n: number) => Math.max(0, Math.min(1, n))
const tau = 2 * Math.PI
const roomKeys = Object.keys(spaces) as Space[]
const quantum = 128

/** One Flatumatrix voice. Offline and live output share the same Sphinctron “valve” model. */
export class Voice {
  readonly sampleRate: number
  private readonly nominal: number
  private base: Settings
  private motion: Modulation = {}
  private lanes: (keyof Controls)[] = []
  private moving = false
  private pace = 1
  private pulsePhase = 0
  private density = 1
  private seedStep = 0
  private rooms?: Room[]
  private roomPosition = 0
  private roomTarget = 0
  private tail = 0
  private end: number
  private phaseFrame = 0
  private held = false
  private releasing = false
  private releaseSpan = 0
  private releasePhase = 0
  private shaped = false
  get sourceLength() {
    return this.held ? Infinity : this.end
  }

  /** Gate this voice before processing. The oscillator and fluid state keep evolving. */
  hold() {
    if (this.frame || this.releasing) throw new Error('Hold must precede processing')
    this.held = true
  }

  /** Close the gate with a short decay, or finish the nominal envelope for a tap. */
  releaseHold(finish = false) {
    if (!this.held) return
    this.held = false
    this.releasing = !finish
    this.releaseSpan = Math.round(this.sampleRate * (this.shaped ? 0.22 : 0.09))
    this.releasePhase = this.phaseFrame
    this.end = this.frame + (finish ? this.remainingFrames() : this.releaseSpan)
  }
  private room?: Room
  private readonly space: Space
  get length() {
    return this.sourceLength + Math.round(this.sampleRate * this.tail)
  }
  private pulseIndex = 0
  private readonly pulses: number
  private frame = 0
  private pressure = 0
  private opening = 0
  private leakage = 0
  private air = 0
  private liquid = 0
  private body = 0
  private echo = 0
  private freq = 0
  private randomState: number
  private current: Controls
  private target: Controls
  private smoothing = 0
  private readonly slew: number
  private readonly low: Band
  private readonly mid: Band
  private readonly edge: Band
  private readonly bright: Band
  private cracked = false
  private compression = 0
  private recoil = 0
  private recoilVelocity = 0
  private readonly stiffness: number
  private readonly depth: Band
  private readonly pitchBend: number
  private readonly pulseOffsets: number[]
  private readonly wind: Band
  private readonly breath: Band
  private readonly fluid: Liquid
  private reservoir = 1
  private x = 0
  private v = 0.78
  private previousFlow = 0
  private areaSum = 0
  private flowSum = 0
  private observedAt = 0
  private flutter = 0
  private drift = 0
  private driftTarget = 0
  private driftTime = 0
  private jitter = 0
  private sticking = 0
  private hit = 0
  private burst = 0
  private impact = 0
  private readonly cavity = new Cavity()
  private readonly lip = new Cavity()
  private resonanceHz = 0
  private expansion = 0
  private squeeze = 0
  private shear = 0
  private readonly mouth: Band
  private readonly tongue: Band
  private dc = 0
  private bias = 0
  private lp = 0
  private lp2 = 0
  private readonly hitDecay: number
  private readonly burstDecay: number
  private readonly dcCoeff: number
  private readonly airScale: number

  constructor(input: Partial<Patch> = {}, sampleRate = 48000) {
    validateRate(sampleRate)
    const s = settings(input)
    this.pulses = s.pulses
    this.current = { ...s }
    this.target = { ...s }
    this.base = s
    this.sampleRate = sampleRate
    this.fluid = new Liquid(sampleRate)
    this.end = this.nominal = Math.round(sampleRate * s.duration)
    this.space = s.space
    this.roomPosition = this.roomTarget = roomKeys.indexOf(s.space)
    this.randomState = s.seed
    this.slew = 1 - Math.exp(-1 / (0.006 * sampleRate))
    this.hitDecay = Math.exp(-1 / (0.000177 * sampleRate))
    this.burstDecay = Math.exp(-1 / (0.0011 * sampleRate))
    this.dcCoeff = 1 - Math.exp((-tau * 44) / sampleRate)
    this.airScale = Math.sqrt(sampleRate / 48000)
    const size = 0.78 + 0.39 * this.random()
    this.stiffness = (tau * (55 + 38 * size)) / sampleRate
    // Unequal push lengths, with time for the seal to recover in between.
    this.pulseOffsets = Array.from({ length: s.pulses + 1 }, (_, i) =>
      i === 0 || i === s.pulses
        ? i
        : i + (s.pulses === 2 ? -0.23 : (this.random() - 0.5) * 0.44) * (0.45 + s.irregularity),
    )
    this.depth = new Band(sampleRate, 159 * size, 1.6)
    this.pitchBend = Math.sin(16 * size)
    this.low = new Band(sampleRate, 285 * size, 2.2)
    this.mid = new Band(sampleRate, 530 * size, 1.65)
    this.mouth = new Band(sampleRate, 870 * size, 3.6)
    this.tongue = new Band(sampleRate, 2320 * size, 4.1)
    this.configure(s.modulation ?? {})
    for (const key of this.lanes)
      if (this.motion[key]?.shape === 'bell') this.current[key] = this.target[key]
    this.end = this.remainingFrames()
    this.edge = new Band(sampleRate, 1240 * size, 1.25)
    this.bright = new Band(sampleRate, 2860 * size, 1.88)
    this.wind = new Band(sampleRate, 1480 * size, 0.73)
    this.breath = new Band(sampleRate, 360 * size, 0.83)
  }
  get done() {
    return this.frame >= this.length
  }
  get position() {
    return this.frame
  }

  /** Average aperture and volume flow since the previous read. This captures
   * openings shorter than a display frame, without changing the audio state. */
  readFlowWindow() {
    const count = Math.max(1, this.frame - this.observedAt)
    const meanOpening = this.areaSum / count
    const meanFlow = this.flowSum / count
    this.areaSum = this.flowSum = 0
    this.observedAt = this.frame
    return { meanOpening, meanFlow }
  }

  /** Last rendered sample. Model quantities are relative unless explicitly labeled. */
  inspect() {
    const active = this.frame > 0 && this.frame <= this.sourceLength
    return {
      time: this.frame / this.sampleRate,
      envelopeTime:
        (this.phaseFrame + (this.held ? 0 : Math.max(0, this.frame - this.end))) / this.sampleRate,
      reservoir: this.reservoir,
      wetness: this.current.wetness,
      tension: this.current.tension,
      viscosity: this.current.viscosity,
      reverbMix: this.current.reverb,
      volume: this.current.volume,
      pressure: active ? this.pressure : 0,
      displacement: active ? this.x : 0,
      velocity: active ? this.v : 0,
      opening: active ? this.opening : 0,
      flow: active ? this.previousFlow : 0,
      leakage: active ? this.leakage : 0,
      contact: active ? Math.abs(this.hit) : 0,
      compression: active ? this.compression : 0,
      recoil: active ? this.recoil : 0,
      film: active ? this.fluid.film : 0,
      pocket: active ? this.fluid.pocket : 0,
      vent: active ? this.fluid.vent : 0,
      obstruction: active ? this.fluid.obstruction : 0,
      adhesion: active ? this.sticking : 0,
      resonanceHz: active ? this.resonanceHz : 0,
      frequencyHz: active ? this.freq : 0,
      turbulence: active ? this.air : 0,
      liquid: active ? this.liquid : 0,
      resonance: active ? this.body : 0,
      reverb: this.echo,
    }
  }

  /** Replace modulation assignments atomically. No allocation in the sample loop. */
  private configure(motion: Modulation) {
    this.motion = motion
    this.moving = Object.keys(motion).length > 0
    this.lanes = controlKeys.filter((k) => !!motion[k])
    this.shaped = Object.values(motion).some((lane) => isEnvelope(lane.shape))
    this.roomTarget = roomKeys.indexOf(this.space)
    const { reverb, reverbDecay, reverbTone } = this.base
    if (reverb || motion.reverb || this.room) {
      this.room ??= new Room(this.sampleRate, this.space, reverbDecay, reverbTone)
      if (motion.space && !this.rooms) {
        this.rooms = roomKeys.map((k) =>
          k === this.space ? this.room! : new Room(this.sampleRate, k, reverbDecay, reverbTone),
        )
      }
      // Reserve the longest reachable decay before a caller allocates the output.
      const longest = clamp(reverbDecay + Math.abs(motion.reverbDecay?.depth ?? 0))
      for (const room of this.rooms ?? [this.room]) {
        room.set(longest, reverbTone)
        room.set(reverbDecay, reverbTone)
        this.tail = Math.max(this.tail, room.tail)
      }
    }
    if (!motion.duration) this.pace = 1
    if (!motion.seed) this.seedStep = 0
    if (this.moving) this.modulate()
  }

  /** Live base changes and automation share the same dezippering filter. */
  set(patch: Partial<Controls> & { modulation?: Modulation }) {
    validateControls(patch)
    const motion =
      patch.modulation === undefined ? this.motion : validateMotion(patch.modulation, defaults)
    for (const key of controlKeys) this.target[key] = this.base[key] = patch[key] ?? this.base[key]
    this.configure(motion)
    if (!this.held && !this.releasing && this.frame < this.end)
      this.end = this.frame + this.remainingFrames()
    this.smoothing = Math.ceil(0.05 * this.sampleRate)
  }

  // Stretch the pressure envelope, never the oscillator or the output clock.
  private paceAt(frame: number, phase = this.phaseFrame) {
    const lane = this.motion.duration
    if (!lane) return 1
    const seconds =
      this.base.duration *
      2 **
        modulationAt(
          lane,
          frame / this.sampleRate,
          this.base.seed,
          'duration',
          this.base.duration,
          phase / this.sampleRate,
        )
    return this.base.duration / Math.min(30, Math.max(0.05, seconds))
  }
  private remainingFrames() {
    const rest = Math.max(0, this.nominal - this.phaseFrame)
    if (!this.motion.duration) return Math.ceil(rest)
    // Match the exact control-rate schedule used by sample(), including a
    // partially processed quantum when finishing a tap.
    let progress = this.phaseFrame,
      frame = this.frame
    while (progress < this.nominal) {
      const pace = frame % quantum ? this.pace : this.paceAt(frame, progress)
      const count = quantum - (frame % quantum)
      if (progress + pace * count >= this.nominal)
        return frame - this.frame + Math.ceil((this.nominal - progress) / pace)
      progress += pace * count
      frame += count
    }
    return frame - this.frame
  }

  private modulate() {
    const time = this.frame / this.sampleRate,
      seed = this.base.seed,
      span = this.base.duration,
      phase = this.phaseFrame / this.sampleRate
    for (let i = 0; i < this.lanes.length; i++) {
      const key = this.lanes[i]
      const lane = this.motion[key]!
      this.target[key] = clamp(this.base[key] + modulationAt(lane, time, seed, key, span, phase))
    }
    const { duration, space, pulses, seed: random } = this.motion
    if (duration) this.pace = this.paceAt(this.frame)
    if (space)
      this.roomTarget =
        2 *
        clamp(
          roomKeys.indexOf(this.space) / 2 + modulationAt(space, time, seed, 'space', span, phase),
        )
    if (pulses)
      this.density = Math.round(
        1 +
          7 *
            clamp((this.pulses - 1) / 7 + modulationAt(pulses, time, seed, 'pulses', span, phase)),
      )
    if (random) {
      const step = Math.round(modulationAt(random, time, seed, 'seed', span, phase) * 32)
      if (step !== this.seedStep) {
        this.seedStep = step
        this.randomState = (seed + Math.imul(step, 0x9e3779b1)) >>> 0
      }
    }
    if (this.room && (this.motion.reverbTone || this.motion.reverbDecay)) {
      if (this.rooms)
        for (let i = 0; i < this.rooms.length; i++)
          this.rooms[i].set(this.target.reverbDecay, this.target.reverbTone)
      else this.room.set(this.target.reverbDecay, this.target.reverbTone)
    }
    this.smoothing = Math.ceil(0.05 * this.sampleRate)
  }

  private random() {
    this.randomState = (Math.imul(this.randomState, 1664525) + 1013904223) >>> 0
    return this.randomState / 4294967296
  }

  private sample() {
    const s = this.current,
      r = this.sampleRate
    if (this.shaped && this.releasing)
      this.phaseFrame =
        this.nominal -
        (this.nominal - this.releasePhase) * clamp((this.end - this.frame) / this.releaseSpan)
    if (this.moving && this.frame % quantum === 0 && this.frame < this.sourceLength) this.modulate()
    if (this.smoothing > 0) {
      this.smoothing--
      const amount = this.smoothing ? this.slew : 1
      const t = this.target
      s.swell += (t.swell - s.swell) * amount
      s.oral += (t.oral - s.oral) * amount
      s.pressure += (t.pressure - s.pressure) * amount
      s.tension += (t.tension - s.tension) * amount
      s.seal += (t.seal - s.seal) * amount
      s.viscosity += (t.viscosity - s.viscosity) * amount
      s.wetness += (t.wetness - s.wetness) * amount
      s.damping += (t.damping - s.damping) * amount
      s.contact += (t.contact - s.contact) * amount
      s.muffling += (t.muffling - s.muffling) * amount
      s.irregularity += (t.irregularity - s.irregularity) * amount
      s.volume += (t.volume - s.volume) * amount
      s.reverb += (t.reverb - s.reverb) * amount
    }
    const i = this.frame++
    let dry = 0
    if (i < this.sourceLength) {
      // Sustain a single push at its working point. For burst trains, repeat
      // the pressure pattern without resetting the tissue or random stream.
      if (this.phaseFrame >= this.nominal && !this.releasing) {
        this.phaseFrame = 0
        this.pulseIndex = 0
      }
      dry = this.source(Math.min(this.nominal - 1, this.phaseFrame))
      if (
        !this.releasing &&
        (!this.held ||
          this.pulses > 1 ||
          this.motion.duration ||
          this.motion.pulses ||
          this.phaseFrame <
            (this.shaped
              ? this.nominal * 0.5
              : Math.min(this.nominal * 0.5, Math.max(this.nominal * 0.32, 0.15 * r))))
      )
        this.phaseFrame += this.pace
    }
    if (!this.room) return dry * s.volume
    let echo = 0
    if (this.rooms) {
      this.roomPosition += (this.roomTarget - this.roomPosition) * this.slew
      for (let j = 0; j < this.rooms.length; j++) {
        const weight = clamp(1 - Math.abs(j - this.roomPosition))
        echo += this.rooms[j].tick(dry) * weight
      }
    } else echo = this.room.tick(dry)
    const mix = s.reverb
    const fade = clamp((this.length - i - 1) / (0.02 * r))
    const angle = mix * Math.PI * 0.5
    this.echo = Math.sin(angle) * echo * fade
    return s.volume * Math.max(-0.99, Math.min(0.99, Math.cos(angle) * dry + this.echo))
  }

  private source(i: number) {
    const s = this.current,
      r = this.sampleRate,
      u = i / this.nominal
    const noise = 2 * this.random() - 1
    if (this.driftTime-- <= 0) {
      this.driftTarget = 2 * this.random() - 1
      this.driftTime = r * (0.016 + 0.066 * this.random())
    }
    this.drift += (this.driftTarget - this.drift) * this.slew * 0.39
    this.flutter += (noise - this.flutter) * this.slew * 4
    this.sticking = this.fluid.adhesion

    // A finite supply, with the time scale set by duration. Flow drains it below.
    const coupling = clamp((s.seal - 0.035) * 2.32)
    const articulation = s.oral * coupling
    const attack = clamp(
      i /
        Math.min(
          this.nominal * 0.2,
          r *
            (0.003 +
              0.032 * articulation +
              0.046 * (1 - s.seal) ** 3 +
              0.055 * (1 - s.contact) ** 2 * s.damping),
        ),
    )
    const tail = (1 - 0.32 * u) * clamp((1 - u) / (0.07 + 0.18 * s.irregularity))
    // Pulses share one reservoir. A short near-closure separates adjacent pushes.
    while (
      this.pulseIndex < this.pulses - 1 &&
      u * this.pulses >= this.pulseOffsets[this.pulseIndex + 1]
    )
      this.pulseIndex++
    const span = this.pulseOffsets[this.pulseIndex + 1] - this.pulseOffsets[this.pulseIndex]
    let phase = (u * this.pulses - this.pulseOffsets[this.pulseIndex]) / span
    if (this.motion.pulses) {
      phase = this.pulsePhase % 1
      this.pulsePhase += (this.density * this.pace) / this.nominal
    }
    // The “valve” relaxes during a release. Consecutive pushes start at different tensions.
    const pushIndex = this.motion.pulses ? Math.floor(this.pulsePhase) : this.pulseIndex
    const load =
      !this.motion.pulses && this.pulses === 1
        ? 1
        : 1 - (0.18 + 0.29 * s.irregularity) * (pushIndex % 2)
    const relaxation = clamp((phase - 0.14) / 0.8)
    const push =
      !this.motion.pulses && this.pulses === 1
        ? 1
        : 0.0001 +
          0.9999 *
            Math.sin(
              Math.PI *
                0.5 *
                clamp(Math.min(phase / 0.054, (0.77 + 0.14 * (pushIndex % 2) - phase) / 0.19)),
            ) **
              4
    // A slowly recruited push can crest late, even as the reservoir drains.
    // Let the seal unload quickly at the end of a sustained pressure rise.
    const recruit = clamp(phase / 0.64)
    const effort = 0.13 + 1.58 * recruit * recruit * (3 - 2 * recruit)
    const drive = tail + s.swell * (effort * clamp((1 - u) / 0.07) - tail)
    const p = clamp(
      s.pressure *
        this.reservoir *
        (this.releasing && !this.shaped ? clamp((this.end - this.frame) / (0.09 * r)) : 1) *
        attack *
        drive *
        push *
        (0.8 + 0.2 * load) *
        (1 + 0.54 * s.irregularity * this.drift),
    )
    // Delayed compliance of the surrounding tissue. Pressure loads a second,
    // damped mode that changes the gap and detunes the “valve” on rebound.
    const force = (0.43 + 0.43 * articulation) * this.previousFlow - 0.72 * this.hit
    this.recoilVelocity += this.stiffness * (force - this.recoil - 0.28 * this.recoilVelocity)
    this.recoil += this.stiffness * this.recoilVelocity
    const feedback = s.irregularity * Math.tanh(2 * this.recoil)
    const root = Math.sqrt(p)
    // Delayed widening under load changes the downstream resonances.
    this.expansion += (0.42 * p + 0.48 * this.previousFlow - this.expansion) * this.slew * 0.38
    // Pressure deforms the edge. Recovery lags contact and changes the
    // next closure, particularly on a tongue or with a heavy fluid film.
    const compliance = coupling * (0.38 * s.irregularity + 0.65 * s.wetness + 0.7 * s.oral)
    this.squeeze += (this.compression - this.squeeze) * this.slew * 0.78
    // A tongue moves into the airstream after the initial puff, then
    // lifts off again. This shortens the period of full contact.
    const gap =
      articulation * (1.26 * (1 - attack) + 0.96 * relaxation ** 3) +
      0.37 * this.fluid.vent * s.wetness +
      1.46 -
      0.69 * compliance * this.squeeze +
      0.44 * this.expansion -
      2.55 * s.seal -
      0.24 * this.sticking +
      0.44 * s.irregularity * this.drift -
      0.57 * feedback
    const before = this.x + gap

    // Dimensionless van der Pol “valve” with unilateral spring and velocity loss
    // during compression. Semi-implicit Euler, bounded frequency relative to r.
    const stable = clamp((0.48 - s.irregularity) * 2.8) * clamp((s.seal - 0.35) * 3)
    // Falling pressure can make the “valve” skip cycles as a push ends.
    const exhaustion = clamp((phase - 0.51 - 0.14 * this.drift) * 3.6)
    const slip = exhaustion * clamp((0.53 - p) * 5) * s.irregularity
    const bend = 0.18 * this.pitchBend * s.irregularity * Math.sin(Math.PI * phase)
    // A closing edge shortens the free vibrating span as contact increases.
    const shortening =
      this.motion.seal?.shape === 'pinch' ? clamp((s.seal - this.base.seal) * 2) : 0
    // At high tension, oral articulation can move the vibrating region
    // toward the tip, with a shorter free span and a higher fundamental.
    const tip = articulation * clamp((s.tension - 0.72) / 0.28) ** 2
    const freq =
      (1 + 0.82 * shortening ** 2 + 3.3 * tip) *
      (16 + 151 * s.tension ** 1.55) *
      (0.56 + 0.71 * p + 0.16 * attack * Math.exp(-phase * 11)) *
      load *
      (1 - 0.56 * slip) *
      (1.04 + bend - (0.105 + 0.34 * s.irregularity) * relaxation ** 2) *
      (1 +
        s.irregularity * (0.19 * this.drift + (0.028 + 0.12 * s.irregularity ** 2) * this.jitter) +
        (0.09 + 0.7 * articulation) * this.flutter +
        0.24 * compliance * this.shear +
        (0.14 + 0.29 * compliance) * feedback)
    const driveHz = Math.max(1, freq * (1 - 0.26 * this.fluid.vent * s.wetness))
    const h = (tau * driveHz) / r
    const mu =
      1.19 * p +
      0.48 * s.seal -
      0.39 -
      0.46 * s.damping -
      (0.067 + 0.14 * s.viscosity) * this.sticking
    const loss = before < 0 ? -0.69 * before - 0.17 * Math.min(0, this.v) : 0
    this.v +=
      h *
      ((mu - (0.083 + 0.87 * Math.max(0, mu)) * this.x * this.x) * this.v -
        this.x +
        loss +
        0.29 * this.flutter +
        this.fluid.obstruction * this.compression * 0.55)
    this.x += h * this.v
    const opening = Math.max(0, this.x + gap)
    const amount = s.wetness * coupling
    const liquid = this.fluid.tick(opening, p, amount, s.viscosity, this.drift, noise)
    const apertureGain = coupling * (1 - 0.77 * this.fluid.obstruction)
    const crossing = amount > 0 ? this.opening : before
    // Part of the upstream pressure accumulates while the gap is sealed.
    // Rapid separation radiates a second, weaker pulse of opposite polarity.
    this.compression +=
      ((opening === 0 ? p : 0) - this.compression) * this.slew * (opening === 0 ? 1.6 : 5)
    if (crossing <= 0 && opening > 0 && apertureGain > 0 && this.cracked) {
      const release = Math.min(1, Math.abs(this.v) * 0.65) * this.compression * apertureGain
      this.hit -= release * (0.16 + 0.56 * s.contact)
      this.burst += release * 0.65
    }
    // Initial separation of the seal releases stored pressure once per push.
    if (push < 0.05) this.cracked = false
    if (!this.cracked && p > (0.43 - 0.22 * s.swell) * s.pressure && apertureGain > 0) {
      this.cracked = true
      this.hit =
        apertureGain *
        (s.pressure * (1 - s.swell) + p * s.swell) *
        (0.23 + 0.92 * s.contact) *
        (0.86 + 0.26 * this.drift) *
        (1 - 0.32 * u)
      this.burst = this.hit
    }
    if (crossing > 0 && opening === 0 && apertureGain > 0) {
      const speed = Math.max(0, Math.min(1.6, -this.v * 0.73))
      this.hit =
        apertureGain *
        s.contact ** 0.72 *
        p *
        speed *
        (1 + 0.39 * feedback) *
        (0.82 + 0.36 * this.random())
      this.burst = this.hit
      this.jitter = 2 * this.random() - 1
    }
    this.hit -= this.fluid.rupture * (0.63 + 0.79 * s.contact)
    const leak = (1 - s.seal) ** 2
    const flow = root * apertureGain * opening * 0.41
    this.areaSum += opening
    this.flowSum += flow
    this.reservoir = Math.max(
      this.held || this.releasing ? 0.86 : 0,
      this.reservoir - (0.21 + 0.58 * flow + 0.34 * leak * root) / this.nominal,
    )

    // Radiation from changing volume flow, turbulent jet and loss of contact.
    const derivative = (flow - this.previousFlow) * r * 0.00084
    this.previousFlow = flow
    const jet = clamp(0.36 * opening + this.burst)
    const turbulence = 0.62 * this.wind.tick(noise) + 0.95 * this.breath.tick(noise)
    this.shear += (noise - this.shear) * this.slew * 12
    const air =
      p *
      (1 + 0.55 * s.irregularity * this.drift) *
      ((1 - coupling) ** 2 * leak * (0.57 + 0.94 * jet) * (0.62 + 0.38 * clamp(0.55 * opening)) +
        (0.014 + 0.13 * s.oral) * jet * apertureGain +
        0.037 * this.burst) *
      this.airScale *
      turbulence
    // A compliant collision has a finite rise time. Hard contacts retain
    // their sharp edge, while soft tissue spreads the force over a cycle.
    const hardness = 1 - s.muffling
    const rate = 620 + 9000 * s.contact ** 3 + 3400 * s.oral
    this.impact += (1 - Math.exp((-tau * rate) / r)) * (this.hit - this.impact)
    const src =
      (0.135 * flow + (0.48 + 0.26 * stable + 0.15 * s.wetness) * derivative) /
        (1 + 0.68 * s.tension) +
      this.impact * (1.82 + 0.56 * this.drift * s.irregularity)
    this.hit *= this.hitDecay
    this.burst *= this.burstDecay
    const tissue =
      0.15 * src +
      (0.44 + 0.32 * stable + 0.24 * s.wetness) * this.depth.tick(src) +
      (1.04 + 0.29 * stable) * this.low.tick(src) +
      0.63 * this.mid.tick(src) +
      (0.39 + 0.44 * feedback) * this.edge.tick(src) +
      (0.18 + 4.25 * hardness ** 4 * (0.92 + 0.54 * this.drift - 0.42 * feedback)) *
        this.bright.tick(src)
    const mobility = s.irregularity * (1 + s.wetness)
    const spanHz = 216 + 170 * s.tension + 248 * this.expansion
    this.resonanceHz =
      spanHz *
      Math.max(0.55, 1 + mobility * (0.23 * this.drift - 0.21 * this.sticking) - 0.32 * relaxation)
    const cavity = this.cavity.tick(
      src + 0.25 * this.impact,
      this.resonanceHz / r,
      0.22 + 0.32 * s.damping,
    )
    const lip = this.lip.tick(src, (1530 + 1380 * jet + 360 * this.drift) / r, 0.33)
    // Short jets pass through the tongue gap before full vibration
    // and again as the tongue relaxes at the end of a push.
    const spray =
      articulation *
      (0.01 + 0.53 * jet ** 2 + 3.3 * (1 - attack) + 0.96 * relaxation ** 3) *
      p *
      noise *
      this.airScale
    const oral =
      spray * 0.46 +
      0.22 * src +
      0.84 * this.mouth.tick(src) +
      (1.08 + 0.39 * this.drift) * this.tongue.tick(src + spray) +
      1.48 * lip
    const tract = 0.83 * tissue + (0.84 - 0.5 * s.contact) * cavity + 0.39 * hardness * lip
    const body = tract + s.oral * (oral - tract) + articulation * (0.38 * cavity + 0.21 * tissue)
    this.pressure = p
    this.opening = opening
    this.freq = driveHz
    this.air = air
    this.liquid = liquid
    this.body = body
    this.leakage = leak * root
    const signal = (body + air) * (1 - 0.58 * amount) + liquid
    const cutoff = 1 - Math.exp((-tau * (590 + 5500 * (1 - s.muffling) ** 2)) / r)
    this.lp += cutoff * (signal - this.lp)
    this.lp2 += cutoff * (this.lp - this.lp2)
    this.dc += this.dcCoeff * (this.lp2 - this.dc)
    const fade = clamp((this.sourceLength - this.frame) / (r * 0.009)) * clamp(i / (r * 0.002))
    const shaped = Math.tanh((this.lp2 - this.dc) * 1.12)
    this.bias += (shaped - this.bias) * this.dcCoeff * 0.32
    return fade * Math.max(-0.98, Math.min(0.98, 0.84 * (shaped - this.bias)))
  }

  /** Fill mono output, zero the unused tail and return the number of active frames. */
  process(output: Float32Array): number {
    const n = Math.min(output.length, this.length - this.frame)
    for (let i = 0; i < n; i++) output[i] = this.sample()
    if (n < output.length) output.fill(0, n)
    return n
  }
}

export function render(input: Partial<Patch> = {}, sampleRate = 48000): Float32Array {
  const voice = new Voice(input, sampleRate)
  const samples = new Float32Array(voice.length)
  voice.process(samples)
  return samples
}
