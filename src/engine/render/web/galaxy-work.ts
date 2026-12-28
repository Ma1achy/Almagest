import { generateProceduralSplats, type GeneratedSplatBuffers } from '../../../makers/cosmos/galaxy/presets/procedural/index';
import { CameraStarfieldRefiner, generateBaseStars, hangsOnBirths, regionStars } from '../../../makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { buildGalaxyStructureContext } from '../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word, type ProceduralGalaxyParams } from '../../../makers/cosmos/galaxy/types';
import { evenly } from '../../../core/math/evenly';
import type { JobSource } from '../../run/jobs/queue';
import { midplanesOf } from '../volume/light/galaxy-midplanes';

export interface GalaxyMade {
  data: GeneratedSplatBuffers;
  middles: Float32Array[];
    stars: Float32Array<ArrayBuffer>;
    order: Uint32Array<ArrayBuffer>;
}
export interface GalaxyAsk { address: string; params: ProceduralGalaxyParams }
export interface FirstStars { places: Float32Array<ArrayBuffer> }

const FIRST = 4000;
const spread = (rows: number[]) => evenly(rows.length).map(i => rows[i]!);
function lasting(count: number, gas: boolean) {
  const rows: number[] = [];
  for (let i = 0; i < count; i++) if (!gas || !hangsOnBirths(i)) rows.push(i);
  return spread(rows);
}

export function firstStars(params: ProceduralGalaxyParams): FirstStars {
  const ctx = buildGalaxyStructureContext(params, true), { buf, count } = generateBaseStars(ctx, 1, params.nStellar, 1, []);
  const rows = lasting(count, !!ctx.gas).slice(0, FIRST), places = new Float32Array(3 * rows.length);
  rows.forEach((row, i) => { const at = row * stride + Word.pos; places.set(buf.subarray(at, at + 3), 3 * i); });
  return { places };
}

export function madeGalaxy(params: ProceduralGalaxyParams): GalaxyMade {
  const data = generateProceduralSplats({ ...params, smallNebulae: false, enableFractalDust: false, nDustEmit: 0 }), ctx = data.structureCtx;
  ctx.params = params;
  const stars = new CameraStarfieldRefiner(false, 0, 0).setModel('', ctx, data.resolvedStarLum1e6LsunR).baseStars, all = stars.length / stride;
  const first = lasting(all - regionStars(ctx).count, !!ctx.gas), had = new Set(first);
  return { data, middles: midplanesOf(data), stars, order: Uint32Array.from([...first, ...spread(Array.from({ length: all }, (_, i) => i).filter(i => !had.has(i)))]) };
}

// source: tools/measure/perf on a busy machine: 0.1 to 0.6 s for the first stars, 2 to 8 s for all of a galaxy
export const galaxyJobs = { id: 'galaxy', jobs: {
  first: { estimateMs: 600, key: ({ address }: GalaxyAsk) => address, run: ({ params }: GalaxyAsk) => firstStars(params) },
  made: { estimateMs: 5000, key: ({ address }: GalaxyAsk) => address, run: ({ params }: GalaxyAsk) => madeGalaxy(params) },
} } satisfies JobSource;
