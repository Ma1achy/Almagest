import { tileUniformWords } from '../tile-uniform';
import { failed, succeeded, type Result } from '../../../core/result';
import { rec709Luma } from '../../../core/physics/light/srgb.twin';
import { phase, rate, seconds } from '../../../universe/time/clock';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import { TAU, chance01, clamp, vLen, vSub, vUnit } from '../../../makers/shared/motion/det';
import { JOINT_WORDS } from '../../run/things/joints';
import { chooseClothLevel, type ClothLevelChoice } from '../../simulate/motion/cloth';
import { evaluatePieceAt, type FallingPieceSpec } from '../../simulate/motion/pieces';
import { chooseWaterLevel, makeWaterWaves, type WaterLevelChoice, type WaterWaveComponent } from '../../simulate/motion/water';
import { packSourceConfigInto, packWindowTimingInto, SOURCE_CFG_FLOATS, SOURCE_HEADER_WORDS, SOURCE_TIMING_WORDS } from '../../simulate/particles/pack';
import { planParticleWork, type ParticleAsk, type ParticleFrameWork } from '../../simulate/particles/work';
import {
  ALL_MOTION_PASSES,
  DEFAULT_BLUR_CONFIG,
  DEFAULT_MOTION_BUDGET,
  type MotionBlurConfig,
  type MotionBudget,
  type MotionCameraFrame,
  type MotionLighting,
  type MotionPassSwitches,
  type MotionRenderFault,
  type MotionScene,
  type MotionWorkCounts,
  type PieceMeshTemplate,
  type SurfacePattern,
} from './contract';

export const REST_VERTEX_FLOATS = 16;
export const DEFORMED_VERTEX_FLOATS = 16;
export const PARTICLE_OUT_FLOATS = 16;
export const SURFACE_HIT_FLOATS = 16;
export const TRIANGLE_WORDS = 4;
export const DEFORM_UNIFORM_WORDS = 44;
export const RASTER_UNIFORM_WORDS = 48;
export const BLUR_UNIFORM_WORDS = 8;

const f32Bits = new Float32Array(1);
const u32Bits = new Uint32Array(f32Bits.buffer);
export function u32ToF32(value: number): number {
  u32Bits[0] = value >>> 0;
  return f32Bits[0]!;
}

function packU16Pair(lo: number, hi: number): number {
  return ((hi & 0xffff) << 16) | (lo & 0xffff);
}

function packFourBytes(a: number, b: number, c: number, d: number): number {
  return ((a & 255) | ((b & 255) << 8) | ((c & 255) << 16) | ((d & 255) << 24)) >>> 0;
}

const PATTERN_CODE: Readonly<Record<SurfacePattern, number>> = {
  none: 0,
  grid: 1,
  meadow: 2,
  seabed: 3,
  rock: 4,
};

function packEmitterAndMeta(emitterId: number, patternCode: number, translucent: boolean, roughness?: number): number {
  const glossCode = roughness === undefined ? 0 : 1 + clamp(Math.round((1 - clamp(roughness, 0.04, 0.98)) * 14), 0, 14);
  const meta = (patternCode & 7) | (translucent ? 8 : 0) | ((glossCode & 15) << 4);
  return ((emitterId & 0x00ffffff) | (meta << 24)) >>> 0;
}

const PIN_MODE_CODE: Readonly<Record<'top' | 'left' | 'corners' | 'rim', number>> = {
  top: 0,
  left: 1,
  corners: 2,
  rim: 3,
};

export interface PackedClothMeta {
  readonly choice: ClothLevelChoice;
  readonly specBaseVec4: number;
  readonly waveBaseVec4: number;
  readonly waveCount: number;
  readonly vertexOffset: number;
}

export interface PackedWaterMeta {
  readonly choice: WaterLevelChoice;
  readonly waves: readonly WaterWaveComponent[];
  readonly waveBaseVec4: number;
  readonly vertexOffset: number;
}

export interface PackedMotionScene {
  readonly width: number;
  readonly height: number;
  readonly tilePx: number;
  readonly switches: MotionPassSwitches;
  readonly budget: MotionBudget;
  readonly dtS: number;
  readonly skinnedVertCount: number;
  readonly clothVertCount: number;
  readonly waterVertCount: number;
  readonly pieceVertCount: number;
  readonly staticVertCount: number;
  readonly totalVertCount: number;
  readonly triangleCount: number;
  readonly shadowTriCount: number;
  readonly particleSlotCount: number;
  readonly particleSourceCount: number;
  readonly particleCfgBaseVec4: number;
  readonly particleWork?: ParticleFrameWork;
  readonly restVerts: Float32Array<ArrayBuffer>;
  readonly jointsNow: Float32Array<ArrayBuffer>;
  readonly jointsPrev: Float32Array<ArrayBuffer>;
  readonly auxFloats: Float32Array<ArrayBuffer>;
  readonly auxWords: Uint32Array<ArrayBuffer>;
  readonly triangles: Uint32Array<ArrayBuffer>;
  readonly clothMeta: readonly PackedClothMeta[];
  readonly waterMeta: readonly PackedWaterMeta[];
  readonly bytes: number;
}

