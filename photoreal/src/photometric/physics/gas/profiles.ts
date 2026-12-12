import { params as p } from '../data/params';
import { normal } from '../halo';
import type { GasMasses } from './masses';

const area = 2 * Math.PI * 1e6; // kpc radii, pc² columns

// Condition independent log-size and gas draws on the observed diameter
// covariance. Gaussian posterior in ln radii, with xGASS IQR converted
// to sigma. Broeils & Rhee 1997 A&A 324, 877 §3 (1.7 +/- 0.5).
export function coupledDisc(rd: number, masses: GasMasses, anchored = false) {
  const optical = p.r25OverRd * rd * Math.exp(p.r25Scatter * normal(masses.seed, 4));
  const atomic = 10 ** (p.wangSlope * Math.log10(masses.mHIH) + p.wangIntercept) / 2;
  const vGas = (p.wangSlope * Math.LN10 * .96 / 1.349) ** 2;
  const vDisc = anchored ? 0 : .5 ** 2; // Bullock spin dispersion in ln lambda
  const vOpt = p.r25Scatter ** 2;
  const residual = Math.log(atomic / (1.7 * optical)) / (vDisc + vOpt + vGas + (.5 / 1.7) ** 2);
  const mHIH = masses.mHIH * Math.exp(-residual * vGas / p.wangSlope);
  return { rd: rd * Math.exp(residual * vDisc), r25: optical * Math.exp(residual * (vOpt + vDisc)),
    masses: { ...masses, mHIH, mHI: p.helium * mHIH } };
}

export class GasProfiles {
  readonly r25: number;
  readonly rWang: number;
  readonly rHI: number;
  readonly rb: number;
  readonly hOut: number;
  readonly hi0: number;
  readonly lH2: number;
  readonly hiProfileClamped: boolean;
  readonly rHIeff: number;

  constructor(readonly rd: number, readonly masses: GasMasses, r25: number) {
    const { mHIH, mHI } = masses;
    this.lH2 = rd * p.lH2OverRd;
    this.r25 = r25;
    this.rWang = 10 ** (p.wangSlope * Math.log10(mHIH) + p.wangIntercept) / 2;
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
    lo = 0;
    hi = b + 4 * this.hOut;
    for (let i = 0; i < 50; ++i) {
      const r = (lo + hi) / 2;
      if (this.outside('HI', r) > mHI / 2) lo = r;
      else hi = r;
    }
    this.rHIeff = hi / p.reOverRd;
  }

  sigmaHI(r: number) {
    return this.hi0 * Math.exp(-Math.max(0, r - this.rb) / this.hOut);
  }

  sigmaH2(r: number) {
    return this.masses.mH2 * Math.exp(-r / this.lH2) / (area * this.lH2 ** 2);
  }

  outside(phase: 'HI' | 'H2', r: number) {
    if (phase === 'H2') return this.masses.mH2 * (1 + r / this.lH2) * Math.exp(-r / this.lH2);
    if (r <= this.rb) return this.masses.mHI - area * this.hi0 * r * r / 2;
    return area * this.sigmaHI(r) * this.hOut * (r + this.hOut);
  }
}
