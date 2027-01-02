import { BoundedMap } from '../../../../core/memory/cache';
import { dot, len, type Vector3 } from '../../../../core/math/vec';
import { bakePart, slabDepth, type Slab, type Triple } from '../core';
import { slabSize } from '../ask';
import { opacity } from './far';
import { frameFor, LAYER, LUT, motionWay, SLABS, slabFor, stepAt } from './sky';

export interface PackedSlabInputs {
  readonly uniform: Float32Array<ArrayBuffer>;
  readonly tables: Float32Array<ArrayBuffer>;
  readonly baked: Float32Array<ArrayBuffer>;
  readonly slabW: number;
  readonly slabH: number;
  readonly slabD: number;
  readonly variance: number;
}

export interface SlabPackOptions {
  readonly seed: number;
  readonly width: number;
  readonly height: number;
  readonly focalPx: number;
  readonly eyeMpc: Vector3;
  readonly axes: readonly [Vector3, Vector3, Vector3];
  readonly slabAxis: Vector3;
  readonly gain: number;
  readonly baseTempK: number;
  readonly share: number;
  readonly lutRgba: Float32Array;
  readonly lutSize?: number;
  readonly lutFrom?: number;
  readonly lutStep?: number;
  readonly skyRings?: number;
  readonly softMap?: boolean;
  readonly solarBeta?: number;
  readonly fgScale?: readonly [number, number, number, number];
  readonly duScale?: number;
  readonly drScale?: number;
  readonly maxBands?: number;
  readonly tauStep?: number;
  readonly tmin?: number;
  readonly stepScale?: number;
}

const SLAB_CACHE = new BoundedMap<string, { readonly baked: Float32Array; readonly slabW: number; readonly slabH: number; readonly slabD: number; readonly variance: number; readonly slab: Slab }>(4);

function bakedSlabFor(seed: number, slabName: keyof typeof SLABS, axis: Vector3, du: number, dr: number, bands: number) {
  const baseSlab = SLABS[slabName];
  const cacheKey = `${seed}|${slabName}|${du}|${dr}|${bands}|${axis.map(v => v.toFixed(3)).join(',')}`;
  return SLAB_CACHE.getOrMake(cacheKey, () => {
    const madeSlab: Slab = { axis: axis as Triple, half: baseSlab.half, du, dr, bands };
    const [wSlab, hSlab] = slabSize(madeSlab);
    const dSlab = slabDepth(madeSlab.dr);
    const bakedBuf = bakePart(madeSlab, seed, 0, wSlab, 0, hSlab);
    const midZ = Math.min(dSlab - 1, Math.max(0, Math.floor((LAYER.middle - LAYER.near) / madeSlab.dr)));
    let sum = 0;
    let sumSq = 0;
    const count = wSlab * hSlab;
    for (let i = 0; i < count; i++) {
      const val = bakedBuf[3 * (i * dSlab + midZ) + 1]!;
      sum += val;
      sumSq += val * val;
    }
    const mean = sum / Math.max(1, count);
    const variance = Math.max(0, sumSq / Math.max(1, count) - mean * mean);
    return { baked: bakedBuf, slabW: wSlab, slabH: hSlab, slabD: dSlab, variance, slab: madeSlab };
  });
}

// source: cloud/cmb layer.py (_march, opacity_table), slab.wgsl SlabParams layout.
export function packSlabTables(lutRgba: Float32Array): Float32Array<ArrayBuffer> {
  const nKap = opacity.table.length;
  const out = new Float32Array((LUT.size + Math.ceil(nKap / 4)) * 4);
  out.set(lutRgba.subarray(0, Math.min(lutRgba.length, 4 * LUT.size)), 0);
  for (let i = 0; i < nKap; i++) out[4 * LUT.size + i] = opacity.table[i]!;
  return out;
}