export interface PackedRasterTiles {
  readonly tilePx: number;
  readonly tilesX: number;
  readonly tilesY: number;
  readonly tileCount: number;
  readonly tileData: Uint32Array<ArrayBuffer>;
  readonly tileWork: Uint32Array;
  readonly shadowBvhNodes: Float32Array<ArrayBuffer>;
  readonly shadowBvhIndices: Uint32Array<ArrayBuffer>;
  readonly shadowBvhNodeCount: number;
}

export interface MotionSliceRange {
  readonly first: number;
  readonly count: number;
}

const DEFAULT_OCTAHEDRON: PieceMeshTemplate = (() => {
  const verts: readonly [number, number, number][] = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
  ];
  const indices = [
    0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4,
    2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5,
  ];
  return { positionsM: verts, normals: verts, indices };
})();

export function planRanges(total: number, maxPerSlice: number): readonly MotionSliceRange[] {
  if (total <= 0) return [];
  const step = Math.max(1, maxPerSlice);
  const ranges: MotionSliceRange[] = [];
  for (let first = 0; first < total; first += step) {
    ranges.push({ first, count: Math.min(step, total - first) });
  }
  return ranges;
}

export function planTileSlices(tileWork: Uint32Array, budget: MotionBudget): readonly MotionSliceRange[] {
  const ranges: MotionSliceRange[] = [];
  let cursor = 0;
  while (cursor < tileWork.length) {
    let count = 0;
    let work = 0;
    while (cursor + count < tileWork.length && count < budget.maxTilesPerSlice) {
      const next = tileWork[cursor + count]!;
      if (count > 0 && work + next > budget.maxWorkPerSlice) break;
      work += next;
      count++;
    }
    ranges.push({ first: cursor, count: Math.max(1, count) });
    cursor += Math.max(1, count);
  }
  return ranges;
}

