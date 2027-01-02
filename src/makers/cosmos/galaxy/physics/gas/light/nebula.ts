import * as det from '../../../../../../core/math/det';
import { lightSpeedCmS, solarLuminosityErgS } from '../../../../../../core/physics/constants';
import type { lineAbundance } from './line-abundance';
import grid from '../../data/gas/nebular-lines.json';
import continuum from '../../data/gas/nebular-continuum.json';
import { gasPhase, totalAbundances, type Phase } from '../../abundances';
import { caseBPerPhoton, lineFilterWeight } from '../../../../../../core/physics/light/gas/recombination';

// Hydrogen recombination lines are Case B (Storey & Hummer 1995) from the
// ionising rate Q at the region's T_e and n_e: L = Q alpha_eff h nu / alpha_B,
// never a fitted weight. Metal lines are the Byler et al. (2017) CLOUDY grid
// (FSPS, MIST ionising spectra) at the region's ionisation parameter U, the
// donor's age (spectral hardness) and the gas-phase O/H of the shared
// composition (makers/cosmos/galaxy/physics/abundances.ts). The grid ties the gas to the
// metallicity of the ionising population (one Z axis for both, with its own
// abundance pattern: secondary nitrogen is built in, [NII]/[SII] rising by
// ~1 dex per dex above log Z = -0.5). The donor stars are indexed by
// oh - 8.69 (star-clusters.ts), so the grid is too: the same Z for the
// spectrum that ionises the gas and the gas it ionises. Depletion into
// grains reaches the lines only through the electron temperature here.

export const LSUN_ERG_S = solarLuminosityErgS;
const C_CM_S = lightSpeedCmS;

type GridLine = keyof typeof grid.log10LperQ;
export const NEBULAR_LINES = Object.keys(grid.log10LperQ) as GridLine[];
const HYDROGEN: Partial<Record<GridLine, 'Ha' | 'Hb' | 'Hg' | 'Hd' | 'Paa' | 'Pab' | 'Brg'>> = {
  Ha: 'Ha', Hb: 'Hb', Hg: 'Hg', Hd: 'Hd', Paa: 'Paa', Pab: 'Pab', Brg: 'Brg',
};
const GRID_SOLAR_OH = 8.69;
// source: Byler+2017 Table 1; Garcia-Rojas+2006 (M16, M20, NGC 3603)
const SULPHUR = det.pow10((6.96 - 7.21));

export const nebularRestUm = (line: GridLine) => grid.vacuumAngstrom[line] * 1e-4;

export interface NebularState {
  q: number;
  // source: gridLogU, shell inner face at 1e19 cm.
  log10U: number;
  oh: number;
  ageYr: number;
  neCm3: number;
  starK?: number;
  phase?: Phase;
  abundance?: ReturnType<typeof lineAbundance>;
}

// source: ESTIMATE, direct-method T_e (Kewley & Dopita 2002; Perez-Montero 2017)
export function electronTemperature(ohGas: number) {
  return Math.min(Math.max(1e4 * (1 - 0.75 * (ohGas - 8.3)), 5000), 2e4);
}

export function nebularTemperature(oh: number, neCm3 = 10, phase: Phase = 'ionised') {
  return electronTemperature(gasPhase(oh, 0, phase, neCm3).O - (totalAbundances(oh, 0).O - oh));
}

export function stromgrenLogU(q: number, nCm3: number, alphaB = 2.585e-13) {
  const r = det.cbrt(3 * q / (4 * Math.PI * alphaB * nCm3 * nCm3));
  return det.log10(q / (4 * Math.PI * r * r * nCm3 * C_CM_S));
}

