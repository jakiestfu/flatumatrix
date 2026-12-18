import { Cavity } from './dsp.js'

const clamp = (v: number) => Math.max(0, Math.min(1, v))

/** Reduced liquid bridge and trapped gas pocket. All volumes are relative.
 * The film survives partial separation. Pocket volume persists across contacts.
 * Both influence the next mechanical step, including when no mode is ringing.
 */
export class Liquid {
  film = 0
  obstruction = 0
  pocket = 0
  vent = 0
  adhesion = 0
  rupture = 0
  private joined = false
  private lastGap = 0
  private trappedPressure = 0
  private lastDisplaced = 0
  private pocketHz = 380
  private fragments = 0
  private readonly neck = new Cavity()
  private throat = 0
  private previousJet = 0
  private readonly spray = new Cavity()
  private breakup = 1
  private active = false
  private readonly glug = new Cavity()
  private readonly splash = new Cavity()
  private readonly squeeze = new Cavity()
  private readonly dt: number
  private readonly fast: number
  private readonly slow: number
  constructor(rate: number) {
    this.dt = 1 / rate
    this.fast = 1 - Math.exp(-this.dt / 0.00055)
    this.slow = 1 - Math.exp(-this.dt / 0.006)
  }
  tick(gap: number, p: number, amount: number, viscosity: number, drift: number, noise: number) {
    const speed = ((gap - this.lastGap) * 0.001) / this.dt
    this.lastGap = gap
    this.rupture = 0
    if (amount === 0) {
      if (!this.active) return 0
      this.active = false
      this.neck.reset()
      this.previousJet = this.throat = 0
      this.fragments = 0
      this.spray.reset()
      this.joined = false
      this.film =
        this.obstruction =
        this.pocket =
        this.vent =
        this.adhesion =
        this.trappedPressure =
        this.lastDisplaced =
          0
      this.glug.reset()
      this.splash.reset()
      this.squeeze.reset()
      return 0
    }
    this.active = true
    const near = clamp(1 - gap / 0.45)
    const load = amount * clamp(p * 2.1)
    // Squeeze flow lays down a bridge. Capillary drainage competes with
    // replenishment while the edges are together.
    const feed = near * load * (0.7 + 0.3 * clamp(-speed))
    this.film +=
      this.dt * ((1 - this.film) * feed * 1050 - this.film * (1 - near) * (190 - 145 * viscosity))
    if (!this.joined && gap < 0.028 && this.film > 0.035) {
      this.joined = true
      this.breakup = 0.42 + 0.58 * (1 + noise)
    }
    this.trappedPressure +=
      (p * near - this.trappedPressure) * (near > 0.5 ? this.fast * 0.36 : this.slow)
    const limit =
      0.045 + this.film * (0.16 + 0.62 * viscosity) * (0.97 + 0.19 * drift) * this.breakup
    const bond = this.film * amount
    if (this.joined && gap > limit) {
      // Tension releases once per separation. A new contact must form
      // before the bridge can break again.
      this.rupture = bond * this.trappedPressure * clamp(0.3 + speed) * this.breakup
      this.joined = false
      this.film *= 0.18 + 0.38 * viscosity
    }
    this.adhesion += ((this.joined ? bond : 0) - this.adhesion) * this.fast
    // Small openings channel some gas into a pocket. Venting empties it
    // exponentially, giving consecutive releases different sizes and timing.
    const narrow = clamp(1 - gap / 1.45)
    const incoming = load * narrow * clamp(gap * 6) * Math.sqrt(p)
    this.pocket = clamp(
      this.pocket +
        this.dt *
          (incoming * (110 + 130 * viscosity) * (1 - this.vent) -
            this.pocket * (4 + 480 * this.vent)),
    )
    const threshold =
      (0.24 + 0.44 * viscosity) * (0.96 + 0.22 * drift) * (0.77 + 0.23 * this.breakup)
    let pop = 0
    if (this.vent < 0.06 && this.pocket > threshold && gap > 0.16) {
      this.pocketHz = (174 + 274 * (1 - viscosity)) / Math.sqrt(this.pocket)
      pop = amount * Math.sqrt(p * this.pocket)
      this.vent = 1
    }
    this.vent *= 1 - this.slow * (1.45 - 0.63 * viscosity)
    const block = clamp(0.76 * this.adhesion + 0.6 * this.pocket * amount * (1 - this.vent))
    this.obstruction += (block - this.obstruction) * this.fast
    const displaced = near * this.film * p
    const squeeze = ((displaced - this.lastDisplaced) * 0.001) / this.dt
    this.lastDisplaced = displaced
    const slap = this.rupture
    // Normalize one-sample excitations for sample rate. Released gas raises
    // the pocket resonance as the remaining gas volume shrinks.
    // A tearing film loses some of its volume in a short train of smaller
    // drops. The finite budget drains even if the gap stays open.
    this.fragments = clamp(this.fragments + (0.9 * slap + 0.69 * pop) * (1.12 - 0.76 * viscosity))
    this.fragments *= 1 - this.slow * (0.53 + 0.39 * viscosity)
    const drop =
      noise > 1 - this.dt * 9400 * this.fragments
        ? this.fragments * (0.52 + 0.48 * this.breakup)
        : 0
    this.fragments = Math.max(0, this.fragments - drop * 0.145)
    const impulse = 1 / (48000 * this.dt)
    const spray = this.spray.tick(
      drop * impulse * (0.64 + 4.3 * (1 - viscosity) ** 2),
      (1160 + 2150 * clamp(gap) + 680 * drift) * this.dt,
      0.65,
    )
    // The changing cross-section of the vent shifts a narrow resonance.
    // Drive it with the acceleration of the escaping gas, then let it ring.
    const jet = this.vent * clamp(gap * 1.6) * Math.sqrt(p)
    const delta = (jet - this.previousJet) * impulse
    this.previousJet = jet
    this.throat += (clamp(1.4 * gap) - this.throat) * this.fast * 0.58
    const neckHz =
      ((385 + 950 * this.throat) * (1.23 - 0.61 * viscosity)) / (1 + 0.63 * this.pocket)
    const chirp = this.neck.tick(
      delta * 11 + slap * impulse * 6,
      neckHz * this.dt,
      0.17 + 0.19 * viscosity,
    )
    const glug = this.glug.tick(
      (pop + 0.34 * slap) * impulse * (10 + 7 * viscosity),
      this.pocketHz * (1.32 - 0.5 * this.vent) * this.dt,
      0.31 + 0.32 * viscosity,
    )
    const snap = this.splash.tick(
      (slap - 0.24 * pop) * impulse * 9,
      (920 + 2520 * clamp(gap) + 510 * drift) * this.dt,
      0.46,
    )
    const squish = this.squeeze.tick(squeeze, (325 + 425 * near + 180 * drift) * this.dt, 0.71)
    return amount * (1.32 * chirp + glug + (0.98 - 0.36 * viscosity) * snap + 0.32 * squish + spray)
  }
}