export function packMotionScene(
  scene: MotionScene,
  switches: MotionPassSwitches = ALL_MOTION_PASSES,
  budget: MotionBudget = DEFAULT_MOTION_BUDGET,
  limitBytes = 128 << 20,
  tilePx: number = VT_INTERIOR,
): Result<PackedMotionScene, MotionRenderFault> {
  const { width, height, focalPx } = scene.camera.now.projection;
  if (!(width > 0 && height > 0 && focalPx > 0 && tilePx > 0)) {
    return failed({ kind: 'outside-law', law: 'motion-render', says: 'Supply positive image dimensions, focal length and tile width.' });
  }
  const dtS = seconds(scene.moment - scene.prevMoment);
  const rest: number[] = [];
  const jointsNowArr: number[] = [0, 0, 0, 1, 0, 0, 0, 1];
  const jointsPrevArr: number[] = [0, 0, 0, 1, 0, 0, 0, 1];
  const tris: number[] = [];
  const auxF: number[] = [];
  const auxU: number[] = [];
  let shadowTriCount = 0;

  const pushTri = (a: number, b: number, c: number, castsShadow: boolean) => {
    tris.push(a, b, c, castsShadow ? 1 : 0);
    if (castsShadow) shadowTriCount = tris.length >>> 2;
  };
  const pushIndexed = (vStart: number, indices: readonly number[] | Uint32Array, casts: boolean) => {
    for (let i = 0; i + 2 < indices.length; i += 3) {
      pushTri(vStart + indices[i]!, vStart + indices[i + 1]!, vStart + indices[i + 2]!, casts);
    }
  };
  const pushGrid = (vStart: number, rows: number, cols: number, casts: boolean) => {
    for (let r = 0; r + 1 < rows; r++) {
      for (let c = 0; c + 1 < cols; c++) {
        const a = vStart + r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        pushTri(a, b, e, casts);
        pushTri(a, e, d, casts);
      }
    }
  };
  const pushTemplate = (
    tmpl: PieceMeshTemplate,
    slotWord: number,
    emitterId: number,
    w0: number,
    albedo: readonly [number, number, number],
    casts: boolean,
  ): number => {
    const vStart = rest.length / REST_VERTEX_FLOATS;
    for (let i = 0; i < tmpl.positionsM.length; i++) {
      const p = tmpl.positionsM[i]!, n = tmpl.normals[i]!;
      rest.push(
        p[0], p[1], p[2], u32ToF32(slotWord),
        n[0], n[1], n[2], u32ToF32(emitterId),
        0, w0, 0, 0,
        albedo[0], albedo[1], albedo[2], 0,
      );
    }
    pushIndexed(vStart, tmpl.indices, casts);
    return tmpl.positionsM.length;
  };

  let staticVertCount = 0;
  for (const st of scene.statics ?? []) {
    const vStart = rest.length / REST_VERTEX_FLOATS;
    const patCode = PATTERN_CODE[st.surfacePattern ?? 'none'];
    for (const v of st.vertices) {
      const eId = packEmitterAndMeta(st.emitterId ?? 0, patCode, false, v.roughness);
      rest.push(
        v.posM[0], v.posM[1], v.posM[2], u32ToF32(0),
        v.normal[0], v.normal[1], v.normal[2], u32ToF32(eId),
        u32ToF32(0), 1, 0, 0,
        v.albedo[0], v.albedo[1], v.albedo[2], v.emissiveScale ?? 0,
      );
      staticVertCount++;
    }
    pushIndexed(vStart, st.indices, st.castsShadow ?? false);
  }

  let skinnedVertCount = staticVertCount;
  if (switches.bones) {
    for (const mesh of scene.skinned) {
      const jointBase = jointsNowArr.length / JOINT_WORDS;
      const jointCount = Math.floor(Math.min(mesh.jointsNow.length, mesh.jointsPrev.length) / JOINT_WORDS);
      if (jointCount <= 0) continue;
      for (let k = 0; k < jointCount * JOINT_WORDS; k++) {
        jointsNowArr.push(mesh.jointsNow[k]!);
        jointsPrevArr.push(mesh.jointsPrev[k]!);
      }
      const vStart = rest.length / REST_VERTEX_FLOATS;
      for (const v of mesh.vertices) {
        const eId = packEmitterAndMeta(mesh.emitterId ?? 0, 0, !!mesh.translucent, v.roughness);
        const packedJoints = packFourBytes(v.joints[0], v.joints[1], v.joints[2], v.joints[3]);
        rest.push(
          v.posM[0], v.posM[1], v.posM[2], u32ToF32(jointBase),
          v.normal[0], v.normal[1], v.normal[2], u32ToF32(eId),
          u32ToF32(packedJoints), v.weights[0], v.weights[1], v.weights[2],
          v.albedo[0], v.albedo[1], v.albedo[2], v.emissiveScale ?? 0,
        );
        skinnedVertCount++;
      }
      pushIndexed(vStart, mesh.indices, mesh.castsShadow ?? true);
    }
  }

  const leafPieces: { spec: FallingPieceSpec; rec: MotionScene['pieces'][number] }[] = [];
  const gpuPieces: MotionScene['pieces'][number][] = [];
  if (switches.pieces) {
    for (const rec of scene.pieces) {
      if (rec.spec.kind === 'leaf') leafPieces.push({ spec: rec.spec, rec });
      else gpuPieces.push(rec);
    }
    for (const { spec, rec } of leafPieces) {
      const nowState = evaluatePieceAt(spec, rec.env, rec.wind, scene.moment);
      const prevState = evaluatePieceAt(spec, rec.env, rec.wind, scene.prevMoment);
      if (!nowState.ok || !prevState.ok) continue;
      const jointBase = jointsNowArr.length / JOINT_WORDS;
      const sN = nowState.value, sP = prevState.value;
      jointsNowArr.push(sN.rotation[0], sN.rotation[1], sN.rotation[2], sN.rotation[3], sN.positionM[0], sN.positionM[1], sN.positionM[2], sN.radiusM);
      jointsPrevArr.push(sP.rotation[0], sP.rotation[1], sP.rotation[2], sP.rotation[3], sP.positionM[0], sP.positionM[1], sP.positionM[2], sP.radiusM);
      const tmpl = rec.template ?? DEFAULT_OCTAHEDRON;
      skinnedVertCount += pushTemplate(tmpl, jointBase, rec.emitterId ?? 0, 1, rec.albedo, rec.castsShadow ?? true);
    }
  }

  let clothVertCount = 0;
  const clothMeta: PackedClothMeta[] = [];
  if (switches.cloth) {
    for (const item of scene.cloths) {
      const distM = item.distanceM ?? vLen(vSub(item.spec.originM, scene.camera.now.originM));
      const choice = chooseClothLevel(item.spec, distM, focalPx);
      const specBaseVec4 = auxF.length >>> 2;
      const spanM = item.spec.pinMode === 'left' ? item.spec.widthM : item.spec.heightM;
      const selfHz = clamp((0.28 * Math.max(0.5, item.wind.speedMps)) / Math.max(0.15, spanM), 0.6, 12);
      const selfPhase = TAU * (phase(scene.moment, rate(1 / selfHz)) + chance01(item.spec.seed, 'motion.cloth-ph', 0));
      auxF.push(
        item.spec.originM[0], item.spec.originM[1], item.spec.originM[2], item.spec.pitchRad ?? 0,
        item.spec.widthM, item.spec.heightM, item.spec.yawRad, PIN_MODE_CODE[item.spec.pinMode],
        item.spec.arealMassKgM2, item.spec.bendingStiffnessNm, item.spec.dampingRatio, item.env.gravityMps2,
        item.wind.meanMps[0], item.wind.meanMps[1], item.wind.meanMps[2], item.env.airDensityKgM3 ?? 1.225,
        item.wind.speedMps, selfPhase, TAU * selfHz, 0,
        0, 0, 0, 0,
      );
      const waveBaseVec4 = auxF.length >>> 2;
      const waveCount = Math.min(item.wind.waves.length, choice.waveCount);
      for (let w = 0; w < waveCount; w++) {
        const wave = item.wind.waves[w]!;
        auxF.push(
          wave.waveVecRadPerM[0], wave.waveVecRadPerM[1], wave.omegaRadPerS, wave.phase0Rad,
          wave.amplitudeMps[0], wave.amplitudeMps[1], TAU * phase(scene.moment, wave.turnRate), 0,
        );
      }

      const vStart = rest.length / REST_VERTEX_FLOATS;
      const eId = item.emitterId ?? 0;
      const du = 1 / Math.max(1, choice.cols - 1);
      const dv = 1 / Math.max(1, choice.rows - 1);
      for (let r = 0; r < choice.rows; r++) {
        const v = r * dv;
        for (let c = 0; c < choice.cols; c++) {
          const u = c * du;
          rest.push(
            u, v, u32ToF32(specBaseVec4), u32ToF32(waveBaseVec4),
            du, dv, u32ToF32(waveCount), u32ToF32(eId),
            0, 0, 0, 0,
            item.albedo[0], item.albedo[1], item.albedo[2], 0,
          );
          clothVertCount++;
        }
      }
      pushGrid(vStart, choice.rows, choice.cols, item.castsShadow ?? true);
      clothMeta.push({ choice, specBaseVec4, waveBaseVec4, waveCount, vertexOffset: vStart });
    }
  }

  let waterVertCount = 0;
  const waterMeta: PackedWaterMeta[] = [];
  if (switches.water) {
    for (const item of scene.waters) {
      const wavesRes = item.waves ? succeeded(item.waves) : makeWaterWaves(item.spec);
      if (!wavesRes.ok) {
        return failed({ kind: 'outside-law', law: 'motion-render', says: wavesRes.error.says });
      }
      const waves = wavesRes.value;
      const distM = item.distanceM ?? vLen(vSub(item.spec.originM, scene.camera.now.originM));
      const choice = chooseWaterLevel(item.spec, waves, distM, focalPx);
      const waveBaseVec4 = auxF.length >>> 2;
      for (let w = 0; w < choice.activeWaves; w++) {
        const wave = waves[w]!;
        auxF.push(
          wave.waveVecRadPerM[0], wave.waveVecRadPerM[1], wave.waveNumberPerM, wave.amplitudeM,
          wave.omegaRadPerS, wave.steepness, TAU * phase(scene.moment, wave.turnRate), wave.phase0Rad,
        );
      }
      const vStart = rest.length / REST_VERTEX_FLOATS;
      const eId = item.emitterId ?? 0;
      const foam = item.foamAlbedo ?? [0.92, 0.96, 0.99];
      const transScalar = item.transmission ? (item.transmission[0] + item.transmission[1] + item.transmission[2]) / 3 : 0;
      for (let r = 0; r < choice.rows; r++) {
        const v = r / Math.max(1, choice.rows - 1);
        const yM = item.spec.originM[1] + (v - 0.5) * item.spec.lengthM;
        for (let c = 0; c < choice.cols; c++) {
          const u = c / Math.max(1, choice.cols - 1);
          const xM = item.spec.originM[0] + (u - 0.5) * item.spec.widthM;
          rest.push(
            xM, yM, item.spec.originM[2], u32ToF32(waveBaseVec4),
            u32ToF32(choice.activeWaves), 0, 0, u32ToF32(eId),
            foam[0], foam[1], foam[2], transScalar,
            item.albedo[0], item.albedo[1], item.albedo[2], 0,
          );
          waterVertCount++;
        }
      }
      pushGrid(vStart, choice.rows, choice.cols, false);
      waterMeta.push({ choice, waves, waveBaseVec4, vertexOffset: vStart });
    }
  }

  let pieceVertCount = 0;
  if (switches.pieces) {
    for (const rec of gpuPieces) {
      const { spec, env, wind } = rec;
      const pieceBaseVec4 = auxF.length >>> 2;
      const elapsedS = seconds(scene.moment - spec.releaseMoment);
      const slopeN = vUnit(spec.slopeNormal ?? [0, 0, 1], [0, 0, 1]);
      const slopeO = spec.slopeOriginM ?? [spec.originM[0], spec.originM[1], 0];
      if (spec.kind === 'thrown') {
        const spinAxis = vUnit([chance01(spec.seed, 'motion.piece-ax', 0) - 0.5, chance01(spec.seed, 'motion.piece-ax', 1) - 0.5, 0.4], [0, 1, 0]);
        const spinRate = 2.5 * (0.4 + chance01(spec.seed, 'motion.piece-sp', 2));
        auxF.push(
          spec.originM[0], spec.originM[1], spec.originM[2], elapsedS,
          spec.velocity0Mps[0], spec.velocity0Mps[1], spec.velocity0Mps[2], spec.radiusM,
          wind.meanMps[0], wind.meanMps[1], wind.meanMps[2], 0,
          spinAxis[0], spinAxis[1], spinAxis[2], 0,
          spec.terminalSpeedMps ?? 18, spinRate, env.gravityMps2, 1,
        );
      } else {
        auxF.push(
          spec.originM[0], spec.originM[1], spec.originM[2], elapsedS,
          spec.velocity0Mps[0], spec.velocity0Mps[1], spec.velocity0Mps[2], spec.radiusM,
          slopeN[0], slopeN[1], slopeN[2], 0,
          slopeO[0], slopeO[1], slopeO[2], 0,
          spec.restitution, spec.friction, env.gravityMps2, 0,
        );
      }
      const tmpl = rec.template ?? DEFAULT_OCTAHEDRON;
      pieceVertCount += pushTemplate(tmpl, pieceBaseVec4, rec.emitterId ?? 0, 0, rec.albedo, rec.castsShadow ?? true);
    }
  }

  let particleSlotCount = 0;
  let particleSourceCount = 0;
  let particleWork: ParticleFrameWork | undefined;
  const particleCfgBaseVec4 = auxF.length >>> 2;
  if (switches.particles && scene.particles.length) {
    const asks: ParticleAsk[] = scene.particles.map(item => ({
      source: { ...item.source, frameIndex: item.emitterId ?? 0 },
      distanceToCameraM: item.distanceToCameraM,
    }));
    const planned = planParticleWork(asks, scene.moment, focalPx, budget.maxParticlesPerSlice);
    if (!planned.ok) {
      return failed({ kind: 'outside-law', law: 'motion-render', says: `Particle plan failed: ${planned.error.kind}.` });
    }
    particleWork = planned.value;
    const activePlans = particleWork.plans.filter(p => p.evaluatedSlots > 0);
    particleSourceCount = activePlans.length;
    const spans: number[] = [];
    const wordsAll: number[] = [];
    const timingsAll: number[] = [];
    const cfgScratch = new Array<number>(SOURCE_CFG_FLOATS).fill(0);
    const wordsScratch = new Array<number>(SOURCE_HEADER_WORDS).fill(0);
    const timingScratch = new Array<number>(SOURCE_TIMING_WORDS).fill(0);

    for (const plan of activePlans) {
      spans.push(particleSlotCount, plan.evaluatedSlots, plan.window.firstNumberWords[0]!, plan.window.firstNumberWords[1]!);
      particleSlotCount += plan.evaluatedSlots;
      packSourceConfigInto(plan.source, cfgScratch, 0, wordsScratch, 0, plan.group, plan.pxPerM);
      packWindowTimingInto(plan.window, timingScratch, 0);
      for (let i = 0; i < SOURCE_CFG_FLOATS; i++) auxF.push(cfgScratch[i]!);
      auxF.push(0, 0);
      for (let i = 0; i < SOURCE_HEADER_WORDS; i++) wordsAll.push(wordsScratch[i]!);
      for (let i = 0; i < SOURCE_TIMING_WORDS; i++) timingsAll.push(timingScratch[i]!);
    }
    for (const v of spans) auxU.push(v);
    for (const v of wordsAll) auxU.push(v);
    for (const v of timingsAll) auxU.push(v);
  }

  const totalVertCount = skinnedVertCount + clothVertCount + waterVertCount + pieceVertCount;
  const triangleCount = tris.length >>> 2;
  const restVerts = new Float32Array(Math.max(REST_VERTEX_FLOATS, rest.length));
  if (rest.length) restVerts.set(rest);
  const jointsNow = new Float32Array(Math.max(JOINT_WORDS, jointsNowArr.length));
  jointsNow.set(jointsNowArr);
  const jointsPrev = new Float32Array(Math.max(JOINT_WORDS, jointsPrevArr.length));
  jointsPrev.set(jointsPrevArr);
  const auxFloats = new Float32Array(Math.max(4, auxF.length));
  if (auxF.length) auxFloats.set(auxF);
  const auxWords = new Uint32Array(Math.max(4, auxU.length));
  if (auxU.length) auxWords.set(auxU);
  const triangles = new Uint32Array(Math.max(TRIANGLE_WORDS, tris.length));
  if (tris.length) triangles.set(tris);

  const deformedBytes = Math.max(1, totalVertCount) * DEFORMED_VERTEX_FLOATS * 4;
  const particleOutBytes = Math.max(1, particleSlotCount) * PARTICLE_OUT_FLOATS * 4;
  const surfaceHitBytes = width * height * SURFACE_HIT_FLOATS * 4;
  const bytes = restVerts.byteLength + jointsNow.byteLength + jointsPrev.byteLength + auxFloats.byteLength
    + auxWords.byteLength + triangles.byteLength + deformedBytes + particleOutBytes + surfaceHitBytes;
  const largest = Math.max(restVerts.byteLength, jointsNow.byteLength, auxFloats.byteLength, triangles.byteLength, deformedBytes, particleOutBytes, surfaceHitBytes);
  if (largest > limitBytes) {
    return failed({ kind: 'motion-limit', bytes: largest, limitBytes });
  }

  return succeeded({
    width,
    height,
    tilePx,
    switches,
    budget,
    dtS,
    skinnedVertCount,
    clothVertCount,
    waterVertCount,
    pieceVertCount,
    staticVertCount,
    totalVertCount,
    triangleCount,
    shadowTriCount,
    particleSlotCount,
    particleSourceCount,
    particleCfgBaseVec4,
    particleWork,
    restVerts,
    jointsNow,
    jointsPrev,
    auxFloats,
    auxWords,
    triangles,
    clothMeta,
    waterMeta,
    bytes,
  });
}

