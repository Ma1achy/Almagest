import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import {
  compactUniformWords,
  cullUniformWords,
  decodeCrowdCounts,
  decodeIndirectDraws,
  decodeSurvivingInstances,
  hizPyramidLayout,
  hizUniformWords,
  packCrowdScene,
  type PackedCrowd,
  type PackedHizLayout,
} from '../../../../../src/engine/render/crowds/pack';
import { compactCode, cullCode, hizCode } from '../../../../../src/engine/render/crowds/shader-code';
import {
  PASS_BIT,
  type CrowdCounts,
  type CrowdSceneInput,
  type IndirectBucketDraw,
  type SurvivingInstance,
} from '../../../../../src/engine/render/crowds/types';

let cachedHiz: WgslExec | undefined;
let cachedCull: WgslExec | undefined;
let cachedCompact: WgslExec | undefined;

function hizExec(): WgslExec {
  return cachedHiz ??= new WgslExec(new WgslParser().parse(hizCode()));
}

function cullExec(): WgslExec {
  return cachedCull ??= new WgslExec(new WgslParser().parse(cullCode()));
}

function compactExec(): WgslExec {
  return cachedCompact ??= new WgslExec(new WgslParser().parse(compactCode()));
}

export interface GpuHizResult {
  readonly layout: PackedHizLayout;
  readonly data: Float32Array;
}

export function runGpuHiz(
  depthInput: Float32Array,
  srcWidth: number,
  srcHeight: number,
  baseWidth = srcWidth,
  baseHeight = srcHeight,
): GpuHizResult {
  const layout = hizPyramidLayout(baseWidth, baseHeight);
  const data = new Float32Array(layout.totalFloats);
  if (layout.levels === 0) return { layout, data };

  const exec = hizExec();
  const seedU = hizUniformWords(srcWidth, srcHeight, baseWidth, baseHeight, 0, 0);
  exec.dispatchWorkgroups('hizSeed', [Math.ceil(baseWidth / 8), Math.ceil(baseHeight / 8), 1], {
    0: { 0: { uniform: seedU }, 1: depthInput, 2: data },
  });

  for (let lvl = 1; lvl < layout.levels; lvl++) {
    const sw = layout.mipWidths[lvl - 1]!;
    const sh = layout.mipHeights[lvl - 1]!;
    const dw = layout.mipWidths[lvl]!;
    const dh = layout.mipHeights[lvl]!;
    const redU = hizUniformWords(sw, sh, dw, dh, layout.mipOffsets[lvl - 1]!, layout.mipOffsets[lvl]!);
    exec.dispatchWorkgroups('hizReduce', [Math.ceil(dw / 8), Math.ceil(dh / 8), 1], {
      0: { 0: { uniform: redU }, 1: depthInput, 2: data },
    });
  }
  return { layout, data };
}

export interface GpuCrowdResult {
  readonly packed: PackedCrowd;
  readonly counts: CrowdCounts;
  readonly draws: readonly IndirectBucketDraw[];
  readonly visible: readonly SurvivingInstance[];
  readonly indirectWords: Uint32Array;
  readonly counters: Uint32Array;
}

export function runGpuCrowd(
  input: CrowdSceneInput,
  view: FlatView | undefined,
  focalPx: number,
  options: {
    readonly hiz?: GpuHizResult;
    readonly sortBins?: number;
    readonly maxInstancesPerSlice?: number;
    readonly limitBytes?: number;
    readonly nowS?: number;
    readonly growS?: number;
    readonly useIndirectFirstInstance?: boolean;
  } = {},
): GpuCrowdResult {
  const packedResult = packCrowdScene(input, view, focalPx, options.limitBytes ?? 128 << 20, {
    sortBins: options.sortBins,
    maxInstancesPerSlice: options.maxInstancesPerSlice,
    nowS: options.nowS,
    growS: options.growS,
  });
  if (!packedResult.ok) {
    throw new Error('packCrowdScene failed: ' + JSON.stringify(packedResult.error));
  }
  const packed = packedResult.value;
  const hizLayout = options.hiz?.layout ?? hizPyramidLayout(0, 0);
  const hizData = options.hiz?.data ?? new Float32Array(1);
  const scratch = new Uint32Array(packed.scratchWords);
  const counters = new Uint32Array(packed.counterWords);
  const indirect = new Uint32Array(packed.indirectWords);
  const visible = new Uint32Array(packed.visibleWords);

  const cull = cullExec();
  const compact = compactExec();
  const slices = packed.slices.length > 0 ? packed.slices : [{ firstInstance: 0, instanceCount: 0, workgroups: 0 }];
  const baseCullU = cullUniformWords(packed, 0, slices[0]!.instanceCount, hizLayout);
  const cullBindings = (uniform: Uint32Array) => ({
    0: {
      0: { uniform },
      1: packed.views,
      2: packed.cells,
      3: packed.instances,
      4: packed.lods,
      5: hizData,
      6: scratch,
      7: counters,
    },
  });

  cull.dispatchWorkgroups('cullClear', [Math.ceil(packed.counterWords / 64), 1, 1], cullBindings(baseCullU));
  cull.dispatchWorkgroups('cullCells', [Math.ceil(packed.cellCount / 64), 1, 1], cullBindings(baseCullU));
  for (const slice of slices) {
    if (slice.workgroups <= 0) continue;
    const sliceU = cullUniformWords(packed, slice.firstInstance, slice.instanceCount, hizLayout);
    cull.dispatchWorkgroups('cullInstances', [slice.workgroups, 1, 1], cullBindings(sliceU));
  }

  const doSort = (packed.flags & PASS_BIT.sort) !== 0;
  const useIndirectFirstInstance = options.useIndirectFirstInstance ?? true;
  const cmpBindings = (uniform: Uint32Array) => ({
    0: {
      0: { uniform },
      1: packed.lods,
      2: scratch,
      3: counters,
      4: indirect,
      5: visible,
    },
  });
  const baseCmpU = compactUniformWords(packed, 0, slices[0]!.instanceCount, doSort, useIndirectFirstInstance);
  compact.dispatchWorkgroups('prefixBuckets', [1, 1, 1], cmpBindings(baseCmpU));
  for (const slice of slices) {
    if (slice.workgroups <= 0) continue;
    const sliceU = compactUniformWords(packed, slice.firstInstance, slice.instanceCount, doSort, useIndirectFirstInstance);
    compact.dispatchWorkgroups('scatterInstances', [slice.workgroups, 1, 1], cmpBindings(sliceU));
  }
  if (doSort) {
    compact.dispatchWorkgroups('sortSubBuckets', [Math.ceil((packed.bucketCount * packed.sortBins) / 64), 1, 1], cmpBindings(baseCmpU));
  }

  const counts = decodeCrowdCounts(counters, packed);
  const draws = decodeIndirectDraws(indirect, packed, counters);
  const surviving = decodeSurvivingInstances(visible, draws.reduce((sum, { instanceCount }) => sum + instanceCount, 0), packed);
  return { packed, counts, draws, visible: surviving, indirectWords: indirect, counters };
}
