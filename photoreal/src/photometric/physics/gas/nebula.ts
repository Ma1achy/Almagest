import grid from '../data/nebular-lines.json';
import continuum from '../data/nebular-continuum.json';
import { gasPhase, totalAbundances, type Phase } from '../abundances';
import { caseBPerPhoton, lineFilterWeight } from './lines';

// Line emission of photoionised gas from its physical state.
//
// Hydrogen recombination lines are Case B (Storey & Hummer 1995) from the
// ionising rate Q at the region's T_e and n_e: L = Q alpha_eff h nu / alpha_B,
// never a fitted weight. Metal lines are the Byler et al. (2017) CLOUDY grid
// (FSPS, MIST ionising spectra) at the region's ionisation parameter U, the
// donor's age (spectral hardness) and the gas-phase O/H of the shared
// composition (physics/abundances.ts). The grid ties the gas to the
// metallicity of the ionising population (one Z axis for both, with its own
// abundance pattern: secondary nitrogen is built in, [NII]/[SII] rising by
// ~1 dex per dex above log Z = -0.5). The donor stars are indexed by
// oh - 8.69 (star-clusters.ts), so the grid is too: the same Z for the
// spectrum that ionises the gas and the gas it ionises. Depletion into
// grains reaches the lines only through the electron temperature here.

export const LSUN_ERG_S = 3.828e33;
const C_CM_S = 2.99792458e10;

type GridLine = keyof typeof grid.log10LperQ;
export const NEBULAR_LINES = Object.keys(grid.log10LperQ) as GridLine[];
const HYDROGEN: Partial<Record<GridLine, 'Ha' | 'Hb' | 'Hg' | 'Hd' | 'Paa' | 'Pab' | 'Brg'>> = {
  Ha: 'Ha', Hb: 'Hb', Hg: 'Hg', Hd: 'Hd', Paa: 'Paa', Pab: 'Pab', Brg: 'Brg',
};
// The grid's solar O/H on the renderer's scale (log Z = 0 at 12 + log O/H = 8.69).
const GRID_SOLAR_OH = 8.69;
/** The grid's sulphur is an old solar value with none in grains, 12 + log(S/H) = 7.21 (Byler+2017, table 1). Regions of
 * the Milky Way have 6.96 (M16), 6.88 (M20) and 7.03 (NGC 3603) (Garcia-Rojas+2006 [M]); their mean over the grid's. */
const SULPHUR = 10 ** (6.96 - 7.21);

/** Vacuum rest wavelength, um. */
export const nebularRestUm = (line: GridLine) => grid.vacuumAngstrom[line] * 1e-4;

export interface NebularState {
  /** Ionising photons per second absorbed by hydrogen. */
  q: number;
  /** log10 of the volume-averaged ionisation parameter Q / (4 pi R^2 n_H c). */
  log10U: number;
  /** Total 12 + log(O/H) on the renderer's scale (gas/metallicity.ts oh12). */
  oh: number;
  /** Age of the ionising population, yr. */
  ageYr: number;
  neCm3: number;
  phase?: Phase;
}

/**
 * Electron temperature from the gas-phase O/H: metal cooling lowers T_e from
 * ~12 kK at 12 + log(O/H) = 8.0 to ~7 kK at 8.7 (direct-method H II regions,
 * e.g. Kewley & Dopita 2002; Pérez-Montero 2017). A prior, not a fit.
 */
export function electronTemperature(ohGas: number) {
  return Math.min(Math.max(1e4 * (1 - 0.75 * (ohGas - 8.3)), 5000), 2e4);
}

/** Ionisation parameter of a Strömgren sphere of rate q in gas of density n (cm^-3). */
export function stromgrenLogU(q: number, nCm3: number, alphaB = 2.585e-13) {
  // U = Q / (4 pi R_S^2 n c), R_S^3 = 3 Q / (4 pi alpha_B n^2).
  const r = Math.cbrt(3 * q / (4 * Math.PI * alphaB * nCm3 * nCm3));
  return Math.log10(q / (4 * Math.PI * r * r * nCm3 * C_CM_S));
}

