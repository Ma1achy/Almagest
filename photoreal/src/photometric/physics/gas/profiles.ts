import { params as p } from '../data/params';
import { normal } from '../halo';
import type { GasMasses } from './masses';

const area = 2 * Math.PI * 1e6; // kpc radii, pc² columns

export class GasProfiles {
  readonly r25: number;
  readonly rHI: number;
  readonly rb: number;
  readonly hOut: number;
  readonly hi0: number;
  readonly lH2: number;
  readonly hiProfileClamped: boolean;
  readonly rHIeff: number;

  constructor(readonly rd: number, readonly masses: GasMasses) {
    const { seed, mHIH, mHI } = masses;
    this.lH2 = rd * p.lH2OverRd;
    this.r25 = p.r25OverRd * rd * Math.exp(p.r25Scatter * normal(seed, 4));
    this.rHI = 10 ** (p.wangSlope * Math.log10(mHIH) + p.wangIntercept) / 2;
    this.hiProfileClamped = this.rHI <= this.r25;
    const b = this.rb = this.hiProfileClamped ? p.breakFraction * this.rHI : this.r25;
    const column = (h: number) => mHI / (area * (b * b / 2 + h * (b + h)));
    // The compact branch of the two solutions reaches the Wang threshold
    // first. At very small b the threshold may be unreachable below saturation.
    const d = this.rHI - b;
    let lo = 0, hi = this.rHI;
    for (let i = 0; i < 50; ++i) {
      const h = (lo + hi) / 2;
      if (d * (b * b / 2 + h * (b + h)) > h * h * (b + 2 * h)) lo = h;
      else hi = h;
    }
    lo = 0;
    for (let i = 0; i < 50; ++i) {
      const h = (lo + hi) / 2;
      if (column(h) * Math.exp(-d / h) < p.helium) lo = h;
      else hi = h;
    }
    this.hOut = Math.max(hi, (Math.sqrt(Math.max(0, 4 * mHI / (area * p.hiCap) - b * b)) - b) / 2);
    this.hi0 = column(this.hOut);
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
