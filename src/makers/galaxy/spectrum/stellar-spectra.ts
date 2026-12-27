import mastar from '../../../generated/mastar.json';
import sedTableRaw from '../../../generated/default_sed_v2.json';
import { grainK } from '../physics/dust/grain';
import type { RegisteredBandInfo } from './spectra';

export interface BakedBandEntry {
  svo_filter_id: string;
  effective_wavelength_um: number;
  detector_type: string;
  k_ext_by_z: number[];
  star_cont_by_z: number[][][];
  star_neb_delta_by_z: number[][][];
  dust_diff_by_z: number[][][];
  dust_pdr_by_z: number[][][];
}

interface SedTableV2 {
  schema_version: string;
  units: {
    lum_1e6_lsun_r_to_nmgy_mpc2: number;
    lum_1e6_lsun_bol_to_nmgy_mpc2: number;
  };
  grids: {
    redshift_z: number[];
    log10_z_solar: number[];
    log10_age_yr: number[];
    q_pah: number[];
    log10_u_min: number[];
    bol_uv_nir_per_lr_cont: number[][];
    bol_uv_nir_per_lr_neb: number[][];
  };
  bands: Record<string, BakedBandEntry>;
  scrubber: {
    wavelength_um: number[];
    k_ext: number[];
    star_cont: number[][][];
    star_neb_delta: number[][][];
    dust_diff: number[][][];
    dust_pdr: number[][][];
  };
}

// MaStar red-optical extension, matched in intrinsic SDSS g/r at
// fixed age. See tools/phase0/mastar.py and public/mastar.txt.
export const raw: SedTableV2 = sedTableRaw;
export const wavelengths = raw.scrubber.wavelength_um;

const bol = raw.grids.bol_uv_nir_per_lr_cont.map(row => row.slice());
// Integrate the removed Lnu dnu in solar bolometric units per solar r.
// The scrubber samples are averages in equal log wavelength bins.
export const solarLnu = 4 * Math.PI * (3.085678e19 ** 2) * 3.631e-20 * 10 ** (-.4 * 4.65);
export const dLog = Math.log(wavelengths[1]! / wavelengths[0]!);
const star_cont = raw.scrubber.star_cont.map((row, z) => row.map((spec, a) =>
  spec.map((flux, i) => {
    const um = wavelengths[i]!;
    const red = mastar.flux[z]![a - mastar.firstAge];
    const k = i - mastar.firstBin;
    if (!red || k < 0 || k >= red.length) return flux;
    // Crossfade over the edge bins of the common spectral coverage.
    const mix = Math.min(1, (k + 1) / 2, (red.length - k) / 2);
    const removed = mix * (flux - red[k]!);
    bol[z]![a]! -= removed * solarLnu * 2.997925e14 * dLog / (um * 3.828e33);
    return flux - removed;
  })));
export const SED_TABLE = {
  ...raw,
  grids: { ...raw.grids, bol_uv_nir_per_lr_cont: bol },
  scrubber: { ...raw.scrubber, star_cont },
};

/**
 * Extinction k(lambda) = A_lambda / A_V of the grain model (makers/galaxy/physics/dust/grain.ts,
 * WD01/D03 silicate-graphite-PAH) at rest wavelength lamUm.
 */
export function attenuationKLambda(lamUm: number, rV = 3.1): number {
  return grainK(lamUm, rV);
}

/** No starlight is drawn blueward of this: hydrogen in the galaxy takes it (um). */
export const LYMAN_LIMIT_UM = 0.0911267;

/** Rest-frame grid weights of a registered band at redshift z; what the band sees below the Lyman limit is dark. */
export function bandGridWeights(band: RegisteredBandInfo, redshiftZ: number) {
  const grid = SED_TABLE.scrubber.wavelength_um;
  const w = new Float64Array(grid.length);
  let j = 1;
  for (const [i, weight] of band.weights) {
    const rest = grid[i]! / (1 + redshiftZ);
    if (rest < LYMAN_LIMIT_UM) continue;
    while (j < grid.length - 1 && grid[j]! < rest) j++;
    const t = Math.min(1, Math.max(0, (rest - grid[j-1]!) / (grid[j]! - grid[j-1]!)));
    w[j-1]! += weight * (1-t);
    w[j]! += weight * t;
  }
  return w;
}

/** Rest-frame grid weights (sum 1) of the synthetic filter at an observed wavelength. */
export function scrubberWeights(lamObsUm: number, redshiftZ: number, relBandwidth = 0.14): Float64Array {
  const lamRest = SED_TABLE.scrubber.wavelength_um;
  const sigma = Math.max(relBandwidth * lamObsUm, 0.008);
  const w = new Float64Array(lamRest.length);
  let wSum = 0;
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let l = 0; l < lamRest.length; l++) {
    const lamObs = (lamRest[l] ?? 0.5) * (1 + redshiftZ);
    const dist = Math.abs(lamObs - lamObsUm);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = l;
    }
    const val = Math.exp(-0.5 * ((lamObs - lamObsUm) / sigma) ** 2) / Math.max(lamObs, 1e-6);
    w[l] = val;
    wSum += val;
  }
  if (wSum <= 1e-30) {
    w.fill(0);
    if (lamObsUm / (1 + redshiftZ) >= LYMAN_LIMIT_UM) w[bestIdx] = 1.0;
  } else {
    for (let l = 0; l < w.length; l++) w[l] = (w[l] ?? 0) / wSum;
  }
  return w;
}

