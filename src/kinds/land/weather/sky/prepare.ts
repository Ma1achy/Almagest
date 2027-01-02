import { failed, succeeded } from '../../../../core/result';
import { reserveSky } from '../../../../engine/render/volume/clouds/reserve';
import type { CloudSkyInput } from '../../../../engine/render/volume/clouds/pack';
import type { Answer } from '../../../../universe/address/faces';
import { spanCount } from '../march/sky';
import { cycloneWindows, grids } from './fields';
import type { SkyInputs } from './inputs';
import type { Layer } from './layer';
import { openGlobe, SkyMaker, type LitSky, type SkyWorld } from './maker';
import type { SkyPlan } from './plan';

const MOST_STEPS = 4000;
const LEAST_EXTINCTION_PER_M = 0.14;

export function boundOf(sky: CloudSkyInput) {
  const halfM = 1000 * (sky.radiusKm + sky.topKm);
  return { sky, leastM: [-halfM, -halfM, -halfM] as [number, number, number], sizeM: [2 * halfM, 2 * halfM, 2 * halfM] as [number, number, number],
    up: sky.eyeDir, minStepM: 0, maxSteps: MOST_STEPS, maxExtinctionPerM: LEAST_EXTINCTION_PER_M, lamps: [] };
}

export function* prepareSky(layer: Layer, world: SkyWorld, seen: LitSky, plan: SkyPlan): Generator<void, Answer<SkyInputs>> {
  const { core } = layer;
  openGlobe(core, world, plan.fineWide);
  const fields = grids(core, world.globe, world.hours, plan.fineWide);
  const fault = (cause: unknown): Answer<never> => failed({ kind: 'not-loaded', face: 'clouds', why: String(cause) });
  if (!fields.ok) return fault(fields.error.cause);
  yield;
  const { sky, grown } = yield* new SkyMaker(layer, world).unlaid(seen, plan);
  const sheets = sky.sheets.map(({ c, halfKm, size }) => ({ c, half: halfKm, size }));
  const vols = sky.vols!.map(({ c, halfKm, nx, nz, topKm }) => ({ c, half: halfKm, cells: nx, levels: nz, top: topKm }));
  const windows = yield* cycloneWindows(core, fields.value, sheets);
  if (!windows.ok) return fault(windows.error.cause);
  return succeeded({ ...reserveSky(boundOf(sky), spanCount), ...fields.value, sheets, vols, grown, windows: windows.value, eye: seen.up, star: seen.sun });
}
