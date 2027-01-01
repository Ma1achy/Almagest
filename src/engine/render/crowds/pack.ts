import { passingMost, passingStep } from './passing.twin';
import { failed, succeeded, type Result } from '../../../core/result';
import type { FlatView } from '../debug-picture/view';
import {
  ARCHETYPE_WORDS,
  BUCKET_WORDS,
  CELL_BIT,
  CELL_WORDS,
  DEFAULT_SORT_BINS,
  INDIRECT_WORDS,
  INSTANCE_BIT,
  INSTANCE_WORDS,
  MAX_INSTANCES_PER_SLICE,
  MAX_LOD_LEVELS,
  STATS_WORDS,
  switchesToMask,
  VISIBLE_WORDS,
  type CrowdCounts,
  type CrowdFault,
  type CrowdInstanceSpec,
  type CrowdPlan,
  type CrowdSceneInput,
  type PackedInstances,
  type CrowdSlice,
  type IndirectBucketDraw,
  type SurvivingInstance,
} from './types';

export interface PackedHizLayout {
  readonly baseWidth: number;
  readonly baseHeight: number;
  readonly levels: number;
  readonly totalFloats: number;
  readonly mipWidths: readonly number[];
  readonly mipHeights: readonly number[];
  readonly mipOffsets: readonly number[];
}

export interface PackedCrowd {
  readonly width: number;
  readonly height: number;
  readonly nearM: number;
  readonly targetErrorPx: number;
  readonly minSizePx: number;
  readonly innerM: number;
  readonly logDepthSpan: number;
  readonly levelRows: number;
  readonly levelNearM: number;
  readonly levelErrorPx: number;
  readonly levelErrorM: number;
  readonly flags: number;
  readonly cellCount: number;
  readonly instanceCount: number;
  readonly archetypeCount: number;
  readonly bucketCount: number;
  readonly lodBuckets: number;
  readonly sortBins: number;
  readonly pickOffset: number;
  readonly countsOffset: number;
  readonly firstsOffset: number;
  readonly scratchWords: number;
  readonly counterWords: number;
  readonly indirectWords: number;
  readonly visibleWords: number;
  readonly bufferBytes: number;
  readonly slices: readonly CrowdSlice[];
  readonly views: Float32Array<ArrayBuffer>;
  readonly cells: Float32Array<ArrayBuffer>;
  readonly instances: Float32Array<ArrayBuffer>;
  readonly lods: Uint32Array<ArrayBuffer>;
  readonly bucketArchetype: Uint32Array;
  readonly bucketLod: Uint32Array;
}

// source: visibility/cull.wgsl, seven words for each instance: up to four levels, depth, growth and where each level's pixels end
const PICK_WORDS = 8;
// source: passing.wgsl, a level and what it shares stand in one word, half for each
const MOST_LOD_BUCKETS = 65_536;

const f32Scratch = new Float32Array(1);
const u32Scratch = new Uint32Array(f32Scratch.buffer);

function floatToBits(value: number): number {
  f32Scratch[0] = value;
  return u32Scratch[0]!;
}

function bitsToFloat(bits: number): number {
  u32Scratch[0] = bits >>> 0;
  return f32Scratch[0]!;
}

function splitHighLow(value: number): readonly [number, number] {
  const high = Math.fround(value);
  return [high, Math.fround(value - high)];
}

export function defaultCrowdView(width: number, height: number, focalPx: number, nowS = 0, growS = 1): Float32Array<ArrayBuffer> {
  const rows = new Float32Array(24);
  rows[3] = 2 / width;
  rows[7] = -2 / height;
  rows[8] = 1;
  rows[11] = focalPx;
  rows[13] = 1;
  rows[15] = 1;
  rows[18] = -1;
  rows[20] = nowS;
  rows[21] = growS;
  return rows;
}