function buildShadowBvh(
  deformedVerts: Float32Array,
  triangles: Uint32Array,
  triangleCount: number,
): {
  readonly shadowBvhNodes: Float32Array<ArrayBuffer>;
  readonly shadowBvhIndices: Uint32Array<ArrayBuffer>;
  readonly shadowBvhNodeCount: number;
} {
  const casterTris: number[] = [];
  for (let t = 0; t < triangleCount; t++) {
    if ((triangles[4 * t + 3]! & 1) !== 0) casterTris.push(t);
  }
  const n = casterTris.length;
  if (n === 0) {
    return {
      shadowBvhNodes: new Float32Array(8),
      shadowBvhIndices: new Uint32Array(1),
      shadowBvhNodeCount: 0,
    };
  }

  const triMinX = new Float32Array(n);
  const triMinY = new Float32Array(n);
  const triMinZ = new Float32Array(n);
  const triMaxX = new Float32Array(n);
  const triMaxY = new Float32Array(n);
  const triMaxZ = new Float32Array(n);
  const triCen = new Float32Array(3 * n);
  const order = new Uint32Array(n);

  for (let i = 0; i < n; i++) {
    const t = casterTris[i]!;
    order[i] = i;
    const v0 = DEFORMED_VERTEX_FLOATS * triangles[4 * t]!;
    const v1 = DEFORMED_VERTEX_FLOATS * triangles[4 * t + 1]!;
    const v2 = DEFORMED_VERTEX_FLOATS * triangles[4 * t + 2]!;
    const ax = deformedVerts[v0]!, ay = deformedVerts[v0 + 1]!, az = deformedVerts[v0 + 2]!;
    const bx = deformedVerts[v1]!, by = deformedVerts[v1 + 1]!, bz = deformedVerts[v1 + 2]!;
    const cx = deformedVerts[v2]!, cy = deformedVerts[v2 + 1]!, cz = deformedVerts[v2 + 2]!;
    triMinX[i] = Math.min(ax, bx, cx);
    triMinY[i] = Math.min(ay, by, cy);
    triMinZ[i] = Math.min(az, bz, cz);
    triMaxX[i] = Math.max(ax, bx, cx);
    triMaxY[i] = Math.max(ay, by, cy);
    triMaxZ[i] = Math.max(az, bz, cz);
    triCen[3 * i] = (triMinX[i]! + triMaxX[i]!) * 0.5;
    triCen[3 * i + 1] = (triMinY[i]! + triMaxY[i]!) * 0.5;
    triCen[3 * i + 2] = (triMinZ[i]! + triMaxZ[i]!) * 0.5;
  }

  const maxNodes = Math.max(1, 2 * n);
  const nodes = new Float32Array(maxNodes * 8);
  let nodeCount = 0;

  const buildNode = (start: number, count: number, depth: number): number => {
    const idx = nodeCount++;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let cMinX = Infinity, cMinY = Infinity, cMinZ = Infinity;
    let cMaxX = -Infinity, cMaxY = -Infinity, cMaxZ = -Infinity;
    for (let k = start; k < start + count; k++) {
      const i = order[k]!;
      if (triMinX[i]! < minX) minX = triMinX[i]!;
      if (triMinY[i]! < minY) minY = triMinY[i]!;
      if (triMinZ[i]! < minZ) minZ = triMinZ[i]!;
      if (triMaxX[i]! > maxX) maxX = triMaxX[i]!;
      if (triMaxY[i]! > maxY) maxY = triMaxY[i]!;
      if (triMaxZ[i]! > maxZ) maxZ = triMaxZ[i]!;
      const cx = triCen[3 * i]!, cy = triCen[3 * i + 1]!, cz = triCen[3 * i + 2]!;
      if (cx < cMinX) cMinX = cx;
      if (cy < cMinY) cMinY = cy;
      if (cz < cMinZ) cMinZ = cz;
      if (cx > cMaxX) cMaxX = cx;
      if (cy > cMaxY) cMaxY = cy;
      if (cz > cMaxZ) cMaxZ = cz;
    }
    const base = 8 * idx;
    nodes[base] = minX;
    nodes[base + 1] = minY;
    nodes[base + 2] = minZ;
    nodes[base + 4] = maxX;
    nodes[base + 5] = maxY;
    nodes[base + 6] = maxZ;

    if (count <= 4 || depth >= 26) {
      nodes[base + 3] = u32ToF32(start);
      nodes[base + 7] = u32ToF32((0x80000000 | count) >>> 0);
      return idx;
    }

    const ex = cMaxX - cMinX, ey = cMaxY - cMinY, ez = cMaxZ - cMinZ;
    const axis = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2;
    const mid = 0.5 * (axis === 0 ? cMinX + cMaxX : axis === 1 ? cMinY + cMaxY : cMinZ + cMaxZ);
    let left = start;
    let right = start + count - 1;
    while (left <= right) {
      const ci = triCen[3 * order[left]! + axis]!;
      if (ci < mid) left++;
      else {
        const tmp = order[left]!;
        order[left] = order[right]!;
        order[right] = tmp;
        right--;
      }
    }
    let leftCount = left - start;
    if (leftCount === 0 || leftCount === count) leftCount = count >>> 1;
    const leftChild = buildNode(start, leftCount, depth + 1);
    const rightChild = buildNode(start + leftCount, count - leftCount, depth + 1);
    nodes[base + 3] = u32ToF32(leftChild);
    nodes[base + 7] = u32ToF32(rightChild);
    return idx;
  };

  buildNode(0, n, 0);
  const shadowBvhIndices = new Uint32Array(n);
  for (let i = 0; i < n; i++) shadowBvhIndices[i] = casterTris[order[i]!]!;
  return {
    shadowBvhNodes: new Float32Array(nodes.buffer.slice(0, nodeCount * 8 * 4)),
    shadowBvhIndices,
    shadowBvhNodeCount: nodeCount,
  };
}

