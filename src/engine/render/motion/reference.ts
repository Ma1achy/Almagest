import { succeeded, type Result } from '../../../core/result';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { rec709Luma } from '../../../core/physics/light/srgb.twin';
import { clamp, dcos, dsin, frac, mix, qTurn, smoothStep, vAdd, vCross, vDot, vLen, vSub, vUnit } from '../../../makers/shared/motion/det';
import { particleEvaluate, particleSlotTiming } from '../../simulate/particles/law.twin';
import { packSourceConfigInto, packWindowTimingInto, SOURCE_CFG_FLOATS, SOURCE_HEADER_WORDS, SOURCE_TIMING_WORDS } from '../../simulate/particles/pack';
import { evaluateClothVertex } from '../../simulate/motion/cloth';
import { evaluatePieceAt } from '../../simulate/motion/pieces';
import { sampleWaterPoint } from '../../simulate/motion/water';
import type { Channels } from '../picture/bands';
import { LightScene, type PointGiver, type SurfaceHitGrid } from '../picture/contract';
import { Radiance } from '../picture/target';
import {
  ALL_MOTION_PASSES,
  DEFAULT_BLUR_CONFIG,
  DEFAULT_MOTION_BUDGET,
  type MotionBlurConfig,
  type MotionBudget,
  type MotionCameraFrame,
  type MotionPassSwitches,
  type MotionRenderFault,
  type MotionRenderOutput,
  type MotionScene,
} from './contract';
import {
  DEFORMED_VERTEX_FLOATS,
  makeMotionWorkCounts,
  packMotionScene,
  packRasterTilesFromDeformed,
  planRanges,
  planTileSlices,
  REST_VERTEX_FLOATS,
  SURFACE_HIT_FLOATS,
  u32ToF32,
  type PackedMotionScene,
  type PackedRasterTiles,
} from './pack';

const FAR_HIT_M = 1e38;
const INV_PI = 1 / Math.PI;

export function worldToCameraPoint(frame: MotionCameraFrame, worldM: Vec3): [number, number, number] {
  const dx = worldM[0] - frame.originM[0];
  const dy = worldM[1] - frame.originM[1];
  const dz = worldM[2] - frame.originM[2];
  return [
    dx * frame.right[0] + dy * frame.right[1] + dz * frame.right[2],
    dx * frame.down[0] + dy * frame.down[1] + dz * frame.down[2],
    -(dx * frame.back[0] + dy * frame.back[1] + dz * frame.back[2]),
  ];
}

export function projectCameraPixel(frame: MotionCameraFrame, camM: Vec3): [number, number] {
  const z = Math.max(camM[2], 1e-4);
  const { width, height, focalPx } = frame.projection;
  return [0.5 * width + (focalPx * camM[0]) / z, 0.5 * height + (focalPx * camM[1]) / z];
}

export function exactMotionPx(camera: MotionScene['camera'], worldNowM: Vec3, worldPrevM: Vec3): [number, number] {
  const cNow = worldToCameraPoint(camera.now, worldNowM);
  const cPrev = worldToCameraPoint(camera.prev, worldPrevM);
  const [uNow, vNow] = projectCameraPixel(camera.now, cNow);
  const [uPrev, vPrev] = projectCameraPixel(camera.prev, cPrev);
  return [uNow - uPrev, vNow - vPrev];
}

// source: Möller & Trumbore (1997), fast minimum storage ray-triangle intersection.
function hitsTriBuffer(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  verts: Float32Array,
  v0: number, v1: number, v2: number,
): boolean {
  const ax = verts[v0]!, ay = verts[v0 + 1]!, az = verts[v0 + 2]!;
  const e1x = verts[v1]! - ax, e1y = verts[v1 + 1]! - ay, e1z = verts[v1 + 2]! - az;
  const e2x = verts[v2]! - ax, e2y = verts[v2 + 1]! - ay, e2z = verts[v2 + 2]! - az;
  const px = dy * e2z - dz * e2y;
  const py = dz * e2x - dx * e2z;
  const pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return false;
  const inv = 1 / det;
  const tx = ox - ax, ty = oy - ay, tz = oz - az;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return false;
  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < 0 || u + v > 1) return false;
  return (e2x * qx + e2y * qy + e2z * qz) * inv > 1e-4;
}

function hash2(px: number, py: number): number {
  const qx = frac(px * 0.1031);
  const qy = frac(py * 0.103);
  const d = qx * (qy + 33.33) + qy * (qx + 33.33);
  return frac((qx + d + qy + d) * (qx + d));
}

function noise2(px: number, py: number): number {
  const ix = Math.floor(px), iy = Math.floor(py);
  const fx = px - ix, fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return mix(mix(a, b, ux), mix(c, d, ux), uy);
}

function fbm2(px: number, py: number): number {
  return 0.55 * noise2(px, py)
    + 0.3 * noise2(px * 2.17 + 13.1, py * 2.17 + 7.7)
    + 0.15 * noise2(px * 4.63 + 5.3, py * 4.63 + 19.4);
}