export function hizPyramidLayout(baseWidth: number, baseHeight: number): PackedHizLayout {
  if (!(baseWidth > 0 && baseHeight > 0)) {
    return { baseWidth: 0, baseHeight: 0, levels: 0, totalFloats: 1, mipWidths: [], mipHeights: [], mipOffsets: [] };
  }
  const mipWidths: number[] = [];
  const mipHeights: number[] = [];
  const mipOffsets: number[] = [];
  let width = Math.floor(baseWidth);
  let height = Math.floor(baseHeight);
  let offset = 0;
  for (;;) {
    mipWidths.push(width);
    mipHeights.push(height);
    mipOffsets.push(offset);
    offset += width * height;
    if (width === 1 && height === 1) break;
    width = Math.max(1, width >> 1);
    height = Math.max(1, height >> 1);
  }
  return {
    baseWidth: mipWidths[0]!,
    baseHeight: mipHeights[0]!,
    levels: mipWidths.length,
    totalFloats: Math.max(1, offset),
    mipWidths,
    mipHeights,
    mipOffsets,
  };
}

export function hizUniformWords(
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number,
  srcOffset: number,
  dstOffset: number,
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(8);
  words[0] = srcWidth >>> 0;
  words[1] = srcHeight >>> 0;
  words[2] = dstWidth >>> 0;
  words[3] = dstHeight >>> 0;
  words[4] = srcOffset >>> 0;
  words[5] = dstOffset >>> 0;
  return words;
}

export function planCrowdSlices(instanceCount: number, maxPerSlice = MAX_INSTANCES_PER_SLICE): readonly CrowdSlice[] {
  const cap = Math.max(64, Math.floor(maxPerSlice));
  if (instanceCount <= 0) return [];
  const slices: CrowdSlice[] = [];
  for (let first = 0; first < instanceCount; first += cap) {
    const count = Math.min(cap, instanceCount - first);
    slices.push({
      firstInstance: first,
      instanceCount: count,
      workgroups: Math.ceil(count / 64),
    });
  }
  return slices;
}

export function packInstances(instances: readonly CrowdInstanceSpec[]): Result<PackedInstances, CrowdFault> {
  const data = new Float32Array(Math.max(1, instances.length) * INSTANCE_WORDS), words = new Uint32Array(data.buffer);
  for (let i = 0; i < instances.length; i++) {
    const inst = instances[i]!;
    if (!(inst.radiusM >= 0 && inst.scaleM > 0)) {
      return failed({ kind: 'invalid-crowd', says: `Instance ${i} needs non-negative radiusM and positive scaleM.` });
    }
    putInstance(data, words, i, inst);
  }
  return succeeded({ data, count: instances.length });
}

export function putInstance(data: Float32Array, words: Uint32Array, i: number, inst: CrowdInstanceSpec): void {
  const base = i * INSTANCE_WORDS;
  for (let axis = 0; axis < 3; axis++) {
    const [high, low] = splitHighLow(inst.position[axis]!);
    data[base + axis] = high;
    data[base + 4 + axis] = low;
    data[base + 12 + axis] = inst.parentOffset?.[axis] ?? 0;
    data[base + 20 + axis] = inst.reflectance[axis]!;
    data[base + 24 + axis] = inst.centre?.[axis] ?? 0;
    data[base + 28 + axis] = (inst.whole ? inst.whole.centre : inst.centre)?.[axis] ?? 0;
  }
  data[base + 3] = inst.radiusM;
  data[base + 7] = inst.scaleM;
  data.set(inst.rotation, base + 8);
  data[base + 15] = inst.bornS ?? 0;
  words[base + 16] = inst.archetypeIndex;
  words[base + 17] = inst.cellIndex;
  words[base + 18] = inst.emitterId ?? 0;
  words[base + 19] = INSTANCE_BIT.live | (inst.keepPoint ? INSTANCE_BIT.keepPoint : 0) | (inst.opaque ?? true ? INSTANCE_BIT.opaque : 0) |
    (inst.thin ? INSTANCE_BIT.thin : 0) | (inst.sized ? INSTANCE_BIT.sized : 0) |
    (inst.mirrored ? INSTANCE_BIT.mirrored : 0);
  data[base + 23] = inst.emittedScale ?? 0;
  data[base + 27] = inst.lot ?? 0;
  data[base + 31] = inst.whole?.radiusM ?? inst.radiusM;
}

interface PackOptions { readonly sortBins?: number; readonly maxInstancesPerSlice?: number; readonly nowS?: number; readonly growS?: number }

