import { params as p } from '../data/params';
import { normal } from '../halo';
import type { GasMasses } from './masses';

const area = 2 * Math.PI * 1e6; // kpc radii, pc² columns

// Condition independent log-size and gas draws on the observed diameter
// covariance. Gaussian posterior in ln radii, with xGASS IQR converted
// to sigma. Broeils & Rhee 1997 A&A 324, 877 §3 (1.7 +/- 0.5).
// Held-out: sample membership unchecked; not re-derived.
export function coupledDisc(rd: number, masses: GasMasses, anchored = false) {
  const optical = p.r25OverRd * rd * Math.exp(p.r25Scatter * normal(masses.seed, 4));
  const atomic = 10 ** (p.wangSlope * Math.log10(masses.mHIH) + p.wangIntercept) / 2;
  // A measured HI mass is data, not a draw: the size residual moves the
  // radii alone.
  const vGas = masses.measured ? 0 : (p.wangSlope * Math.LN10 * .96 / 1.349) ** 2;
  const vDisc = anchored ? 0 : .5 ** 2; // Bullock spin dispersion in ln lambda
  const vOpt = p.r25Scatter ** 2;
  const residual = Math.log(atomic / (1.7 * optical)) / (vDisc + vOpt + vGas + (.5 / 1.7) ** 2);
  const mHIH = masses.mHIH * Math.exp(-residual * vGas / p.wangSlope);
  return { rd: rd * Math.exp(residual * vDisc), r25: optical * Math.exp(residual * (vOpt + vDisc)),
    masses: { ...masses, mHIH, mHI: p.helium * mHIH } };
}

// Milky Way molecular surface density shape (Msun/pc^2, unnormalised),
// from Heyer & Dame 2015 (ARA&A 53 583, fig. 7): the Central Molecular
// Zone, 3-5e7 Msun within ~250 pc (here an exponential of 0.1 kpc scale
// holding 5e7 Msun, 72% inside 250 pc); a deficit at 1.5-3.5 kpc; the
// molecular ring peaking at 4-6 kpc; and an exponential decline beyond,
// about 1.5 Msun/pc^2 at the solar circle.
const MW_CMZ = 5e7, MW_CMZ_SCALE = .1;
const MW_H2_SHAPE = (r: number) => (r < 5 ? Math.exp(-.5 * ((r - 5) / 1.3) ** 2) : Math.exp(-(r - 5) / 2.5));
function milkyWayMolecular(mH2: number) {
  const step = .005, n = 12001;
  // Ring normalised to the molecular mass outside the CMZ.
  let ring = 0;
  for (let i = 0; i < n; i++) ring += MW_H2_SHAPE((i + .5) * step) * area * (i + .5) * step * step;
  const scale = Math.max(0, mH2 - MW_CMZ) / ring;
  const outside = new Float64Array(n + 1);
  for (let i = n - 1; i >= 0; i--) {
    const r = (i + .5) * step;
    outside[i] = outside[i + 1]! + MW_H2_SHAPE(r) * scale * area * r * step;
  }
  // The CMZ's exponential adds its own mass outside each radius.
  const cmz = Math.min(MW_CMZ, mH2);
  for (let i = 0; i <= n; i++) {
    const x = i * step / MW_CMZ_SCALE;
    outside[i]! += cmz * (1 + x) * Math.exp(-x);
  }
  return { step, outside, scale, cmz, kms: undefined as number | undefined };
}

/**
 * Molecular gas swept out of a bar. The bar's torques drive the gas between
 * the bar's end and the nuclear ring inwards, so that region empties at a rate
 * in proportion to the bar's strength squared (its lasting torque on the gas
 * is second order in the force, Goldreich & Tremaine 1979):
 * 1 - exp(-strength^2 x age / 0.43 Gyr).
 * Simulated strong bars cut star formation there tenfold in under 1 Gyr
 * (Khoperskov+2018 arXiv:1709.03604), hence 0.43 Gyr = 1 Gyr / ln 10, an upper
 * limit. The fully swept shape is the Milky Way's measured one with radius in
 * bar lengths (5 kpc): below the column at the bar's end as a Gaussian of
 * 0.26 bar lengths, and a twentieth of the gas in the nucleus. That one
 * galaxy's shape holds for others is assumed.
 */
/**
 * Where the gas a bar drives inwards stops: a ring of `radius` bar lengths, where the dust lanes end (gas-field.ts
 * barFront) and new stars form. Measured rings are up to a quarter of the bar (search extract of the abstract); the middle of that range, the
 * width (1 sigma) and the share of the core's gas are assumed.
 */
