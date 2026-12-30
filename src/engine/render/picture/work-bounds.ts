import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';

// source: WebGPU minimum maxComputeWorkgroupsPerDimension (65535), 256 B dynamic uniform alignment, and ~1-3 ms dispatch budget.
export const WORKGROUP_1D = 64;
export const WORKGROUP_2D = 8;
export const ALLOC_STRIP = 8;
export const METER_BLOCK_PX = 4;
export const METER_GROUP_PX = WORKGROUP_2D * METER_BLOCK_PX;
export const UNIFORM_ALIGN_BYTES = 256;
export const MAX_PIXEL_POINT_SLOTS = 8;
export const MAX_DIRECT_TILE_SPAN = 64;
export const MAX_WIDE_PRIMS = 16_384;
export const MAX_WIDE_PER_DISPATCH = 4_096;
export const MAX_PRIMS_PER_DISPATCH = 65_536;
export const MAX_META_WORDS_PER_DISPATCH = 262_144;
export const MAX_PIXELS_PER_DISPATCH = 262_144;
export const MAX_TILES_PER_WIDE_DISPATCH = 4_096;
export const MAX_HETERO_SUBSTEPS = 64;
export const MAX_COMPOSE_WORK_PER_DISPATCH = 524_288;
export const MAX_TILES_PER_SLICE = 64;
export const MAX_LIVE_RAYS_PER_FRAME = 65_536;
export const MAX_LIVE_WORK_PER_FRAME = 67_108_864;
export const MAX_CUSTOM_VOLUMES = 8;
export const MAX_BODY_SPACES = 4;
export const SPACE_PIXEL_BYTES = 64;
// source: galaxies/shaders/march.wgsl, a hundred and fifty steps of a usual ray through a galaxy, each some twenty reads of the store; on the chip a dispatch of four times this work took 7 ms.
export const CUSTOM_VOLUME_WORK = 3_072;
// source: nebulae/shaders/ray.wgsl NEB_MOST and front.wgsl HII_KNOTS, the longest walk of the three forms.
export const NEBULA_STEPS = 24 * 96;
// source: shaders/march.wgsl GAL_LONG_PLAIN, GAL_SHORT_PLAIN and GAL_DOUBLE_IN; twenty doublings pass any box from its least step. The rounds of a still picture take half steps.
const DOUBLED_STEPS = 2 * 6 * 20;
export const MEASURE_STEPS = 320 + 2048 + DOUBLED_STEPS;
export const CUSTOM_VOLUME_STEPS = 320 + 2 * 2048 + DOUBLED_STEPS;
// source: a first look and sixty-four even draws of each step; one draw of the Milky Way seen from the Sun is 6.2 grey levels off, so its mean moves by less than one after 39
export const LIGHT_ROUNDS = 65;
// source: measured on the chip, 96 rays one after another in each of 64 invocations were stopped at 194 ms, two milliseconds a ray of some two hundred steps; one ray each of the most steps stays under thirty
export const MAX_MEASURE_STEPS_PER_INVOCATION = MEASURE_STEPS;
export const MAX_MEASURE_STEPS_PER_DISPATCH = 128 * MEASURE_STEPS;
export const MEASURE_BLEND_FRAMES = 12;
// source: on the chip one step of filling a galaxy's light table took 3.6 ms
export const FILL_STEPS_PER_FRAME = 8;
const EXACT_DISPATCHES = 32;

export interface BinLayout {
  readonly width: number;
  readonly height: number;
  readonly pixelCount: number;
  readonly tilePx: number;
  readonly tilesX: number;
  readonly tilesY: number;
  readonly tileCount: number;
  readonly primCount: number;
  readonly generalCount: number;
  readonly maxTileItems: number;
  readonly maxPtSlots: number;
  readonly maxWidePrims: number;
  readonly metaPxBase: number;
  readonly metaWideBase: number;
  readonly metaWords: number;
  readonly pxInfoOffset: number;
  readonly ptSlotsOffset: number;
  readonly tileDataWords: number;
  readonly projFloats: number;
  readonly ptAccumWords: number;
}

export interface DispatchChunk {
  readonly start: number;
  readonly count: number;
  readonly auxStart: number;
  readonly auxCount: number;
  readonly groupsX: number;
}

