import { coupledDisc, GasProfiles } from './gas/profiles';
import type { GasMasses } from './gas/masses';
import { params } from './data/params';
import { SCENE_RD, GAS_RD_RATIO, G, kpcPerUnit, MYR_PER_KPC_PER_KMS } from '../../../core/math/dynamics-units';
import { abundanceMatch, concentration, flattening, Halo, spin, spiralHaloMass } from './halo';
import { bar, Bulge, Disc, spiral } from './disc';
import { galaxyHalo, haloDensity, haloPotential, haloSpeedSquared, enclosedOf, type GalaxyHalo } from './dark-matter';

export interface GalaxyInput {
  stellarMass: number; // includes the bulge, after the caller's M/L conversion
  gasMass: number;
  phases?: GasMasses;
  physical?: boolean;
  anchor?: number;
  seed?: number; // omit for median priors
  bulgeFraction?: number;
  haloPrior?: 'moster' | 'spiral';
  m200?: number;
  c200?: number;
  q?: number;
  /** 'contracted': the halo of the dark matter view (makers/galaxy/physics/dark-matter.ts), with its full outer mass, a flattened
   * density and the pull of stars and gas. Default: the Hernquist halo with a flattened potential. */
  haloModel?: 'hernquist' | 'contracted';
  lambda?: number;
  barLengthRd?: number;
  barStrength?: number;
  barCrRatio?: number;
  arms?: number;
  armStrength?: number;
  spiralCrRd?: number;
  pitchOffsetDeg?: number;
  /** What sweeps the gas out of the bar: 0 none, 1 a strong bar; and since when (Gyr). */
  /** Vertical speed of a molecular ring's gas, km/s, where it is not the measured one (makers/galaxy/physics/gas/flow/vertical.ts). */
  molecularKms?: number;
  barSweep?: { strength: number; ageGyr: number };
  /** Milky Way molecular ring profile (GasProfiles). */
  molecularRing?: boolean;
}

// Michikoshi & Kokubo (2018), swing amplification for a shearing disc.
export function swingTanPitch(gamma: number): number {
  return 2 * Math.sqrt(4 - 2 * gamma) / (7 * gamma);
}

/** The dark matter view's halo as the galaxy's own. Sizes still come from the NFW inputs. */
export class ContractedHalo extends Halo {
  readonly dark: GalaxyHalo;

  constructor(m200: number, c200: number, baryons: (r: number) => number) {
    super(m200, c200);
    this.dark = galaxyHalo(m200, c200, baryons);
  }

  override potential(r: number, z = 0) { return haloPotential(this.dark, r, z); }
  override density(r: number) { return haloDensity(this.dark, r); }
  override enclosedMass(r: number) { return enclosedOf(this.dark.terms, r); }
  override circularSpeed(r: number) { return Math.sqrt(Math.max(0, haloSpeedSquared(this.dark, r))); }
  /** Isotropic Jeans solution of the spherical average, by quadrature in ln r. */
  override sigma(r: number) {
    if (r === 0) return 0;
    const step = .05, rho = (x: number) => this.dark.terms.reduce((a, t) => a+t.w/(Math.PI*(t.s*t.s+x*x)**2), 0);
    let sum = 0;
    for (let i = 0; i <= 240; i++) {
      const x = r*Math.exp(i*step);
      sum += (i === 0 || i === 240 ? 1 : i%2 ? 4 : 2)*rho(x)*G*enclosedOf(this.dark.terms, x)/x;
    }
    return Math.sqrt(sum*step/3/rho(r));
  }
  /** Omega^2, -d Omega^2/d ln R and the vertical frequency squared, tied by Poisson's equation. */
  plane(r: number) {
    const w = haloSpeedSquared(this.dark, r)/(r*r), h = 1e-3;
    const at = (x: number) => haloSpeedSquared(this.dark, x)/(x*x);
    const slope = -(at(r*Math.exp(h))-at(r*Math.exp(-h)))/(2*h);
    return { w, slope, vertical: 4*Math.PI*G*haloDensity(this.dark, r)-2*w+slope };
  }
}

const N = 256;
const vector = () => new Float64Array(N);
function tables() {
  return {
    r: vector(), vc: vector(), omega: vector(), kappa: vector(), nuZ: vector(), nuZSph: vector(),
    inner: vector(), outer: vector(), gamma: vector(),
    sigmaStars: vector(), sigmaGas: vector(), sigmaTot: vector(),
  };
}

function crossings(r: Float64Array, y: Float64Array, level: number): number[] {
  const roots: number[] = [];
  for (let i = 1; i < r.length; i++) {
    const a = y[i - 1]! - level, b = y[i]! - level;
    // Invert the same log-radius interpolant used by the emitter.
    if (a * b < 0 || b === 0) roots.push(r[i - 1]! * Math.exp(logStep * a / (a - b)));
  }
  return roots;
}