function patternAlbedo(
  baseAlb: Vec3,
  worldHit: Vec3,
  distM: number,
  focalPx: number,
  gridCellM: number,
  patternCode: number,
): Vec3 {
  if (patternCode === 0) return baseAlb;
  if (patternCode === 1) {
    const cell = Math.max(0.1, gridCellM);
    const major = cell * 5;
    const gx = Math.abs(frac(worldHit[0] / cell + 0.5) - 0.5) * cell;
    const gy = Math.abs(frac(worldHit[1] / cell + 0.5) - 0.5) * cell;
    const mx = Math.abs(frac(worldHit[0] / major + 0.5) - 0.5) * major;
    const my = Math.abs(frac(worldHit[1] / major + 0.5) - 0.5) * major;
    const pixW = Math.max(0.004, (distM / Math.max(focalPx, 1)) * 1.45);
    const minorW = Math.max(0.015 * cell, 0.7 * pixW);
    const majorW = Math.max(0.016 * major, 0.9 * pixW);
    const minorRaw = 1 - smoothStep(minorW * 0.4, minorW + pixW, Math.min(gx, gy));
    const majorRaw = 1 - smoothStep(majorW * 0.4, majorW + pixW, Math.min(mx, my));
    const minorFade = clamp(cell / (pixW * 4.5) - 0.4, 0, 1);
    const majorFade = clamp(major / (pixW * 4.5) - 0.4, 0, 1);
    const k = clamp(1 - 0.44 * minorRaw * minorFade - 0.34 * majorRaw * majorFade * (1 - minorRaw * minorFade), 0.25, 1);
    return [0.9 * k, 0.91 * k, 0.92 * k];
  }
  if (patternCode === 2) {
    const [x, y] = worldHit;
    const broad = fbm2(x * 0.16, y * 0.16);
    const mid = fbm2(x * 1.05 + 4.2, y * 1.05 - 3.1);
    const fine = noise2(x * 7.8 + broad * 2, y * 7.8 + mid * 2);
    const fade = 1 / (1 + 0.04 * distM);
    const dry = 0.56 * broad + 0.44 * mid;
    const blade = (fine - 0.5) * 0.09 * fade;
    return [
      clamp(0.18 + 0.14 * dry + blade * 0.7, 0.03, 0.62),
      clamp(0.24 + 0.14 * dry + blade, 0.03, 0.62),
      clamp(0.08 + 0.06 * dry + blade * 0.3, 0.03, 0.62),
    ];
  }
  if (patternCode === 3) {
    const [x, y] = worldHit;
    const wx = noise2(x * 0.55, y * 0.55);
    const wy = noise2(x * 0.55 + 9.2, y * 0.55 + 4.7);
    const ripple = fbm2(x * 0.85 + wx * 1.1, y * 0.85 + wy * 1.1);
    const ridgeA = Math.abs(noise2(x * 1.6 + wx * 1.4, y * 1.6 + wy * 1.4) - 0.5) * 2;
    const ridgeB = Math.abs(noise2(x * 2.4 - wx * 1.2 + 3.7, y * 2.4 - wy * 1.2 + 8.1) - 0.5) * 2;
    const caustic = clamp(1 - Math.min(ridgeA, ridgeB), 0, 1) ** 3.2;
    const fade = 1 / (1 + 0.025 * distM);
    return [
      clamp(0.38 + 0.14 * ripple + 0.22 * caustic * fade, 0.08, 0.84),
      clamp(0.42 + 0.13 * ripple + 0.22 * caustic * fade, 0.08, 0.84),
      clamp(0.34 + 0.11 * ripple + 0.18 * caustic * fade, 0.08, 0.84),
    ];
  }
  const [x, y, z] = worldHit;
  const strata = fbm2(z * 1.45 + 0.22 * x, y * 0.32);
  const crevice = fbm2(x * 0.75 + z * 0.9, y * 0.75 - 4.1);
  const grit = fbm2(x * 3.4 + z * 1.8, y * 3.4 + 2.3);
  const fade = 1 / (1 + 0.02 * distM);
  const tone = 0.09 + 0.14 * strata + 0.08 * crevice + 0.09 * (grit - 0.5) * fade;
  return [clamp(tone * 1.14, 0.04, 0.6), clamp(tone * 0.98, 0.04, 0.6), clamp(tone * 0.82, 0.04, 0.6)];
}

function shadowBvhOccluded(
  orig: Vec3,
  dir: Vec3,
  skipTri: number,
  deformedVerts: Float32Array,
  triangles: Uint32Array,
  bvhNodes: Float32Array,
  bvhWords: Uint32Array,
  bvhIndices: Uint32Array,
  nodeCount: number,
  stack: Uint32Array,
): boolean {
  if (nodeCount <= 0) return false;
  const ox = orig[0], oy = orig[1], oz = orig[2];
  const dx = dir[0], dy = dir[1], dz = dir[2];
  const invX = Math.abs(dx) > 1e-8 ? 1 / dx : 1e12;
  const invY = Math.abs(dy) > 1e-8 ? 1 / dy : 1e12;
  const invZ = Math.abs(dz) > 1e-8 ? 1 / dz : 1e12;
  let sp = 1;
  stack[0] = 0;
  while (sp > 0) {
    const nodeIdx = stack[--sp]!;
    const base = 8 * nodeIdx;
    const tx0 = (bvhNodes[base]! - ox) * invX;
    const tx1 = (bvhNodes[base + 4]! - ox) * invX;
    const ty0 = (bvhNodes[base + 1]! - oy) * invY;
    const ty1 = (bvhNodes[base + 5]! - oy) * invY;
    const tz0 = (bvhNodes[base + 2]! - oz) * invZ;
    const tz1 = (bvhNodes[base + 6]! - oz) * invZ;
    const tEnter = Math.max(Math.min(tx0, tx1), Math.min(ty0, ty1), Math.min(tz0, tz1), 0);
    const tExit = Math.min(Math.max(tx0, tx1), Math.max(ty0, ty1), Math.max(tz0, tz1));
    if (tExit < tEnter) continue;
    const w0 = bvhWords[base + 3]!;
    const w1 = bvhWords[base + 7]!;
    if ((w1 & 0x80000000) !== 0) {
      const count = w1 & 0x7fffffff;
      for (let k = 0; k < count; k++) {
        const s = bvhIndices[w0 + k]!;
        if (s === skipTri) continue;
        const sv0 = DEFORMED_VERTEX_FLOATS * triangles[4 * s]!;
        const sv1 = DEFORMED_VERTEX_FLOATS * triangles[4 * s + 1]!;
        const sv2 = DEFORMED_VERTEX_FLOATS * triangles[4 * s + 2]!;
        if (hitsTriBuffer(ox, oy, oz, dx, dy, dz, deformedVerts, sv0, sv1, sv2)) return true;
      }
    } else if (sp + 2 <= 32) {
      stack[sp++] = w0;
      stack[sp++] = w1;
    }
  }
  return false;
}

export interface MotionReferenceDeformed {
  readonly packed: PackedMotionScene;
  readonly deformedVerts: Float32Array<ArrayBuffer>;
  readonly tiles: PackedRasterTiles;
  readonly points: readonly PointGiver[];
  readonly particlesAlive: number;
}

