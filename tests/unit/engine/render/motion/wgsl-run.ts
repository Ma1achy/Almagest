import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { able as nativeAble, runNative } from '../../../helpers/native';
import type { PointGiver, SurfaceHitGrid } from '../../../../../src/engine/render/picture/contract';
import {
  ALL_MOTION_PASSES,
  DEFAULT_BLUR_CONFIG,
  DEFAULT_MOTION_BUDGET,
  type MotionBlurConfig,
  type MotionBudget,
  type MotionPassSwitches,
  type MotionScene,
} from '../../../../../src/engine/render/motion/contract';
import {
  DEFORMED_VERTEX_FLOATS,
  PARTICLE_OUT_FLOATS,
  SURFACE_HIT_FLOATS,
  blurUniformWords,
  deformUniformWords,
  packMotionScene,
  packRasterTilesFromDeformed,
  planRanges,
  planTileSlices,
  rasterUniformWords,
  type PackedMotionScene,
} from '../../../../../src/engine/render/motion/pack';
import { blurCode, deformCode, rasterCode } from '../../../../../src/engine/render/motion/shader-code';
import { valueOf } from '../../../names/value';

let cachedDeform: WgslExec | undefined;
let cachedRaster: WgslExec | undefined;
let cachedBlur: WgslExec | undefined;

function deformExec(): WgslExec {
  return cachedDeform ??= new WgslExec(new WgslParser().parse(deformCode()));
}

function rasterExec(): WgslExec {
  return cachedRaster ??= new WgslExec(new WgslParser().parse(rasterCode()));
}

function blurExec(): WgslExec {
  return cachedBlur ??= new WgslExec(new WgslParser().parse(blurCode()));
}

export interface GpuMotionResult {
  readonly packed: PackedMotionScene;
  readonly deformed: Float32Array;
  readonly particlesRaw: Float32Array;
  readonly points: readonly PointGiver[];
  readonly surfaceHits: SurfaceHitGrid;
  readonly stats: Uint32Array;
  readonly deformSlices: number;
  readonly rasterSlices: number;
}