export const weightedGrid = (w: Float64Array, cube: number[][][]): number[][] =>
    cube.map((mat) =>
      mat.map((spec) => {
        let acc = 0;
        for (let l = 0; l < w.length; l++) acc += (spec[l] ?? 0) * (w[l] ?? 0);
        return acc;
      }),
    );

export function integratedBlend(scale: number) {
  const grid = SED_TABLE.scrubber.wavelength_um;
  const i = grid.findIndex(x => x >= .65);
  const width = .5 * Math.log(grid[i + 1]! / grid[i - 1]!);
  const factor = width * scale;
  return SED_TABLE.scrubber.star_neb_delta.map(row => row.map(v =>
    factor * Math.max(0, v[i]! - .5 * (v[i - 1]! + v[i + 1]!))));
}

// Integrate the continuum-subtracted H-alpha blend in the same coarse
// rest-frame spectral cell as displayLine. Convert the AB r-band unit
// (10^6 suns at 10 pc, M_r = 4.65) to spectral luminosity in erg/s/Hz.
const haBlend = integratedBlend((2.99792458e14 / .6563) * solarLnu * 1e6);

export function haPerMillionLsunR(age: number, logZ: number) {
  return stellarGrid(age, logZ, 0, haBlend);
}

/** Bolometric UV-NIR (0.09-3.0 um) L_{sun,bol} / L_{sun,r} lookup for CPU dust energy balance. */
export function bolometricUvNirPerLr(log10AgeYr: number, log10ZSolar: number, fNeb: number): number {
  return stellarGrid(log10AgeYr, log10ZSolar, fNeb);
}

// Use the same synthetic 550 nm response and interpolation as the renderer
// to turn the catalogue's V measurement into a normalisation for all bands.
const visualGrid = weightedGrid(scrubberWeights(.55, 0), SED_TABLE.scrubber.star_cont);
export function visualContinuum(age: number, logZ: number) {
  return stellarGrid(age, logZ, 0, visualGrid);
}

export function stellarGrid(log10AgeYr: number, log10ZSolar: number, fNeb: number, grid?: number[][]): number {
  const ages = SED_TABLE.grids.log10_age_yr;
  const zs = SED_TABLE.grids.log10_z_solar;
  const a = Math.min(Math.max(log10AgeYr, ages[0] ?? 6), ages[ages.length - 1] ?? 10.15);
  const z = Math.min(Math.max(log10ZSolar, zs[0] ?? -1.5), zs[zs.length - 1] ?? 0.25);

  let ia1 = 1;
  while (ia1 < ages.length - 1 && (ages[ia1] ?? 0) < a) ia1++;
  const ia0 = ia1 - 1;
  const fa = (a - (ages[ia0] ?? 0)) / Math.max((ages[ia1] ?? 1) - (ages[ia0] ?? 0), 1e-8);

  let iz1 = 1;
  while (iz1 < zs.length - 1 && (zs[iz1] ?? 0) < z) iz1++;
  const iz0 = iz1 - 1;
  const fz = (z - (zs[iz0] ?? 0)) / Math.max((zs[iz1] ?? 1) - (zs[iz0] ?? 0), 1e-8);

  const w00 = (1 - fz) * (1 - fa);
  const w01 = (1 - fz) * fa;
  const w10 = fz * (1 - fa);
  const w11 = fz * fa;

  if (grid) return w00 * grid[iz0]![ia0]! + w01 * grid[iz0]![ia1]! +
    w10 * grid[iz1]![ia0]! + w11 * grid[iz1]![ia1]!;
  const bc =
    w00 * (SED_TABLE.grids.bol_uv_nir_per_lr_cont[iz0]?.[ia0] ?? 1) +
    w01 * (SED_TABLE.grids.bol_uv_nir_per_lr_cont[iz0]?.[ia1] ?? 1) +
    w10 * (SED_TABLE.grids.bol_uv_nir_per_lr_cont[iz1]?.[ia0] ?? 1) +
    w11 * (SED_TABLE.grids.bol_uv_nir_per_lr_cont[iz1]?.[ia1] ?? 1);
  const bn =
    w00 * (SED_TABLE.grids.bol_uv_nir_per_lr_neb[iz0]?.[ia0] ?? 1) +
    w01 * (SED_TABLE.grids.bol_uv_nir_per_lr_neb[iz0]?.[ia1] ?? 1) +
    w10 * (SED_TABLE.grids.bol_uv_nir_per_lr_neb[iz1]?.[ia0] ?? 1) +
    w11 * (SED_TABLE.grids.bol_uv_nir_per_lr_neb[iz1]?.[ia1] ?? 1);

  const fn = Math.min(Math.max(fNeb, 0), 1);
  return (1 - fn) * bc + fn * bn;
}

export function stellarColours(bands: readonly RegisteredBandInfo[]) {
  const light = (id: string) => weightedGrid(bandGridWeights(bands.find(b => b.id === id)!, 0), SED_TABLE.scrubber.star_cont);
  return { g: light('sdss.g'), i: light('sdss.i') };
}