export function deformMotionReference(
  scene: MotionScene,
  switches: MotionPassSwitches = ALL_MOTION_PASSES,
  budget: MotionBudget = DEFAULT_MOTION_BUDGET,
  limitBytes = 128 << 20,
): Result<MotionReferenceDeformed, MotionRenderFault> {
  const packedRes = packMotionScene(scene, switches, budget, limitBytes);
  if (!packedRes.ok) return packedRes;
  const packed = packedRes.value;
  const deformedVerts = new Float32Array(Math.max(1, packed.totalVertCount) * DEFORMED_VERTEX_FLOATS);
  const restWords = new Uint32Array(packed.restVerts.buffer, packed.restVerts.byteOffset, packed.restVerts.length);

  for (let i = 0; i < packed.skinnedVertCount; i++) {
    const base = REST_VERTEX_FLOATS * i;
    const rx = packed.restVerts[base]!, ry = packed.restVerts[base + 1]!, rz = packed.restVerts[base + 2]!;
    const jointBase = restWords[base + 3]!;
    const nx = packed.restVerts[base + 4]!, ny = packed.restVerts[base + 5]!, nz = packed.restVerts[base + 6]!;
    const rawId = restWords[base + 7]!;
    const emitterId = rawId & 0x00ffffff;
    const vertFlags = (1 | ((rawId >>> 24) << 3)) >>> 0;
    const packedIdx = restWords[base + 8]!;
    const w0 = packed.restVerts[base + 9]!, w1 = packed.restVerts[base + 10]!, w2 = packed.restVerts[base + 11]!;
    const w3 = Math.max(0, 1 - w0 - w1 - w2);
    const weights = [w0, w1, w2, w3] as const;

    let pxN = 0, pyN = 0, pzN = 0, nxN = 0, nyN = 0, nzN = 0;
    let pxP = 0, pyP = 0, pzP = 0;
    for (let k = 0; k < 4; k++) {
      const wt = weights[k]!;
      if (wt <= 0) continue;
      const j = jointBase + ((packedIdx >>> (8 * k)) & 255);
      const jo = 8 * j;
      const qN: readonly [number, number, number, number] = [
        packed.jointsNow[jo]!, packed.jointsNow[jo + 1]!, packed.jointsNow[jo + 2]!, packed.jointsNow[jo + 3]!,
      ];
      const tpN = qTurn([rx, ry, rz], qN);
      const tnN = qTurn([nx, ny, nz], qN);
      const scN = packed.jointsNow[jo + 7]!;
      pxN += wt * (packed.jointsNow[jo + 4]! + scN * tpN[0]);
      pyN += wt * (packed.jointsNow[jo + 5]! + scN * tpN[1]);
      pzN += wt * (packed.jointsNow[jo + 6]! + scN * tpN[2]);
      nxN += wt * tnN[0];
      nyN += wt * tnN[1];
      nzN += wt * tnN[2];

      const qP: readonly [number, number, number, number] = [
        packed.jointsPrev[jo]!, packed.jointsPrev[jo + 1]!, packed.jointsPrev[jo + 2]!, packed.jointsPrev[jo + 3]!,
      ];
      const tpP = qTurn([rx, ry, rz], qP);
      const scP = packed.jointsPrev[jo + 7]!;
      pxP += wt * (packed.jointsPrev[jo + 4]! + scP * tpP[0]);
      pyP += wt * (packed.jointsPrev[jo + 5]! + scP * tpP[1]);
      pzP += wt * (packed.jointsPrev[jo + 6]! + scP * tpP[2]);
    }
    const nUnit = vUnit([nxN, nyN, nzN], [nx, ny, nz]);
    const camNow = worldToCameraPoint(scene.camera.now, [pxN, pyN, pzN]);
    const camPrev = worldToCameraPoint(scene.camera.prev, [pxP, pyP, pzP]);
    deformedVerts.set([
      camNow[0], camNow[1], camNow[2], u32ToF32(emitterId),
      camPrev[0], camPrev[1], camPrev[2], packed.restVerts[base + 15]!,
      nUnit[0], nUnit[1], nUnit[2], u32ToF32(vertFlags),
      packed.restVerts[base + 12]!, packed.restVerts[base + 13]!, packed.restVerts[base + 14]!, 0,
    ], base);
  }

  if (switches.cloth) {
    for (let ci = 0; ci < scene.cloths.length; ci++) {
      const item = scene.cloths[ci]!;
      const meta = packed.clothMeta[ci]!;
      const { cols, rows } = meta.choice;
      const g = Math.max(0.05, item.env.gravityMps2);
      const rho = Math.max(0, item.env.airDensityKgM3 ?? 1.225);
      const du = 1 / Math.max(1, cols - 1);
      const dv = 1 / Math.max(1, rows - 1);
      const eId = item.emitterId ?? 0;

      for (let r = 0; r < rows; r++) {
        const v = r * dv;
        for (let c = 0; c < cols; c++) {
          const u = c * du;
          const pNow = evaluateClothVertex(item.spec, item.wind, g, rho, scene.moment, u, v, meta.waveCount);
          const pPrev = evaluateClothVertex(item.spec, item.wind, g, rho, scene.prevMoment, u, v, meta.waveCount);
          const pu = vSub(
            evaluateClothVertex(item.spec, item.wind, g, rho, scene.moment, Math.min(1, u + du), v, meta.waveCount),
            evaluateClothVertex(item.spec, item.wind, g, rho, scene.moment, Math.max(0, u - du), v, meta.waveCount),
          );
          const pv = vSub(
            evaluateClothVertex(item.spec, item.wind, g, rho, scene.moment, u, Math.min(1, v + dv), meta.waveCount),
            evaluateClothVertex(item.spec, item.wind, g, rho, scene.moment, u, Math.max(0, v - dv), meta.waveCount),
          );
          const nUnit = vUnit(vCross(pv, pu), [0, 1, 0]);
          const camNow = worldToCameraPoint(scene.camera.now, pNow);
          const camPrev = worldToCameraPoint(scene.camera.prev, pPrev);
          const dst = DEFORMED_VERTEX_FLOATS * (meta.vertexOffset + r * cols + c);
          deformedVerts.set([
            camNow[0], camNow[1], camNow[2], u32ToF32(eId),
            camPrev[0], camPrev[1], camPrev[2], 0,
            nUnit[0], nUnit[1], nUnit[2], u32ToF32(3),
            item.albedo[0], item.albedo[1], item.albedo[2], 0,
          ], dst);
        }
      }
    }
  }

  if (switches.water) {
    for (let wi = 0; wi < scene.waters.length; wi++) {
      const item = scene.waters[wi]!;
      const meta = packed.waterMeta[wi]!;
      const { cols, rows, activeWaves } = meta.choice;
      const eId = item.emitterId ?? 0;
      const foam = item.foamAlbedo ?? [0.92, 0.96, 0.99];
      const transScalar = item.transmission ? (item.transmission[0] + item.transmission[1] + item.transmission[2]) / 3 : 0;

      for (let r = 0; r < rows; r++) {
        const v = r / Math.max(1, rows - 1);
        const yM = item.spec.originM[1] + (v - 0.5) * item.spec.lengthM;
        for (let c = 0; c < cols; c++) {
          const u = c / Math.max(1, cols - 1);
          const xM = item.spec.originM[0] + (u - 0.5) * item.spec.widthM;
          const now = sampleWaterPoint(meta.waves, xM, yM, item.spec.originM[2], scene.moment, activeWaves);
          const prev = sampleWaterPoint(meta.waves, xM, yM, item.spec.originM[2], scene.prevMoment, activeWaves);
          const col: Vec3 = [
            mix(item.albedo[0], foam[0], now.breakingShare),
            mix(item.albedo[1], foam[1], now.breakingShare),
            mix(item.albedo[2], foam[2], now.breakingShare),
          ];
          const camNow = worldToCameraPoint(scene.camera.now, now.posM);
          const camPrev = worldToCameraPoint(scene.camera.prev, prev.posM);
          const dst = DEFORMED_VERTEX_FLOATS * (meta.vertexOffset + r * cols + c);
          deformedVerts.set([
            camNow[0], camNow[1], camNow[2], u32ToF32(eId),
            camPrev[0], camPrev[1], camPrev[2], 0,
            now.normal[0], now.normal[1], now.normal[2], u32ToF32(5),
            col[0], col[1], col[2], transScalar,
          ], dst);
        }
      }
    }
  }

  if (switches.pieces) {
    let cursor = packed.skinnedVertCount + packed.clothVertCount + packed.waterVertCount;
    for (const rec of scene.pieces) {
      if (rec.spec.kind === 'leaf') continue;
      const nowRes = evaluatePieceAt(rec.spec, rec.env, rec.wind, scene.moment);
      const prevRes = evaluatePieceAt(rec.spec, rec.env, rec.wind, scene.prevMoment);
      if (!nowRes.ok || !prevRes.ok) continue;
      const sNow = nowRes.value, sPrev = prevRes.value;
      const count = rec.template?.positionsM.length ?? 6;
      const eId = rec.emitterId ?? 0;
      for (let i = 0; i < count; i++) {
        const base = REST_VERTEX_FLOATS * cursor;
        const rx = packed.restVerts[base]!, ry = packed.restVerts[base + 1]!, rz = packed.restVerts[base + 2]!;
        const nx = packed.restVerts[base + 4]!, ny = packed.restVerts[base + 5]!, nz = packed.restVerts[base + 6]!;
        const pNow = vAdd(sNow.positionM, qTurn([rx * sNow.radiusM, ry * sNow.radiusM, rz * sNow.radiusM], sNow.rotation));
        const nNow = vUnit(qTurn([nx, ny, nz], sNow.rotation), [nx, ny, nz]);
        const pPrev = vAdd(sPrev.positionM, qTurn([rx * sPrev.radiusM, ry * sPrev.radiusM, rz * sPrev.radiusM], sPrev.rotation));
        const camNow = worldToCameraPoint(scene.camera.now, pNow);
        const camPrev = worldToCameraPoint(scene.camera.prev, pPrev);
        deformedVerts.set([
          camNow[0], camNow[1], camNow[2], u32ToF32(eId),
          camPrev[0], camPrev[1], camPrev[2], 0,
          nNow[0], nNow[1], nNow[2], u32ToF32(1),
          rec.albedo[0], rec.albedo[1], rec.albedo[2], 0,
        ], base);
        cursor++;
      }
    }
  }

  const points: PointGiver[] = [];
  let particlesAlive = 0;
  if (switches.particles && packed.particleWork) {
    const cfg = new Array<number>(SOURCE_CFG_FLOATS).fill(0);
    const words = new Array<number>(SOURCE_HEADER_WORDS).fill(0);
    const timing = new Array<number>(SOURCE_TIMING_WORDS).fill(0);
    const skyLuma = rec709Luma(scene.lighting.skyRadianceWm2Sr);

    for (const plan of packed.particleWork.plans) {
      if (plan.evaluatedSlots <= 0) continue;
      packSourceConfigInto(plan.source, cfg, 0, words, 0, plan.group, plan.pxPerM);
      packWindowTimingInto(plan.window, timing, 0);
      const seed = words[0]!;
      const [firstLo, firstHi] = plan.window.firstNumberWords;
      const rgba = words[4]!;
      const albR = (rgba & 255) / 255, albG = ((rgba >>> 8) & 255) / 255, albB = ((rgba >>> 16) & 255) / 255;
      const alpha = ((rgba >>> 24) & 255) / 255;

      for (let slot = 0; slot < plan.evaluatedSlots; slot++) {
        const idx = slot * plan.group.stride;
        const info = particleSlotTiming(seed, firstLo, firstHi, idx, timing, plan.window.gridStepS);
        const numLo = (firstLo + idx) >>> 0;
        const numHi = (firstHi + (numLo < firstLo ? 1 : 0)) >>> 0;
        const st = particleEvaluate(cfg, words, numLo, numHi, info[0]!, info[1]!, plan.window.gridStepS, info[2]!, info[3]!);
        if (st[0]! < 0.5) continue;
        particlesAlive++;
        const posNow: Vec3 = [st[3]!, st[4]!, st[5]!];
        const posPrev: Vec3 = [st[3]! - st[6]! * packed.dtS, st[4]! - st[7]! * packed.dtS, st[5]! - st[8]! * packed.dtS];
        const camNow = worldToCameraPoint(scene.camera.now, posNow);
        if (camNow[2] <= 1e-4) continue;
        const camPrev = worldToCameraPoint(scene.camera.prev, posPrev);
        const distM = vLen(camNow);
        const radM = Math.max(1e-4, 0.5 * st[9]!);
        let motionX: number;
        let motionY: number;
        if (camPrev[2] > 0.05) {
          const [uNow, vNow] = projectCameraPixel(scene.camera.now, camNow);
          const [uPrev, vPrev] = projectCameraPixel(scene.camera.prev, camPrev);
          motionX = uNow - uPrev;
          motionY = vNow - vPrev;
        } else {
          const z = Math.max(camNow[2], 0.05);
          const dx = camNow[0] - camPrev[0], dy = camNow[1] - camPrev[1], dz = camNow[2] - camPrev[2];
          const s = scene.camera.now.projection.focalPx / (z * z);
          motionX = s * (dx * z - camNow[0] * dz);
          motionY = s * (dy * z - camNow[1] * dz);
        }
        const areaM2 = Math.PI * radM * radM;
        const invDist2 = 1 / Math.max(4 * Math.PI * distM * distM, 1e-4);
        const emitW = st[11]!;
        const irrad: Vec3 = [
          albR * (alpha * (scene.lighting.sunIrradianceWm2[0] + skyLuma) * areaM2 + emitW) * invDist2,
          albG * (alpha * (scene.lighting.sunIrradianceWm2[1] + skyLuma) * areaM2 + emitW) * invDist2,
          albB * (alpha * (scene.lighting.sunIrradianceWm2[2] + skyLuma) * areaM2 + emitW) * invDist2,
        ];
        points.push({
          kind: 'point',
          address: `${plan.source.address}#${slot}`,
          emitterId: words[6]! || undefined,
          centreM: camNow,
          radiusM: radM,
          irradianceWm2: irrad,
          transparent: alpha < 0.99,
          motionPx: [motionX, motionY],
        });
      }
    }
  }

  const tiles = packRasterTilesFromDeformed(
    deformedVerts,
    packed.triangles,
    packed.triangleCount,
    packed.width,
    packed.height,
    scene.camera.now.projection.focalPx,
    packed.tilePx,
  );
  return succeeded({ packed, deformedVerts, tiles, points, particlesAlive });
}