export interface BinPlan {
  readonly clearMeta: readonly DispatchChunk[];
  readonly clearSlots: readonly DispatchChunk[];
  readonly project: readonly DispatchChunk[];
  readonly countWide: readonly DispatchChunk[];
  readonly allocTiles: readonly DispatchChunk[];
  readonly allocPixels: readonly DispatchChunk[];
  readonly scatterDirect: readonly DispatchChunk[];
  readonly scatterWide: readonly DispatchChunk[];
  readonly accumSlices: readonly DispatchChunk[];
  readonly finalizePixels: readonly DispatchChunk[];
  readonly totalDispatches: number;
}

export interface RowChunk {
  readonly rowStart: number;
  readonly rowCount: number;
}

export interface ComposeChunk {
  readonly firstTile: number;
  readonly tileBatch: number;
  readonly estWork: number;
}

export function spaceBytes(chunks: readonly Pick<ComposeChunk, 'tileBatch'>[], tilePx: number, stride: number, runs: number): number {
  const rays = Math.floor(tilePx / stride) ** 2;
  return runs * SPACE_PIXEL_BYTES * chunks.reduce((most, { tileBatch }) => Math.max(most, tileBatch * rays), 0);
}

export interface PassWorkBound {
  readonly pass: string;
  readonly maxWorkPerInvocation: string;
  readonly maxWorkPerDispatch: string;
}

export const PASS_WORK_BOUNDS: readonly PassWorkBound[] = [
  { pass: 'binClearMeta', maxWorkPerInvocation: '1 atomic store', maxWorkPerDispatch: `${MAX_META_WORDS_PER_DISPATCH} words` },
  { pass: 'binClearSlots', maxWorkPerInvocation: '8 atomic stores', maxWorkPerDispatch: `${MAX_PRIMS_PER_DISPATCH} slots` },
  { pass: 'binProject', maxWorkPerInvocation: `1 projection + <=${MAX_DIRECT_TILE_SPAN} tile atomics or 3 pixel atomics`, maxWorkPerDispatch: `${MAX_PRIMS_PER_DISPATCH} prims` },
  { pass: 'binCountWide', maxWorkPerInvocation: '<=64 rect tests + <=2 tile atomics', maxWorkPerDispatch: `${MAX_TILES_PER_WIDE_DISPATCH} tiles x ${MAX_WIDE_PER_DISPATCH} wide prims` },
  { pass: 'binAllocTiles', maxWorkPerInvocation: `<=${ALLOC_STRIP} tiles + <=1 global atomic`, maxWorkPerDispatch: `${MAX_PRIMS_PER_DISPATCH} tiles` },
  { pass: 'binAllocPixels', maxWorkPerInvocation: `<=${ALLOC_STRIP} pixels + <=1 global atomic`, maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'binScatterDirect', maxWorkPerInvocation: `<=${MAX_DIRECT_TILE_SPAN} tile scatters or 4 slice atomics`, maxWorkPerDispatch: `${MAX_PRIMS_PER_DISPATCH} prims` },
  { pass: 'binScatterWide', maxWorkPerInvocation: '<=64 rect tests + scatters', maxWorkPerDispatch: `${MAX_TILES_PER_WIDE_DISPATCH} tiles x ${MAX_WIDE_PER_DISPATCH} wide prims` },
  { pass: 'binAccumSlices', maxWorkPerInvocation: '4 lock-free fixed-point atomics', maxWorkPerDispatch: `${MAX_PRIMS_PER_DISPATCH} prims` },
  { pass: 'binFinalizePixels', maxWorkPerInvocation: '<=28 comparisons (<=8 pts) or 8 slice reconstructions', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'reprojectPicture', maxWorkPerInvocation: '4 depth-tested taps + 1 centre + 1 motion probe', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'composeTile', maxWorkPerInvocation: `<=${MAX_PIXEL_POINT_SLOTS} point slots, <=192 O(M log M) events, <=${MAX_HETERO_SUBSTEPS} hetero substeps, analytic disc area, <=${MAX_CUSTOM_VOLUMES} volumes of <=${CUSTOM_VOLUME_STEPS} own steps and one a tree cell and point slot, <=${NEBULA_STEPS} steps in nebulae`, maxWorkPerDispatch: `<=${MAX_COMPOSE_WORK_PER_DISPATCH} ray work units` },
  { pass: 'composeTile in a body space', maxWorkPerInvocation: `the same loop over one body's own window with <=${MAX_CUSTOM_VOLUMES} air and water volumes of <=4096 steps`, maxWorkPerDispatch: `the rays of composeTile, <=${MAX_BODY_SPACES} runs` },
  { pass: 'galaxyEscape', maxWorkPerInvocation: `1 ray of <=${MAX_MEASURE_STEPS_PER_INVOCATION} steps`, maxWorkPerDispatch: `<=${MAX_MEASURE_STEPS_PER_DISPATCH} steps, one dispatch a frame, 32 frames once a galaxy and colour` },
  { pass: 'galaxyEscapeSum', maxWorkPerInvocation: '64 pairs of rows, then 1 blend', maxWorkPerDispatch: '1 invocation' },
  { pass: 'galaxyLightGrid', maxWorkPerInvocation: '64 heights of the laws of dust and stars and <=64 clouds', maxWorkPerDispatch: '256 columns, 128 dispatches, eight a frame' },
  { pass: 'galaxyLightGather', maxWorkPerInvocation: '192 rays of <=65 steps, or 64 of <=17 with four reads of scattered light', maxWorkPerDispatch: '128 or 1024 cells, 480 dispatches, eight a frame' },
  { pass: 'galaxyLightBands', maxWorkPerInvocation: '432 reads of the moments', maxWorkPerDispatch: '4096 cells, 12 dispatches, eight a frame' },
  { pass: 'shellOfNebula', maxWorkPerInvocation: '<=121 neighbour reads or <=70 octaves of noise', maxWorkPerDispatch: '512 x 512 texels of shape or 256 x 256 of light, <=340 dispatches in two submissions, once a shell' },
  { pass: 'resolvePicture', maxWorkPerInvocation: '<=81 neighbours (stride<=4), 1 history write and 1 surface composition', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'meterClear', maxWorkPerInvocation: '1 atomic store', maxWorkPerDispatch: '260 words' },
  { pass: 'meterBins', maxWorkPerInvocation: `<=${METER_BLOCK_PX * METER_BLOCK_PX} pixel reads + run-length coalesced bin atomics`, maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'meterSolve', maxWorkPerInvocation: '256 histogram bins', maxWorkPerDispatch: '1 workgroup' },
  { pass: 'developScreen', maxWorkPerInvocation: '1 tone-map + sRGB conversion', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'readPixel', maxWorkPerInvocation: '1 storage read + unpack4x8unorm', maxWorkPerDispatch: '1 fullscreen triangle' },
];