export function packSlabParams(options: SlabPackOptions): PackedSlabInputs {
  const toGoMpc = LAYER.middle - len(options.eyeMpc);
  const slabName = slabFor(toGoMpc);
  const baseSlab = SLABS[slabName];
  const needsSlab = options.share < 1;
  let slabW = 1;
  let slabH = 1;
  let slabD = 1;
  let variance = 0;
  let du = Math.max(baseSlab.du, baseSlab.du * (options.duScale ?? 1));
  let dr = Math.max(baseSlab.dr, baseSlab.dr * (options.drScale ?? 1));
  let bakedRgba = new Float32Array(4);
  if (needsSlab) {
    const bands = Math.min(options.maxBands ?? baseSlab.bands, baseSlab.bands);
    const cached = bakedSlabFor(options.seed, slabName, options.slabAxis, du, dr, bands);
    slabW = cached.slabW;
    slabH = cached.slabH;
    slabD = cached.slabD;
    variance = cached.variance;
    du = cached.slab.du;
    dr = cached.slab.dr;
    const totalVoxels = slabW * slabH * slabD;
    bakedRgba = new Float32Array(totalVoxels * 4);
    for (let i = 0; i < totalVoxels; i++) {
      bakedRgba[4 * i] = cached.baked[3 * i]!;
      bakedRgba[4 * i + 1] = cached.baked[3 * i + 1]!;
      bakedRgba[4 * i + 2] = cached.baked[3 * i + 2]!;
    }
  }
  const [sx, sy, sz] = frameFor(options.slabAxis);
  const camSlab: Vector3 = [dot(sx, options.eyeMpc), dot(sy, options.eyeMpc), dot(sz, options.eyeMpc)];
  const rough = Math.min(1, 1 / Math.max(1e-9, options.gain * Math.sqrt(variance)));
  const u = new Float32Array(16 * 4);
  const uu = new Uint32Array(u.buffer);
  const motion = motionWay();
  const lutN = options.lutSize ?? LUT.size;
  const lutFrom = options.lutFrom ?? LUT.from;
  const lutStep = options.lutStep ?? (LUT.to - LUT.from) / (lutN - 1);
  const fg = options.fgScale ?? [0, 0, 0, 0];
  u.set([options.axes[0][0], options.axes[0][1], options.axes[0][2], options.focalPx], 0);
  u.set([options.axes[1][0], options.axes[1][1], options.axes[1][2], options.width * 0.5], 4);
  u.set([options.axes[2][0], options.axes[2][1], options.axes[2][2], options.height * 0.5], 8);
  u.set([sx[0], sx[1], sx[2], camSlab[0]], 12);
  u.set([sy[0], sy[1], sy[2], camSlab[1]], 16);
  u.set([sz[0], sz[1], sz[2], camSlab[2]], 20);
  u.set([options.eyeMpc[0], options.eyeMpc[1], options.eyeMpc[2], LAYER.middle], 24);
  u.set([baseSlab.half[0], baseSlab.half[1], du, dr], 28);
  u.set([LAYER.near, opacity.from, opacity.step, variance], 32);
  u.set([options.gain, rough, options.baseTempK, options.share], 36);
  u.set([stepAt(toGoMpc) * (options.stepScale ?? 1.6), options.tauStep ?? 0.3, options.tmin ?? 0.01, needsSlab ? 1 : 0], 40);
  u.set([lutFrom, lutStep, options.softMap ? 1 : 0, 0], 44);
  u.set([motion[0], motion[1], motion[2], options.solarBeta ?? 0], 48);
  uu.set([options.width, options.height, options.skyRings ?? 0, opacity.table.length], 52);
  uu.set([slabW, slabH, slabD, lutN], 56);
  u.set([fg[0], fg[1], fg[2], fg[3]], 60);
  return {
    uniform: u,
    tables: packSlabTables(options.lutRgba),
    baked: bakedRgba,
    slabW,
    slabH,
    slabD,
    variance,
  };
}