export const NUCLEAR_RING = { radius: .12, width: .034, share: .7 } as const;
export interface Bar { length: number; strength: number; ageGyr: number }
const SWEEP_GYR = 1 / Math.LN10, SWEEP_WIDTH = 1.3 / 5, SWEPT_CORE = .05;
export const sweptShare = (bar: Bar) => 1 - Math.exp(-(bar.strength ** 2) * Math.max(0, bar.ageGyr) / SWEEP_GYR);
interface Swept { step: number; outside: Float64Array; share: number; length: number; scale: number; core: number; coreScale: number }
function sweptMolecular(mH2: number, l: number, bar: Bar): Swept {
  const step = .005, n = Math.ceil(Math.max(20 * l, 2 * bar.length) / step), share = sweptShare(bar);
  const s: Swept = { step, outside: new Float64Array(n + 1), share, length: bar.length, scale: 1, core: 0, coreScale: MW_CMZ_SCALE * bar.length / 5 };
  let disc = 0;
  for (let i = 0; i < n; i++) disc += sweptColumn(s, l, (i + .5) * step) * area * (i + .5) * step * step;
  s.core = SWEPT_CORE * share * mH2;
  s.scale = (mH2 - s.core) / disc;
  let sum = 0;
  for (let i = n - 1; i >= 0; i--) {
    sum += sweptColumn(s, l, (i + .5) * step) * area * (i + .5) * step * step;
    s.outside[i] = sum;
  }
  return s;
}
const gauss = (x: number) => Math.exp(-.5 * x * x);
/** The core: most of it in the ring, the rest an exponential inside. */
const coreColumn = (s: Swept, r: number) => s.core * ((1 - NUCLEAR_RING.share) * Math.exp(-r / s.coreScale) / (area * s.coreScale ** 2)
  + NUCLEAR_RING.share * gauss((r / s.length - NUCLEAR_RING.radius) / NUCLEAR_RING.width) / (s.length ** 2 * area * Math.sqrt(2 * Math.PI) * NUCLEAR_RING.radius * NUCLEAR_RING.width));
function sweptColumn(s: Swept, l: number, r: number) {
  const disc = Math.exp(-r / l), u = r / s.length;
  const kept = u < 1 ? disc + s.share * (Math.exp(-s.length / l - .5 * ((1 - u) / SWEEP_WIDTH) ** 2) - disc) : disc;
  return s.scale * kept + coreColumn(s, r);
}

type MolecularData = { readonly masses: GasMasses; readonly lH2: number; readonly ring?: ReturnType<typeof milkyWayMolecular>; readonly swept?: Swept };

/** Molecular surface density, Msun/pc^2 at r kpc. A free function on plain
 * data, so the LOD worker's structured clone of the profiles still works. */
export function molecularColumn(g: MolecularData, r: number) {
  if (g.ring) return g.ring.scale * MW_H2_SHAPE(r) + g.ring.cmz * Math.exp(-r / MW_CMZ_SCALE) / (area * MW_CMZ_SCALE ** 2);
  if (g.swept) return sweptColumn(g.swept, g.lH2, r);
  return g.masses.mH2 * Math.exp(-r / g.lH2) / (area * g.lH2 ** 2);
}

// Nakanishi & Sofue 2016 PASJ 68, 5, Fig. 4 (filled circles).
// Approximate readings at 1 kpc bin centres, hydrogen only. In the
// inner disc use Marasco+2017 Tables 1–2 (arXiv:1707.00743), the
// opacity-corrected 3–8.3 kpc mean and solar column, both 4.5. Hold
// the innermost bin to R=0 and continue the last with the outer HI
// e-folding length of Kalberla & Kerp 2009 Fig. 5. Integrate each
// linear segment exactly, then normalise once to the input mass with He.
const mwHI = [2.2, 1.5, 1.7, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 10.5, 10.5, 11, 9.7,
  7.5, 5.6, 4.1, 2.9, 2.1, 1.5, 1.15, .90, .72, .57, .47, .39, .33, .28, .24, .21, .18, .146];
const last = mwHI.length - 1, tail = 3.75;
function segment(r: number, a: number, b: number, dr: number) {
  return area * dr * (r * (a + b) / 2 + dr * (a + 2 * b) / 6);
}
function atomicProfile(mass: number) {
  const outside = new Float64Array(mwHI.length);
  outside[last] = area * mwHI[last]! * tail * (last + .5 + tail);
  for (let i = last - 1; i >= 0; i--)
    outside[i] = outside[i + 1]! + segment(i + .5, mwHI[i]!, mwHI[i + 1]!, 1);
  const scale = mass / (outside[0]! + segment(0, mwHI[0]!, mwHI[0]!, .5));
  return { scale, outside: outside.map(x => x * scale) };
}

/** Atomic gas including He. Accept plain data from a structured clone. */
export function atomicColumn(g: Pick<GasProfiles, 'atomic' | 'hi0' | 'rb' | 'hOut'>, r: number) {
  if (!g.atomic) return g.hi0 * Math.exp(-Math.max(0, r - g.rb) / g.hOut);
  const u = Math.max(0, r - .5), i = Math.floor(u);
  return g.atomic.scale * (i >= last ? mwHI[last]! * Math.exp((last - u) / tail)
    : mwHI[i]! + (u - i) * (mwHI[i + 1]! - mwHI[i]!));
}

