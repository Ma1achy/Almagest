/** The stars and the gas of a galaxy, worked out away from the frame: plain records that are handed over. */
import { generateProceduralSplats, type GeneratedSplatBuffers } from '../makers/galaxy/presets/procedural/index';
import { CameraStarfieldRefiner, generateBaseStars, hangsOnBirths, regionStars } from '../makers/galaxy/subsystems/stars/camera-starfield';
import { buildGalaxyStructureContext } from '../makers/galaxy/subsystems/galaxy-field';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word, type ProceduralGalaxyParams } from '../makers/galaxy/types';
import { evenly } from '../core/math/evenly';
import type { JobSource } from './jobs';
import { midplanesOf } from './volume/light/galaxy-midplanes';

export interface GalaxyMade {
  data: GeneratedSplatBuffers;
  middles: Float32Array[];
  /** The stars that every eye sees beside those of `data`. */ stars: Float32Array<ArrayBuffer>;
  /** Rows of `stars`: first those that `firstStars` has, in its order, then the others. */ order: Uint32Array<ArrayBuffer>;
}
export interface GalaxyAsk { address: string; params: ProceduralGalaxyParams }
/** Places of some of its stars, three numbers each: the first few lie evenly among all. */
export interface FirstStars { places: Float32Array<ArrayBuffer> }

/** As many as a galaxy shows until all of it is made. */
const FIRST = 4000;
const spread = (rows: number[]) => evenly(rows.length).map(i => rows[i]!);
/** Stars that stand where they do whether or not the places are known where gas gives birth: for these alone a galaxy is ready ten times sooner. */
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

// source: tools/perf on a busy machine: 0.1 to 0.6 s for the first stars, 2 to 8 s for all of a galaxy
export const galaxyJobs = { id: 'galaxy', jobs: {
  first: { estimateMs: 600, key: ({ address }: GalaxyAsk) => address, run: ({ params }: GalaxyAsk) => firstStars(params) },
  made: { estimateMs: 5000, key: ({ address }: GalaxyAsk) => address, run: ({ params }: GalaxyAsk) => madeGalaxy(params) },
} } satisfies JobSource;