export function packCrowdScene(input: CrowdSceneInput, view: Rows | undefined, focalPx: number, limitBytes: number, options: PackOptions = {}): Result<PackedCrowd, CrowdFault> {
  for (const [i, inst] of input.instances.entries()) {
    if (!input.cells[inst.cellIndex]) return failed({ kind: 'invalid-crowd', says: `Instance ${i} references unknown cell ${inst.cellIndex}.` });
    if (!input.archetypes[inst.archetypeIndex]) return failed({ kind: 'invalid-crowd', says: `Instance ${i} references unknown archetype ${inst.archetypeIndex}.` });
  }
  const placed = packInstances(input.instances);
  return placed.ok ? packPlaced(input, placed.value, view, focalPx, limitBytes, options) : placed;
}

type Rows = Pick<FlatView, 'rows'>;
const pack2x16unorm = (a: number, b: number) => (Math.round(65535 * a) | Math.round(65535 * b) << 16) >>> 0;
export function packPlaced(
  input: CrowdPlan,
  placed: PackedInstances,
  view: Rows | undefined,
  focalPx: number,
  limitBytes: number,
  options: PackOptions = {},
): Result<PackedCrowd, CrowdFault> {
  const { width, height, nearM, targetErrorPx, minSizePx, archetypes, cells, switches } = input;
  if (!(width > 0 && height > 0 && focalPx > 0 && nearM > 0)) {
    return failed({ kind: 'invalid-crowd', says: 'Supply positive viewport size, focal length and near distance.' });
  }
  if (!(targetErrorPx >= 0 && minSizePx >= 0)) {
    return failed({ kind: 'invalid-crowd', says: 'Supply non-negative pixel error and size thresholds.' });
  }
  if (archetypes.length === 0) {
    return failed({ kind: 'invalid-crowd', says: 'Supply at least one archetype record.' });
  }
  if (cells.length === 0) {
    return failed({ kind: 'invalid-crowd', says: 'Supply at least one hierarchy cell.' });
  }

  let lodBuckets = 0;
  for (let a = 0; a < archetypes.length; a++) {
    const arch = archetypes[a]!;
    if (arch.lods.length === 0 || arch.lods.length > MAX_LOD_LEVELS) {
      return failed({ kind: 'invalid-crowd', says: `Archetype ${arch.key} must hold 1 to ${MAX_LOD_LEVELS} LOD levels.` });
    }
    lodBuckets += arch.lods.length;
  }
  if (lodBuckets > MOST_LOD_BUCKETS) return failed({ kind: 'invalid-crowd', says: `Supply at most ${MOST_LOD_BUCKETS} LOD levels in all.` });
  const passing = !!switches.levelsPass, bucketCount = passing ? 2 * lodBuckets : lodBuckets;

  const sortBins = switches.depthSort ? Math.max(1, Math.min(128, options.sortBins ?? DEFAULT_SORT_BINS)) : 1;
  const seen = view && view.rows.count > 0
    ? new Float32Array(view.rows.floats.subarray(0, view.rows.count * view.rows.stride))
    : defaultCrowdView(width, height, focalPx, options.nowS ?? 0, options.growS ?? 1);
  const frameCount = Math.floor(seen.length / 24), { levelsBy } = input;
  const views = levelsBy ? new Float32Array(2 * seen.length) : seen;
  if (levelsBy) { views.set(seen); views.set(levelsBy.rows.subarray(0, seen.length), seen.length); }

  const cellBuf = new Float32Array(Math.max(1, cells.length) * CELL_WORDS);
  const cellWords = new Uint32Array(cellBuf.buffer);
  const cellCounts = new Uint32Array(cells.length);
  const cellFirst = new Uint32Array(cells.length).fill(0xffffffff);
  const placedWords = new Uint32Array(placed.data.buffer, placed.data.byteOffset, placed.data.length);
  for (let i = 0; i < placed.count; i++) {
    const cell = placedWords[i * INSTANCE_WORDS + 17]!;
    if (cellFirst[cell] === 0xffffffff) cellFirst[cell] = i;
    cellCounts[cell]!++;
  }

  for (let c = 0; c < cells.length; c++) {
    const cell = cells[c]!;
    if (cell.frameIndex < 0 || cell.frameIndex >= frameCount) {
      return failed({ kind: 'invalid-crowd', says: `Cell ${cell.key} references missing view frame ${cell.frameIndex}.` });
    }
    if (!(cell.radiusM >= 0)) {
      return failed({ kind: 'invalid-crowd', says: `Cell ${cell.key} needs a non-negative radius in metres.` });
    }
    const base = c * CELL_WORDS;
    const [hx, lx] = splitHighLow(cell.center[0]);
    const [hy, ly] = splitHighLow(cell.center[1]);
    const [hz, lz] = splitHighLow(cell.center[2]);
    cellBuf[base] = hx;
    cellBuf[base + 1] = hy;
    cellBuf[base + 2] = hz;
    cellBuf[base + 3] = cell.radiusM;
    cellBuf[base + 4] = lx;
    cellBuf[base + 5] = ly;
    cellBuf[base + 6] = lz;
    cellWords[base + 7] = cell.frameIndex >>> 0;
    cellWords[base + 8] = cell.parentIndex >>> 0;
    let cFlags = 0;
    if (cell.ready) cFlags |= CELL_BIT.ready;
    if (cell.replaced) cFlags |= CELL_BIT.replaced;
    if (cell.keepPoint) cFlags |= CELL_BIT.keepPoint;
    const [begins, ends] = cell.shows ?? [0, 1];
    cellWords[base + 9] = (cFlags | passingStep(begins) << 8 | (passingStep(1) - passingStep(ends)) << 16) >>> 0;
    cellWords[base + 10] = cellFirst[c] === 0xffffffff ? 0 : cellFirst[c]!;
    cellWords[base + 11] = cellCounts[c]!;
    cellBuf[base + 12] = cell.bornS;
    cellBuf[base + 13] = cell.growS;
    // source: ../things/draw.wgsl PlacedCell, a thing that stands for another keeps there how far that other has come, for it is lowered by nothing
    if (cell.gives) cellWords[base + 14] = pack2x16unorm(...cell.gives); else cellBuf[base + 14] = cell.coarseLowerM;
    cellBuf[base + 15] = cell.minPixelSize;
  }

  const lodWords = new Uint32Array(Math.max(8, archetypes.length * ARCHETYPE_WORDS + lodBuckets * BUCKET_WORDS));
  const bucketArchetype = new Uint32Array(bucketCount);
  const bucketLod = new Uint32Array(bucketCount);
  let nextBucket = 0;
  for (let a = 0; a < archetypes.length; a++) {
    const arch = archetypes[a]!;
    const aBase = a * ARCHETYPE_WORDS;
    lodWords[aBase] = nextBucket;
    lodWords[aBase + 1] = arch.lods.length;
    lodWords[aBase + 2] = floatToBits(arch.emittedWm2Sr[0]);
    lodWords[aBase + 3] = floatToBits(arch.emittedWm2Sr[1]);
    lodWords[aBase + 4] = floatToBits(arch.emittedWm2Sr[2]);
    lodWords[aBase + 5] = floatToBits(arch.transmission);
    lodWords[aBase + 6] = floatToBits(arch.pointRadiusM);
    lodWords[aBase + 7] = 0;
    for (let l = 0; l < arch.lods.length; l++) {
      const lod = arch.lods[l]!;
      const bBase = archetypes.length * ARCHETYPE_WORDS + nextBucket * BUCKET_WORDS;
      lodWords[bBase] = lod.indexCount >>> 0;
      lodWords[bBase + 1] = lod.firstIndex >>> 0;
      lodWords[bBase + 2] = lod.baseVertex | 0;
      lodWords[bBase + 3] = floatToBits(lod.resident ? lod.ripe ?? 1 : 0);
      lodWords[bBase + 4] = floatToBits(lod.errorM);
      lodWords[bBase + 5] = floatToBits(lod.lowerM);
      lodWords[bBase + 6] = a >>> 0;
      lodWords[bBase + 7] = l >>> 0;
      for (let b = nextBucket; b < bucketCount; b += lodBuckets) { bucketArchetype[b] = a; bucketLod[b] = l; }
      nextBucket++;
    }
  }

  const pickOffset = cells.length;
  const countsOffset = STATS_WORDS;
  const firstsOffset = countsOffset + bucketCount * sortBins;
  const scratchWords = Math.max(4, pickOffset + placed.count * PICK_WORDS);
  const counterWords = Math.max(STATS_WORDS, firstsOffset + bucketCount);
  const indirectWords = Math.max(INDIRECT_WORDS, bucketCount * INDIRECT_WORDS);
  const visibleWords = Math.max(VISIBLE_WORDS, placed.count * VISIBLE_WORDS * (passing ? passingMost() : 1));

  const largestBytes = Math.max(
    views.byteLength,
    cellBuf.byteLength,
    placed.data.byteLength,
    lodWords.byteLength,
    scratchWords * 4,
    counterWords * 4,
    indirectWords * 4,
    visibleWords * 4,
  );
  if (largestBytes > limitBytes) {
    return failed({ kind: 'crowd-limit', bytes: largestBytes, limitBytes });
  }
  const bufferBytes = views.byteLength + cellBuf.byteLength + placed.data.byteLength + lodWords.byteLength
    + (scratchWords + counterWords + indirectWords + visibleWords) * 4;
  const slices = planCrowdSlices(placed.count, options.maxInstancesPerSlice);

  return succeeded({
    width,
    height,
    nearM,
    targetErrorPx,
    minSizePx,
    innerM: input.innerM ?? 0,
    logDepthSpan: input.logDepthSpan ?? 40,
    levelRows: levelsBy ? frameCount : 0,
    levelNearM: levelsBy?.nearM ?? nearM,
    levelErrorPx: levelsBy?.targetErrorPx ?? targetErrorPx,
    levelErrorM: levelsBy?.errorM ?? 0,
    flags: switchesToMask(switches),
    cellCount: cells.length,
    instanceCount: placed.count,
    archetypeCount: archetypes.length,
    bucketCount,
    lodBuckets,
    sortBins,
    pickOffset,
    countsOffset,
    firstsOffset,
    scratchWords,
    counterWords,
    indirectWords,
    visibleWords,
    bufferBytes,
    slices,
    views,
    cells: cellBuf,
    instances: placed.data,
    lods: lodWords,
    bucketArchetype,
    bucketLod,
  });
}