function trilinear(table: number[][][], z: number, a: number, u: number) {
  const at = (axis: number[], x: number) => {
    const v = Math.min(Math.max(x, axis[0]!), axis[axis.length - 1]!);
    let hi = 1;
    while (hi < axis.length - 1 && axis[hi]! < v) hi++;
    return [hi - 1, hi, (v - axis[hi - 1]!) / (axis[hi]! - axis[hi - 1]!)] as const;
  };
  const [i0, i1, fi] = at(grid.log10ZSolar, z);
  const [j0, j1, fj] = at(grid.ageYr.map(Math.log10), Math.log10(a));
  const [k0, k1, fk] = at(grid.log10U, u);
  let s = 0;
  for (const [i, wi] of [[i0, 1 - fi], [i1, fi]] as const)
    for (const [j, wj] of [[j0, 1 - fj], [j1, fj]] as const)
      for (const [k, wk] of [[k0, 1 - fk], [k1, fk]] as const) s += wi * wj * wk * table[i]![j]![k]!;
  return 10 ** s;
}

/** Line luminosities in erg/s. */
export function nebularLines(state: NebularState): Record<GridLine, number> {
  // Only O enters (T_e and the grid's Z), and O does not depend on alpha/Fe.
  const gas = gasPhase(state.oh, 0, state.phase ?? 'ionised', state.neCm3);
  const total = totalAbundances(state.oh, 0);
  const logZ = state.oh - GRID_SOLAR_OH;
  const te = electronTemperature(gas.O - (total.O - state.oh));
  const out = {} as Record<GridLine, number>;
  for (const line of NEBULAR_LINES) {
    const h = HYDROGEN[line];
    if (h) {
      out[line] = state.q * caseBPerPhoton(h, te, state.neCm3);
      continue;
    }
    out[line] = state.q * trilinear(grid.log10LperQ[line], logZ, state.ageYr, state.log10U) * LSUN_ERG_S * (line.startsWith('SI') ? SULPHUR : 1);
  }
  return out;
}

/**
 * Nebular continuum (free-free, free-bound, two-photon) over the grid's Hα,
 * per Hz, on the renderer's 256-bin rest grid: L_nu,cont / L(Hα).
 */
export function continuumOverHa(oh: number, ageYr: number) {
  const logZ = oh - GRID_SOLAR_OH;
  const zs = continuum.log10ZSolar, ages = continuum.ageYr.map(Math.log10);
  const at = (axis: number[], x: number) => {
    const v = Math.min(Math.max(x, axis[0]!), axis[axis.length - 1]!);
    let hi = 1;
    while (hi < axis.length - 1 && axis[hi]! < v) hi++;
    return [hi - 1, hi, (v - axis[hi - 1]!) / (axis[hi]! - axis[hi - 1]!)] as const;
  };
  const [i0, i1, fi] = at(zs, logZ);
  const [j0, j1, fj] = at(ages, Math.log10(ageYr));
  const ha = trilinear(grid.log10LperQ.Ha, logZ, ageYr, -2.5);
  const t = continuum.log10LnuPerQ;
  return t[i0]![j0]!.map((_, b) => 10 ** ((1 - fi) * ((1 - fj) * t[i0]![j0]![b]! + fj * t[i0]![j1]![b]!) +
    fi * ((1 - fj) * t[i1]![j0]![b]! + fj * t[i1]![j1]![b]!)) / ha);
}

/** f_nu weight of every line in a filter, for lines at velocity vKms and redshift z. */
export function lineBandFlux(lines: Record<GridLine, number>, bandId: string, z = 0, vKms = 0) {
  let sum = 0;
  for (const line of NEBULAR_LINES) {
    const um = nebularRestUm(line);
    // E = F / nu = F lambda / c: the flux per unit ln(lambda) the weights expect.
    sum += lines[line] * um * lineFilterWeight(bandId, um, z, vKms);
  }
  return sum;
}
