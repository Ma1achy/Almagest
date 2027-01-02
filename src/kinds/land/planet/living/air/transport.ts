import { compileWasm, heldFile, instantiateWasmModule } from '../../../../../core/loading/wasm';
import { attempt, attemptSteps, failed, succeeded } from '../../../../../core/result';
import { keptAirSteps, packedAir, solveAirSteps, type AirCore } from '../../../../../engine/render/light/sky/solve';
import { skyBandsUm, skyRgb } from '../../../../../engine/render/light/sky/bands';
import { atOnce } from '../../../../../makers/cosmos/galaxy/slices';
import type { Answer } from '../../../../../universe/address/faces';
import type { AirKept, AirLamp, AirSurfaceLight, AirSweep, AirView, SolveAsk } from '../../../../../universe/systems/air/gives';
import type { AirCells } from './cells';

interface Maker extends Required<AirCore> {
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

export async function* keepAirSteps(ask: SolveAsk): AsyncGenerator<void, Answer<Float32Array>> {
  const program = await transportProgram();
  if (!program.ok) return program;
  const made = instantiateWasmModule<Maker>('sky light', program.value);
  return made.ok ? yield* keptAirSteps(made.value, ask) : failed(fault(made.error.message));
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

export const transport = (...from: Parameters<typeof transportSteps>): Answer<AirView> => atOnce(transportSteps(...from));

export function* transportSteps(module: WebAssembly.Module, profile: Float32Array, lamps: AirLamp[], cells: AirCells,
  heightM: number, seed: number, nightWm2SrUm?: readonly number[], kept?: AirKept, first?: boolean, groundM = 0): Generator<void, Answer<AirView>> {
  const made = instantiateWasmModule<Maker>('sky light', module);
  if (!made.ok) return failed(fault(made.error.message));
  const core = made.value;
  const result = yield* attemptSteps((function* (): Generator<void, Answer<AirView>> {
    const solved = yield* solveAirSteps(core, {
      opticalProfile: profile, lamps, nightWm2SrUm,
      radiusUm: cells.radiusUm, variance: cells.variance, refractiveIndex: cells.refractiveIndex,
      includeIce: cells.ice && cells.pristineIce !== false, includeRain: cells.rain, kept, first,
    });
    if (!solved.ok) return solved;
    yield;
    const { index, sky } = solved.value;
    const stats = (at: number): AirSweep => {
      const row = new Float32Array(core.memory.buffer, at, 2);
      return { sweeps: row[0]!, residual: row[1]! };
    };
    const { data, width, cellM, layerM, sea, ice, rain } = cells;
    const layers = cells.layers ?? width;
    const at = core.air_room(data.length);
    new Float32Array(core.memory.buffer, at, data.length).set(data);
    const status = core.air_cells(index, width, layers, cellM, layerM, Number(sea));
    if (status < 0) return invalid('Check the cloud, terrain and haze cells (' + status + ').');
    const cellStats = stats(at);
    yield;
    const surfaceAt = core.air_room(12);
    const surfaceStatus = core.air_surface(index, groundM);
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
      rays: march(core, index, groundM + heightM, seed),
      pack: () => packedAir(core, index),
    });
  })(), fault);
  return result.ok ? result.value : result;
}
