import * as det from '../../../../core/math/det';
import { SED_TABLE, stellarGrid } from './emission/stellar-spectra';
import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, BAND_LUT_N_STAR } from './band-table';
import { filmDevice, layerBasis } from './film-device';
import type { ProceduralGalaxyParams } from '../types';
import type { ObsState } from '../obs';
import { bandGrainOptics, grainOptics, type BandOptics } from '../../../../core/physics/light/dust/grain';
import { type BandObservation, resolveBandWavelengthsUm, bands, bandRedshift } from './observation';
import { channelMixFor } from './band-colours';
import { NEBULA_LOG_AGE } from './emission/nebular';
import { customBand, tableBand, channelExtinction } from './passbands';

let filmOptics: { key: string; value: [BandOptics, BandOptics, BandOptics] } | undefined;
export function filmGrainOptics(id: Parameters<typeof filmDevice>[0], redshiftZ: number) {
  const key = `${id}|${redshiftZ}`;
  if (filmOptics?.key !== key) {
    const { stock } = filmDevice(id);
    filmOptics = { key, value: [0, 1, 2].map(c =>
      grainOptics(layerBasis(stock, c, SED_TABLE.scrubber.wavelength_um, redshiftZ).restUm)) as [BandOptics, BandOptics, BandOptics] };
  }
  return filmOptics.value;
}

export const galaxyRedshifts = (params: Pick<ProceduralGalaxyParams, 'placements'>, obs: BandObservation): number[] =>
  params.placements?.length ? params.placements.map((p) => p.redshiftZ ?? obs.redshiftZ) : [obs.redshiftZ];

export const observationAt = (obs: ObsState, z: number): ObsState => z === obs.redshiftZ ? obs :
  { ...obs, redshiftZ: z, distanceMpc: obs.distanceMpc * det.whole(((1 + z) / (1 + obs.redshiftZ)), 2) };

export function channelGrainOptics(obs: BandObservation, restUm: readonly [number, number, number]): [BandOptics, BandOptics, BandOptics] {
  if (obs.presentMode === 1 && obs.filmDevice && obs.filmDevice !== 'telescope') return filmGrainOptics(obs.filmDevice, obs.redshiftZ);
  const mixed = obs.presentMode === 1 && !!channelMixFor(obs);
  return restUm.map((lam, c) => {
    const id = obs.bandIds[c] ?? '';
    const band = !mixed && obs.surveyPreset !== 'custom_lambda' && bands.has(id) ? bandGrainOptics(id, bandRedshift(obs)) : null;
    const custom = band ? null : customBand(obs, c);
    return band ?? (custom && !tableBand(obs, custom, c) ? channelExtinction(custom) : grainOptics(lam));
  }) as [BandOptics, BandOptics, BandOptics];
}

export function bandScattering(obs: BandObservation): { restUm: [number, number, number]; albedo: number[]; g: number[] } {
  const inv = 1 / Math.max(1 + obs.redshiftZ, 1), lam = resolveBandWavelengthsUm(obs);
  const restUm = [0, 1, 2].map((c) => Math.max(lam[c]! * inv, 0.09)) as [number, number, number];
  const o = channelGrainOptics(obs, restUm);
  return { restUm, albedo: o.map((x) => x.albedo), g: o.map((x) => x.g) };
}
export function youngLight(lut: Float32Array) {
  const at = (offset: number, c: number) => stellarGrid(NEBULA_LOG_AGE, 0, 0, SED_TABLE.grids.log10_z_solar.map((_, z) =>
    SED_TABLE.grids.log10_age_yr.map((_a, a) => lut[4 * (offset + z * BAND_LUT_N_AGE + a) + c]!)));
  return { stars: [0, 1, 2].map(c => at(BAND_LUT_HEADER_VEC4S, c)), gas: [0, 1, 2].map(c => at(BAND_LUT_HEADER_VEC4S + BAND_LUT_N_STAR, c)) };
}