export function computeBinLayout(
  width: number,
  height: number,
  tilePx: number,
  primCount: number,
  generalCount: number,
  limitBytes: number,
): Answer<BinLayout> {
  const pixelCount = width * height;
  const tilesX = Math.ceil(width / tilePx);
  const tilesY = Math.ceil(height / tilePx);
  const tileCount = tilesX * tilesY;
  const maxWords = Math.floor(limitBytes / 4);

  const maxWidePrims = Math.max(64, Math.min(MAX_WIDE_PRIMS, generalCount > 0 ? generalCount : 64));
  const metaPxBase = tileCount * 4 + 8;
  const metaWideBase = metaPxBase + pixelCount * 3;
  const metaWords = metaWideBase + maxWidePrims;
  if (metaWords > maxWords) {
    return failed({ kind: 'outside-law', law: 'picture-limit', says: 'Reduce the image size to fit the device binning metadata limit.' });
  }

  const maxPossibleSlots = Math.min(Math.max(64, primCount), MAX_PIXEL_POINT_SLOTS * pixelCount);
  const slotLimitByAccum = Math.floor(maxWords / 8);
  const fixedTileWords = tileCount * 4 + pixelCount;
  const availTileWords = maxWords - fixedTileWords;
  if (availTileWords < 4096) {
    return failed({ kind: 'outside-law', law: 'picture-limit', says: 'Reduce the image size to fit the device tile buffer limit.' });
  }

  const wantTileItems = Math.max(
    4096,
    generalCount > 0 ? Math.min(tileCount * 128 + generalCount * 24, Math.floor(availTileWords / 2)) : 4096,
  );
  const maxPtSlots = Math.max(64, Math.min(maxPossibleSlots, slotLimitByAccum, Math.floor((availTileWords - wantTileItems) / 8)));
  const maxTileItems = Math.max(4096, Math.min(wantTileItems, availTileWords - maxPtSlots * 8));
  const pxInfoOffset = tileCount * 4 + maxTileItems;
  const ptSlotsOffset = pxInfoOffset + pixelCount;
  const tileDataWords = ptSlotsOffset + maxPtSlots * 8;
  const projFloats = Math.max(8, primCount * 8);
  const ptAccumWords = maxPtSlots * 8;

  if (Math.max(tileDataWords, projFloats, ptAccumWords) > maxWords) {
    return failed({ kind: 'outside-law', law: 'picture-limit', says: 'Reduce visible light primitives to fit the device storage limit.' });
  }

  return succeeded({
    width,
    height,
    pixelCount,
    tilePx,
    tilesX,
    tilesY,
    tileCount,
    primCount,
    generalCount,
    maxTileItems,
    maxPtSlots,
    maxWidePrims,
    metaPxBase,
    metaWideBase,
    metaWords,
    pxInfoOffset,
    ptSlotsOffset,
    tileDataWords,
    projFloats,
    ptAccumWords,
  });
}

