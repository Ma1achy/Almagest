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
  type CrowdSceneInput,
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
  readonly logDepthSpan: number;
  readonly flags: number;
  readonly cellCount: number;
  readonly instanceCount: number;
  readonly archetypeCount: number;
  readonly bucketCount: number;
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

export function packCrowdScene(
  input: CrowdSceneInput,
  view: FlatView | undefined,
  focalPx: number,
  limitBytes: number,
  options: { readonly sortBins?: number; readonly maxInstancesPerSlice?: number; readonly nowS?: number; readonly growS?: number } = {},
): Result<PackedCrowd, CrowdFault> {
  const { width, height, nearM, targetErrorPx, minSizePx, archetypes, cells, instances, switches } = input;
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

  let bucketCount = 0;
  for (let a = 0; a < archetypes.length; a++) {
    const arch = archetypes[a]!;
    if (arch.lods.length === 0 || arch.lods.length > MAX_LOD_LEVELS) {
      return failed({ kind: 'invalid-crowd', says: `Archetype ${arch.key} must hold 1 to ${MAX_LOD_LEVELS} LOD levels.` });
    }
    bucketCount += arch.lods.length;
  }

  const sortBins = switches.depthSort ? Math.max(1, Math.min(128, options.sortBins ?? DEFAULT_SORT_BINS)) : 1;
  const views = view && view.rows.count > 0
    ? new Float32Array(view.rows.floats.subarray(0, view.rows.count * view.rows.stride))
    : defaultCrowdView(width, height, focalPx, options.nowS ?? 0, options.growS ?? 1);
  const frameCount = Math.floor(views.length / 24);

  const cellBuf = new Float32Array(Math.max(1, cells.length) * CELL_WORDS);
  const cellWords = new Uint32Array(cellBuf.buffer);
  const cellCounts = new Uint32Array(cells.length);
  const cellFirst = new Uint32Array(cells.length).fill(0xffffffff);
  for (let i = 0; i < instances.length; i++) {
    const inst = instances[i]!;
    if (inst.cellIndex < 0 || inst.cellIndex >= cells.length) {
      return failed({ kind: 'invalid-crowd', says: `Instance ${i} references unknown cell ${inst.cellIndex}.` });
    }
    if (inst.archetypeIndex < 0 || inst.archetypeIndex >= archetypes.length) {
      return failed({ kind: 'invalid-crowd', says: `Instance ${i} references unknown archetype ${inst.archetypeIndex}.` });
    }
    if (cellFirst[inst.cellIndex] === 0xffffffff) cellFirst[inst.cellIndex] = i;
    cellCounts[inst.cellIndex]!++;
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
    cellWords[base + 9] = cFlags >>> 0;
    cellWords[base + 10] = cellFirst[c] === 0xffffffff ? 0 : cellFirst[c]!;
    cellWords[base + 11] = cellCounts[c]!;
    cellBuf[base + 12] = cell.bornS;
    cellBuf[base + 13] = cell.growS;
    cellBuf[base + 14] = cell.coarseLowerM;
    cellBuf[base + 15] = cell.minPixelSize;
  }

  const instBuf = new Float32Array(Math.max(1, instances.length) * INSTANCE_WORDS);
  const instWords = new Uint32Array(instBuf.buffer);
  for (let i = 0; i < instances.length; i++) {
    const inst = instances[i]!;
    if (!(inst.radiusM >= 0 && inst.scaleM > 0)) {
      return failed({ kind: 'invalid-crowd', says: `Instance ${i} needs non-negative radiusM and positive scaleM.` });
    }
    const base = i * INSTANCE_WORDS;
    const [hx, lx] = splitHighLow(inst.position[0]);
    const [hy, ly] = splitHighLow(inst.position[1]);
    const [hz, lz] = splitHighLow(inst.position[2]);
    const off = inst.parentOffset ?? [0, 0, 0];
    instBuf[base] = hx;
    instBuf[base + 1] = hy;
    instBuf[base + 2] = hz;
    instBuf[base + 3] = inst.radiusM;
    instBuf[base + 4] = lx;
    instBuf[base + 5] = ly;
    instBuf[base + 6] = lz;
    instBuf[base + 7] = inst.scaleM;
    instBuf[base + 8] = inst.rotation[0];
    instBuf[base + 9] = inst.rotation[1];
    instBuf[base + 10] = inst.rotation[2];
    instBuf[base + 11] = inst.rotation[3];
    instBuf[base + 12] = off[0];
    instBuf[base + 13] = off[1];
    instBuf[base + 14] = off[2];
    instBuf[base + 15] = inst.bornS ?? 0;
    instWords[base + 16] = inst.archetypeIndex >>> 0;
    instWords[base + 17] = inst.cellIndex >>> 0;
    instWords[base + 18] = (inst.emitterId ?? 0) >>> 0;
    let iFlags = INSTANCE_BIT.live;
    if (inst.keepPoint) iFlags |= INSTANCE_BIT.keepPoint;
    if (inst.opaque ?? true) iFlags |= INSTANCE_BIT.opaque;
    instWords[base + 19] = iFlags >>> 0;
    instBuf[base + 20] = inst.reflectance[0];
    instBuf[base + 21] = inst.reflectance[1];
    instBuf[base + 22] = inst.reflectance[2];
    instBuf[base + 23] = inst.emittedScale ?? 0;
  }

  const lodWords = new Uint32Array(Math.max(8, archetypes.length * ARCHETYPE_WORDS + bucketCount * BUCKET_WORDS));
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
      lodWords[bBase + 3] = lod.resident ? 1 : 0;
      lodWords[bBase + 4] = floatToBits(lod.errorM);
      lodWords[bBase + 5] = floatToBits(lod.lowerM);
      lodWords[bBase + 6] = a >>> 0;
      lodWords[bBase + 7] = l >>> 0;
      bucketArchetype[nextBucket] = a;
      bucketLod[nextBucket] = l;
      nextBucket++;
    }
  }

  const pickOffset = cells.length;
  const countsOffset = STATS_WORDS;
  const firstsOffset = countsOffset + bucketCount * sortBins;
  const scratchWords = Math.max(4, pickOffset + instances.length * 3);
  const counterWords = Math.max(STATS_WORDS, firstsOffset + bucketCount);
  const indirectWords = Math.max(INDIRECT_WORDS, bucketCount * INDIRECT_WORDS);
  const visibleWords = Math.max(VISIBLE_WORDS, instances.length * VISIBLE_WORDS);

  const largestBytes = Math.max(
    views.byteLength,
    cellBuf.byteLength,
    instBuf.byteLength,
    lodWords.byteLength,
    scratchWords * 4,
    counterWords * 4,
    indirectWords * 4,
    visibleWords * 4,
  );
  if (largestBytes > limitBytes) {
    return failed({ kind: 'crowd-limit', bytes: largestBytes, limitBytes });
  }
  const bufferBytes = views.byteLength + cellBuf.byteLength + instBuf.byteLength + lodWords.byteLength
    + (scratchWords + counterWords + indirectWords + visibleWords) * 4;
  const slices = planCrowdSlices(instances.length, options.maxInstancesPerSlice);

  return succeeded({
    width,
    height,
    nearM,
    targetErrorPx,
    minSizePx,
    logDepthSpan: input.logDepthSpan ?? 40,
    flags: switchesToMask(switches),
    cellCount: cells.length,
    instanceCount: instances.length,
    archetypeCount: archetypes.length,
    bucketCount,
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
    instances: instBuf,
    lods: lodWords,
    bucketArchetype,
    bucketLod,
  });
}