export function rasterMotionReference(
  scene: MotionScene,
  deformed: MotionReferenceDeformed,
): { readonly surfaceHits: SurfaceHitGrid; readonly pixelsHit: number; readonly triangleTests: number } {
  const { packed, deformedVerts, tiles } = deformed;
  const { width, height, switches } = packed;
  const data = new Float32Array(width * height * SURFACE_HIT_FLOATS);
  if (!switches.raster) {
    return { surfaceHits: { width, height, data }, pixelsHit: 0, triangleTests: 0 };
  }

  const deformedWords = new Uint32Array(deformedVerts.buffer, deformedVerts.byteOffset, deformedVerts.length);
  const bvhWords = new Uint32Array(tiles.shadowBvhNodes.buffer, tiles.shadowBvhNodes.byteOffset, tiles.shadowBvhNodes.length);
  const focalPx = scene.camera.now.projection.focalPx;
  const prevFocalPx = scene.camera.prev.projection.focalPx;
  const sunDirW = vUnit(scene.lighting.sunDir, [0.4, 0.3, 0.85]);
  const sunCam = vUnit([
    vDot(sunDirW, scene.camera.now.right),
    vDot(sunDirW, scene.camera.now.down),
    -vDot(sunDirW, scene.camera.now.back),
  ], [0, 0, 1]);
  const sunFlux = scene.lighting.sunIrradianceWm2;
  const skyRad = scene.lighting.skyRadianceWm2Sr;
  const gndBounce = scene.lighting.groundBounceWm2Sr;
  const waterAbsorb = scene.lighting.underwaterAbsorptionPerM;
  const waterScatter = scene.lighting.underwaterScatterWm2Sr ?? [0, 0, 0];

  const shadowStack = new Uint32Array(32);
  let pixelsHit = 0;
  let triangleTests = 0;

  for (let t = 0; t < tiles.tileCount; t++) {
    const hdr = 4 * t;
    const origin = tiles.tileData[hdr]!;
    const ox = origin & 0xffff;
    const oy = origin >>> 16;
    const start = tiles.tileData[hdr + 1]!;
    const count = tiles.tileData[hdr + 2]!;
    if (count === 0) continue;

    for (let dy = 0; dy < tiles.tilePx; dy++) {
      const py = oy + dy;
      if (py >= height) break;
      for (let dx = 0; dx < tiles.tilePx; dx++) {
        const px = ox + dx;
        if (px >= width) break;
        const sx = px + 0.5 - 0.5 * width;
        const sy = py + 0.5 - 0.5 * height;
        const invR = 1 / Math.hypot(sx, sy, focalPx);
        const rx = sx * invR, ry = sy * invR, rz = focalPx * invR;
        const camRay: Vec3 = [rx, ry, rz];

        let bestDist = FAR_HIT_M;
        let bestTri = -1;
        let b0 = 0, b1 = 0, b2 = 0;
        for (let k = 0; k < count; k++) {
          const triIdx = tiles.tileData[start + k]!;
          const tb = 4 * triIdx;
          const v0 = DEFORMED_VERTEX_FLOATS * packed.triangles[tb]!;
          const v1 = DEFORMED_VERTEX_FLOATS * packed.triangles[tb + 1]!;
          const v2 = DEFORMED_VERTEX_FLOATS * packed.triangles[tb + 2]!;
          triangleTests++;
          const ax = deformedVerts[v0]!, ay = deformedVerts[v0 + 1]!, az = deformedVerts[v0 + 2]!;
          const e1x = deformedVerts[v1]! - ax, e1y = deformedVerts[v1 + 1]! - ay, e1z = deformedVerts[v1 + 2]! - az;
          const e2x = deformedVerts[v2]! - ax, e2y = deformedVerts[v2 + 1]! - ay, e2z = deformedVerts[v2 + 2]! - az;
          const pxv = ry * e2z - rz * e2y;
          const pyv = rz * e2x - rx * e2z;
          const pzv = rx * e2y - ry * e2x;
          const det = e1x * pxv + e1y * pyv + e1z * pzv;
          if (Math.abs(det) < 1e-12) continue;
          const inv = 1 / det;
          const u = (-ax * pxv - ay * pyv - az * pzv) * inv;
          if (u < 0 || u > 1) continue;
          const qx = -ay * e1z + az * e1y;
          const qy = -az * e1x + ax * e1z;
          const qz = -ax * e1y + ay * e1x;
          const v = (rx * qx + ry * qy + rz * qz) * inv;
          if (v < 0 || u + v > 1) continue;
          const distM = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (distM > 1e-4 && distM < bestDist) {
            bestDist = distM;
            bestTri = triIdx;
            b0 = 1 - u - v; b1 = u; b2 = v;
          }
        }
        if (bestTri < 0) continue;

        pixelsHit++;
        const tb = 4 * bestTri;
        const v0 = DEFORMED_VERTEX_FLOATS * packed.triangles[tb]!;
        const v1 = DEFORMED_VERTEX_FLOATS * packed.triangles[tb + 1]!;
        const v2 = DEFORMED_VERTEX_FLOATS * packed.triangles[tb + 2]!;
        const pNow: Vec3 = [
          b0 * deformedVerts[v0]! + b1 * deformedVerts[v1]! + b2 * deformedVerts[v2]!,
          b0 * deformedVerts[v0 + 1]! + b1 * deformedVerts[v1 + 1]! + b2 * deformedVerts[v2 + 1]!,
          b0 * deformedVerts[v0 + 2]! + b1 * deformedVerts[v1 + 2]! + b2 * deformedVerts[v2 + 2]!,
        ];
        const pPrev: Vec3 = [
          b0 * deformedVerts[v0 + 4]! + b1 * deformedVerts[v1 + 4]! + b2 * deformedVerts[v2 + 4]!,
          b0 * deformedVerts[v0 + 5]! + b1 * deformedVerts[v1 + 5]! + b2 * deformedVerts[v2 + 5]!,
          b0 * deformedVerts[v0 + 6]! + b1 * deformedVerts[v1 + 6]! + b2 * deformedVerts[v2 + 6]!,
        ];
        const nWorld = vUnit([
          b0 * deformedVerts[v0 + 8]! + b1 * deformedVerts[v1 + 8]! + b2 * deformedVerts[v2 + 8]!,
          b0 * deformedVerts[v0 + 9]! + b1 * deformedVerts[v1 + 9]! + b2 * deformedVerts[v2 + 9]!,
          b0 * deformedVerts[v0 + 10]! + b1 * deformedVerts[v1 + 10]! + b2 * deformedVerts[v2 + 10]!,
        ], [0, 0, 1]);
        const albBase: Vec3 = [
          b0 * deformedVerts[v0 + 12]! + b1 * deformedVerts[v1 + 12]! + b2 * deformedVerts[v2 + 12]!,
          b0 * deformedVerts[v0 + 13]! + b1 * deformedVerts[v1 + 13]! + b2 * deformedVerts[v2 + 13]!,
          b0 * deformedVerts[v0 + 14]! + b1 * deformedVerts[v1 + 14]! + b2 * deformedVerts[v2 + 14]!,
        ];
        const emitScale = b0 * deformedVerts[v0 + 7]! + b1 * deformedVerts[v1 + 7]! + b2 * deformedVerts[v2 + 7]!;
        const transScalar = b0 * deformedVerts[v0 + 15]! + b1 * deformedVerts[v1 + 15]! + b2 * deformedVerts[v2 + 15]!;
        const emitterId = deformedWords[v0 + 3]!;
        const vertFlags = deformedWords[v0 + 11]!;
        const patternCode = (vertFlags >>> 3) & 7;
        const camO = scene.camera.now.originM;
        const worldHit: Vec3 = [
          camO[0] + pNow[0] * scene.camera.now.right[0] + pNow[1] * scene.camera.now.down[0] - pNow[2] * scene.camera.now.back[0],
          camO[1] + pNow[0] * scene.camera.now.right[1] + pNow[1] * scene.camera.now.down[1] - pNow[2] * scene.camera.now.back[1],
          camO[2] + pNow[0] * scene.camera.now.right[2] + pNow[1] * scene.camera.now.down[2] - pNow[2] * scene.camera.now.back[2],
        ];
        const alb = patternAlbedo(albBase, worldHit, bestDist, focalPx, scene.lighting.gridCellM ?? 1, patternCode);

        const uNow = 0.5 * width + (focalPx * pNow[0]) / Math.max(pNow[2], 1e-4);
        const vNow = 0.5 * height + (focalPx * pNow[1]) / Math.max(pNow[2], 1e-4);
        const uPrev = 0.5 * width + (prevFocalPx * pPrev[0]) / Math.max(pPrev[2], 1e-4);
        const vPrev = 0.5 * height + (prevFocalPx * pPrev[1]) / Math.max(pPrev[2], 1e-4);

        const viewWorld = vUnit([
          -(camRay[0] * scene.camera.now.right[0] + camRay[1] * scene.camera.now.down[0] - camRay[2] * scene.camera.now.back[0]),
          -(camRay[0] * scene.camera.now.right[1] + camRay[1] * scene.camera.now.down[1] - camRay[2] * scene.camera.now.back[1]),
          -(camRay[0] * scene.camera.now.right[2] + camRay[1] * scene.camera.now.down[2] - camRay[2] * scene.camera.now.back[2]),
        ], [0, 0, 1]);
        const isTranslucent = (vertFlags & 64) !== 0;
        const nUse: Vec3 = ((vertFlags & 2) || isTranslucent) && vDot(nWorld, viewWorld) < 0 ? [-nWorld[0], -nWorld[1], -nWorld[2]] : nWorld;

        let sunVis = 1;
        if (switches.shadows && tiles.shadowBvhNodeCount > 0 && vDot(nUse, sunDirW) > 0) {
          const shadowOrig = vAdd(pNow, sunCam, 0.015);
          if (shadowBvhOccluded(
            shadowOrig,
            sunCam,
            bestTri,
            deformedVerts,
            packed.triangles,
            tiles.shadowBvhNodes,
            bvhWords,
            tiles.shadowBvhIndices,
            tiles.shadowBvhNodeCount,
            shadowStack,
          )) {
            sunVis = isTranslucent ? 0.68 : 0;
          }
        }

        const nDotL = isTranslucent ? 0.55 + 0.45 * Math.abs(vDot(nUse, sunDirW)) : Math.max(0, vDot(nUse, sunDirW));
        const halfV = vUnit(vAdd(sunDirW, viewWorld), nUse);
        const isWater = (vertFlags & 4) !== 0;
        const glossCode = (vertFlags >>> 7) & 15;
        let shininess = isWater ? 128 : 28;
        let f0 = isWater ? 0.02 : 0.04;
        let specScale = isWater ? 1.4 : 0.35;
        if (!isWater && glossCode > 0) {
          const gloss = (glossCode - 1) / 14;
          const g2 = gloss * gloss;
          shininess = mix(8, 140, g2);
          f0 = mix(0.02, 0.24, g2);
          specScale = mix(0.06, 1.35, gloss);
        }
        const cosV = Math.max(0, vDot(nUse, viewWorld));
        const fresnel = f0 + (1 - f0) * (1 - cosV) ** 5;
        const spec = Math.max(0, vDot(nUse, halfV)) ** shininess * fresnel * specScale;
        const skyShare = 0.5 + 0.5 * nUse[2];
        let rR = alb[0] * (sunFlux[0] * nDotL * sunVis * INV_PI + mix(gndBounce[0], skyRad[0], skyShare)) + sunFlux[0] * spec * sunVis * INV_PI;
        let rG = alb[1] * (sunFlux[1] * nDotL * sunVis * INV_PI + mix(gndBounce[1], skyRad[1], skyShare)) + sunFlux[1] * spec * sunVis * INV_PI;
        let rB = alb[2] * (sunFlux[2] * nDotL * sunVis * INV_PI + mix(gndBounce[2], skyRad[2], skyShare)) + sunFlux[2] * spec * sunVis * INV_PI;
        if (isTranslucent) {
          const rim = (1 - cosV) ** 2.2;
          const backLit = Math.max(0, vDot([-nUse[0], -nUse[1], -nUse[2]], sunDirW)) * 0.25;
          const glow = 0.22 + 0.42 * rim + backLit;
          rR += alb[0] * glow * (skyRad[0] + 0.35);
          rG += alb[1] * glow * (skyRad[1] + 0.3);
          rB += alb[2] * glow * (skyRad[2] + 0.32);
        }
        if (isWater) {
          const reflShare = clamp(fresnel * 0.88, 0, 0.92);
          rR = mix(rR, skyRad[0] * 1.45, reflShare);
          rG = mix(rG, skyRad[1] * 1.45, reflShare);
          rB = mix(rB, skyRad[2] * 1.45, reflShare);
        }
        const horizonHazePerM = scene.lighting.atmosphere?.horizonHazePerM ?? 0;
        if (waterAbsorb) {
          const aR = Math.exp(-waterAbsorb[0] * bestDist);
          const aG = Math.exp(-waterAbsorb[1] * bestDist);
          const aB = Math.exp(-waterAbsorb[2] * bestDist);
          rR = rR * aR + waterScatter[0] * (1 - aR);
          rG = rG * aG + waterScatter[1] * (1 - aG);
          rB = rB * aB + waterScatter[2] * (1 - aB);
        } else if (horizonHazePerM > 0) {
          const haze = clamp((1 - Math.exp(-horizonHazePerM * bestDist)) * 0.88, 0, 0.92);
          rR = mix(rR, skyRad[0] * 1.12 + 0.28, haze);
          rG = mix(rG, skyRad[1] * 1.12 + 0.29, haze);
          rB = mix(rB, skyRad[2] * 1.12 + 0.3, haze);
        }

        const outBase = SURFACE_HIT_FLOATS * (py * width + px);
        data[outBase] = bestDist;
        data[outBase + 1] = uNow - uPrev;
        data[outBase + 2] = vNow - vPrev;
        data[outBase + 3] = u32ToF32(emitterId);
        data[outBase + 4] = alb[0] * emitScale;
        data[outBase + 5] = alb[1] * emitScale;
        data[outBase + 6] = alb[2] * emitScale;
        data[outBase + 7] = u32ToF32(1);
        data[outBase + 8] = rR;
        data[outBase + 9] = rG;
        data[outBase + 10] = rB;
        data[outBase + 11] = 0;
        data[outBase + 12] = transScalar;
        data[outBase + 13] = transScalar;
        data[outBase + 14] = transScalar;
        data[outBase + 15] = 0;
      }
    }
  }

  return { surfaceHits: { width, height, data }, pixelsHit, triangleTests };
}