function splitLinear(total: number, step: number, itemsPerThread = 1): DispatchChunk[] {
  const chunks: DispatchChunk[] = [];
  for (let start = 0; start < total; start += step) {
    const count = Math.min(step, total - start);
    chunks.push({
      start,
      count,
      auxStart: 0,
      auxCount: 0,
      groupsX: Math.max(1, Math.ceil(count / (WORKGROUP_1D * itemsPerThread))),
    });
  }
  return chunks;
}

function splitWide(tileCount: number, wideCap: number): DispatchChunk[] {
  if (wideCap <= 0 || tileCount <= 0) return [];
  const chunks: DispatchChunk[] = [];
  for (let auxStart = 0; auxStart < tileCount; auxStart += MAX_TILES_PER_WIDE_DISPATCH) {
    const auxCount = Math.min(MAX_TILES_PER_WIDE_DISPATCH, tileCount - auxStart);
    for (let start = 0; start < wideCap; start += MAX_WIDE_PER_DISPATCH) {
      chunks.push({
        start,
        count: Math.min(MAX_WIDE_PER_DISPATCH, wideCap - start),
        auxStart,
        auxCount,
        groupsX: auxCount,
      });
    }
  }
  return chunks;
}

// source: bin.wgsl, the words that follow the counters of the tiles
export const BIN_TOTAL_WORDS = 6;
export const cloudsLeftAt = (tileCount: number) => 4 * tileCount + 5;
export interface LightLost { readonly entries: number; readonly points: number; readonly cloudRays: number }
export function lightLost(totals: ArrayLike<number>, { maxWidePrims }: Pick<BinLayout, 'maxWidePrims'>): LightLost {
  return { entries: totals[3]! + Math.max(0, totals[2]! - maxWidePrims), points: totals[4]!, cloudRays: totals[5]! };
}

const LEFT_OUT = 'Light left out for want of room: ';
export const sayLost = ({ entries, points, cloudRays }: LightLost) => entries + points + cloudRays
  ? LEFT_OUT + [entries && entries + ' entries in the lists of the tiles', points && points + ' points in the pixels', cloudRays && 'the farthest cloud of ' + cloudRays + ' rays'].filter(Boolean).join(' and ') : '';
export function tellLost(faults: string[], lost: LightLost): void {
  const now = sayLost(lost), at = faults.findIndex(fault => fault.startsWith(LEFT_OUT));
  if (at >= 0) faults.splice(at, 1);
  if (now) faults.push(now);
}

export function planBinDispatches(layout: BinLayout): BinPlan {
  const clearMeta = splitLinear(layout.metaWideBase, MAX_META_WORDS_PER_DISPATCH);
  const clearSlots = layout.primCount > 0 ? splitLinear(layout.maxPtSlots, MAX_PRIMS_PER_DISPATCH) : [];
  const project = layout.primCount > 0 ? splitLinear(layout.primCount, MAX_PRIMS_PER_DISPATCH) : [];
  const wideCap = layout.generalCount > 0 ? Math.min(layout.generalCount, layout.maxWidePrims) : 0;
  const countWide = splitWide(layout.tileCount, wideCap);
  const allocTiles = splitLinear(layout.tileCount, MAX_PRIMS_PER_DISPATCH, ALLOC_STRIP);
  const allocPixels = splitLinear(layout.pixelCount, MAX_PIXELS_PER_DISPATCH, ALLOC_STRIP);
  const scatterDirect = layout.primCount > 0 ? splitLinear(layout.primCount, MAX_PRIMS_PER_DISPATCH) : [];
  const scatterWide = splitWide(layout.tileCount, wideCap);
  const accumSlices = layout.primCount > 0 ? splitLinear(layout.primCount, MAX_PRIMS_PER_DISPATCH) : [];
  const finalizePixels = layout.primCount > 0 ? splitLinear(layout.pixelCount, MAX_PIXELS_PER_DISPATCH) : [];
  const totalDispatches = clearMeta.length + clearSlots.length + project.length + countWide.length
    + allocTiles.length + allocPixels.length + scatterDirect.length + scatterWide.length
    + accumSlices.length + finalizePixels.length;
  return {
    clearMeta,
    clearSlots,
    project,
    countWide,
    allocTiles,
    allocPixels,
    scatterDirect,
    scatterWide,
    accumSlices,
    finalizePixels,
    totalDispatches,
  };
}

