import { BoundedMap } from '../../../core/memory/cache';
import { failed, succeeded } from '../../../core/result';
import { noteFault } from '../../../core/workers/spawn';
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
  { pass: 'pullTiles', maxWorkPerInvocation: '256 pixels of a square and 27 atomic stores', maxWorkPerDispatch: '960 squares at 1920 x 1080, and eight rows of them where the picture is wider' },
  { pass: 'pullUp', maxWorkPerInvocation: '4 squares of 3 kinds and 27 atomic stores', maxWorkPerDispatch: 'every square of one level, at most a quarter of the first' },
  { pass: 'pushDown', maxWorkPerInvocation: '18 squares of 3 kinds and 21 atomic stores', maxWorkPerDispatch: 'every square of one level, at most a quarter of the first' },
  { pass: 'showNewHits', maxWorkPerInvocation: '<=72 neighbours, 1 surface composition', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'carryPicture', maxWorkPerInvocation: '9 hits and 16 pixels of the last picture', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'takeLook', maxWorkPerInvocation: '9 neighbours for the look and 9 for the picture carried on', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
  { pass: 'keepMean', maxWorkPerInvocation: '1 pixel, and 9 neighbours where it has no ray', maxWorkPerDispatch: `${MAX_PIXELS_PER_DISPATCH} pixels` },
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
// source: pull.wgsl, squares of 16 pixels and five wider levels, three kinds of pixels in each, sixteen words a kind
export const PULL_LEVELS = 6;
const PULL_TILE_PX = 16, PULL_WORDS = 48;
export const pullSizes = (width: number, height: number) => Array.from({ length: PULL_LEVELS }, (_, level) => [width, height].map(px => Math.ceil(Math.ceil(px / PULL_TILE_PX) / 2 ** level)) as [number, number]);
// source: OURS, a square reads 256 pixels, so a piece of them holds as many pixels as a piece of any other pass; one is eight rows of squares at the least, 1,920 squares at 4K
export const pullPieces = (width: number, height: number): RowChunk[] => {
  const [across, down] = pullSizes(width, height)[0]!;
  return planRowDispatches(across!, down!, { pixels: Math.max(MAX_PIXELS_PER_DISPATCH / 256, WORKGROUP_2D * across!), of: 'the squares of light' }, WORKGROUP_2D);
};
export const pullWords = (width: number, height: number) => PULL_WORDS * pullSizes(width, height).reduce((sum, [across, down]) => sum + across * down, 0);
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

export interface PassLimit { readonly pixels: number; readonly of: string }

// source: METER_GROUP_PX, no strip is lower than 32 rows, so a wide picture can hold more than its caller allows, which is told and not passed over
export function planRowDispatches(width: number, height: number, { pixels, of }: PassLimit = { pixels: MAX_PIXELS_PER_DISPATCH, of: 'the picture' }, together = METER_GROUP_PX): RowChunk[] {
  const rowsPerChunk = Math.max(together, Math.floor(pixels / Math.max(1, width) / together) * together), most = width * Math.min(rowsPerChunk, height);
  if (most > pixels) noteFault(`A pass of ${of} holds more pixels than its limit allows.`, `${most} where ${pixels} are allowed, at ${width} x ${height}`);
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
// source: OURS, a standing eye sends many large batches of the same tiles one after another, so what comes once in fifty must not be late either
const STANDING_DEVIATIONS = 3;
const DEVIATIONS = 2.2;
const GOLDEN = 2 / (1 + Math.sqrt(5));
// source: MEASURED at 960 x 600, 4.3 lengths from a galaxy full of nebulae (31 December 2026), one pass took 101 ms after a view that began with 64 rays, how many it held was not read; OURS, a new view begins with fewer than half of those; the most growth from one batch to the next; the batches it is judged by; the most rays in one dispatch
export const FIRST_RAYS = 24;
// source: OURS, other tables of the same bodies may make a ray this many times dearer and its first batch still stays under BATCH_LATE_MS
export const DEARER = 20;
// source: MEASURED, low Earth on the chip (2 January 2027), 24 rays of air and sea held it for 17 ms and a million of the sky before them for 300: a chip of a thousand lanes and more marches so few side by side, and they take as long as the longest of them. OURS, the first batch of a kind goes in two passes, a quarter and the rest, whose stamps tell the wait apart from the cost of a ray; while those after it stay near the wait each is so many times the last, and none is made for fewer rays than the least
const FIRST_WORLD_RAYS = 256, FIRST_PASS = 1 / 4, WORLD_GROWTH = 8, LEAST_WORLD_RAYS = 16, SIDE_BY_SIDE = 1024;
// source: MEASURED before two galaxies at 960 x 600 (30 and 31 December 2026), a pass waits 15 to 25 ms for its slowest ray: one tile took 20 ms, and seventy of them 17; OURS, the share of the shortest batch that may be such a wait, and the growth after three batches that did little but wait: two tiles where there was one
const CLIMB = 2.1, CLIMB_JUDGED = 3, WAIT_MS = 30, WAIT_SHARE = .9;
// source: OURS, batches whose sizes differ by less than this do not tell a wait from a dear ray
const TELLING = 1.5, LIKE_SIZE = 4, LEARNT = 128;
// source: OURS, the longest that one pass is meant to take
const PASS_MS = 28;
// source: OURS, a processor has no other work to give way to, and each frame costs it more than its rays do
const PROCESSOR_RAYS = 2 ** 17;
const BATCH_GROWTH = 4, WALL_GROWTH = 2, JUDGED = 16, PASS_RAYS = 2048;
// source: OURS, once the chip's clock has told what rays cost: all pixels of a frame of two megapixels; one pass, whose rays each keep 64 bytes a body beside the eye; the times that are kept to have seen each tile
const TIMED_RAYS = 2 ** 21, TIMED_PASS_RAYS = 2 ** 16, TIMES_KEPT = 512;
// source: OURS, a tile that got fewer rays than this in one visit has not shown what its dearest cost
const SHOWN_RAYS = 12;
const BY_CHANCE = .1;
// source: ESTIMATE, in a flight over the Earth (2 January 2027) a dear part of a picture came back after more cheap batches than were kept and one piece took 132 ms. What a kind has cost fades by a fifth in so many batches, and a batch sent at half of its true price still ends before the guard
const FADE = .8 ** (1 / LEARNT);

export interface TileArea { readonly left: number; readonly top: number; readonly wide: number; readonly high: number }

export function tilesUnder(rects: readonly (readonly [left: number, top: number, right: number, bottom: number])[], tilePx: number): TileArea {
  const left = Math.floor(Math.min(...rects.map(rect => rect[0])) / tilePx), top = Math.floor(Math.min(...rects.map(rect => rect[1])) / tilePx);
  return { left, top, wide: Math.ceil(Math.max(...rects.map(rect => rect[2])) / tilePx) - left, high: Math.ceil(Math.max(...rects.map(rect => rect[3])) / tilePx) - top };
}

export interface TileRun { readonly first: number; readonly count: number }
// source: OURS, what a view cost is known when the eye's work comes back to it from a place of new matter
const VIEWS_KEPT = 4;
export interface SentTiles extends TileRun { readonly view: number; readonly rays: number; readonly perTile: number; readonly fineness: number; readonly passes: readonly TileRun[]; readonly full?: boolean; readonly tables: number; readonly why: string; readonly kind: string }

export function batchLabel(pass: string, { rays, count, perTile, passes, why, kind }: Pick<SentTiles, 'rays' | 'count' | 'perTile' | 'passes' | 'why' | 'kind'>, piece: number, what: string): string {
  const own = passes[piece] ?? { first: 0, count };
  return `${pass}: ${Math.round(rays * own.count / count)} of ${Math.round(rays)} rays, ${own.count} tiles from ${own.first}, ${perTile} rays a tile; now ${what}, of ${kind}; ${why}`;
}

// source: MEASURED natively in the disc of a galaxy (31 December 2026), a ray 8 pixels wide reads the gas 1.7 times as often as one of 16, one of a pixel 1.9 times as often as one of 8; the rays of the rounds take steps half as long
const FINER_COST = 2;
export const finenessOf = ({ stride, rays }: Pick<RaySweep, 'stride' | 'rays'>, round: number) => round ? 4 : rays !== 'missing' ? 3 : Math.min(3, 4 - Math.log2(stride));

// source: ESTIMATE, of each turn of the display this share may go to the chip while things move or the eye may turn; before an eye and a scene that both stand nothing else needs it: there several batches share the time that one alone may take, and it is given back in the first frame after an input
const FILLED_SHARE = .72, STILL_FILL_MS = BATCH_AIM_MS, STILL_AFTER_MS = 500, SLOWEST_TURN_MS = 1000 / 60, FASTEST_TURN_MS = 1000 / 144;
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
export interface ToldBatch { readonly kind: string; readonly rays: number; readonly ms: number; readonly waitMs: number; readonly rayUs: number; readonly why: string; readonly counts: string }
const TOLD = 20;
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
  private slopeMs = 0;
  private since: readonly BatchTime[] | undefined;
  private readonly dear = new BoundedMap<string, { readonly rayMs: number; readonly fineness: number }>(VIEWS_KEPT);
  private why = '';
  private kind = '';
  readonly told20: ToldBatch[] = [];
  private readonly left = new BoundedMap<string, { readonly times: readonly BatchTime[]; readonly seen: BatchTime[] }>(VIEWS_KEPT);

  constructor(private readonly stamped: boolean, private readonly processor = false, private readonly byWall = false) {}

  open(key: string, volumes: boolean, worlds = false, says = baseOf(key)): void {
    if (this.key === key) return;
    this.kind = says + (key === baseOf(key) ? '' : ', a place of it');
    const met = this.left.get(key), isNear = !!this.key && baseOf(this.key) === baseOf(key), returns = !!met && worlds && !isNear && met.times.length > 0, carries = !met && this.times.length > 0 && worlds && this.worlds && isNear, waitedMs = carries ? this.waitedMs : 0, slopeMs = carries ? this.slopeMs : 0;
    // source: OURS, a place of new matter beside a world is marched by the program of the picture round it: it knows what that costs, and grows from there only by what its own rays have taken
    const known = met ?? { times: carries ? this.times.slice(-LEARNT).map(one => ({ ...one, perTile: 0 })) : [], seen: [] };
    this.left.delete(key);
    if (this.key !== undefined) this.left.set(this.key, { times: this.times, seen: this.seen });
    this.key = key;
    this.volumes = volumes;
    this.worlds = worlds;
    this.view++;
    this.since = undefined;
    ({ times: this.times, seen: this.seen } = returns ? { ...known, seen: [] } : known);
    this.waitedMs = waitedMs;
    this.slopeMs = slopeMs;
    if (this.times.length && !carries) this.learnWait();
    // source: OURS, a kind that comes back may be another world's: its first batch is one after other tables
    if (carries || returns) this.since = [];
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
    if (since.length) return (this.byWall ? WALL_GROWTH : BATCH_GROWTH) * Math.max(FIRST_RAYS, ...since.map(({ rays }) => rays));
    return Math.max(FIRST_RAYS, BATCH_LATE_MS / DEARER / this.dearestRayMs(this.times.slice(-CLIMB_JUDGED)));
  }

  // source: OURS, beside a world a batch is its wait and its rays, each at their own price: the next is what fills the time beside the wait, and no more than so many times the last
  private worldRoom(): number {
    const now = this.since ?? this.times.slice(-JUDGED), latest = now.slice(-CLIMB_JUDGED);
    const say = (rays: number, why: string) => { this.why = why; return rays; };
    if (!latest.length) {
      if (!this.times.length) return say(FIRST_WORLD_RAYS, 'the first of its kind');
      const most = Math.max(...this.times.slice(-JUDGED).map(one => one.rays));
      // source: OURS, with other tables the longest ray may be twice as long and all of them DEARER times as dear
      return say(Math.max(FIRST_WORLD_RAYS, Math.min(most, .9 * (BATCH_LATE_MS - 2 * this.waitedMs) / DEARER / this.learntRayMs())), 'the first after other tables, for rays twenty times as dear');
    }
    const few = Math.max(...latest.map(one => one.rays)), times = latest.map(one => this.priced(one)), dear = Math.max(...times), wait = Math.min(this.waitsMs, ...times), many = (this.byWall || few > WORLD_GROWTH * SIDE_BY_SIDE ? WALL_GROWTH : WORLD_GROWTH) * few;
    const meanOf = (all: readonly number[]) => all.reduce((sum, one) => sum + one, 0) / all.length, told = this.slopeMs > 0 || this.waitedMs > 0;
    // source: OURS, the most rays that fill the time if each is as long as the longest: those that lie side by side take as long as one, and beyond them each its share. Where no sizes have told that they do lie so, each takes its share from the first
    const sure = Math.max(few, (told ? SIDE_BY_SIDE : few) * BATCH_AIM_MS / dear);
    if (few <= SIDE_BY_SIDE && dear <= BATCH_AIM_MS / 2 && !(this.slopeMs > 0 && this.waitedMs < dear / 2)) return say(Math.min(many, sure), 'grows, for so few rays lie side by side and take as long as the longest');
    if (wait > BATCH_REACH_MS) return say(few, 'the wait alone is as long as a batch may be');
    // source: OURS, a long ray that comes by chance is no dear batch. A full chip is priced by what its latest batches took over the wait for the rays beyond those side by side, which a line through batches that did not fill it would put too low; fewer rays by the slope through small and large ones, or by the mean
    const large = latest.filter(one => 1.25 * one.rays >= few), rays = meanOf(large.map(one => one.rays)), largeMs = meanOf(large.map(one => this.priced(one))), isFull = few > SIDE_BY_SIDE && rays > SIDE_BY_SIDE;
    const rayMs = Math.max(this.slopeMs, isFull ? (largeMs - wait) / (rays - SIDE_BY_SIDE) : told ? (meanOf(times) - wait) / few : dear / SIDE_BY_SIDE), fills = isFull ? rays + (BATCH_AIM_MS - largeMs) / Math.max(rayMs, 1e-9) : Math.min(sure, (BATCH_AIM_MS - wait) / Math.max(rayMs, 1e-9));
    // source: OURS, each pass waits for a longest ray of its own; and a sweep that passes over pixels which have had their rays is cheap, but the next one is not: no batch is larger than fills the time at the dearest price that large batches of this kind have had
    const most = Math.min(fills, few > SIDE_BY_SIDE ? Math.max(SIDE_BY_SIDE, (BATCH_AIM_MS - wait) / this.learntRayMs()) : Infinity, TIMED_PASS_RAYS * Math.max(1, Math.floor(BATCH_AIM_MS / 2 / Math.max(wait, 1e-3))));
    return most < many ? say(Math.max(LEAST_WORLD_RAYS, most), 'what fills the time beside the wait') : say(many, 'grows, near its wait');
  }

  // source: OURS, what a ray of this matter costs at its dearest beside the wait, as batches that filled the chip have told it, or else the largest: small ones only tell the wait. A long ray that came by chance is no price, so what small batches waited at most is taken off, and one price in ten may lie above the one that counts
  private learntRayMs(): number {
    const known = this.key === undefined ? undefined : this.dear.get(baseOf(this.key));
    return Math.max(1e-5, this.slopeMs, this.latelyRayMs().rayMs, known ? known.rayMs * this.finer(known.fineness) : 0);
  }

  private latelyRayMs(): { readonly rayMs: number; readonly sure: boolean } {
    const kept = this.times.slice(-LEARNT), large = Math.min(2 * SIDE_BY_SIDE, Math.max(...kept.map(one => one.rays)) / LIKE_SIZE), waits = kept.filter(one => one.rays <= SIDE_BY_SIDE).map(one => one.ms);
    const wait = large < SIDE_BY_SIDE ? this.waitedMs : Math.max(this.waitedMs, ...waits);
    const prices = kept.filter(one => one.rays >= large).map(one => this.priced(one, Math.min(wait, one.ms)) / one.rays).sort((a, b) => b - a);
    return { rayMs: prices[Math.floor(prices.length * BY_CHANCE)]!, sure: wait > 0 && BY_CHANCE * kept.filter(one => one.rays > SIDE_BY_SIDE && one.rays >= large).length >= 2 };
  }

  private priced({ ms, fineness }: BatchTime, wait = 0): number { return (ms - wait) * this.finer(fineness); }
  private finer(fineness: number): number { return FINER_COST ** Math.max(0, this.coming.fineness - fineness); }

  // source: OURS, a price that one batch alone has told may be the machine's own stall, and is not kept
  private remember(batches: number): void {
    const at = baseOf(this.key!), known = this.dear.get(at), faded = (known?.rayMs ?? 0) * FADE ** batches, { rayMs, sure } = this.latelyRayMs();
    const now = sure ? { rayMs, fineness: this.coming.fineness } : undefined, old = known && { ...known, rayMs: faded };
    const kept = now && (!old || now.rayMs >= old.rayMs * this.finer(old.fineness)) ? now : old;
    if (kept) this.dear.set(at, kept);
  }

  room(perTile: number, estimate: number, visits = 1): number {
    if (this.processor) return PROCESSOR_RAYS;
    if (this.worlds && this.stamped) return Math.min(this.worldRoom(), this.coming.stands ? TIMED_RAYS : estimate);
    this.why = 'the law of a galaxy';
    return Math.min(this.afresh(), this.paced(perTile, estimate, visits));
  }

  private paced(perTile: number, estimate: number, visits: number): number {
    const { times } = this, stands = this.coming.stands && !this.galaxyOnly, last = times.at(-1);
    if (!this.stamped || !this.volumes && !last) return estimate;
    if (!last) return Math.min(estimate, FIRST_RAYS);
    const judged = times.slice(-JUDGED), recent = this.galaxyOnly ? judged.map(one => ({ ...one, ms: this.priced(one), fineness: Math.max(one.fineness, this.coming.fineness) })) : judged, latest = recent.slice(-CLIMB_JUDGED), wait = this.wait(recent), visit = this.wholeVisit(), dear = visits * perTile * this.dearest(recent, visit), pace = Math.min(this.pace(recent, wait), visit ? this.pace(visit, wait) : Infinity);
    // source: Poisson, dear tiles come by chance: the mean with 2.2 times its deviation stays under the limit
    const chance = dear * (stands ? STANDING_DEVIATIONS : DEVIATIONS) ** 2 / 4, aimMs = (Math.sqrt(chance + Math.max(1, BATCH_REACH_MS - wait * this.priced({ ...recent.at(-1)!, ms: 1 }))) - Math.sqrt(chance)) ** 2;
    const dearestRayMs = this.dearestRayMs(latest), few = Math.max(...latest.map(one => one.rays)), most = BATCH_LATE_MS / dearestRayMs;
    const climbs = visits === 1 && few <= CLIMB * perTile && latest.every(one => one.ms <= WAIT_MS + 5) ? Math.min(CLIMB * few, CLIMB * (WAIT_MS + 5) / dearestRayMs) : 0;
    return Math.max(1, Math.min(stands ? TIMED_RAYS : estimate, (this.byWall ? WALL_GROWTH : BATCH_GROWTH) * Math.max(...recent.map(one => one.rays)), Math.max(climbs, Math.min(most, aimMs * pace))));
  }

  private doubles(latest: readonly BatchTime[], mostMs = BATCH_LATE_MS): boolean { return CLIMB * Math.max(...latest.map(one => this.priced(one))) <= mostMs; }

  private dearestRayMs(latest: readonly BatchTime[], waitMs = 0): number { return Math.max(...latest.map(one => this.priced(one, waitMs) / one.rays)); }

  private passRays(latest: readonly BatchTime[]): number { return PASS_MS / this.dearestRayMs(latest); }

  private wait(recent: readonly BatchTime[]): number { return Math.min(WAIT_MS, WAIT_SHARE * Math.min(...recent.map(one => one.ms))); }

  // source: OURS, a line through the small batches and the large ones: where it meets no rays is the wait. Batches of one size do not tell it, and what was known stays
  private learnWait(): void {
    const recent = this.since ?? this.times.slice(-JUDGED), sizes = recent.map(one => one.rays), most = Math.max(...sizes), few = Math.min(...sizes);
    if (!recent.length || most < TELLING * few) return;
    const between = Math.sqrt(most * few), mean = (group: readonly BatchTime[], of: 'rays' | 'ms') => group.reduce((sum, one) => sum + one[of], 0) / group.length;
    const small = recent.filter(one => one.rays < between), large = recent.filter(one => one.rays >= between);
    const rayMs = Math.max(0, (mean(large, 'ms') - mean(small, 'ms')) / (mean(large, 'rays') - mean(small, 'rays')));
    this.slopeMs = rayMs;
    this.waitedMs = Math.max(0, Math.min(mean(small, 'ms') - rayMs * mean(small, 'rays'), ...recent.map(one => one.ms)));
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
    const feared = DEAREST_RAY_MS;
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

  get waitsMs(): number {
    if (!this.times.length) return 0;
    if (!this.worlds) return this.wait(this.times.slice(-JUDGED));
    const latest = (this.since?.length ? this.since : this.times).slice(-CLIMB_JUDGED);
    return this.slopeMs > 0 || this.waitedMs > 0 ? this.waitedMs : (latest.every(one => one.rays <= SIDE_BY_SIDE) ? Math.min(...latest.map(one => one.ms)) : 0);
  }

  // source: OURS, the milliseconds that let no larger batch go out: two tiles might be late where one takes this long, and a wait as long as the limit is none that a size could mend
  heldMs(perTile: number): number {
    const latest = this.times.slice(-CLIMB_JUDGED);
    if (!this.worlds || latest.length < CLIMB_JUDGED || this.doubles(latest)) return 0;
    return latest.every(one => one.rays <= perTile) || this.waitsMs > BATCH_REACH_MS ? Math.max(...latest.map(one => this.priced(one))) : 0;
  }

  get timed(): boolean { return this.times.length > 0; }

  roomWithin(group: number, most: number, limitMs: number): number {
    if (!this.timed) return group;
    const per = this.dearestRayMs(this.times.slice(-CLIMB_JUDGED));
    return Math.min(most, Math.max(group, this.room(group, most)), Math.floor(limitMs / per));
  }

  expectedMs(sent: readonly SentTiles[]): number {
    const recent = this.times.slice(-JUDGED), rays = recent.reduce((sum, one) => sum + one.rays, 0), ms = recent.reduce((sum, one) => sum + this.priced(one), 0);
    return rays > 0 ? sent.reduce((sum, one) => sum + one.rays, 0) * ms / rays : Infinity;
  }

  leaves(perTile: number, estimate: number, sent: readonly SentTiles[]): number {
    return sent.some(({ full }) => full) ? 0 : this.room(perTile, estimate, sent.length + 1) - sent.reduce((sum, { rays }) => sum + rays, 0);
  }

  next(first: number, tiles: number, perTile: number, estimate: number, weight = EVEN, sent: readonly SentTiles[] = []): SentTiles {
    const run = fitting({ first, count: tiles }, perTile, this.leaves(perTile, estimate, sent), weight);
    const known = this.stamped && this.worlds && this.coming.stands && !sent.length ? Math.min(this.known(first, tiles, perTile, SEEN_MS), this.times.length ? Math.floor((BATCH_AIM_MS - this.waitsMs) / this.learntRayMs() / perTile) : 0) : 0;
    if (known > run.count) return { first, count: known, rays: fitting({ first, count: known }, perTile, Infinity, weight).rays, view: this.view, tables: this.tables, kind: this.kind, perTile, fineness: this.coming.fineness, why: 'these tiles have been timed', passes: [{ first, count: known }], full: true };
    const latest = this.times.slice(-CLIMB_JUDGED), why = this.why, passes = (at: TileRun, most: number) => at.count ? passesOf(at, perTile, weight, most) : [];
    const telling = this.worlds && !latest.length && run.count > 1 ? Math.max(1, Math.round(run.count * FIRST_PASS)) : 0, most = this.worlds ? TIMED_PASS_RAYS : latest.length ? Math.min(TIMED_PASS_RAYS, Math.max(PASS_RAYS, this.passRays(latest))) : PASS_RAYS;
    return { ...run, view: this.view, tables: this.tables, kind: this.kind, perTile, fineness: this.coming.fineness, why, passes: this.stamped ? [...passes({ first, count: telling }, most), ...passes({ first: first + telling, count: run.count - telling }, most)] : [{ first, count: run.count }] };
  }

  told({ view, tables, first, rays, count, perTile, fineness, full, passes = [], why = '' }: Pick<SentTiles, 'view' | 'tables' | 'first' | 'rays' | 'count' | 'perTile' | 'fineness' | 'full'> & Partial<Pick<SentTiles, 'passes' | 'why'>>, passMs: readonly number[]): void {
    const ms = passMs.reduce((sum, one) => sum + one, 0);
    if (!this.stamped || view !== this.view || !(ms > 0) || !passMs.every(one => one >= 0)) return this.says({ rays, ms, why, counts: 'no: it was sent for another kind, or has no time' });
    const before = tables !== this.tables;
    const time = { rays, ms, count, perTile, fineness, passes: passMs.length }, apart = this.worlds && passes.length > 1 && passes.length === passMs.length && passMs.every(one => one > 0);
    const times = apart ? passes.map((pass, k) => ({ ...time, rays: rays * pass.count / count, count: pass.count, ms: passMs[k]!, passes: 1 })) : [time];
    // source: OURS, a batch that went out before the tables changed still tells what its kind costs, and nothing of the new ones
    if (!before && this.since) this.since = this.since.length + times.length < JUDGED ? [...this.since, ...times] : undefined;
    if (!full && (!before || this.worlds)) { this.times = [...this.times, ...times].slice(-TIMES_KEPT); this.learnWait(); if (this.worlds) this.remember(times.length); }
    if (!before) for (let at = first; at < first + count; at++) this.seen[at % this.coming.tiles] = time;
    this.says({ rays, ms, why, counts: before ? 'for its kind, not for the tables since' : full ? 'for its tiles' : 'yes' });
  }

  private says({ rays, ms, why, counts }: Pick<ToldBatch, 'rays' | 'ms' | 'why' | 'counts'>): void {
    this.told20.push({ kind: this.kind, rays: Math.round(rays), ms, waitMs: this.waitsMs, rayUs: this.times.length ? 1000 * this.learntRayMs() : 0, why, counts });
    if (this.told20.length > TOLD) this.told20.shift();
  }
}
