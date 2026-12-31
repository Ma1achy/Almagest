import { clamp, type Vector3 } from '../../../../core/math/vec';
import { kiloparsecCm, solarLuminosityErgS } from '../../../../core/physics/constants';
import {
  BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, BAND_LUT_N_QPAH, BAND_LUT_N_STAR, BAND_LUT_N_UMIN, BAND_LUT_N_Z, LUT_AGE,
} from '../../../../makers/cosmos/galaxy/spectrum/band-table';
import { bandTable } from '../../picture/band-table';
import { resolveBandWavelengthsUm, type BandObservation } from '../../../../makers/cosmos/galaxy/spectrum/observation';
import { NEBULA_LOG_AGE } from '../../../../makers/cosmos/galaxy/spectrum/emission/nebular';
import { dustOptics } from '../../../../core/physics/light/spectrum/opacity';
import { nuOfUm } from '../../../../core/physics/light/spectrum/domain';
import { NEAR_REACH_KPC } from '../../../../makers/cosmos/galaxy/scene/stellar/near-light';
import sedTable from '../../../../generated/default_sed_v2.json';
import { STAR_SHARE_FLOATS, type GalaxyMixture } from './mixture';
import { escapeEstimate } from './escape';
import { GALAXY_AGES, GALAXY_DUST_IR_ROWS, GALAXY_ESCAPE_HANDS, GALAXY_LIGHT_GROUPS, GALAXY_POPULATIONS, GalaxyColour } from './layout';

export interface KnownEscape { readonly share: Vector3; readonly exact: boolean }

// source: Draine & Li 2007 MW3.1 diffuse dust power per H at U = 1 and V-band cross section per gram.
const DUST_IR_POWER_PER_H = 4.47e-24;
const DUST_KV_CM2_PER_G = 4.88e-22 / 1.398e-26;
const DUST_ABS_BOL_OVER_V = 1;
const DUST_Q_PAH = 0.025;
const WARM_UM = 2.5;
const DUST_IR_AXES = 56;

// source: cloud/galaxy-real develop.py FLUCTUATION. Absolute AB magnitude of the star that gives a population its scatter from place to place, sum L^2 / sum L, at .433, .536 and .806 um. Old: blue discs have -3.17 + 2.15 (g - i) in i. Under 100 Myr: supergiants.
const GRAIN_LN_UM = [.433, .536, .806].map(Math.log) as [number, number, number];
const GRAIN_OLD = [.7, -.4, -1.7] as const, GRAIN_YOUNG = [-4.4, -4.4, -4.6] as const;

function grainNmgy(magnitudes: readonly [number, number, number], um: number, distanceMpc: number): number {
  const x = Math.log(um), i = x < GRAIN_LN_UM[1] ? 0 : 1, f = clamp((x - GRAIN_LN_UM[i]!) / (GRAIN_LN_UM[i + 1]! - GRAIN_LN_UM[i]!), 0, 1);
  return 10 ** (-.4 * (magnitudes[i]! + f * (magnitudes[i + 1]! - magnitudes[i]!) + 2.5 + 5 * Math.log10(distanceMpc)));
}

function between(lut: Float32Array, offset: number, count: number, value: number): readonly [number, number] {
  let index = 0;
  while (index < count - 2 && lut[offset + index + 1]! <= value) index++;
  const lo = lut[offset + index]!, hi = lut[offset + index + 1]!;
  return [index, hi > lo ? clamp((value - lo) / (hi - lo), 0, 1) : 0];
}

function addLight(out: number[], lut: Float32Array, light: number, logAge: number, logZ: number, table = 0): number[] {
  const [age, a] = between(lut, LUT_AGE, BAND_LUT_N_AGE, logAge), [metal, z] = between(lut, 0, BAND_LUT_N_Z, logZ);
  const poor = 4 * (BAND_LUT_HEADER_VEC4S + table + metal * BAND_LUT_N_AGE + age), rich = poor + 4 * BAND_LUT_N_AGE;
  for (let c = 0; c < 4; c++) out[c]! += light * ((1 - z) * ((1 - a) * lut[poor + c]! + a * lut[poor + 4 + c]!) + z * ((1 - a) * lut[rich + c]! + a * lut[rich + 4 + c]!));
  return out;
}

function dustIr(lut: Float32Array, whole: readonly number[]): Float32Array {
  const out = new Float32Array(4 * GALAXY_DUST_IR_ROWS), nq = BAND_LUT_N_QPAH, nu = BAND_LUT_N_UMIN;
  const first = (BAND_LUT_HEADER_VEC4S + 2 * BAND_LUT_N_STAR) * 4;
  for (let q = 0; q < nq; q++) for (let u = 0; u < nu; u++) {
    const from = first + (q * nu + u) * 4;
    for (let c = 0; c < 3; c++) out[(u * nq + q) * 4 + c] = whole[c]! > 0 ? lut[from + c]! / whole[c]! : 0;
  }
  out.set(sedTable.grids.q_pah.slice(0, nq), 4 * DUST_IR_AXES);
  out.set(sedTable.grids.log10_u_min.slice(0, nu), 4 * (DUST_IR_AXES + 2));
  out.set([DUST_IR_POWER_PER_H, nq, nu, 0], 4 * (DUST_IR_AXES + 5));
  return out;
}

