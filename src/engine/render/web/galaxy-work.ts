import { generateProceduralSplats, type GeneratedSplatBuffers } from '../../../makers/cosmos/galaxy/presets/procedural/index';
import { CameraStarfieldRefiner, composedStarCatalogue, generateBaseStars, hangsOnBirths, regionStars } from '../../../makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { FIRST_FIELD_STAR } from '../../../makers/cosmos/galaxy/subsystems/stars/starfield/base';
import { buildGalaxyStructureContext } from '../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { buildGalaxyScene, isComposed } from '../../../makers/cosmos/galaxy/scene/galaxy-spec';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word, type ProceduralGalaxyParams } from '../../../makers/cosmos/galaxy/types';
import { evenly } from '../../../core/math/evenly';
import type { JobSource } from '../../run/jobs/queue';
import { gasDiscsOf, type GasDisc } from '../volume/light/galaxy-midplanes';

export interface GalaxyMade {
  data: GeneratedSplatBuffers;
  discs: GasDisc[];
    stars: Float32Array<ArrayBuffer>;
    order: Uint32Array<ArrayBuffer>;
}
export interface GalaxyAsk { address: string; epoch: string; params: ProceduralGalaxyParams }
export interface FirstStars { places: Float32Array<ArrayBuffer> }

const FIRST = 4000;
const spread = (rows: number[]) => evenly(rows.length).map(i => rows[i]!);
function lasting(stars: Float32Array, count: number, gas: boolean, clocked?: true) {
  const words = new Uint32Array(stars.buffer, stars.byteOffset, stars.length), rows: number[] = [];
  for (let i = 0; i < count; i++) {
    const index = clocked ? words[i * stride + Word.seed_id]! - FIRST_FIELD_STAR : i;
    if (!gas || !hangsOnBirths(index)) rows.push(i);
  }
  return spread(rows);
}

export function firstStars(params: ProceduralGalaxyParams): FirstStars {
  if (isComposed(params)) {
    const { stars } = composedStarCatalogue(buildGalaxyScene(params), params.nStellar);
    return firstPlaces(stars, evenly(stars.length / stride));
  }
  const ctx = buildGalaxyStructureContext(params, true), { buf, count } = generateBaseStars(ctx, 1, params.nStellar, 1, []);
  return firstPlaces(buf, lasting(buf, count, !!ctx.gas, params.catalogueClock));
}

function firstPlaces(buf: Float32Array, order: readonly number[]): FirstStars {
  const rows = order.slice(0, FIRST), places = new Float32Array(3 * rows.length);
  rows.forEach((row, i) => { const at = row * stride + Word.pos; places.set(buf.subarray(at, at + 3), 3 * i); });
  return { places };
}

export function madeGalaxy(params: ProceduralGalaxyParams): GalaxyMade {
  const data = generateProceduralSplats({ ...params, smallNebulae: false, enableFractalDust: false, nDustEmit: 0 }), ctx = data.structureCtx;
  ctx.params = params;
  const stars = new CameraStarfieldRefiner(false, 0, 0).setModel('', ctx, data.resolvedStarLum1e6LsunR).baseStars, all = stars.length / stride;
  const order = Uint32Array.from(isComposed(params) ? evenly(all) : lastingOrder(ctx, stars, params.catalogueClock));
  return { data, discs: gasDiscsOf(data), stars, order };
}

function lastingOrder(ctx: ReturnType<typeof buildGalaxyStructureContext>, stars: Float32Array, clock: ProceduralGalaxyParams['catalogueClock']) {
  const all = stars.length / stride, first = lasting(stars, all - regionStars(ctx).count, !!ctx.gas, clock), had = new Set(first);
  const rest = Array.from({ length: all }, (_, i) => i).filter(i => !had.has(i));
  return [...first, ...spread(rest)];
}

// source: tools/measure/perf on a busy machine: 0.1 to 0.6 s for the first stars, 2 to 8 s for all of a galaxy
export const galaxyJobs = { id: 'galaxy', jobs: {
  first: { estimateMs: 600, keep: 'stars-1', remember: true, key: ({ address, epoch }: GalaxyAsk) => epoch + '/' + address, run: ({ params }: GalaxyAsk) => firstStars(params) },
  made: { estimateMs: 5000, keep: 'galaxy-1', remember: true, key: ({ address, epoch }: GalaxyAsk) => epoch + '/' + address, run: ({ params }: GalaxyAsk) => madeGalaxy(params) },
} } satisfies JobSource;