export function blurRadianceReference(
  input: Radiance,
  enabled: boolean,
  config: MotionBlurConfig = DEFAULT_BLUR_CONFIG,
): Radiance {
  const { width, height } = input.view;
  const out = new Radiance(input.view, input.bands);
  out.depthM.set(input.depthM);
  out.motionPx.set(input.motionPx);
  out.transmission.set(input.transmission);
  out.samples.set(input.samples);
  if (!enabled || config.taps <= 1 || config.shutterScale <= 0) {
    out.radianceWm2Sr.set(input.radianceWm2Sr);
    return out;
  }

  const taps = Math.min(31, Math.max(1, Math.round(config.taps)));
  const softM = Math.max(1e-3, config.depthSoftM);
  const clampVel = (vx: number, vy: number): [number, number] => {
    if (!Number.isFinite(vx) || !Number.isFinite(vy)) return [0, 0];
    const sx = vx * config.shutterScale, sy = vy * config.shutterScale;
    const len = Math.hypot(sx, sy);
    if (len <= config.maxBlurPx || len < 1e-6) return [sx, sy];
    return [(sx * config.maxBlurPx) / len, (sy * config.maxBlurPx) / len];
  };

  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const idx = py * width + px;
      const [cvx, cvy] = clampVel(input.motionPx[2 * idx]!, input.motionPx[2 * idx + 1]!);
      const speedPx = Math.hypot(cvx, cvy);
      const r0 = input.radianceWm2Sr[3 * idx]!, g0 = input.radianceWm2Sr[3 * idx + 1]!, b0 = input.radianceWm2Sr[3 * idx + 2]!;
      if (speedPx < 0.05) {
        out.radianceWm2Sr[3 * idx] = r0;
        out.radianceWm2Sr[3 * idx + 1] = g0;
        out.radianceWm2Sr[3 * idx + 2] = b0;
        continue;
      }
      const centerDepth = input.depthM[idx]!;
      let sumR = r0, sumG = g0, sumB = b0, sumW = 1;
      for (let t = 0; t < taps; t++) {
        const frac = (t + 0.5) / taps - 0.5;
        const ox = cvx * frac, oy = cvy * frac;
        const sx = clamp(Math.round(px + ox), 0, width - 1);
        const sy = clamp(Math.round(py + oy), 0, height - 1);
        const sIdx = sy * width + sx;
        if (sIdx === idx) continue;
        const [svx, svy] = clampVel(input.motionPx[2 * sIdx]!, input.motionPx[2 * sIdx + 1]!);
        const distPx = Math.hypot(ox, oy);
        const sampleSpeed = Math.hypot(svx, svy);
        const sDepth = input.depthM[sIdx]!;
        const fore = clamp(1 - (sDepth - centerDepth) / softM, 0, 1);
        const back = clamp(1 - (centerDepth - sDepth) / softM, 0, 1);
        const velCover = clamp(1 - distPx / Math.max(sampleSpeed * 0.5 + 0.5, 0.5), 0, 1);
        const wt = Math.max(0, fore * velCover + back * 0.85);
        sumR += input.radianceWm2Sr[3 * sIdx]! * wt;
        sumG += input.radianceWm2Sr[3 * sIdx + 1]! * wt;
        sumB += input.radianceWm2Sr[3 * sIdx + 2]! * wt;
        sumW += wt;
      }
      out.radianceWm2Sr[3 * idx] = sumR / sumW;
      out.radianceWm2Sr[3 * idx + 1] = sumG / sumW;
      out.radianceWm2Sr[3 * idx + 2] = sumB / sumW;
    }
  }
  return out;
}

