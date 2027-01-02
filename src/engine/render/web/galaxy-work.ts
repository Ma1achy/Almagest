import { galaxyPopulationSteps, type GalaxyPopulation } from '../../../makers/cosmos/galaxy/presets/procedural/index';
import { CameraStarfieldRefiner, composedStarCatalogue, generateBaseStars, hangsOnBirths, rankCounts } from '../../../makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { regionMembers } from '../../../makers/cosmos/galaxy/scene/regions/region-members';
import { FIRST_FIELD_STAR } from '../../../makers/cosmos/galaxy/subsystems/stars/starfield/base';
import { buildGalaxyStructureContext } from '../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { buildGalaxyScene, isComposed } from '../../../makers/cosmos/galaxy/scene/galaxy-spec';
import { STELLAR_POINT_FLOATS as stride, Word, type ProceduralGalaxyParams } from '../../../makers/cosmos/galaxy/types';
import { atOnce, SLICE_MS } from '../../../makers/cosmos/galaxy/slices';
import { evenly } from '../../../core/math/evenly';
import type { JobSource } from '../../run/jobs/queue';
import { gasDiscsOf, type GasDisc } from '../volume/light/galaxy-midplanes';

export interface GalaxyMade {
  data: GalaxyPopulation;
  discs: GasDisc[];
  stars: Float32Array<ArrayBuffer>;
  bright: Float32Array<ArrayBuffer>;
  order: Uint32Array<ArrayBuffer>;
}
export interface GalaxyAsk { address: string; epoch: string; params: ProceduralGalaxyParams }
export const galaxyAsk = (sky: string, address: string, params: ProceduralGalaxyParams, etaMpc: number): GalaxyAsk => ({ address, epoch: sky + '@' + etaMpc, params });
export interface FirstStars { places: Float32Array<ArrayBuffer> }

const FIRST = 4000;
// source: ESTIMATE, 128–512 preview marks limit the first worker reply. At 256, three f32 coordinates per mark use 3 KiB.
const FIRST_MARKS = 256;
export const previewStars = (params: ProceduralGalaxyParams) => firstStars(params, FIRST_MARKS);
const spread = (rows: number[]) => evenly(rows.length).map(i => rows[i]!);
function lasting(stars: Float32Array, count: number, gas: boolean, clocked?: true) {
  const words = new Uint32Array(stars.buffer, stars.byteOffset, stars.length), rows: number[] = [];
  for (let i = 0; i < count; i++) {
    const index = clocked ? words[i * stride + Word.seed_id]! - FIRST_FIELD_STAR : i;
    if (!gas || !hangsOnBirths(index)) rows.push(i);
  }
  return spread(rows);
}

export const firstStars = (params: ProceduralGalaxyParams, most = FIRST): FirstStars => atOnce(firstStarsSteps(params, most));

function* firstStarsSteps(params: ProceduralGalaxyParams, most: number): Generator<void, FirstStars> {
  if (isComposed(params)) {
    const { stars } = composedStarCatalogue(buildGalaxyScene(params), params.nStellar);
    return firstPlaces(stars, evenly(stars.length / stride), most);
  }
  const ctx = buildGalaxyStructureContext(params, false);
  yield;
  const { buf, count } = generateBaseStars(ctx, 1, params.nStellar, 1, []);
  return firstPlaces(buf, lasting(buf, count, ctx.equilibriumGas, params.catalogueClock), most);
}

function firstPlaces(buf: Float32Array, order: readonly number[], most: number): FirstStars {
  const rows = order.slice(0, most), places = new Float32Array(3 * rows.length);
  rows.forEach((row, i) => { const at = row * stride + Word.pos; places.set(buf.subarray(at, at + 3), 3 * i); });
  return { places };
}

export function madeGalaxy(params: ProceduralGalaxyParams): GalaxyMade {
  return atOnce(madeGalaxySteps(params, false));
}

function* madeGalaxySteps(params: ProceduralGalaxyParams, sliced = true): Generator<void, GalaxyMade> {
  const data = yield* galaxyPopulationSteps(params, { skipDustAndRemnants: true }, sliced);
  if (sliced) yield;
  const ctx = data.structureCtx;
  const own = ctx.params;
  const model = new CameraStarfieldRefiner(false, 0, 0);
  const composed = isComposed(params);
  const starsAt = (tier: ProceduralGalaxyParams['qualityTier']) => {
    ctx.params = { ...own, qualityTier: tier };
    return model.setModel('', ctx, data.resolvedStarLum1e6LsunR).baseStars;
  };
  const bright = starsAt('ultra_180k');
  const stars = composed ? starsAt(params.qualityTier) : pictureRanks(ctx, own, bright);
  ctx.params = own;
  const all = stars.length / stride;
  const order = Uint32Array.from(isComposed(params) ? evenly(all) : lastingOrder(ctx, stars, params.catalogueClock));
  return { data, discs: gasDiscsOf(data), stars, bright, order };
}

function pictureRanks(ctx: ReturnType<typeof buildGalaxyStructureContext>, params: ProceduralGalaxyParams, bright: Float32Array<ArrayBuffer>) {
  const end = FIRST_FIELD_STAR + rankCounts(ctx, params.nStellar, 1).nStars;
  ctx.params = params;
  const limit = FIRST_FIELD_STAR + rankCounts(ctx, params.nStellar, 1).nStars;
  const words = new Uint32Array(bright.buffer, bright.byteOffset, bright.length);
  let first = 0;
  while (first < words.length && words[first + Word.seed_id]! < limit) first += stride;
  let after = first;
  while (after < words.length && words[after + Word.seed_id]! < end) after += stride;
  if (first === after) return bright;
  const kept = new Uint32Array(words.length - (after - first));
  kept.set(words.subarray(0, first));
  kept.set(words.subarray(after), first);
  return new Float32Array(kept.buffer);
}

function lastingOrder(ctx: ReturnType<typeof buildGalaxyStructureContext>, stars: Float32Array, clock: ProceduralGalaxyParams['catalogueClock']) {
  const all = stars.length / stride, first = lasting(stars, all - regionMembers(ctx).length, !!ctx.gas, clock), had = new Set(first);
  const rest = Array.from({ length: all }, (_, i) => i).filter(i => !had.has(i));
  return [...first, ...spread(rest)];
}

// source: tools/measure/perf on a busy machine: 0.1 to 0.6 s for the first stars, 2 to 8 s for all of a galaxy
export const galaxyJobs = { id: 'galaxy', jobs: {
  first: { estimateMs: 600, keep: 'stars-2', remember: true, key: ({ address, epoch }: GalaxyAsk) => epoch + '/' + address, run: ({ params }: GalaxyAsk) => previewStars(params), steps: ({ params }: GalaxyAsk) => firstStarsSteps(params, FIRST_MARKS) },
  made: { estimateMs: 5000, opens: 12_000, keep: 'galaxy-4', remember: true, key: ({ address, epoch }: GalaxyAsk) => epoch + '/' + address, run: ({ params }: GalaxyAsk) => madeGalaxy(params),
    sliceMs: () => SLICE_MS, steps: ({ params }: GalaxyAsk) => madeGalaxySteps(params) },
} } satisfies JobSource;
