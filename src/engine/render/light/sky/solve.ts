import { attempt, failed, succeeded } from '../../../../core/result';
import { WATER_VAPOUR } from '../../../../core/physics/matter/vapour';
import { phaseAnglesRad, skyBandsUm } from './bands';
import { dropPhase } from './drops';
import type { Answer } from '../../../../universe/address/faces';
import type { AirLamp, AirSweep } from '../../../../universe/systems/air/gives';

export interface AirPackInput {
  readonly opticalProfile: Float32Array;
  readonly lamps: readonly AirLamp[];
  readonly nightWm2SrUm?: readonly number[];
  readonly radiusUm?: number;
  readonly variance?: number;
  readonly refractiveIndex?: number;
  readonly includeIce?: boolean;
  readonly includeRain?: boolean;
}

const invalid = (says: string): Answer<never> => failed({ kind: 'outside-law', law: 'sky light', says });

export interface AirCore {
  memory: WebAssembly.Memory;
  room(n: number): number;
  light_table(kind: number): number;
  air_room?(words: number): number;
  air_ice?(radiusRad: number, samples: number): number;
  air_open?(nodes: number, angles: number, order: number): number;
  air_ptr?(): number;
  air_pack?(index: number): number;
}

function putTable(core: AirCore, kind: number, data: Float32Array): Answer<void> {
  const at = core.room(data.length);
  new Float32Array(core.memory.buffer, at, data.length).set(data);
  const status = core.light_table(kind);
  return status < 0
    ? invalid(`Optical table ${kind} failed validation (${status}).`)
    : succeeded(undefined);
}

export function solveAir(core: AirCore, input: AirPackInput): Answer<{ index: number; sky: AirSweep }> {
  const { air_room, air_ptr, air_pack, air_open, air_ice } = core;
  if (!air_room || !air_ptr || !air_pack || !air_open || !air_ice) {
    return failed({ kind: 'part-not-in-yet', what: 'air table packer in weather maker' });
  }
  if (input.lamps.length === 0) {
    return invalid('Provide at least one lamp to solve the atmosphere.');
  }
  const built = attempt((): Answer<{ index: number; sky: AirSweep }> => {
    const radiusRad = input.lamps[0]!.radiusRad;
    const refractiveIndex = input.refractiveIndex ?? WATER_VAPOUR.refractiveIndex;
    const gas = putTable(core, 0, input.opticalProfile);
    if (!gas.ok) return gas;
    // source: sky-light/inputs.py, drop and rain Mie quadrature.
    const drop = putTable(
      core,
      1,
      dropPhase({ radiusUm: input.radiusUm ?? 9, variance: input.variance ?? 0.06, samples: 240, refractiveIndex }, radiusRad),
    );
    if (!drop.ok) return drop;
    if (input.includeIce !== false) {
      const length = 4 * (phaseAnglesRad.length + 1);
      const at = air_room(length);
      new Float32Array(core.memory.buffer, at, length).set(skyBandsUm);
      // source: air.test.ts resolves the 22 degree ice halo with 65536 prism paths.
      if (air_ice(radiusRad, 65536) < 0) return invalid('Could not compute crystal phase table.');
    }
    if (input.includeRain !== false) {
      const rain = putTable(
        core,
        3,
        dropPhase({ radiusUm: 320, variance: 0.02, samples: 64, refractiveIndex }, radiusRad),
      );
      if (!rain.ok) return rain;
    }
    const beams = input.lamps.flatMap(lamp => [...lamp.eastNorthUp, lamp.radiusRad, ...lamp.fluxWm2Um]);
    if (input.nightWm2SrUm && input.nightWm2SrUm.length === 4) beams.push(...input.nightWm2SrUm);
    const start = air_room(beams.length);
    new Float32Array(core.memory.buffer, start, beams.length).set(beams);
    // source: planet-air section 4, second order for molecular scattering, fourth for haze.
    const profile = input.opticalProfile;
    const scatterers = new Uint32Array(profile.buffer, profile.byteOffset, 6)[3]!;
    const index = air_open(24, 6, scatterers <= 1 ? 2 : 4);
    if (index < 0) return invalid(`Could not solve atmosphere harmonics (${index}).`);
    const stats = new Float32Array(core.memory.buffer, start, 2);
    return succeeded({ index, sky: { sweeps: stats[0]!, residual: stats[1]! } });
  }, why => ({ kind: 'not-loaded' as const, face: 'air', why: String(why) }));
  return built.ok ? built.value : built;
}

export function packedAir(core: AirCore, index: number): Answer<Float32Array> {
  const { air_ptr, air_pack } = core;
  if (!air_ptr || !air_pack) return failed({ kind: 'part-not-in-yet', what: 'air table packer in weather maker' });
  const built = attempt((): Answer<Float32Array> => {
    const words = air_pack(index);
    if (words <= 0) return invalid(`Could not pack atmosphere tables (${words}).`);
    const ptr = air_ptr();
    return succeeded(new Float32Array(core.memory.buffer, ptr, words).slice());
  }, why => ({ kind: 'not-loaded' as const, face: 'air', why: String(why) }));
  return built.ok ? built.value : built;
}