export function packRasterTilesFromDeformed(
  deformedVerts: Float32Array,
  triangles: Uint32Array,
  triangleCount: number,
  width: number,
  height: number,
  focalPx: number,
  tilePx: number = VT_INTERIOR,
): PackedRasterTiles {
  const tilesX = Math.ceil(width / tilePx);
  const tilesY = Math.ceil(height / tilePx);
  const tileCount = tilesX * tilesY;
  const buckets: number[][] = Array.from({ length: tileCount }, () => []);

  for (let t = 0; t < triangleCount; t++) {
    const tb = 4 * t;
    const i0 = triangles[tb]!, i1 = triangles[tb + 1]!, i2 = triangles[tb + 2]!;
    let minX = width, minY = height, maxX = 0, maxY = 0;
    let front = false, behind = false;
    for (const idx of [i0, i1, i2]) {
      const vb = DEFORMED_VERTEX_FLOATS * idx;
      const cx = deformedVerts[vb]!, cy = deformedVerts[vb + 1]!, cz = deformedVerts[vb + 2]!;
      if (cz <= 1e-4) {
        behind = true;
        continue;
      }
      front = true;
      const u = 0.5 * width + (focalPx * cx) / cz;
      const v = 0.5 * height + (focalPx * cy) / cz;
      if (u < minX) minX = u;
      if (u > maxX) maxX = u;
      if (v < minY) minY = v;
      if (v > maxY) maxY = v;
    }
    if (!front) continue;
    if (behind) {
      minX = 0; minY = 0; maxX = width; maxY = height;
    }
    const left = Math.max(0, Math.floor(minX));
    const top = Math.max(0, Math.floor(minY));
    const right = Math.min(width, Math.ceil(maxX) + 1);
    const bottom = Math.min(height, Math.ceil(maxY) + 1);
    if (left >= right || top >= bottom) continue;
    const tx0 = Math.floor(left / tilePx);
    const tx1 = Math.floor((right - 1) / tilePx);
    const ty0 = Math.floor(top / tilePx);
    const ty1 = Math.floor((bottom - 1) / tilePx);
    for (let ty = ty0; ty <= ty1; ty++) {
      const row = ty * tilesX;
      for (let tx = tx0; tx <= tx1; tx++) {
        buckets[row + tx]!.push(t);
      }
    }
  }

  let totalEntries = 0;
  for (let i = 0; i < tileCount; i++) totalEntries += buckets[i]!.length;
  const tileData = new Uint32Array(Math.max(4, tileCount * 4 + totalEntries));
  const tileWork = new Uint32Array(tileCount);
  let cursor = tileCount * 4;
  for (let t = 0; t < tileCount; t++) {
    const list = buckets[t]!;
    const tx = t % tilesX, ty = Math.floor(t / tilesX);
    tileData[4 * t] = packU16Pair(tx * tilePx, ty * tilePx);
    tileData[4 * t + 1] = cursor;
    tileData[4 * t + 2] = list.length;
    tileData[4 * t + 3] = 0;
    tileWork[t] = 1 + list.length;
    for (let i = 0; i < list.length; i++) tileData[cursor++] = list[i]!;
  }
  const bvh = buildShadowBvh(deformedVerts, triangles, triangleCount);
  return { tilePx, tilesX, tilesY, tileCount, tileData, tileWork, ...bvh };
}

