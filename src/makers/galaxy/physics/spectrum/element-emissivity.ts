import meta from '../data/element-emissivity.json';
import { ELEMENTS, type Composition } from '../abundances';
import { EV, H, evOfNu } from '../../../../core/spectrum-domain';
import type { Passband } from './band';
import { hotGasContinuum } from './sources';

// Lines and continuum of hot, thin gas in ionisation equilibrium, element by
// element, so that the scene's own abundances weight them. Baked from AtomDB
// 3.1.3 by tools/spectrum/bake_emissivity.py; metadata in the JSON beside it.
// Gas ionised by starlight is not in equilibrium: nebular/ covers that.

/** Asplund, Amarsi & Grevesse 2021 (A&A 653, A141) photosphere, 12 + log(X/H), H to Zn. */
export const SOLAR = [12, 10.914, 0.96, 1.38, 2.70, 8.46, 7.83, 8.69, 4.40, 8.06, 6.22, 7.55, 6.43, 7.51, 5.41, 7.12, 5.31,
  6.38, 5.07, 6.30, 3.14, 4.97, 3.90, 5.62, 5.42, 7.46, 4.94, 6.20, 4.18, 4.56] as const;

/**
 * n_X / n_H, H to Zn. The scene's composition gives its ten elements; the
 * rest keep their solar ratio to iron, which carries 1 % or less of the
 * light through them. `phase`: `total` when the grains are destroyed, as in
 * hot gas; `gas` leaves out what is still in dust.
 */
export function elementWeights(c: Composition, phase: 'total' | 'gas' = 'total') {
  const fe = c[phase].Fe / 10 ** (SOLAR[25] - 12);
  return meta.elements.map((el, i) => el === 'H' ? 1
    : (ELEMENTS as readonly string[]).includes(el) ? c[phase][el as typeof ELEMENTS[number]] : fe * 10 ** (SOLAR[i]! - 12));
}

export class ElementEmissivity {
  static readonly nT = meta.nT;
  private readonly bins: Float64Array;
  /** `raw` is element-emissivity.u16; `weights` is n_X / n_H from elementWeights. */
  constructor(raw: Uint16Array, weights: readonly number[]) {
    const { nT, nE, logLo, logHi, elements } = meta;
    if (raw.length !== elements.length * nT * nE) throw new Error(`element emissivity table has ${raw.length} entries`);
    this.bins = new Float64Array(nT * nE);
    const k = (logHi - logLo) / 65534 * Math.LN10;
    weights.forEach((w, z) => {
      if (!(w > 0)) return;
      const at = z * nT * nE, w0 = w * 10 ** logLo;
      for (let i = 0; i < nT * nE; i++) { const v = raw[at + i]!; if (v) this.bins[i]! += w0 * Math.exp((v - 1) * k); }
    });
  }
  private static interp(f: (j: number) => number, T: number) {
    const x = (Math.log10(T) - meta.logT0) / meta.dLogT;
    if (!(x >= 0 && x <= meta.nT - 1)) throw new RangeError(`hot gas at ${T} K is outside the table (1e4 to 1e9 K)`);
    const i = Math.min(Math.floor(x), meta.nT - 2), a = f(i), b = f(i + 1);
    return a > 0 && b > 0 ? Math.exp(Math.log(a) * (1 - x + i) + Math.log(b) * (x - i)) : a * (1 - x + i) + b * (x - i);
  }
  /** Energy radiated between two photon energies (eV), erg cm^3 s^-1 per n_e n_H. */
  power(loEv: number, hiEv: number, T: number) {
    return ElementEmissivity.interp((j) => {
      let s = 0;
      for (let k = 0; k < meta.nE; k++) {
        const a = Math.log(loEv / meta.eLoEv) / meta.dLnE - k, b = Math.log(hiEv / meta.eLoEv) / meta.dLnE - k;
        s += Math.max(0, Math.min(1, b) - Math.max(0, a)) * this.bins[j * meta.nE + k]!;
      }
      return s;
    }, T);
  }
  /**
   * 4 pi j_nu / (n_e n_H) averaged over a passband, erg cm^3 s^-1 Hz^-1, at
   * each table temperature: the row a march would read. Lines are spread
   * over bins 2 % wide, so a narrower filter does not resolve them. Outside
   * 1 mm to 200 keV only free-free on H and He is counted.
   */
  channel(b: Passband): Float64Array {
    const n = b.nu.length, x = b.nu.map((v) => Math.log(evOfNu(v) / meta.eLoEv) / meta.dLnE);
    const up = x[n - 1]! >= x[0]!, xs = up ? x : [...x].reverse(), ws = up ? b.weight : [...b.weight].reverse();
    // Each sample stands for the cell about it, so a bin inside a cell is never skipped.
    const edge = (i: number) => n < 2 ? xs[0]! + (i ? 0.5 : -0.5) * 1e-6
      : i === 0 ? xs[0]! - (xs[1]! - xs[0]!) / 2 : i === n ? xs[n - 1]! + (xs[n - 1]! - xs[n - 2]!) / 2 : (xs[i - 1]! + xs[i]!) / 2;
    const out = new Float64Array(meta.nT);
    let norm = 0;
    for (let i = 0; i < n; i++) {
      const lo = edge(i), hi = edge(i + 1), w = ws[i]! / (hi - lo);
      norm += ws[i]!;
      for (let k = Math.floor(lo); k < hi; k++) {
        const part = w * (Math.min(hi, k + 1) - Math.max(lo, k)), e = meta.eLoEv * Math.exp((k + 0.5) * meta.dLnE);
        const dNu = 2 * Math.sinh(meta.dLnE / 2) * e * EV / H;
        for (let j = 0; j < meta.nT; j++) {
          out[j]! += part * (k >= 0 && k < meta.nE ? this.bins[j * meta.nE + k]! / dNu
            : hotGasContinuum(e * EV / H, 10 ** (meta.logT0 + j * meta.dLogT)));
        }
      }
    }
    return out.map((v) => v / norm);
  }
  /** The same at one temperature. */
  mean(b: Passband, T: number) { const c = this.channel(b); return ElementEmissivity.interp((j) => c[j]!, T); }
}
