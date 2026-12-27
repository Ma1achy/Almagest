import type { lineAbundance } from './line-abundance';
import grid from '../../data/gas/nebular-lines.json';
import continuum from '../../data/gas/nebular-continuum.json';
import { gasPhase, totalAbundances, type Phase } from '../../abundances';
import { caseBPerPhoton, lineFilterWeight } from './lines';

// Line emission of photoionised gas from its physical state.
//
// Hydrogen recombination lines are Case B (Storey & Hummer 1995) from the
// ionising rate Q at the region's T_e and n_e: L = Q alpha_eff h nu / alpha_B,
// never a fitted weight. Metal lines are the Byler et al. (2017) CLOUDY grid
// (FSPS, MIST ionising spectra) at the region's ionisation parameter U, the
// donor's age (spectral hardness) and the gas-phase O/H of the shared
// composition (makers/galaxy/physics/abundances.ts). The grid ties the gas to the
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
  /** log10 of the grid's ionisation parameter: at the inner face of a shell 1e19 cm from the star (gridLogU). */
  log10U: number;
  /** Total 12 + log(O/H) on the renderer's scale (makers/galaxy/physics/gas/light/metallicity.ts oh12). */
  oh: number;
  /** Age of the ionising population, yr. */
  ageYr: number;
  neCm3: number;
  /** Temperature of the hottest ionising star, K; 45 kK if not given. */
  starK?: number;
  phase?: Phase;
  abundance?: ReturnType<typeof lineAbundance>;
}

/**
 * Electron temperature from the gas-phase O/H: metal cooling lowers T_e from
 * ~12 kK at 12 + log(O/H) = 8.0 to ~7 kK at 8.7 (direct-method H II regions,
 * e.g. Kewley & Dopita 2002; Pérez-Montero 2017). A prior, not a fit.
 */
export function electronTemperature(ohGas: number) {
  return Math.min(Math.max(1e4 * (1 - 0.75 * (ohGas - 8.3)), 5000), 2e4);
}

/** T_e of ionised gas of total 12 + log(O/H) `oh`: the oxygen left in the gas sets it. */
export function nebularTemperature(oh: number, neCm3 = 10, phase: Phase = 'ionised') {
  // Only O enters (T_e and the grid's Z), and O does not depend on alpha/Fe.
  return electronTemperature(gasPhase(oh, 0, phase, neCm3).O - (totalAbundances(oh, 0).O - oh));
}

/** Ionisation parameter at the edge of a Strömgren sphere of rate q in gas of density n (cm^-3). */
export function stromgrenLogU(q: number, nCm3: number, alphaB = 2.585e-13) {
  // U = Q / (4 pi R_S^2 n c), R_S^3 = 3 Q / (4 pi alpha_B n^2).
  const r = Math.cbrt(3 * q / (4 * Math.PI * alphaB * nCm3 * nCm3));
  return Math.log10(q / (4 * Math.PI * r * r * nCm3 * C_CM_S));
}

/**
 * The grid's ionisation parameter for a filled region whose value at its edge is logEdge. The grid's is that at the inner
 * face of a shell: 1e19 cm from the star, 100 cm^-3 (Byler+2017, section 2 [R]). Both stand for the same light per atom,
 * averaged over the gas: 9/4 of the edge's in a filled sphere, less than the inner face's in a shell [D].
 */
export function gridLogU(logEdge: number) {
  const mean = 2.25 * 10 ** logEdge;
  let lo = -5, hi = 0;
  for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (shellMeanU(10 ** m) < mean) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
/** Mean light per atom over the grid's shell; X: its outer radius over the inner. Integral of (X^3 - x^3) / (X^3 - 1) dx over the volume. */
function shellMeanU(u0: number) {
  const X3 = 1 + 3 * u0 * C_CM_S / (2.585e-13 * 100 * 1e19), X = Math.cbrt(X3);
  return u0 * 3 * (X3 * (X - 1) - (X3 * X - 1) / 4) / (X3 - 1) ** 2;
}

/**
 * [O III] 5007 of gas of density n over that of the grid's 100 cm^-3, at one ionisation parameter. Dense gas cannot cool
 * through its far-infrared lines ([O III] 88 um above all), so it is warmer and 5007 stronger. Fit [D] to twelve balances
 * of ionisation and heat (cloud/nebula-physics, tables/zones.json: 32 to 45 kK, 30 to 5000 cm^-3), rms 2.5 %.
 */
export function denseO3(n: number, starK = 45000) {
  const g = (x: number) => x / (x + 350), T = Math.min(45000, Math.max(32000, starK));
  return Math.exp((1.61 + 0.82 * (45000 - T) / 13000) * (g(n) - g(100)));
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
    out[line] = abundance * state.q * trilinear(grid.log10LperQ[line], logZ, state.ageYr, state.log10U) * LSUN_ERG_S * (line.startsWith('SI') ? SULPHUR : line.startsWith('OIII') ? denseO3(state.neCm3, state.starK) : 1);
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
