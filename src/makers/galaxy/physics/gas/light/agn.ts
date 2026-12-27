import nlr from '../../data/gas/agn-nlr.json';
import { caseBPerPhoton, lineFilterWeight } from './lines';

// AGN narrow-line region spectrum from physical state: Groves, Dopita &
// Sutherland (2004) dusty, radiation-pressure-dominated photoionisation
// models (n_H = 1000 cm^-3), line ratios wrt Hbeta on a grid of metallicity
// Z/Zsun, ionising power-law index alpha and ionisation parameter U0. The
// Hbeta luminosity is Case B from the ionising photons the gas absorbs, so
// the NLR is set by the AGN's Q, not by a fixed nebular fraction.

export type NlrLine = keyof typeof nlr.ratioToHb;
export const NLR_LINES = Object.keys(nlr.ratioToHb) as NlrLine[];
export const NLR_Z = nlr.zSolar.map(Math.log10);
export const NLR_ALPHA = nlr.alpha;
export const NLR_LOG_U = nlr.log10U0;
export const nlrRestUm = (line: NlrLine) => nlr.airUm[line];

export interface NlrState {
  /** Ionising photons per second absorbed by hydrogen in the NLR. */
  qAbs: number;
  /** log10 Z / Zsun of the NLR gas. */
  log10Z: number;
  /** Ionising power-law index (f_nu ~ nu^alpha), -2.0 to -1.2. */
  alpha: number;
  log10U0: number;
}

function axis(nodes: readonly number[], x: number, descending = false) {
  const n = nodes.length;
  const lo = descending ? nodes[n - 1]! : nodes[0]!, hi = descending ? nodes[0]! : nodes[n - 1]!;
  const v = Math.min(Math.max(x, lo), hi);
  let i = 0;
  while (i < n - 2 && (descending ? nodes[i + 1]! > v : nodes[i + 1]! < v)) i++;
  return [i, (v - nodes[i]!) / (nodes[i + 1]! - nodes[i]!)] as const;
}

/** Ratio of a line to Hbeta, trilinear in (log Z, alpha, log U0) in log space. */
export function nlrRatio(line: NlrLine, s: Pick<NlrState, 'log10Z' | 'alpha' | 'log10U0'>) {
  const [i0, fi] = axis(NLR_Z, s.log10Z);
  const [j0, fj] = axis(NLR_ALPHA, s.alpha, true);
  const [k0, fk] = axis(NLR_LOG_U, s.log10U0, true);
  const t = nlr.ratioToHb[line];
  let acc = 0;
  for (let di = 0; di < 2; di++) for (let dj = 0; dj < 2; dj++) for (let dk = 0; dk < 2; dk++) {
    const w = (di ? fi : 1 - fi) * (dj ? fj : 1 - fj) * (dk ? fk : 1 - fk);
    acc += w * Math.log(Math.max(t[i0 + di]![j0 + dj]![k0 + dk]!, 1e-30));
  }
  return Math.exp(acc);
}

/** Line luminosities, erg/s. */
export function agnNlrLines(s: NlrState): Record<NlrLine, number> {
  const hb = s.qAbs * caseBPerPhoton('Hb', 1e4, 1000);
  return Object.fromEntries(NLR_LINES.map((l) => [l, hb * nlrRatio(l, s)])) as Record<NlrLine, number>;
}

/**
 * Per-frame NLR band table for the brick volume's AGN prim: [log Z][alpha]
 * [log U0] vec4, xyz the band-mean f_nu (per Hz) per unit Hbeta luminosity,
 * w Hbeta erg per absorbed ionising photon.
 */
export function nlrBandTable(bandIds: readonly [string, string, string], redshiftZ = 0) {
  const nz = NLR_Z.length, na = NLR_ALPHA.length, nu = NLR_LOG_U.length;
  const out = new Float32Array(nz * na * nu * 4);
  for (let i = 0; i < nz; i++) for (let j = 0; j < na; j++) for (let k = 0; k < nu; k++) {
    const o = ((i * na + j) * nu + k) * 4;
    bandIds.forEach((b, c) => {
      let s = 0;
      for (const l of NLR_LINES) {
        const um = nlrRestUm(l);
        s += nlr.ratioToHb[l][i]![j]![k]! * um * 1e-4 / 2.99792458e10 * lineFilterWeight(b, um, redshiftZ);
      }
      out[o + c] = s;
    });
    out[o + 3] = caseBPerPhoton('Hb', 1e4, 1000);
  }
  return out;
}