export function galaxyColour(mixture: GalaxyMixture, observed: BandObservation, known?: KnownEscape): Float32Array {
  const { lut, kExt } = bandTable(observed), restUm = resolveBandWavelengthsUm(observed).map(um => um / (1 + observed.redshiftZ));
  const grains = restUm.map(um => dustOptics(nuOfUm(um)));
  const populations = Array.from({ length: GALAXY_POPULATIONS }, () => [0, 0, 0, 0]);
  const { stars } = mixture;
  for (let i = 0; i < stars.length; i += STAR_SHARE_FLOATS) addLight(populations[stars[i]!]!, lut, stars[i + 1]!, stars[i + 2]!, stars[i + 3]!);
  const gas = (light: number) => addLight(addLight([0, 0, 0, 0], lut, light, NEBULA_LOG_AGE, 0), lut, light, NEBULA_LOG_AGE, 0, BAND_LUT_N_STAR) as [number, number, number, number], hii = gas(mixture.hii), dig = gas(mixture.dig);
  const whole = [0, 1, 2].map(c => populations.reduce((sum, row) => sum + row[c]!, 0) + hii[c]! + dig[c]!);
  const share = (row: ArrayLike<number>): number[] => [0, 1, 2].map(c => whole[c]! > 0 ? row[c]! / whole[c]! : 0);
  const rows = new Float32Array(4 * GALAXY_POPULATIONS), groups = new Float32Array(4 * GALAXY_LIGHT_GROUPS);
  populations.forEach((row, i) => rows.set([...share(row), row[3]!], 4 * i));
  mixture.groups.forEach((group, i) => {
    const sum = [0, 0, 0, 0];
    populations.forEach((row, p) => { for (let c = 0; c < 4; c++) sum[c]! += row[c]! * (p < 3 ? group.core : group.disc); });
    groups.set([...share(sum), sum[3]!], 4 * i);
  });
  // source: e0d9805e3 starlight.wgsl SF_POP_GROUP, young, old, thick disc, bulge with bar and halo
  const ageOf = [3, 3, 3, 1, 2, 0, 1, 0] as const, ages = new Float32Array(4 * GALAXY_AGES), ageShares = new Float32Array(8 * GALAXY_POPULATIONS);
  populations.forEach((row, p) => [...share(row), row[3]!].forEach((x, c) => { ages[4 * ageOf[p]! + c]! += x; }));
  populations.forEach((row, p) => {
    const age = ageOf[p]!, all = ages[4 * age + 3]!, part = all > 0 ? row[3]! / all : 0;
    ageShares[age < 3 ? 4 * p + age : 4 * (GALAXY_POPULATIONS + p)] = part;
  });
  const unitCm = mixture.kpcPerUnit * kiloparsecCm, albedo: Vector3 = [grains[0]!.albedo, grains[1]!.albedo, grains[2]!.albedo];
  const grain = (magnitudes: readonly [number, number, number]) => [0, 1, 2].map(c => whole[c]! > 0 ? grainNmgy(magnitudes, restUm[c]!, observed.distanceMpc) / whole[c]! : 0);
  const old = grain(GRAIN_OLD), young = grain(GRAIN_YOUNG);
  const escape = known?.share ?? escapeEstimate(mixture.columns, [kExt[0], kExt[1], kExt[2]], albedo);
  return GalaxyColour.write({
    extinction: { r: kExt[0], g: kExt[1], b: kExt[2], most: Math.max(...kExt) },
    albedo: { r: grains[0]!.albedo, g: grains[1]!.albedo, b: grains[2]!.albedo, scattered: mixture.scattered },
    phase: { r: grains[0]!.g, g: grains[1]!.g, b: grains[2]!.g, qPah: DUST_Q_PAH },
    warm: {
      absBolOverV: DUST_ABS_BOL_OVER_V,
      fluxScale: DUST_KV_CM2_PER_G * 1e6 * solarLuminosityErgS / unitCm ** 2,
      on: restUm.some(um => um > WARM_UM) ? 1 : 0,
    },
    populations: rows,
    hii: { r: share(hii)[0]!, g: share(hii)[1]!, b: share(hii)[2]! },
    dig: { r: share(dig)[0]!, g: share(dig)[1]!, b: share(dig)[2]! },
    groups,
    dustIr: dustIr(lut, whole),
    escape: { r: escape[0], g: escape[1], b: escape[2], known: known?.exact ? 1 : 0 },
    measured: { r: 0, g: 0, b: 0 },
    escapeParts: new Float32Array(8 * GALAXY_ESCAPE_HANDS),
    lit: { known: 0 },
    grainOld: { r: old[0]!, g: old[1]!, b: old[2]!, from: NEAR_REACH_KPC / mixture.kpcPerUnit },
    grainYoung: { r: young[0]!, g: young[1]!, b: young[2]! },
    ages,
    ageShares,
  });
}