export const CULL_WORDS = 28, COMPACT_WORDS = 12;
export function cullUniformWords(
  packed: PackedCrowd,
  sliceFirst: number,
  sliceCount: number,
  hiz: PackedHizLayout,
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(CULL_WORDS);
  const floats = new Float32Array(words.buffer);
  words[0] = packed.width >>> 0;
  words[1] = packed.height >>> 0;
  words[2] = packed.flags >>> 0;
  words[3] = packed.cellCount >>> 0;
  words[4] = packed.instanceCount >>> 0;
  words[5] = sliceFirst >>> 0;
  words[6] = sliceCount >>> 0;
  words[7] = packed.archetypeCount >>> 0;
  words[8] = packed.bucketCount >>> 0;
  words[9] = packed.sortBins >>> 0;
  words[10] = hiz.baseWidth >>> 0;
  words[11] = hiz.baseHeight >>> 0;
  words[12] = hiz.levels >>> 0;
  words[13] = packed.pickOffset >>> 0;
  words[14] = packed.countsOffset >>> 0;
  words[15] = packed.levelRows;
  floats[16] = packed.nearM;
  floats[17] = packed.targetErrorPx;
  floats[18] = packed.minSizePx;
  floats[19] = packed.logDepthSpan;
  floats[20] = packed.levelNearM;
  floats[21] = packed.levelErrorPx;
  floats[22] = packed.innerM;
  floats[23] = packed.levelErrorM;
  words[24] = packed.lodBuckets;
  return words;
}