export function planRowDispatches(width: number, height: number, maxPixels = MAX_PIXELS_PER_DISPATCH): RowChunk[] {
  const rowsPerChunk = Math.max(METER_GROUP_PX, Math.floor(maxPixels / Math.max(1, width) / METER_GROUP_PX) * METER_GROUP_PX);
  const chunks: RowChunk[] = [];
  for (let rowStart = 0; rowStart < height; rowStart += rowsPerChunk) {
    chunks.push({ rowStart, rowCount: Math.min(rowsPerChunk, height - rowStart) });
  }
  return chunks;
}

export function estimateComposeWorkPerRay(generalCount: number, lampCount: number, customCount = 0): number {
  return 1 + MAX_PIXEL_POINT_SLOTS + Math.min(generalCount, 256) + lampCount * 4 + Math.min(1, customCount) * CUSTOM_VOLUME_WORK;
}

export function planComposeDispatches(
  firstTile: number,
  tileBatch: number,
  tilePx: number,
  stride: number,
  generalCount: number,
  lampCount: number,
  customCount = 0,
): ComposeChunk[] {
  if (tileBatch <= 0) return [];
  const blocksPerSide = Math.max(1, Math.floor(tilePx / Math.max(1, stride)));
  const raysPerTile = blocksPerSide * blocksPerSide;
  const workPerTile = raysPerTile * estimateComposeWorkPerRay(generalCount, lampCount, customCount);
  const maxTiles = Math.max(1, Math.min(tileBatch, Math.floor(MAX_COMPOSE_WORK_PER_DISPATCH / Math.max(1, workPerTile))));
  const chunks: ComposeChunk[] = [];
  for (let offset = 0; offset < tileBatch; offset += maxTiles) {
    const count = Math.min(maxTiles, tileBatch - offset);
    chunks.push({ firstTile: firstTile + offset, tileBatch: count, estWork: count * workPerTile });
  }
  return chunks;
}

export function liveRaysPerFrame(generalCount: number, lampCount: number, customCount: number): number {
  return Math.max(1, Math.min(MAX_LIVE_RAYS_PER_FRAME, Math.floor(MAX_LIVE_WORK_PER_FRAME / estimateComposeWorkPerRay(generalCount, lampCount, customCount))));
}

export function exactTilesPerSlice(tilePx: number, generalCount: number, lampCount: number, customCount = 0): number {
  const workPerTile = tilePx * tilePx * estimateComposeWorkPerRay(generalCount, lampCount, customCount);
  const byWork = Math.max(1, Math.floor(MAX_COMPOSE_WORK_PER_DISPATCH / Math.max(1, workPerTile)));
  return Math.min(MAX_TILES_PER_SLICE, byWork * (customCount > 0 ? EXACT_DISPATCHES : 1));
}

// source: OURS, milliseconds of the chip for one submission that count as too long; the guard's limit is a hundred
export const BATCH_LATE_MS = 60;
const BATCH_REACH_MS = 55;
// source: MEASURED at 960 x 600 (30 December 2026), sixteen rays of one tile through the dearest program
const DEAREST_RAY_MS = 10 / 16;
const GOLDEN = 2 / (1 + Math.sqrt(5));
// source: OURS, the rays of a batch before anything of a new view has been timed, forty milliseconds in the dearest program; the most growth from one batch to the next; the batches it is judged by; the most rays in one dispatch
export const FIRST_RAYS = 64;
const BATCH_GROWTH = 4, JUDGED = 16, PASS_RAYS = 2048;

export interface TileRun { readonly first: number; readonly count: number }
export interface SentTiles extends TileRun { readonly view: number; readonly rays: number; readonly passes: readonly TileRun[] }