export function runGpuMotion(
  scene: MotionScene,
  options: {
    readonly switches?: MotionPassSwitches;
    readonly budget?: Partial<MotionBudget>;
  } = {},
): GpuMotionResult {
  const switches = options.switches ?? ALL_MOTION_PASSES;
  const budget: MotionBudget = { ...DEFAULT_MOTION_BUDGET, ...(options.budget ?? {}) };
  const packed = valueOf(packMotionScene(scene, switches, budget));
  const deformed = new Float32Array(Math.max(1, packed.totalVertCount) * DEFORMED_VERTEX_FLOATS);
  const particlesRaw = new Float32Array(Math.max(1, packed.particleSlotCount) * PARTICLE_OUT_FLOATS);
  const deform = deformExec();
  let deformSlices = 0;

  const dispatchRange = (
    entry: 'deformSkinned' | 'deformCloth' | 'deformWater' | 'deformPieces' | 'evaluateParticles',
    count: number,
    maxPerSlice: number,
  ) => {
    for (const range of planRanges(count, maxPerSlice)) {
      const uniform = deformUniformWords(packed, scene.camera, scene.lighting, range.first, range.count);
      deform.dispatchWorkgroups(entry, [Math.ceil(range.count / 64), 1, 1], {
        0: {
          0: { uniform },
          1: packed.restVerts,
          2: packed.jointsNow,
          3: packed.jointsPrev,
          4: packed.auxFloats,
          5: packed.auxWords,
          6: deformed,
          7: particlesRaw,
        },
      });
      deformSlices++;
    }
  };

  dispatchRange('deformSkinned', packed.skinnedVertCount, budget.maxVerticesPerSlice);
  dispatchRange('deformCloth', packed.clothVertCount, budget.maxVerticesPerSlice);
  dispatchRange('deformWater', packed.waterVertCount, budget.maxVerticesPerSlice);
  dispatchRange('deformPieces', packed.pieceVertCount, budget.maxVerticesPerSlice);
  dispatchRange('evaluateParticles', packed.particleSlotCount, budget.maxParticlesPerSlice);

  const points: PointGiver[] = [];
  const pU32 = new Uint32Array(particlesRaw.buffer);
  for (let slot = 0; slot < packed.particleSlotCount; slot++) {
    const o = slot * PARTICLE_OUT_FLOATS;
    const alive = pU32[o + 7]!;
    if ((alive & 1) === 0) continue;
    const cx = particlesRaw[o]!, cy = particlesRaw[o + 1]!, cz = particlesRaw[o + 2]!;
    if (cz <= 1e-4) continue;
    const radM = particlesRaw[o + 3]!;
    const r = particlesRaw[o + 4]!, g = particlesRaw[o + 5]!, b = particlesRaw[o + 6]!;
    const mx = particlesRaw[o + 8]!, my = particlesRaw[o + 9]!;
    const emitterId = pU32[o + 15]!;
    points.push({
      kind: 'point',
      address: `gpu-p-${slot}`,
      emitterId: emitterId || undefined,
      centreM: [cx, cy, cz],
      radiusM: radM,
      irradianceWm2: [r, g, b],
      transparent: true,
      motionPx: [mx, my],
    });
  }

  const pixels = packed.width * packed.height;
  let surfaceTexels: Float32Array<ArrayBuffer> = new Float32Array(pixels * SURFACE_HIT_FLOATS);
  for (let i = 0; i < pixels; i++) surfaceTexels[i * SURFACE_HIT_FLOATS] = 1e38;
  const stats = new Uint32Array(4);
  let rasterSlices = 0;

  if (packed.switches.raster && packed.triangleCount > 0) {
    const tiles = packRasterTilesFromDeformed(
      deformed,
      packed.triangles,
      packed.triangleCount,
      packed.width,
      packed.height,
      scene.camera.now.projection.focalPx,
    );
    const groupsPerSide = Math.ceil(tiles.tilePx / 8);
    const tileArea = tiles.tilePx * tiles.tilePx;
    for (const range of planTileSlices(tiles.tileWork, budget)) {
      const uniform = rasterUniformWords(packed, scene.camera, scene.lighting, range.first, range.count, tiles.shadowBvhNodeCount);
      if (nativeAble) {
        surfaceTexels = runNative(
          rasterCode(),
          [uniform, deformed, packed.triangles, tiles.tileData, tiles.shadowBvhNodes, tiles.shadowBvhIndices, surfaceTexels],
          range.count * tileArea,
        ) as Float32Array<ArrayBuffer>;
      } else {
        rasterExec().dispatchWorkgroups('rasterMotionHits', [range.count * groupsPerSide, groupsPerSide, 1], {
          0: {
            0: { uniform },
            1: deformed,
            2: packed.triangles,
            3: tiles.tileData,
            4: tiles.shadowBvhNodes,
            5: tiles.shadowBvhIndices,
            6: surfaceTexels,
          },
        });
      }
      rasterSlices++;
    }
  }

  return {
    packed,
    deformed,
    particlesRaw,
    points,
    surfaceHits: { width: packed.width, height: packed.height, data: surfaceTexels },
    stats,
    deformSlices,
    rasterSlices,
  };
}

export function runGpuMotionBlur(
  radianceWords: Float32Array,
  width: number,
  height: number,
  enabled: boolean,
  config: MotionBlurConfig = DEFAULT_BLUR_CONFIG,
): Float32Array {
  const out = new Float32Array(radianceWords.length);
  const uniform = blurUniformWords(width, height, enabled, config);
  if (nativeAble) {
    return runNative(blurCode(), [uniform, radianceWords, out], width * height);
  }
  blurExec().dispatchWorkgroups('motionBlur', [Math.ceil((width * height) / 64), 1, 1], {
    0: {
      0: { uniform },
      1: radianceWords,
      2: out,
    },
  });
  return out;
}