export function cullUniformWords(
  packed: PackedCrowd,
  sliceFirst: number,
  sliceCount: number,
  hiz: PackedHizLayout,
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(20);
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
  words[15] = 0;
  floats[16] = packed.nearM;
  floats[17] = packed.targetErrorPx;
  floats[18] = packed.minSizePx;
  floats[19] = packed.logDepthSpan;
  return words;
}

export function compactUniformWords(
  packed: PackedCrowd,
  sliceFirst: number,
  sliceCount: number,
  doSort: boolean,
  useIndirectFirstInstance = true,
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(12);
  words[0] = packed.instanceCount >>> 0;
  words[1] = sliceFirst >>> 0;
  words[2] = sliceCount >>> 0;
  words[3] = packed.archetypeCount >>> 0;
  words[4] = packed.bucketCount >>> 0;
  words[5] = packed.sortBins >>> 0;
  words[6] = packed.pickOffset >>> 0;
  words[7] = packed.countsOffset >>> 0;
  words[8] = doSort ? 1 : 0;
  words[9] = packed.firstsOffset >>> 0;
  words[10] = useIndirectFirstInstance ? 1 : 0;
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
    const bucketIndex = visible[o + 1]!;
    out.push({
      instanceIndex: visible[o]!,
      bucketIndex,
      archetypeIndex: packed.bucketArchetype[bucketIndex]!,
      lodIndex: packed.bucketLod[bucketIndex]!,
      depthM: bitsToFloat(visible[o + 2]!),
      growShare: bitsToFloat(visible[o + 3]!),
    });
  }
  return out;
}
