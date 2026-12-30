import { compileWasm, heldFile, instantiateWasmModule } from '../../../../../core/loading/wasm';
import { attempt, failed, succeeded } from '../../../../../core/result';
import { WATER_VAPOUR } from '../../../../../core/physics/matter/vapour';
import { dropPhase } from '../../../../../engine/render/light/sky/drops';
import { phaseAnglesRad, skyBandsUm, skyRgb } from '../../../../../engine/render/light/sky/bands';
import type { Answer } from '../../../../../universe/address/faces';
import type { AirLamp, AirSurfaceLight, AirSweep, AirView } from '../../../../../universe/systems/air/gives';
import type { AirCells } from './cells';

interface Maker {
  memory: WebAssembly.Memory;
  room(n: number): number;
  light_table(kind: number): number;
  air_room(n: number): number;
  air_ice(radiusRad: number, samples: number): number;
  air_open(nodes: number, angles: number, order: number): number;
  air_cells(index: number, width: number, height: number, cellM: number, layerM: number, sea: number): number;
  air_rays(index: number, heightM: number, pixelRad: number, disc: number, paths: number, seed: number): number;
  air_surface(index: number, heightM: number): number;
}

const program = heldFile('sky light', () => new URL('../../../weather/weather.wasm', import.meta.url));
const fault = (why: unknown) => ({ kind: 'not-loaded' as const, face: 'air', why: String(why) });
const invalid = (says: string): Answer<never> => failed({ kind: 'outside-law', law: 'sky light', says });

export async function transportProgram(): Promise<Answer<WebAssembly.Module>> {
  const ready = await program.soon();
  if (!ready.ok) return failed(fault(ready.error.message));
  const compiled = compileWasm('sky light', program.loaded());
  return compiled.ok ? compiled : failed(fault(compiled.error.message));
}

function table(core: Maker, kind: number, data: Float32Array): Answer<void> {
  const at = core.room(data.length);
  new Float32Array(core.memory.buffer, at, data.length).set(data);
  const status = core.light_table(kind);
  return status < 0 ? invalid('Check the dimensions and values of optical table ' + kind + ' (' + status + ').') : succeeded(undefined);
}

function march(core: Maker, index: number, heightM: number, seed: number): AirView['rays'] {
  return (directions, pixelRad, paths = 0) => {
    const count = directions.length / 3;
    if (!Number.isInteger(count) || !count || !Number.isInteger(paths) || paths < 0 || paths > 0xffffffff)
      return invalid('Give east, north and up per ray and a nonnegative whole path count.');
    const read = attempt(() => {
      const at = core.air_room(count * 8);
      const rows = () => new Float32Array(core.memory.buffer, at, count * 8);
      const input = rows();
      input.fill(0);
      for (let i = 0; i < count; i++) input.set(directions.subarray(3 * i, 3 * i + 3), i * 8);
      const status = core.air_rays(index, heightM, pixelRad, Number(!paths), paths, seed);
      if (status < 0) return invalid('Check the ray directions, height and pixel width in radians (' + status + ').');
      const output = rows(), radianceWm2SrUm = new Float32Array(count * 4), other = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        radianceWm2SrUm.set(output.subarray(8 * i, 8 * i + 4), i * 4);
        other.set(output.subarray(8 * i + 4, 8 * i + 8), i * 4);
      }
      return succeeded({ radianceWm2SrUm, ...paths ? { tracedWm2SrUm: other } : { transmission: other } });
    }, fault);
    return read.ok ? read.value : read;
  };
}

export function transport(module: WebAssembly.Module, profile: Float32Array, lamps: AirLamp[], cells: AirCells,
  heightM: number, seed: number, nightWm2SrUm?: readonly number[]): Answer<AirView> {
  const made = instantiateWasmModule<Maker>('sky light', module);
  if (!made.ok) return failed(fault(made.error.message));
  const core = made.value;
  const result = attempt((): Answer<AirView> => {
    const radiusRad = lamps[0]!.radiusRad;
    const gas = table(core, 0, profile);
    if (!gas.ok) return gas;
    // source: sky-light/inputs.py, drop and rain phase quadrature. Clear cells have zero droplet extinction.
    const refractiveIndex = cells.refractiveIndex ?? WATER_VAPOUR.refractiveIndex;
    const drop = table(core, 1, dropPhase({ radiusUm: cells.radiusUm ?? 9, variance: 0.06, samples: 240, refractiveIndex }, radiusRad));
    if (!drop.ok) return drop;
    if (cells.ice) {
      const length = 4 * (phaseAnglesRad.length + 1), at = core.air_room(length);
      new Float32Array(core.memory.buffer, at, length).set(skyBandsUm);
      // source: air.test.ts resolves the inner halo with 65536 prism paths.
      if (core.air_ice(radiusRad, 65536) < 0) return invalid('Check the star radius and crystal phase.');
    }
    if (cells.rain) {
      const rain = table(core, 3, dropPhase({ radiusUm: 320, variance: 0.02, samples: 64, refractiveIndex }, radiusRad));
      if (!rain.ok) return rain;
    }
    const stats = (at: number): AirSweep => {
      const row = new Float32Array(core.memory.buffer, at, 2);
      return { sweeps: row[0]!, residual: row[1]! };
    };
    const beams = lamps.flatMap(lamp => [...lamp.eastNorthUp, lamp.radiusRad, ...lamp.fluxWm2Um]);
    if (nightWm2SrUm && nightWm2SrUm.length === 4) beams.push(...nightWm2SrUm);
    const start = core.air_room(beams.length);
    new Float32Array(core.memory.buffer, start, beams.length).set(beams);
    // source: planet-air section 4, 4th-order harmonics over 24 solar elevation nodes.
    const index = core.air_open(24, 6, 4);
    if (index < 0) return invalid('Check the sky profile and harmonic convergence (' + index + ').');
    const sky = stats(start);
    const { data, width, cellM, layerM, sea, ice, rain } = cells;
    const at = core.air_room(data.length);
    new Float32Array(core.memory.buffer, at, data.length).set(data);
    const status = core.air_cells(index, width, width, cellM, layerM, Number(sea));
    if (status < 0) return invalid('Check the cloud, terrain and haze cells (' + status + ').');
    const cellStats = stats(at);
    const surfaceAt = core.air_room(12);
    const surfaceStatus = core.air_surface(index, 0);
    if (surfaceStatus < 0) return invalid('Check the surface irradiance height (' + surfaceStatus + ').');
    const surfaceRow = new Float32Array(core.memory.buffer, surfaceAt, 12);
    const surface: AirSurfaceLight = {
      albedo: Array.from(surfaceRow.subarray(0, 4)),
      directWm2Um: Array.from(surfaceRow.subarray(4, 8)),
      skyWm2Um: Array.from(surfaceRow.subarray(8, 12)),
    };
    return succeeded({
      lamps, bandsUm: skyBandsUm, bandToRgb: skyRgb, sky, cells: cellStats,
      volume: { radiusM: profile[6]!, topM: profile[7]!, opticalProfile: profile, cells: { width, cellM, layerM, sea, ice, rain } },
      surface,
      emission: { oxygenCdM2: profile[9]!, nightWm2SrUm: nightWm2SrUm ? [...nightWm2SrUm] : [0, 0, 0, 0] },
      rays: march(core, index, heightM, seed),
    });
  }, fault);
  return result.ok ? result.value : result;
}