export function deformUniformWords(
  packed: PackedMotionScene,
  camera: MotionScene['camera'],
  lighting: MotionLighting,
  firstItem: number,
  itemBatch: number,
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(DEFORM_UNIFORM_WORDS);
  const floats = new Float32Array(words.buffer);
  words[0] = packed.width;
  words[1] = packed.height;
  words[2] = packed.skinnedVertCount;
  words[3] = packed.clothVertCount;
  words[4] = packed.waterVertCount;
  words[5] = packed.pieceVertCount;
  words[6] = packed.particleSlotCount;
  words[7] = packed.particleSourceCount;
  words[8] = firstItem;
  words[9] = itemBatch;
  words[10] = packed.particleCfgBaseVec4;
  words[11] = packed.budget.maxParticlesPerSlice;

  const setCam = (frame: MotionCameraFrame, offset: number, w0: number, w1: number, w2: number, w3: number) => {
    floats[offset + 0] = frame.originM[0]; floats[offset + 1] = frame.originM[1]; floats[offset + 2] = frame.originM[2]; floats[offset + 3] = w0;
    floats[offset + 4] = frame.right[0]; floats[offset + 5] = frame.right[1]; floats[offset + 6] = frame.right[2]; floats[offset + 7] = w1;
    floats[offset + 8] = frame.down[0]; floats[offset + 9] = frame.down[1]; floats[offset + 10] = frame.down[2]; floats[offset + 11] = w2;
    floats[offset + 12] = frame.back[0]; floats[offset + 13] = frame.back[1]; floats[offset + 14] = frame.back[2]; floats[offset + 15] = w3;
  };
  setCam(camera.now, 12, camera.now.projection.focalPx, camera.prev.projection.focalPx, camera.shutterS, packed.dtS);
  const skyLuma = rec709Luma(lighting.skyRadianceWm2Sr);
  setCam(camera.prev, 28, lighting.sunIrradianceWm2[0], lighting.sunIrradianceWm2[1], lighting.sunIrradianceWm2[2], skyLuma);
  return words;
}