export class GalaxyPotential {
  readonly halo: Halo;
  readonly bulge: Bulge;
  readonly stars: Disc;
  readonly gas: Disc;
  readonly atomic?: Disc;
  readonly profiles?: GasProfiles;
  readonly lambda: number;
  readonly rd: number;
  readonly kpcPerUnit: number;
  readonly table = tables();
  readonly barLength: number;
  readonly omegaBar: number;
  readonly omegaSpiral: number;
  readonly pitchRad: number;
  readonly resonances;
  private readonly input: GalaxyInput;

  constructor(input: GalaxyInput) {
    this.input = { ...input };
    const inferMass = input.haloPrior === 'spiral' ? spiralHaloMass : abundanceMatch;
    const { stellarMass, gasMass, seed, bulgeFraction = 0.15, m200 = inferMass(stellarMass, seed),
      c200 = concentration(m200, seed), q = flattening(seed, input.physical), lambda = spin(seed),
      barLengthRd = 1.5, spiralCrRd = 3, arms = 2 } = input;
    if (![stellarMass, m200, c200, q, lambda, barLengthRd, spiralCrRd, arms].every(x => x > 0 && Number.isFinite(x))
      || !(gasMass >= 0 && Number.isFinite(gasMass)) || !(bulgeFraction >= 0 && bulgeFraction <= 1)
      || arms < 1) throw new RangeError('Invalid galaxy parameters');
    this.halo = new Halo(m200, c200, q);
    this.lambda = lambda;
    const components = (rd: number) => ({
      stars: new Disc(stellarMass * (1 - bulgeFraction), rd, 'stars'),
      gas: new Disc(gasMass, GAS_RD_RATIO * rd, 'gas'),
      bulge: new Bulge(stellarMass * bulgeFraction, 0.2 * rd),
    });

    // MMW (1998) angular momentum integral with the actual uncontracted
    // rotation curve. Eight-point Gauss–Laguerre for u² exp(-u), u=R/Rd.
    const base = input.physical
      ? params.sizeSpin * lambda * this.halo.virialRadius() / params.reOverRd
      : this.halo.discRadius(lambda);
    const virial = Math.sqrt(G * m200 / this.halo.r200);
    let rd = base;
    for (let step = 0; !input.physical && step < 24; step++) {
      const { stars, gas, bulge } = components(rd);
      let sum = 0;
      for (const [u, weight] of quadrature) {
        const r = rd * u;
        sum += weight * Math.sqrt(stars.speedSquared(r) + gas.speedSquared(r) +
          bulge.circularSpeed(r) ** 2 + this.halo.circularSpeed(r) ** 2);
      }
      const next = base * 2 * virial / sum;
      if (Math.abs(next - rd) < rd * 1e-7) break;
      rd = next;
    }
    // A measured size also applies to a gas-free G2 disc.
    if (input.anchor !== undefined) rd = input.anchor * SCENE_RD;
    const joint = input.phases && coupledDisc(rd, input.phases, input.anchor !== undefined);
    if (joint) rd = joint.rd;
    this.rd = rd;
    this.kpcPerUnit = kpcPerUnit(rd);
    ({ stars: this.stars, gas: this.gas, bulge: this.bulge } = components(rd));
    if (joint) {
      const g = this.profiles = new GasProfiles(rd, joint.masses, joint.r25, input.molecularRing,
        input.barSweep && { length: barLengthRd * rd, ...input.barSweep });
      if (g.ring && input.molecularKms) g.ring.kms = input.molecularKms;
      this.gas = new Disc(joint.masses.mH2, g.lH2, 'gas');
      this.atomic = new Disc(joint.masses.mHI, g.rHIeff, 'gas');
    }
    if (input.haloModel === 'contracted') {
      const discs = joint ? [[this.stars.mass, rd], [this.gas.mass, this.profiles!.lH2], [this.atomic!.mass, this.profiles!.rHIeff]]
        : [[this.stars.mass, rd], [this.gas.mass, GAS_RD_RATIO*rd]];
      this.halo = new ContractedHalo(m200, c200, r => this.bulge.enclosedMass(r)+
        discs.reduce((m, [mass, l]) => m+mass!*(1-(1+r/l!)*Math.exp(-r/l!)), 0));
    }
    this.fill();
    this.barLength = barLengthRd * rd;
    const cr = (input.barCrRatio ?? 1.2) * this.barLength;
    this.omegaBar = this.sample('omega', cr);
    this.omegaSpiral = this.sample('omega', spiralCrRd * rd);
    this.resonances = this.findResonances(this.omegaBar);
    const gamma = this.sample('gamma', 2 * rd);
    const pitch = Math.atan(swingTanPitch(gamma)) + (input.pitchOffsetDeg ?? 0) * Math.PI / 180;
    // Keep an extreme slider offset away from the logarithmic spiral singularity.
    this.pitchRad = Math.min(58 * Math.PI / 180, Math.max(4.5 * Math.PI / 180, pitch));
  }