// source: Byler+2017 sec. 2 (1e19 cm, 100 cm^-3)
export function gridLogU(logEdge: number) {
  const mean = 2.25 * det.pow10(logEdge);
  let lo = -5, hi = 0;
  for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (shellMeanU(det.pow10(m)) < mean) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
function shellMeanU(u0: number) {
  const X3 = 1 + 3 * u0 * C_CM_S / (2.585e-13 * 100 * 1e19), X = det.cbrt(X3);
  return u0 * 3 * (X3 * (X - 1) - (X3 * X - 1) / 4) / det.whole((X3 - 1), 2);
}

// source: fit to cloud/nebula-physics tables/zones.json (rms 2.5%)
export function denseO3(n: number, starK = 45000) {
  const g = (x: number) => x / (x + 350), T = Math.min(45000, Math.max(32000, starK));
  return det.exp((1.61 + 0.82 * (45000 - T) / 13000) * (g(n) - g(100)));
}

function trilinear(table: number[][][], z: number, a: number, u: number) {
  const at = (axis: number[], x: number) => {
    const v = Math.min(Math.max(x, axis[0]!), axis[axis.length - 1]!);
    let hi = 1;
    while (hi < axis.length - 1 && axis[hi]! < v) hi++;
    return [hi - 1, hi, (v - axis[hi - 1]!) / (axis[hi]! - axis[hi - 1]!)] as const;
  };
  const [i0, i1, fi] = at(grid.log10ZSolar, z);
  const [j0, j1, fj] = at(grid.ageYr.map(det.log10), det.log10(a));
  const [k0, k1, fk] = at(grid.log10U, u);
  let s = 0;
  for (const [i, wi] of [[i0, 1 - fi], [i1, fi]] as const)
    for (const [j, wj] of [[j0, 1 - fj], [j1, fj]] as const)
      for (const [k, wk] of [[k0, 1 - fk], [k1, fk]] as const) s += wi * wj * wk * table[i]![j]![k]!;
  return det.pow10(s);
}

export function nebularLines(state: NebularState): Record<GridLine, number> {
  const logZ = state.oh - GRID_SOLAR_OH;
  const te = nebularTemperature(state.oh, state.neCm3, state.phase);
  const out = {} as Record<GridLine, number>;
  for (const line of NEBULAR_LINES) {
    const h = HYDROGEN[line];
    if (h) {
      out[line] = state.q * caseBPerPhoton(h, te, state.neCm3);
      continue;
    }
    const element = line.startsWith('NI') ? 'N' : line.startsWith('SI') ? 'S' : line.startsWith('OI') ? 'O' : undefined;
    const abundance = element && state.abundance ? state.abundance[element] : 1;
    out[line] = abundance * state.q * trilinear(grid.log10LperQ[line], logZ, state.ageYr, state.log10U) * LSUN_ERG_S * (line.startsWith('SI')
      ? SULPHUR
      : line.startsWith('OIII') ? denseO3(state.neCm3, state.starK) : 1);
  }
  return out;
}

export function continuumOverHa(oh: number, ageYr: number) {
  const logZ = oh - GRID_SOLAR_OH;
  const zs = continuum.log10ZSolar, ages = continuum.ageYr.map(det.log10);
  const at = (axis: number[], x: number) => {
    const v = Math.min(Math.max(x, axis[0]!), axis[axis.length - 1]!);
    let hi = 1;
    while (hi < axis.length - 1 && axis[hi]! < v) hi++;
    return [hi - 1, hi, (v - axis[hi - 1]!) / (axis[hi]! - axis[hi - 1]!)] as const;
  };
  const [i0, i1, fi] = at(zs, logZ);
  const [j0, j1, fj] = at(ages, det.log10(ageYr));
  const ha = trilinear(grid.log10LperQ.Ha, logZ, ageYr, -2.5);
  const t = continuum.log10LnuPerQ;
  return t[i0]![j0]!.map((_, b) => det.pow10(((1 - fi) * ((1 - fj) * t[i0]![j0]![b]! + fj * t[i0]![j1]![b]!) +
    fi * ((1 - fj) * t[i1]![j0]![b]! + fj * t[i1]![j1]![b]!))) / ha);
}

export function lineBandFlux(lines: Record<GridLine, number>, bandId: string, z = 0, vKms = 0) {
  let sum = 0;
  for (const line of NEBULAR_LINES) {
    const um = nebularRestUm(line);
    sum += lines[line] * um * lineFilterWeight(bandId, um, z, vKms);
  }
  return sum;
}