export function rasterUniformWords(
  packed: PackedMotionScene,
  camera: MotionScene['camera'],
  lighting: MotionLighting,
  firstTile: number,
  tileBatch: number,
  shadowBvhNodeCount = 0,
): Uint32Array<ArrayBuffer> {
  const words = tileUniformWords(RASTER_UNIFORM_WORDS, packed, firstTile, tileBatch);
  const floats = new Float32Array(words.buffer);
  words[5] = packed.triangleCount;
  words[6] = packed.shadowTriCount;
  words[7] = packed.switches.shadows ? 1 : 0;
  floats[8] = camera.now.projection.focalPx;
  floats[9] = camera.prev.projection.focalPx;
  floats[10] = 0.015;
  words[11] = shadowBvhNodeCount >>> 0;
  const sun = vUnit(lighting.sunDir, [0.4, 0.3, 0.85]);
  floats[12] = sun[0]; floats[13] = sun[1]; floats[14] = sun[2]; floats[15] = camera.now.originM[0];
  floats[16] = lighting.sunIrradianceWm2[0]; floats[17] = lighting.sunIrradianceWm2[1]; floats[18] = lighting.sunIrradianceWm2[2]; floats[19] = camera.now.originM[1];
  floats[20] = lighting.skyRadianceWm2Sr[0]; floats[21] = lighting.skyRadianceWm2Sr[1]; floats[22] = lighting.skyRadianceWm2Sr[2]; floats[23] = camera.now.originM[2];
  floats[24] = lighting.groundBounceWm2Sr[0]; floats[25] = lighting.groundBounceWm2Sr[1]; floats[26] = lighting.groundBounceWm2Sr[2]; floats[27] = lighting.gridCellM ?? 1;
  const abs = lighting.underwaterAbsorptionPerM ?? [0, 0, 0];
  const scat = lighting.underwaterScatterWm2Sr ?? [0, 0, 0];
  floats[28] = abs[0]; floats[29] = abs[1]; floats[30] = abs[2]; floats[31] = lighting.underwaterAbsorptionPerM ? 1 : 0;
  floats[32] = scat[0]; floats[33] = scat[1]; floats[34] = scat[2]; floats[35] = lighting.atmosphere?.horizonHazePerM ?? 0;
  floats[36] = camera.now.right[0]; floats[37] = camera.now.right[1]; floats[38] = camera.now.right[2]; floats[39] = 0;
  floats[40] = camera.now.down[0]; floats[41] = camera.now.down[1]; floats[42] = camera.now.down[2]; floats[43] = 0;
  floats[44] = camera.now.back[0]; floats[45] = camera.now.back[1]; floats[46] = camera.now.back[2]; floats[47] = 0;
  return words;
}

