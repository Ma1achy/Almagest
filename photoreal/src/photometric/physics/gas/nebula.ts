import grid from '../data/nebular-lines.json';
import { gasPhase, totalAbundances, type Phase } from '../abundances';
import { caseBPerPhoton, lineFilterWeight } from './lines';

// Line emission of photoionised gas from its physical state.
//
// Hydrogen recombination lines are Case B (Storey & Hummer 1995) from the
// ionising rate Q at the region's T_e and n_e: L = Q alpha_eff h nu / alpha_B,
// never a fitted weight. Metal lines are the Byler et al. (2017) CLOUDY grid
// (FSPS, MIST ionising spectra) at the region's ionisation parameter U, the
// donor's age (spectral hardness) and the gas-phase O/H of the shared
// composition (physics/abundances.ts). Each line is then scaled by its
// element's gas-phase abundance relative to O, against the solar-scaled
// (GASS10) mixture the grid assumes, so secondary N and depletion of S reach
// the lines.

export const LSUN_ERG_S = 3.828e33;
const C_CM_S = 2.99792458e10;

type GridLine = keyof typeof grid.log10LperQ;
export const NEBULAR_LINES = Object.keys(grid.log10LperQ) as GridLine[];
const HYDROGEN: Partial<Record<GridLine, 'Ha' | 'Hb' | 'Hg' | 'Hd' | 'Paa' | 'Pab' | 'Brg'>> = {
  Ha: 'Ha', Hb: 'Hb', Hg: 'Hg', Hd: 'Hd', Paa: 'Paa', Pab: 'Pab', Brg: 'Brg',
};
const ELEMENT: Partial<Record<GridLine, 'O' | 'N' | 'S' | 'Ne' | 'He'>> = {
  OII3726: 'O', OII3729: 'O', OIII4959: 'O', OIII5007: 'O', OI6300: 'O',
  NII6548: 'N', NII6584: 'N', SII6716: 'S', SII6731: 'S', SIII9069: 'S', SIII9532: 'S',
  NeIII3869: 'Ne', HeI5876: 'He',
};
// Grevesse et al. 2010 (GASS10, Cloudy's solar set used by the grid): 12 + log(X/H).
const GASS10 = { O: 8.69, N: 7.83, S: 7.12, Ne: 7.93, He: 10.93 };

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
  const gas = gasPhase(state.oh, state.phase ?? 'ionised', state.neCm3);
  const total = totalAbundances(state.oh);
  // The grid's Z is relative to GASS10 O/H, for undepleted gas.
  const logZ = gas.O - GASS10.O;
  const te = electronTemperature(gas.O - (total.O - state.oh));
  const out = {} as Record<GridLine, number>;
  for (const line of NEBULAR_LINES) {
    const h = HYDROGEN[line];
    if (h) {
      out[line] = state.q * caseBPerPhoton(h, te, state.neCm3);
      continue;
    }
    const perQ = trilinear(grid.log10LperQ[line], logZ, state.ageYr, state.log10U) * LSUN_ERG_S;
    const el = ELEMENT[line];
    // Abundance of the line's element relative to O, against the grid's solar-scaled mixture.
    const rel = el && el !== 'O' ? 10 ** ((gas[el] - gas.O) - (GASS10[el] - GASS10.O)) : 1;
    out[line] = state.q * perQ * rel;
  }
  return out;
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