  circularSpeed(r: number): number {
    return Math.sqrt(this.halo.circularSpeed(r) ** 2 + this.bulge.circularSpeed(r) ** 2 +
      this.stars.speedSquared(r) + this.gas.speedSquared(r) + (this.atomic?.speedSquared(r) ?? 0));
  }

  potential(r: number, z = 0): number {
    return this.halo.potential(r, z) + this.bulge.potential(r, z) +
      this.stars.potential(r, z) + this.gas.potential(r, z) + (this.atomic?.potential(r, z) ?? 0);
  }

  // Midplane perturbations are separate so the equilibrium tables never
  // depend on phase. Pattern frequencies are in km/s/kpc, time in Myr.
  perturbation(r: number, phi: number, myr: number): number {
    const t = myr / MYR_PER_KPC_PER_KMS;
    const { barStrength = 0, armStrength = 0, arms = 2 } = this.input;
    // Adjacent integer Fourier modes preserve periodicity through an arm edit.
    const m = Math.floor(arms), u = arms - m, w = u * u * (3 - 2 * u);
    const v2 = this.circularSpeed(2 * this.rd) ** 2;
    const mode = (n: number) => spiral(r / this.rd, phi - t * this.omegaSpiral, n,
      Math.tan(this.pitchRad), armStrength, v2);
    return bar(r, phi - t * this.omegaBar, this.barLength, barStrength * this.circularSpeed(this.barLength) ** 2) +
      (w === 0 ? mode(m) : (1 - w) * mode(m) + w * mode(m + 1));
  }

  findResonances(patternSpeed: number) {
    const { r, omega, inner, outer } = this.table;
    return { cr: crossings(r, omega, patternSpeed), ilr: crossings(r, inner, patternSpeed),
      olr: crossings(r, outer, patternSpeed) };
  }

  // Clamp outside the grid. Use circularSpeed for orbits beyond the disc.
  sample(key: keyof GalaxyPotential['table'], r: number): number {
    return sampleTable(this.table, key, r);
  }

  private fill(): void {
    const t = this.table;
    const own = this.halo instanceof ContractedHalo ? this.halo : undefined;
    const spheres = own ? [this.bulge] : [this.halo, this.bulge];
    const discs = [this.stars, this.gas];
    if (this.atomic) discs.push(this.atomic);
    for (let i = 0; i < N; i++) {
      const r = this.rd * 0.001 * Math.exp(i * logStep);
      // Accumulate Ω², -dΩ²/dlnR and ∂²Φ/∂z² analytically, including
      // signed MN terms before taking any square roots.
      let w = 0, slope = 0, vertical = 0;
      for (const { a, mass, q } of spheres) {
        const f = G * mass / (r * (r + a) ** 2);
        w += f;
        slope += f * (1 + 2 * r / (r + a));
        vertical += f / (q * q);
      }
      if (own) {
        const p = own.plane(r);
        w += p.w;
        slope += p.slope;
        vertical += p.vertical;
      }
      t.nuZSph[i] = Math.sqrt(vertical);
      for (const { terms, b } of discs) {
        for (const { a, gm } of terms) {
          const s = r * r + (a + b) ** 2;
          const f = gm / (s * Math.sqrt(s));
          w += f;
          slope += 3 * r * r * f / s;
          vertical += f * (a + b) / b;
        }
      }
      const omega = Math.sqrt(w), kappa = Math.sqrt(4 * w - slope);
      t.r[i] = r;
      t.vc[i] = r * omega;
      t.omega[i] = omega;
      t.kappa[i] = kappa;
      t.nuZ[i] = Math.sqrt(vertical);
      t.gamma[i] = slope / (2 * w);
      t.inner[i] = omega - kappa / 2;
      t.outer[i] = omega + kappa / 2;
      t.sigmaStars[i] = this.stars.surfaceDensity(r);
      t.sigmaGas[i] = this.profiles ? 1e6 * (this.profiles.sigmaHI(r) + this.profiles.sigmaH2(r)) : this.gas.surfaceDensity(r);
      // Sheet self-gravity only. Spheroidal restoring forces enter nuZ.
      t.sigmaTot[i] = t.sigmaStars[i]! + t.sigmaGas[i]!;
    }
  }
}

// A structured clone in the starfield worker retains the arrays but loses
// class methods. Share the same log-radius interpolation with that path.
export function sampleTable(t: GalaxyPotential['table'], key: keyof typeof t, r: number): number {
  const x = Math.max(0, Math.min(N - 1, Math.log(r / t.r[0]!) / logStep));
  const i = Math.min(N - 2, Math.floor(x)), v = t[key];
  return v[i]! + (x - i) * (v[i + 1]! - v[i]!);
}

const logStep = Math.log(32000) / (N - 1);
const quadrature = [
  [0.69933039, 0.224797752], [1.8988165, 0.799530959], [3.67761477, 0.713670609],
  [6.09929455, 0.231541146], [9.26742581, 0.0291357867], [13.36073827, 0.00130770015],
  [18.72813867, 0.000016021934], [26.26864104, 2.52333939e-8],
] as const;