export function blurUniformWords(
  width: number,
  height: number,
  enabled: boolean,
  config: MotionBlurConfig = DEFAULT_BLUR_CONFIG,
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(BLUR_UNIFORM_WORDS);
  const floats = new Float32Array(words.buffer);
  words[0] = width;
  words[1] = height;
  words[2] = Math.max(1, Math.min(31, Math.round(config.taps)));
  words[3] = enabled ? 1 : 0;
  floats[4] = config.shutterScale;
  floats[5] = config.maxBlurPx;
  floats[6] = config.depthSoftM;
  floats[7] = 0;
  return words;
}

export function makeMotionWorkCounts(
  packed: PackedMotionScene,
  switches: MotionPassSwitches,
  stats: {
    readonly particlesAlive: number;
    readonly rasterTiles: number;
    readonly rasterPixelsHit: number;
    readonly triangleTests: number;
    readonly slices: number;
    readonly bytes: number;
  },
): MotionWorkCounts {
  return {
    skinnedVertices: packed.skinnedVertCount - packed.staticVertCount,
    clothVertices: packed.clothVertCount,
    waterVertices: packed.waterVertCount,
    pieceVertices: packed.pieceVertCount,
    staticVertices: packed.staticVertCount,
    totalVertices: packed.totalVertCount,
    totalTriangles: packed.triangleCount,
    particleSlots: packed.particleSlotCount,
    particlesAlive: stats.particlesAlive,
    rasterTiles: stats.rasterTiles,
    rasterPixelsHit: stats.rasterPixelsHit,
    triangleTests: stats.triangleTests,
    blurPixels: switches.blur ? packed.width * packed.height : 0,
    slices: stats.slices,
    bytes: stats.bytes,
  };
}