export class GasProfiles {
  readonly atomic?: ReturnType<typeof atomicProfile>;
  readonly r25: number;
  readonly rWang: number;
  readonly rHI: number;
  readonly rb: number;
  readonly hOut: number;
  readonly hi0: number;
  readonly lH2: number;
  readonly hiProfileClamped: boolean;
  readonly rHIeff: number;

  /** Milky Way molecular profile: cumulative mass outside r on a fine grid (kpc). */
  readonly ring?: ReturnType<typeof milkyWayMolecular>;

  /** Other barred galaxies: molecular gas swept from the bar. */
  readonly swept?: Swept;

  constructor(readonly rd: number, readonly masses: GasMasses, r25: number, molecularRing = false, bar?: Bar) {
    if (molecularRing) this.ring = milkyWayMolecular(masses.mH2);
    const { mHIH, mHI } = masses;
    this.lH2 = rd * p.lH2OverRd;
    if (!molecularRing && bar && sweptShare(bar) > 1e-6) this.swept = sweptMolecular(masses.mH2, this.lH2, bar);
    this.r25 = r25;
    this.rWang = 10 ** (p.wangSlope * Math.log10(mHIH) + p.wangIntercept) / 2;
    if (molecularRing) {
      this.atomic = atomicProfile(mHI);
      this.rb = last + .5;
      this.hOut = tail;
      this.hi0 = this.atomic.scale * Math.max(...mwHI);
      let lo = 11.5, hi = this.rb + 10 * tail;
      for (let i = 0; i < 50; i++) {
        const r = (lo + hi) / 2;
        if (this.sigmaHI(r) > p.helium) lo = r;
        else hi = r;
      }
      this.rHI = hi;
      this.hiProfileClamped = false;
    } else {
      // Calibrate a single size residual for the two-phase approximation.
      // Keep the unshifted prediction for the independent diameter check.
      this.rHI = this.rWang * 10 ** p.hiSizeOffset;
      // Wang+2014 MNRAS 441, 2159. Fix the measured outer length
      // and solve for the join instead of forcing a break at R25.
      const h = this.hOut = .18 * this.rHI;
      const column = (b: number) => mHI / (area * (b * b / 2 + h * (b + h)));
      let lo = 0, hi = this.rHI;
      for (let i = 0; i < 50; ++i) {
        const b = (lo + hi) / 2;
        if (column(b) * Math.exp((b - this.rHI) / h) < p.helium) lo = b;
        else hi = b;
      }
      const b = this.rb = Math.max(hi, Math.sqrt(Math.max(0, 2 * mHI / (area * p.hiCap) - h*h)) - h);
      this.hiProfileClamped = b > hi;
      this.hi0 = column(b);
    }
    let lo = 0, hi = this.rb + 4 * this.hOut;
    for (let i = 0; i < 50; ++i) {
      const r = (lo + hi) / 2;
      if (this.outside('HI', r) > mHI / 2) lo = r;
      else hi = r;
    }
    this.rHIeff = hi / p.reOverRd;
  }

  sigmaHI(r: number) {
    return atomicColumn(this, r);
  }

  sigmaH2(r: number) {
    return molecularColumn(this, r);
  }

  /** Radius (kpc) outside which a share of the molecular gas lies: the inverse of outside('H2'). `guess` is the exponential disc's own answer. */
  molecularRadius(share: number, guess: number) {
    const shaped = this.ring ?? this.swept;
    if (!shaped) return guess;
    const { outside, step } = shaped, mass = share * outside[0]!;
    let lo = 0, hi = outside.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (outside[mid]! > mass) lo = mid; else hi = mid; }
    const a = outside[lo]!, b = outside[hi]!;
    return step * (lo + (a > b ? Math.min(1, (a - mass) / (a - b)) : 0));
  }

  /** Gas the bar's flow is fed with: the column before the bar swept it. */
  supply(r: number) {
    return this.sigmaHI(r) + (this.swept ? molecularColumn({ masses: this.masses, lH2: this.lH2 }, r) : this.sigmaH2(r));
  }

  outside(phase: 'HI' | 'H2', r: number) {
    const shaped = this.ring ?? this.swept;
    if (phase === 'H2' && shaped) {
      const u = Math.min(r / shaped.step, shaped.outside.length - 2), i = Math.floor(u);
      const a = shaped.outside[i]!, b = shaped.outside[i + 1]!;
      return a + (u - i) * (b - a);
    }
    if (phase === 'H2') return this.masses.mH2 * (1 + r / this.lH2) * Math.exp(-r / this.lH2);
    if (this.atomic && r < this.rb) {
      const j = Math.floor(r + .5), end = j + .5;
      return this.atomic.outside[j]! + segment(r, this.sigmaHI(r), this.sigmaHI(end), end - r);
    }
    if (r <= this.rb && !this.atomic) return this.masses.mHI - area * this.hi0 * r * r / 2;
    return area * this.sigmaHI(r) * this.hOut * (r + this.hOut);
  }
}