export function compactUniformWords(
  packed: PackedCrowd,
  sliceFirst: number,
  sliceCount: number,
  useIndirectFirstInstance = true,
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(COMPACT_WORDS);
  words[0] = packed.instanceCount >>> 0;
  words[1] = sliceFirst >>> 0;
  words[2] = sliceCount >>> 0;
  words[3] = packed.archetypeCount >>> 0;
  words[4] = packed.bucketCount >>> 0;
  words[5] = packed.sortBins >>> 0;
  words[6] = packed.pickOffset >>> 0;
  words[7] = packed.countsOffset >>> 0;
  words[8] = packed.firstsOffset >>> 0;
  words[9] = useIndirectFirstInstance ? 1 : 0;
  words[10] = packed.lodBuckets;
  return words;
}

export function drawUniformWords(
  sunDir: readonly [number, number, number],
  nearM: number,
  sunIrradiance: readonly [number, number, number],
  archetypeCount: number,
  skyIrradiance: readonly [number, number, number],
  overlayMode: 'lit' | 'levels' | 'growth',
  bucketIndex = 0,
  firstsOffset = 0,
  useIndirectFirstInstance = true,
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(16);
  const floats = new Float32Array(words.buffer);
  floats[0] = sunDir[0];
  floats[1] = sunDir[1];
  floats[2] = sunDir[2];
  floats[3] = nearM;
  floats[4] = sunIrradiance[0];
  floats[5] = sunIrradiance[1];
  floats[6] = sunIrradiance[2];
  words[7] = archetypeCount >>> 0;
  floats[8] = skyIrradiance[0];
  floats[9] = skyIrradiance[1];
  floats[10] = skyIrradiance[2];
  words[11] = overlayMode === 'levels' ? 1 : overlayMode === 'growth' ? 2 : 0;
  words[12] = bucketIndex >>> 0;
  words[13] = firstsOffset >>> 0;
  words[14] = useIndirectFirstInstance ? 1 : 0;
  return words;
}

