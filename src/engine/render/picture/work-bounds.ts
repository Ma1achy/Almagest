import { BoundedMap } from '../../../core/memory/cache';
import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';

// source: WebGPU minimum maxComputeWorkgroupsPerDimension (65535), 256 B dynamic uniform alignment, and ~1-3 ms dispatch budget.
export const WORKGROUP_1D = 64;
export const WORKGROUP_2D = 8;
export const ALLOC_STRIP = 8;
export const METER_BLOCK_PX = 4;
// source: ./expose.wgsl METER_ALL
export const METER_WORDS = 772;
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
// source: nebulae/shaders/ray.wgsl NEB_MOST and NEB_LATE_KNOTS, front.wgsl HII_KNOTS, the longest walk of the three forms, and nebulae/layout.ts NEBULAE_MOST
export const NEBULA_STEPS = 24 * 128 + 176 * 24;
// source: galaxies/shaders/march.wgsl GAL_RAY_STEPS, and march/air.wgsl AIR_RAY_STEPS for the air
export const CUSTOM_VOLUME_STEPS = 1024;
export const MEASURE_STEPS = CUSTOM_VOLUME_STEPS;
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
  { pass: 'renewPicture', maxWorkPerInvocation: '8 rect tests', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'composeTile', maxWorkPerInvocation: `<=${MAX_PIXEL_POINT_SLOTS} point slots, <=192 O(M log M) events, <=${MAX_HETERO_SUBSTEPS} hetero substeps, analytic disc area, <=${MAX_CUSTOM_VOLUMES} volumes of <=${CUSTOM_VOLUME_STEPS} own steps and one a tree cell and point slot, <=${NEBULA_STEPS} steps in nebulae`, maxWorkPerDispatch: `<=${MAX_COMPOSE_WORK_PER_DISPATCH} ray work units` },
  { pass: 'composeTile in a body space', maxWorkPerInvocation: `the same loop over one body's own window with <=${MAX_CUSTOM_VOLUMES} air and water volumes of <=4096 steps`, maxWorkPerDispatch: `the rays of composeTile, <=${MAX_BODY_SPACES} runs` },
  { pass: 'galaxyEscape', maxWorkPerInvocation: `1 ray of <=${MAX_MEASURE_STEPS_PER_INVOCATION} steps`, maxWorkPerDispatch: `<=${MAX_MEASURE_STEPS_PER_DISPATCH} steps, one dispatch a frame, 32 frames once a galaxy and colour` },
  { pass: 'galaxyEscapeSum', maxWorkPerInvocation: '64 pairs of rows, then 1 blend', maxWorkPerDispatch: '1 invocation' },
  { pass: 'galaxyLightGrid', maxWorkPerInvocation: '64 heights of the laws of dust and stars and <=64 clouds', maxWorkPerDispatch: '256 columns, 128 dispatches, eight a frame' },
  { pass: 'galaxyLightGather', maxWorkPerInvocation: '192 rays of <=65 steps, or 64 of <=17 with four reads of scattered light', maxWorkPerDispatch: '128 or 1024 cells, 480 dispatches, eight a frame' },
  { pass: 'galaxyLightBands', maxWorkPerInvocation: '432 reads of the moments, then galaxyLightKnown reduces 192 triples per lane and 256 in the first lane', maxWorkPerDispatch: '4096 cells, 12 dispatches, eight a frame' },
  { pass: 'shellOfNebula', maxWorkPerInvocation: '<=121 neighbour reads or <=70 octaves of noise', maxWorkPerDispatch: '512 x 512 texels of shape or 256 x 256 of light, <=340 dispatches in two submissions, once a shell' },
  { pass: 'resolvePicture', maxWorkPerInvocation: '<=90 neighbours (stride<=4), twice where all of them hold only light of their own, 1 history write, 1 surface composition and up to 2 atomics for omitted light', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'showNewHits', maxWorkPerInvocation: '<=72 neighbours, 1 surface composition', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'carryPicture', maxWorkPerInvocation: '9 hits and 16 pixels of the last picture', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'takeLook', maxWorkPerInvocation: '9 neighbours for the look and 9 for the picture carried on', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'showMean', maxWorkPerInvocation: '1 pixel', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'meterClear', maxWorkPerInvocation: '1 atomic store', maxWorkPerDispatch: `${METER_WORDS} words` },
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
  if (metaWords + TAIL_WORDS > maxWords) {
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
export const BIN_TOTAL_WORDS = 8;
export const raysLeftAt = (tileCount: number) => 4 * tileCount + 5;
// source: resolve.wgsl, after the counters of the tiles and pixels: how many pixels are infinite or no number, and the last of them; the rays that pass on and their steps through galaxies; those that end on a solid and theirs; all steps behind the air or water of a body
export const BOUNDED_RAYS_AT = 7, MEAN_RAYS_AT = 8, CUT_PIXEL_AT = 9, ENERGY_BINS_AT = 10;
export const TAIL_WORDS = ENERGY_BINS_AT + 256;
export interface LightLost { readonly entries: number; readonly points: number; readonly cutRays: number; readonly cutAt?: { readonly x: number; readonly y: number }; readonly fullRays: number; readonly unsound?: { readonly pixels: number; readonly x: number; readonly y: number; readonly asked?: string } }
export function lightLost(totals: ArrayLike<number>, { maxWidePrims }: Pick<BinLayout, 'maxWidePrims'>): LightLost {
  return { entries: totals[3]! + Math.max(0, totals[2]! - maxWidePrims), points: totals[4]!, cutRays: totals[5]!, fullRays: totals[6]! };
}

const LEFT_OUT = 'Light left out for want of room: ';
export const sayLost = ({ entries, points, cutRays, cutAt, fullRays }: LightLost) => entries + points + cutRays + fullRays
  ? LEFT_OUT + [entries && entries + ' entries in the lists of the tiles', points && points + ' points in the pixels', cutRays && `the end of ${cutRays} rays that took all their steps${cutAt ? `, one at ${cutAt.x} ${cutAt.y}` : ''}`, fullRays && 'the farther lights of ' + fullRays + ' rays'].filter(Boolean).join(' and ') : '';
const CUT_ALONE = /^Light left out for want of room: the end of (\d+) rays that took all their steps(?:, one at (\d+ \d+))?$/;
// source: OURS, a ray that is cut once is met again by the next sweep with other steps, so it is told and is no end of the page
export function cutAlone(failure: string): { readonly rays: number; readonly pixel?: string } | undefined {
  const found = CUT_ALONE.exec(failure);
  return found ? { rays: Number(found[1]), pixel: found[2] } : undefined;
}
const UNSOUND = 'Light that is infinite or no number: ';
export function tellLost(faults: string[], lost: LightLost): void {
  const { unsound } = lost;
  for (const [start, now] of [[LEFT_OUT, sayLost(lost)], [UNSOUND, unsound ? `${UNSOUND}${unsound.pixels} pixels, one at ${unsound.x} ${unsound.y}${unsound.asked ? `, asked for in ${unsound.asked}` : ''}` : '']] as const) {
    const at = faults.findIndex(fault => fault.startsWith(start));
    if (at >= 0) faults.splice(at, 1);
    if (now) faults.push(now);
  }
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
const BATCH_REACH_MS = 47;
// source: OURS, what a batch that mostly waits is meant to take
const BATCH_AIM_MS = 50;
// source: MEASURED at 960 x 600 (30 December 2026), sixteen rays of one tile through the dearest program
const DEAREST_RAY_MS = 10 / 16;
// source: MEASURED at 480 x 270 beside the giant (31 December 2026), 64 rays through a galaxy's middle and air took 110 ms
const DEAREST_WORLD_RAY_MS = 110 / 64;
// source: OURS, a standing eye sends many large batches of the same tiles one after another, so what comes once in fifty must not be late either
const STANDING_DEVIATIONS = 3;
const DEVIATIONS = 2.2;
const GOLDEN = 2 / (1 + Math.sqrt(5));
// source: MEASURED at 960 x 600, 4.3 lengths from a galaxy full of nebulae (31 December 2026), one pass took 101 ms after a view that began with 64 rays, how many it held was not read; OURS, a new view begins with fewer than half of those; the most growth from one batch to the next; the batches it is judged by; the most rays in one dispatch
export const FIRST_RAYS = 24;
// source: OURS, other tables of the same bodies may make a ray this many times dearer and its first batch still stays under BATCH_LATE_MS
export const DEARER = 20;
// source: OURS, the same near a world, some 28 milliseconds
const FIRST_WORLD_RAYS = 16;
// source: MEASURED before two galaxies at 960 x 600 (30 and 31 December 2026), a pass waits 15 to 25 ms for its slowest ray: one tile took 20 ms, and seventy of them 17; OURS, the share of the shortest batch that may be such a wait, and the growth after three batches that did little but wait: two tiles where there was one
const CLIMB = 2.1, CLIMB_JUDGED = 3, WAIT_MS = 30, WAIT_SHARE = .9;
// source: OURS, beside a world two of the dearest tiles, 27 ms each, are still under the guard
const WORLD_CLIMB_TILES = 2;
// source: MEASURED, Earth from space at 1920 x 1080 (2 January 2027), batches of 15 rays took 27 ms each for a minute and a half: one long ray makes all others wait, and batches of one size cannot tell a wait from a dear ray. OURS, batches whose sizes differ by less than this tell nothing, and then one of half the size goes out, which is early whatever the answer
const TELLING = 1.5, WAIT_TOLD = .3, LIKE_SIZE = 4, LEARNT = 128;
// source: OURS, the longest that one pass is meant to take
const PASS_MS = 28;
// source: OURS, a processor has no other work to give way to, and each frame costs it more than its rays do
const PROCESSOR_RAYS = 2 ** 17;
const BATCH_GROWTH = 4, WALL_GROWTH = 2, JUDGED = 16, PASS_RAYS = 2048;
// source: OURS, once the chip's clock has told what rays cost: all pixels of a frame of two megapixels; one pass, whose rays each keep 64 bytes a body beside the eye; the times that are kept to have seen each tile
const TIMED_RAYS = 2 ** 21, TIMED_PASS_RAYS = 2 ** 16, TIMES_KEPT = 512;
// source: OURS, a tile that got fewer rays than this in one visit has not shown what its dearest cost
const SHOWN_RAYS = 12;

export interface TileArea { readonly left: number; readonly top: number; readonly wide: number; readonly high: number }

export function tilesUnder(rects: readonly (readonly [left: number, top: number, right: number, bottom: number])[], tilePx: number): TileArea {
  const left = Math.floor(Math.min(...rects.map(rect => rect[0])) / tilePx), top = Math.floor(Math.min(...rects.map(rect => rect[1])) / tilePx);
  return { left, top, wide: Math.ceil(Math.max(...rects.map(rect => rect[2])) / tilePx) - left, high: Math.ceil(Math.max(...rects.map(rect => rect[3])) / tilePx) - top };
}

export interface TileRun { readonly first: number; readonly count: number }
// source: OURS, what a view cost is known when the eye's work comes back to it from a place of new matter
const VIEWS_KEPT = 4;
export interface SentTiles extends TileRun { readonly view: number; readonly rays: number; readonly perTile: number; readonly fineness: number; readonly passes: readonly TileRun[]; readonly full?: boolean; readonly tables: number }

// source: MEASURED natively in the disc of a galaxy (31 December 2026), a ray 8 pixels wide reads the gas 1.7 times as often as one of 16, one of a pixel 1.9 times as often as one of 8; the rays of the rounds take steps half as long
const FINER_COST = 2;
export const finenessOf = ({ stride, rays }: Pick<RaySweep, 'stride' | 'rays'>, round: number) => round ? 4 : rays !== 'missing' ? 3 : Math.min(3, 4 - Math.log2(stride));

// source: ESTIMATE, of each turn of the display this share may go to the chip while things move or the eye may turn; before an eye and a scene that both stand nothing else needs it, and 30 ms are given back in the first frame after an input
const FILLED_SHARE = .72, STILL_FILL_MS = 30, STILL_AFTER_MS = 500, SLOWEST_TURN_MS = 1000 / 60, FASTEST_TURN_MS = 1000 / 144;
export const MOST_SENDINGS = 5;

export class FrameFill {
  private readonly gapsMs: number[] = [];
  private lastMs?: number;
  private stirredMs = -Infinity;

  frame(nowMs: number, stirred: boolean): void {
    if (this.lastMs !== undefined && nowMs > this.lastMs) this.gapsMs.push(nowMs - this.lastMs);
    if (this.gapsMs.length > 60) this.gapsMs.shift();
    this.lastMs = nowMs;
    if (stirred) this.stirredMs = nowMs;
  }

  get turnMs(): number { return Math.min(SLOWEST_TURN_MS, Math.max(FASTEST_TURN_MS, ...this.gapsMs.length ? [Math.min(...this.gapsMs)] : [SLOWEST_TURN_MS])); }
  roomMs(nowMs: number): number { return nowMs - this.stirredMs >= STILL_AFTER_MS ? STILL_FILL_MS : FILLED_SHARE * this.turnMs; }
}

export type TileWeight = (place: number) => number;
const EVEN: TileWeight = () => 1;

export function fitting({ first, count }: TileRun, raysPerTile: number, rays: number, weight: TileWeight): TileRun & { readonly rays: number } {
  let sum = weight(first) * raysPerTile, n = 1;
  for (; n < count; n++) {
    const next = sum + weight(first + n) * raysPerTile;
    if (next > rays) break;
    sum = next;
  }
  return { first, count: Math.min(n, count), rays: count ? sum : 0 };
}

export function passesOf({ first, count }: TileRun, raysPerTile: number, weight = EVEN, most = PASS_RAYS): TileRun[] {
  const passes: TileRun[] = [];
  for (let at = first; at < first + count;) {
    const { count: some } = fitting({ first: at, count: first + count - at }, raysPerTile, most, weight);
    passes.push({ first: at, count: some });
    at += some;
  }
  return passes;
}

export const raysPerTile = (tilePx: number, stride: number) => Math.max(1, Math.floor(tilePx / stride)) ** 2;

export type LiveStride = 16 | 8 | 4 | 2 | 1;
export interface RaySweep { readonly stride: LiveStride; readonly rays: 'missing' | 'edges' | 'next'; readonly share: number }

// source: OURS, where rays beside each other have met another light, their block has three more before any other has a second, so that the edge there is drawn on a lattice of two pixels. ESTIMATE, a thirteenth of the blocks, and the sweeps after them have so many fewer left: each pixel still has one ray
const EDGE_SWEEPS = 3, EDGE_SHARE = 5 / 64;

export function raySweeps(tiles: number, tilePx: number, finest: 4 | 2 | 1, rays: (perTile: number) => number): RaySweep[] {
  const fits = ([1, 2, 4, 8, 16] as const).find(stride => stride >= finest && tiles * raysPerTile(tilePx, stride) <= rays(raysPerTile(tilePx, stride))) ?? 16;
  const last = Math.min(fits, 4) as 4 | 2 | 1;
  const covers = ([16, 8, 4, 2, 1] as const).filter(stride => stride <= fits && stride >= last).map((stride, i): RaySweep => ({ stride, rays: 'missing', share: i ? 0.75 : 1 }));
  const edges = last === 4 ? EDGE_SWEEPS : 0, next = last * last - 1;
  return [...covers, ...Array.from({ length: edges }, (): RaySweep => ({ stride: last, rays: 'edges', share: EDGE_SHARE })), ...Array.from({ length: next }, (): RaySweep => ({ stride: last, rays: 'next', share: 1 - edges * EDGE_SHARE / next }))];
}

export const coverSweeps = (sweeps: readonly RaySweep[]) => sweeps.filter(({ rays }) => rays === 'missing').length;

// source: OURS, the tiles that come first lie as far from each other as they can, whether eight have come or a third of all: their least distance is held against that of a hexagonal lattice of as many points
const SPREAD_TRIED = 96, SPREAD_FROM = 8;
const spreads = new BoundedMap<string, number>(64);

function evenness(tiles: number, across: number, step: number): number {
  const down = Math.ceil(tiles / across);
  let least = 1, nearest = Infinity;
  for (let i = 1, n = SPREAD_FROM; n <= tiles / 3; n *= 2) {
    for (; i < n; i++) {
      const slot = i * step % tiles, x = slot % across, y = Math.floor(slot / across);
      for (const [dx, dy] of [[x, y], [x - across, y + 1], [x, y - down], [x - across, y + 1 - down]] as const) nearest = Math.min(nearest, dx * dx + dy * dy);
    }
    least = Math.min(least, Math.sqrt(nearest * n * Math.sqrt(3) / 2 / tiles));
  }
  return least;
}

export function tileSpread(tiles: number, across: number): number {
  const shares = (a: number, b: number): number => b ? shares(b, a % b) : a, key = tiles + '/' + across, known = spreads.get(key);
  if (known) return known;
  let best = 1, most = -1;
  for (let k = 1; k <= Math.min(SPREAD_TRIED, tiles); k++) {
    let step = Math.max(1, Math.round(tiles * (k * GOLDEN % 1)));
    while (shares(tiles, step) !== 1) step++;
    const even = evenness(tiles, across, step);
    if (even > most) { most = even; best = step; }
  }
  spreads.set(key, best);
  return best;
}

// source: MEASURED at 480 x 300 above a sea world (31 December 2026), a batch of one tile took 8 to 15 ms for half a minute and then 35 to 60 for another ten seconds, the same tiles by the same program: what took so long in the good time stays under the guard in the bad one
const SEEN_MS = 26;
export const PLACE = '/place ';
interface BatchTime { readonly rays: number; readonly ms: number; readonly count: number; readonly perTile: number; readonly fineness: number; readonly passes: number }
export interface NextRays { readonly fineness: number; readonly tiles: number; readonly stands: boolean }

const baseOf = (key: string) => key.split(PLACE)[0]!;

export class TileBatch {
  private key?: string;
  view = 0;
  private volumes = false;
  private worlds = false;
  private times: readonly BatchTime[] = [];
  private coming: NextRays = { fineness: 0, tiles: Infinity, stands: false };
  private seen: BatchTime[] = [];
  private tables = 0;
  private waitedMs = 0;
  private since: readonly BatchTime[] | undefined;
  private readonly left = new BoundedMap<string, { readonly times: readonly BatchTime[]; readonly seen: BatchTime[] }>(VIEWS_KEPT);

  constructor(private readonly stamped: boolean, private readonly processor = false, private readonly byWall = false) {}

  open(key: string, volumes: boolean, worlds = false): void {
    if (this.key === key) return;
    const met = this.left.get(key), carries = !met && this.times.length > 0 && worlds && this.worlds && !!this.key && baseOf(this.key) === baseOf(key), waitedMs = carries ? this.waitedMs : 0;
    // source: OURS, a place of new matter beside a world is marched by the program of the picture round it: it knows what that costs, and grows from there only by what its own rays have taken
    const known = met ?? { times: carries ? this.times.slice(-LEARNT).map(one => ({ ...one, perTile: 0 })) : [], seen: [] };
    this.left.delete(key);
    if (this.key !== undefined) this.left.set(this.key, { times: this.times, seen: this.seen });
    this.key = key;
    this.volumes = volumes;
    this.worlds = worlds;
    this.view++;
    this.since = undefined;
    ({ times: this.times, seen: this.seen } = known);
    this.waitedMs = waitedMs;
    if (carries) this.since = []; else if (this.times.length) this.learnWait();
  }

  comes(next: NextRays): void { this.coming = next; }

  changes(): void {
    if (!this.times.length) return;
    this.tables++;
    this.since = [];
    this.seen = [];
  }

  // source: OURS, after a change a batch grows only by what the batches since then have taken
  private afresh(): number {
    const { since } = this;
    if (!since) return Infinity;
    const first = this.worlds ? FIRST_WORLD_RAYS : FIRST_RAYS;
    if (since.length) return (this.byWall ? WALL_GROWTH : BATCH_GROWTH) * Math.max(first, ...since.map(({ rays }) => rays));
    const recent = this.times.slice(-JUDGED);
    // source: OURS, with other tables the longest ray may be twice as long and all of them DEARER times as dear
    const safe = this.worlds ? (BATCH_LATE_MS - 2 * this.waitedMs) / DEARER / this.learntRayMs() : 0;
    return Math.max(first, safe, BATCH_LATE_MS / DEARER / this.dearestRayMs(recent.slice(-CLIMB_JUDGED)));
  }

  // source: OURS, what a ray costs beside the wait, as the largest batches of this matter have told it: small ones only tell the wait, and would begin small again for ever
  private learntRayMs(): number {
    const kept = this.times.slice(-LEARNT), most = Math.max(...kept.map(one => one.rays));
    return Math.max(1e-5, ...kept.filter(one => one.rays * LIKE_SIZE >= most).map(one => this.priced(one, Math.min(this.waitedMs, one.ms)) / one.rays));
  }

  private priced({ ms, fineness }: BatchTime, wait = 0): number { return (ms - wait) * FINER_COST ** Math.max(0, this.coming.fineness - fineness); }

  room(perTile: number, estimate: number, visits = 1): number {
    return this.processor ? PROCESSOR_RAYS : Math.min(this.afresh(), this.paced(perTile, estimate, visits));
  }

  private paced(perTile: number, estimate: number, visits: number): number {
    const { times } = this, stands = this.coming.stands && !this.galaxyOnly, last = times.at(-1);
    if (!this.stamped || !this.volumes && !last) return estimate;
    if (!last) return Math.min(estimate, this.worlds ? FIRST_WORLD_RAYS : FIRST_RAYS);
    const judged = times.slice(-JUDGED), recent = this.galaxyOnly ? judged.map(one => ({ ...one, ms: this.priced(one), fineness: Math.max(one.fineness, this.coming.fineness) })) : judged, latest = recent.slice(-CLIMB_JUDGED), wait = this.wait(recent), visit = this.wholeVisit(), dear = visits * perTile * this.dearest(recent, visit), pace = Math.min(this.pace(recent, wait), visit ? this.pace(visit, wait) : Infinity);
    // source: Poisson, dear tiles come by chance: the mean with 2.2 times its deviation stays under the limit
    const chance = dear * (stands ? STANDING_DEVIATIONS : DEVIATIONS) ** 2 / 4, aimMs = (Math.sqrt(chance + Math.max(1, BATCH_REACH_MS - wait * this.priced({ ...recent.at(-1)!, ms: 1 }))) - Math.sqrt(chance)) ** 2;
    const dearestRayMs = this.dearestRayMs(latest), few = Math.max(...latest.map(one => one.rays)), most = BATCH_LATE_MS / dearestRayMs, beyond = this.beyondWait(recent);
    if (visits === 1 && !this.waits(recent) && this.tellsNothing(recent)) {
      // source: OURS, the other size that tells is the double where that is no longer than a pass even if each ray costs its share, and else the half; one tile has no half, and its double need only be early
      const halves = few >= 2 * perTile;
      if (this.doubles(latest, halves ? PASS_MS : BATCH_LATE_MS)) return CLIMB * few;
      if (halves) return few / 2;
    }
    const climbs = visits === 1 && few <= CLIMB * perTile && latest.every(one => one.ms <= WAIT_MS + 5) ? Math.min(CLIMB * few, CLIMB * (WAIT_MS + 5) / dearestRayMs, this.worlds ? WORLD_CLIMB_TILES * perTile : Infinity) : 0;
    return Math.max(1, Math.min(stands ? TIMED_RAYS : estimate, (this.byWall ? WALL_GROWTH : BATCH_GROWTH) * Math.max(...recent.map(one => one.rays)), Math.max(climbs, beyond, Math.min(most, aimMs * pace))));
  }

  private doubles(latest: readonly BatchTime[], mostMs = BATCH_LATE_MS): boolean { return CLIMB * Math.max(...latest.map(one => this.priced(one))) <= mostMs; }

  private dearestRayMs(latest: readonly BatchTime[], waitMs = 0): number { return Math.max(...latest.map(one => this.priced(one, waitMs) / one.rays)); }

  private tellsNothing(recent: readonly BatchTime[]): boolean {
    const rays = recent.map(one => one.rays);
    return this.worlds && recent.length >= CLIMB_JUDGED && Math.max(...rays) < TELLING * Math.min(...rays) && this.coming.tiles > Math.max(...recent.map(one => one.count));
  }

  private waits(recent: readonly BatchTime[]): boolean { return this.worlds && this.wait(recent) > Math.min(...recent.slice(-CLIMB_JUDGED).map(one => one.ms)) / 2; }

  // source: OURS, each pass waits for a longest ray of its own, so a batch goes in one where it does little else or where nothing is known of its wait
  // source: OURS, and in no more passes than their waits leave room for
  private passRays(latest: readonly BatchTime[], rays: number): number {
    const recent = this.times.slice(-JUDGED), wait = this.worlds ? Math.min(PASS_MS / 2, this.wait(recent)) : 0;
    if (this.waits(recent) || this.tellsNothing(recent)) return rays;
    const rayMs = this.dearestRayMs(latest, wait), all = this.worlds ? Math.min(this.waitedMs, ...latest.map(one => one.ms)) : 0;
    const fits = Math.max(1, Math.floor((BATCH_AIM_MS - rays * this.dearestRayMs(latest, all)) / Math.max(all, 1e-3)));
    return Math.max((PASS_MS - wait) / rayMs, this.worlds ? rays / fits : 0);
  }

  // source: OURS, rays that only wait for the longest of them cost little more in a larger batch: it takes what is left of the time beside the wait, and grows no faster than would stay under the guard if there were no wait at all
  private beyondWait(recent: readonly BatchTime[]): number {
    if (!this.waits(recent)) return 0;
    const latest = recent.slice(-CLIMB_JUDGED), wait = this.wait(recent), few = Math.max(...latest.map(one => one.rays));
    // source: OURS, where the wait alone is that long a smaller batch is no earlier
    if (wait > BATCH_REACH_MS) return few;
    // source: OURS, priced beside the wait as it was learnt, and after a change of tables by those since then. A batch much smaller than the latest tells nothing of them: its one long ray is no dearer among many
    const like = (this.since?.length ? this.since : recent).filter(one => one.rays * LIKE_SIZE >= few).map(one => ({ rays: one.rays, ms: Math.max(1e-4, this.priced(one, Math.min(this.waitedMs, one.ms))) }));
    if (!like.length) return few;
    const meanMs = like.reduce((sum, { ms }) => sum + ms, 0) / like.reduce((sum, { rays }) => sum + rays, 0);
    // source: Cox & Lewis (1966), the index of dispersion: of dear tiles that come by chance the variance over the mean is what one of them takes; where a long ray only makes the others wait it falls to nought as the batch grows
    const oneMs = like.reduce((sum, { rays, ms }) => sum + (ms - meanMs * rays) ** 2 / (meanMs * rays), 0) / like.length, chance = oneMs * DEVIATIONS ** 2 / 4;
    const meantMs = (Math.sqrt(chance + BATCH_AIM_MS - wait) - Math.sqrt(chance)) ** 2;
    return Math.min(meantMs / meanMs, CLIMB * few);
  }

  private wait(recent: readonly BatchTime[]): number {
    const least = WAIT_SHARE * Math.min(...recent.map(one => one.ms));
    return this.worlds ? Math.min(least, this.waitedMs) : Math.min(WAIT_MS, least);
  }

  // source: least squares, the time of a batch of no rays; one world's rays may cost so much each that the least batch is no wait at all. Batches of one size do not tell it, and what was known stays
  private learnWait(): void {
    // source: OURS, what the passes after the first have waited is taken off at the wait known so far
    const recent = (this.since ?? this.times.slice(-JUDGED)).map(one => ({ ...one, ms: one.ms - Math.min(one.ms / 2, (one.passes - 1) * this.waitedMs) })), sizes = recent.map(one => one.rays);
    if (Math.max(...sizes) < TELLING * Math.min(...sizes)) return;
    const n = recent.length, rays = sizes.reduce((sum, one) => sum + one, 0) / n, ms = recent.reduce((sum, one) => sum + one.ms, 0) / n;
    const spread = sizes.reduce((sum, one) => sum + (one - rays) ** 2, 0);
    const rayMs = recent.reduce((sum, one) => sum + (one.rays - rays) * (one.ms - ms), 0) / spread, off = recent.reduce((sum, one) => sum + (one.ms - ms - rayMs * (one.rays - rays)) ** 2, 0) / n;
    // source: OURS, batches whose times lie this share of their mean off one line hold unlike tiles, and tell no wait
    if (off <= (WAIT_TOLD * ms) ** 2) this.waitedMs = Math.max(0, Math.min(ms - rays * rayMs, ...recent.map(one => one.ms)));
  }

  private pace(recent: readonly BatchTime[], wait: number): number {
    const rays = recent.reduce((sum, one) => sum + one.rays, 0), ms = recent.reduce((sum, one) => sum + this.priced(one, wait), 0);
    const speaks = [...recent].reverse().find(one => one.rays * recent.length * 2 >= rays || this.priced(one) > BATCH_LATE_MS / 3) ?? recent.at(-1)!;
    return Math.min(rays / ms, speaks.rays / this.priced(speaks, wait));
  }

  // source: MEASURED before the opening galaxy (31 December 2026), a pass there waits 11 to 47 ms for its slowest ray however few they are, so its times tell nothing of the dearest tile; what is feared stays, and finer rays are expected to wait longer too
  private get galaxyOnly(): boolean { return this.volumes && !this.worlds; }

  private wholeVisit(): readonly BatchTime[] | undefined {
    const visit: BatchTime[] = [];
    for (let i = this.times.length - 1, seen = 0; seen < this.coming.tiles; i--) {
      const one = this.times[i];
      if (!this.coming.stands || this.galaxyOnly || !one || one.perTile < SHOWN_RAYS) return undefined;
      visit.push(one);
      seen += one.count;
    }
    return visit;
  }

  private dearest(recent: readonly BatchTime[], visit = this.wholeVisit()): number {
    const feared = this.worlds ? DEAREST_WORLD_RAY_MS : DEAREST_RAY_MS;
    if (!visit) return feared;
    const wait = Math.min(this.wait(recent), ...visit.map(one => one.ms)), least = Math.min(...visit.map(one => this.priced(one, wait) / one.rays));
    return Math.min(feared, Math.max(0, ...visit.map(one => (this.priced(one, wait) - least * one.rays) / one.perTile)));
  }

  // source: OURS, the places of a sweep come in one order, so a run of them takes at most as long as the batches that held them before took together, whatever each of them waited; within one such batch the shares are taken as even
  private known(first: number, tiles: number, perTile: number, mostMs: number): number {
    let sum = 0, at = first;
    while (at < first + tiles) {
      const one = this.seen[at];
      if (!one) break;
      let end = at + 1;
      while (end < first + tiles && this.seen[end] === one) end++;
      const ms = this.priced(one) * Math.max(1, perTile / one.perTile);
      if (sum + ms > mostMs) {
        if (at === first && ms <= BATCH_LATE_MS) at += Math.min(end - at, Math.floor(one.count * mostMs / ms));
        break;
      }
      sum += ms;
      at = end;
    }
    return at - first;
  }

  get waitsMs(): number { return this.times.length ? this.wait(this.times.slice(-JUDGED)) : 0; }

  // source: OURS, the milliseconds that let no larger batch go out: two tiles might be late where one takes this long, and a wait as long as the limit is none that a size could mend
  heldMs(perTile: number): number {
    const latest = this.times.slice(-CLIMB_JUDGED);
    if (!this.worlds || latest.length < CLIMB_JUDGED || this.doubles(latest)) return 0;
    return latest.every(one => one.rays <= perTile) || this.waitsMs > BATCH_REACH_MS ? Math.max(...latest.map(one => this.priced(one))) : 0;
  }

  get timed(): boolean { return this.times.length > 0; }

  expectedMs(sent: readonly SentTiles[]): number {
    const recent = this.times.slice(-JUDGED), rays = recent.reduce((sum, one) => sum + one.rays, 0), ms = recent.reduce((sum, one) => sum + this.priced(one), 0);
    return rays > 0 ? sent.reduce((sum, one) => sum + one.rays, 0) * ms / rays : Infinity;
  }

  leaves(perTile: number, estimate: number, sent: readonly SentTiles[]): number {
    return sent.some(({ full }) => full) ? 0 : this.room(perTile, estimate, sent.length + 1) - sent.reduce((sum, { rays }) => sum + rays, 0);
  }

  next(first: number, tiles: number, perTile: number, estimate: number, weight = EVEN, sent: readonly SentTiles[] = []): SentTiles {
    const run = fitting({ first, count: tiles }, perTile, this.leaves(perTile, estimate, sent), weight);
    const known = this.stamped && this.worlds && this.coming.stands && !sent.length ? this.known(first, tiles, perTile, SEEN_MS) : 0;
    if (known > run.count) return { first, count: known, rays: fitting({ first, count: known }, perTile, Infinity, weight).rays, view: this.view, tables: this.tables, perTile, fineness: this.coming.fineness, passes: [{ first, count: known }], full: true };
    const latest = this.times.slice(-CLIMB_JUDGED), least = this.worlds ? Math.max(FIRST_WORLD_RAYS, run.count <= WORLD_CLIMB_TILES ? run.rays : 0) : PASS_RAYS;
    const most = latest.length ? Math.min(TIMED_PASS_RAYS, Math.max(least, this.passRays(latest, run.rays))) : least;
    return { ...run, view: this.view, tables: this.tables, perTile, fineness: this.coming.fineness, passes: this.stamped ? passesOf(run, perTile, weight, most) : [{ first, count: run.count }] };
  }

  told({ view, tables, first, rays, count, perTile, fineness, full }: Pick<SentTiles, 'view' | 'tables' | 'first' | 'rays' | 'count' | 'perTile' | 'fineness' | 'full'>, passMs: readonly number[]): void {
    const ms = passMs.reduce((sum, one) => sum + one, 0);
    if (!this.stamped || view !== this.view || !(ms > 0) || !passMs.every(one => one >= 0)) return;
    if (tables !== this.tables) return;
    const time = { rays, ms, count, perTile, fineness, passes: passMs.length };
    if (this.since) this.since = this.since.length + 1 < JUDGED ? [...this.since, time] : undefined;
    if (!full) { this.times = [...this.times, time].slice(-TIMES_KEPT); this.learnWait(); }
    for (let at = first; at < first + count; at++) this.seen[at % this.coming.tiles] = time;
  }
}