export function passesOf({ first, count }: TileRun, raysPerTile: number): TileRun[] {
  const each = Math.max(1, Math.floor(PASS_RAYS / raysPerTile));
  return Array.from({ length: Math.ceil(count / each) }, (_, k) => ({ first: first + k * each, count: Math.min(each, count - k * each) }));
}

export const raysPerTile = (tilePx: number, stride: number) => Math.max(1, Math.floor(tilePx / stride)) ** 2;

export type LiveStride = 16 | 8 | 4 | 2 | 1;
/** One visit to all tiles. `missing` puts a ray in each block of `stride` pixels a side that holds none, `next` one more in each block. */
export interface RaySweep { readonly stride: LiveStride; readonly rays: 'missing' | 'next'; readonly share: number }

/** The sweeps that give each pixel its ray. The first is a whole picture within `rays` where that can be, and no tile gets more than sixteen rays at once but in a frame that fits as a whole. */
export function raySweeps(tiles: number, tilePx: number, finest: 4 | 2 | 1, rays: (perTile: number) => number): RaySweep[] {
  const fits = ([1, 2, 4, 8, 16] as const).find(stride => stride >= finest && tiles * raysPerTile(tilePx, stride) <= rays(raysPerTile(tilePx, stride))) ?? 16;
  const last = Math.min(fits, 4) as 4 | 2 | 1;
  const covers = ([16, 8, 4, 2, 1] as const).filter(stride => stride <= fits && stride >= last).map((stride, i): RaySweep => ({ stride, rays: 'missing', share: i ? 0.75 : 1 }));
  return [...covers, ...Array.from({ length: last * last - 1 }, (): RaySweep => ({ stride: last, rays: 'next', share: 1 }))];
}

/** How far the order of the tiles goes from one to the next, so that any share of them lies all over the frame. */
export function tileSpread(tiles: number): number {
  const shares = (a: number, b: number): number => b ? shares(b, a % b) : a;
  let step = Math.max(1, Math.round(tiles * GOLDEN));
  while (shares(tiles, step) !== 1) step++;
  return step;
}

interface BatchTime { readonly rays: number; readonly ms: number }

/** The rays of a frame. Any run of tiles in their spread order is a fair sample of the picture, so what one batch cost for each ray tells what the next will. */
export class TileBatch {
  private key?: string;
  private view = 0;
  private volumes = false;
  private times: readonly BatchTime[] = [];

  constructor(private readonly stamped: boolean) {}

  /** `key` is all that may change the cost at once: the matter, the programs, the size, and jumps of the eye. */
  open(key: string, volumes: boolean): void {
    if (this.key === key) return;
    this.key = key;
    this.volumes = volumes;
    this.view++;
    this.times = [];
  }

  room(perTile: number, estimate: number): number {
    const { times } = this, last = times.at(-1);
    if (!this.stamped || !this.volumes && !last) return estimate;
    if (!last) return Math.min(estimate, FIRST_RAYS);
    const rays = times.reduce((sum, one) => sum + one.rays, 0), ms = times.reduce((sum, one) => sum + one.ms, 0);
    // the few rays at the end of a sweep wait as long as many, and say little when that is short
    const speaks = [...times].reverse().find(one => one.rays * times.length * 2 >= rays || one.ms > BATCH_LATE_MS / 3) ?? last, raysPerMs = Math.min(rays / ms, speaks.rays / speaks.ms);
    // source: Poisson, dear tiles come by chance: the mean with twice its deviation stays under the limit
    const dear = perTile * DEAREST_RAY_MS, aimMs = (Math.sqrt(dear + BATCH_REACH_MS) - Math.sqrt(dear)) ** 2;
    return Math.max(1, Math.min(estimate, BATCH_GROWTH * Math.max(...times.map(one => one.rays)), aimMs * raysPerMs));
  }

  next(first: number, tiles: number, perTile: number, estimate: number): SentTiles {
    const count = Math.max(1, Math.min(tiles, Math.floor(this.room(perTile, estimate) / perTile)));
    return { view: this.view, first, count, rays: count * perTile, passes: this.stamped ? passesOf({ first, count }, perTile) : [{ first, count }] };
  }

  told({ view, rays }: SentTiles, passMs: readonly number[]): void {
    const ms = passMs.reduce((sum, one) => sum + one, 0);
    if (this.stamped && view === this.view && ms > 0 && passMs.every(one => one >= 0)) this.times = [...this.times, { rays, ms }].slice(-JUDGED);
  }
}