export function decodeCrowdCounts(
  counters: Uint32Array,
  packed: Pick<PackedCrowd, 'slices' | 'bufferBytes'>,
): CrowdCounts {
  const sentInstances = counters[0]!;
  const drawnInstances = counters[1]!;
  const culledFrustum = counters[2]!;
  const culledSmall = counters[3]!;
  const culledOccluded = counters[4]!;
  const culledByCell = counters[5]!;
  const culledNotReady = counters[6]!;
  const culledReplaced = counters[7]!;
  const trianglesDrawn = counters[12]! + counters[13]! * 4294967296;
  return {
    sentInstances,
    drawnInstances,
    hiddenInstances: Math.max(0, sentInstances - drawnInstances),
    culledFrustum,
    culledSmall,
    culledOccluded,
    culledByCell,
    culledNotReady,
    culledReplaced,
    drawnByLod: [counters[8]!, counters[9]!, counters[10]!, counters[11]!],
    trianglesDrawn,
    lodFallbackCoarser: counters[14]!,
    activeBuckets: counters[15]!,
    slices: packed.slices.length,
    bufferBytes: packed.bufferBytes,
  };
}

export function decodeIndirectDraws(indirect: Uint32Array, packed: PackedCrowd, counters?: Uint32Array): IndirectBucketDraw[] {
  const draws: IndirectBucketDraw[] = [];
  for (let b = 0; b < packed.bucketCount; b++) {
    const o = b * INDIRECT_WORDS;
    const rawFirst = indirect[o + 4]!;
    const firstInstance = rawFirst !== 0 || !counters ? rawFirst : (counters[packed.firstsOffset + b] ?? 0);
    draws.push({
      bucketIndex: b,
      archetypeIndex: packed.bucketArchetype[b]!,
      lodIndex: packed.bucketLod[b]!,
      indexCount: indirect[o]!,
      instanceCount: indirect[o + 1]!,
      firstIndex: indirect[o + 2]!,
      baseVertex: indirect[o + 3]! | 0,
      firstInstance,
    });
  }
  return draws;
}

export function decodeSurvivingInstances(visible: Uint32Array, count: number, packed: PackedCrowd): SurvivingInstance[] {
  const out: SurvivingInstance[] = [];
  for (let i = 0; i < count; i++) {
    const o = i * VISIBLE_WORDS;
    const word = visible[o + 1]!, bucketIndex = word & 0xffff, ends = word >>> 24;
    out.push({
      instanceIndex: visible[o]!,
      bucketIndex,
      archetypeIndex: packed.bucketArchetype[bucketIndex]!,
      lodIndex: packed.bucketLod[bucketIndex]!,
      depthM: bitsToFloat(visible[o + 2]!),
      growShare: bitsToFloat(visible[o + 3]!),
      ...ends && { passing: { begins: word >>> 16 & 0xff, ends } },
    });
  }
  return out;
}