export function renderMotionReference(
  scene: MotionScene,
  switches: MotionPassSwitches = ALL_MOTION_PASSES,
  budget: MotionBudget = DEFAULT_MOTION_BUDGET,
  limitBytes = 128 << 20,
): Result<{ readonly output: MotionRenderOutput; readonly deformed: MotionReferenceDeformed }, MotionRenderFault> {
  const deformedRes = deformMotionReference(scene, switches, budget, limitBytes);
  if (!deformedRes.ok) return deformedRes;
  const deformed = deformedRes.value;
  const { packed, tiles, points, particlesAlive } = deformed;
  const { surfaceHits, pixelsHit, triangleTests } = rasterMotionReference(scene, deformed);
  const deformSlices = planRanges(packed.skinnedVertCount, budget.maxVerticesPerSlice).length
    + planRanges(packed.clothVertCount, budget.maxVerticesPerSlice).length
    + planRanges(packed.waterVertCount, budget.maxVerticesPerSlice).length
    + planRanges(packed.pieceVertCount, budget.maxVerticesPerSlice).length
    + planRanges(packed.particleSlotCount, budget.maxParticlesPerSlice).length;
  const rasterSlices = switches.raster ? planTileSlices(tiles.tileWork, budget).length : 0;

  return succeeded({
    deformed,
    output: {
      surfaceHits,
      points,
      switches,
      counts: makeMotionWorkCounts(packed, switches, {
        particlesAlive,
        rasterTiles: tiles.tileCount,
        rasterPixelsHit: pixelsHit,
        triangleTests,
        slices: Math.max(1, deformSlices + rasterSlices),
        bytes: packed.bytes,
      }),
    },
  });
}

export function buildMotionLightScene(
  scene: MotionScene,
  output: MotionRenderOutput,
  bands: Bands,
  channels: Channels,
  farRadianceWm2Sr?: Vec3,
): LightScene {
  const lightScene = new LightScene(scene.camera.now.projection, bands, channels);
  lightScene.surfaceHits = output.surfaceHits;
  for (const pt of output.points) lightScene.add(pt);
  for (const lamp of scene.lighting.lamps ?? []) lightScene.addLamp(lamp);
  if (scene.lighting.atmosphere) {
    const air = scene.lighting.atmosphere;
    const cam = scene.camera.now;
    const planetCentreCam = worldToCameraPoint(cam, [0, 0, -air.planetRadiusM]);
    const sunW = vUnit(scene.lighting.sunDir, [0.4, -0.3, 0.85]);
    const sunCam = vUnit([
      vDot(sunW, cam.right),
      vDot(sunW, cam.down),
      -vDot(sunW, cam.back),
    ], [0, -0.8, 0.6]);
    const airFluxScale = 4 * Math.PI * 0.45;
    lightScene.add({
      kind: 'atmosphere',
      address: 'motion-atmosphere',
      centreM: planetCentreCam,
      radiusM: air.planetRadiusM,
      scaleM: air.scaleHeightM,
      topM: air.planetRadiusM + 10 * air.scaleHeightM,
      sunDir: sunCam,
      sunFluxWm2: [
        scene.lighting.sunIrradianceWm2[0] * airFluxScale,
        scene.lighting.sunIrradianceWm2[1] * airFluxScale,
        scene.lighting.sunIrradianceWm2[2] * airFluxScale,
      ],
      verticalTransmission: air.verticalTransmission,
      verticalScatter: air.verticalScatter,
      asymmetryG: air.asymmetryG,
    });
  }
  const farSky = farRadianceWm2Sr ?? (
    scene.lighting.underwaterScatterWm2Sr
      ? scene.lighting.underwaterScatterWm2Sr
      : [
          scene.lighting.skyRadianceWm2Sr[0] * 1.12 + 0.28,
          scene.lighting.skyRadianceWm2Sr[1] * 1.12 + 0.29,
          scene.lighting.skyRadianceWm2Sr[2] * 1.12 + 0.3,
        ]
  );
  lightScene.add({ kind: 'far', address: 'motion-sky', radianceWm2Sr: farSky });
  return lightScene;
}

export function makeLookCamera(
  originM: Vec3,
  targetM: Vec3,
  width: number,
  height: number,
  fovYDeg: number,
  worldUp: Vec3 = [0, 0, 1],
): MotionCameraFrame {
  const forward = vUnit(vSub(targetM, originM), [1, 0, 0]);
  const right = vUnit(vCross(forward, worldUp), [0, 1, 0]);
  const up = vUnit(vCross(right, forward), [0, 0, 1]);
  const down: Vec3 = [-up[0], -up[1], -up[2]];
  const back: Vec3 = [-forward[0], -forward[1], -forward[2]];
  const halfRad = (0.5 * fovYDeg * Math.PI) / 180;
  const focalPx = (0.5 * height) / Math.max(1e-4, dsin(halfRad) / dcos(halfRad));
  return { originM, right, down, back, projection: { width, height, focalPx } };
}
