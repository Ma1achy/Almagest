import { describe, expect, it } from 'vitest';
import { QUADRUPED_BASE } from '../../../../../src/makers/shared/motion/bases';
import { compileBody, type EnvironmentSpec } from '../../../../../src/makers/shared/motion/record';
import { makeWindField } from '../../../../../src/makers/shared/motion/wind';
import { PARTICLE_DESIGNS } from '../../../../../src/makers/shared/particles/designs';
import type { ParticleSourceRecord } from '../../../../../src/makers/shared/particles/types';
import { steps } from '../../../../../src/universe/time/clock';
import { poseBodyAt } from '../../../../../src/engine/simulate/motion/pose';
import type { ClothSpec } from '../../../../../src/engine/simulate/motion/cloth';
import type { FallingPieceSpec } from '../../../../../src/engine/simulate/motion/pieces';
import type { WaterSurfaceSpec } from '../../../../../src/engine/simulate/motion/water';
import { ALL_MOTION_PASSES, type MotionLighting, type MotionScene } from '../../../../../src/engine/render/motion/contract';
import { buildBodyMesh, buildFacetedPieceTemplate } from '../../../../../src/engine/render/motion/mesh/builder';
import { SURFACE_HIT_FLOATS } from '../../../../../src/engine/render/motion/pack';
import {
  blurRadianceReference,
  buildMotionLightScene,
  makeLookCamera,
  renderMotionReference,
} from '../../../../../src/engine/render/motion/reference';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { Radiance } from '../../../../../src/engine/render/picture/target';
import { runGpuPicture } from '../picture/wgsl-run';
import { valueOf } from '../../../names/value';
import { runGpuMotion, runGpuMotionBlur } from './wgsl-run';

const channels = valueOf(channelsOf(visibleBands));

const LIGHTING: MotionLighting = {
  sunDir: [0.4, -0.35, 0.85],
  sunIrradianceWm2: [3.0, 2.9, 2.7],
  skyRadianceWm2Sr: [0.5, 0.7, 0.95],
  groundBounceWm2Sr: [0.25, 0.3, 0.2],
};

function makeUnifiedTestScene(): MotionScene {
  const moment = steps(4.2);
  const shutterS = 1 / 15;
  const prevMoment = moment - steps(shutterS);
  const width = 48;
  const height = 32;
  const wind = makeWindField({ speedMps: 9.5, yawRad: 0.2, roughness: 0.18, seed: 11 });
  const env: EnvironmentSpec = { gravityMps2: 9.81, airDensityKgM3: 1.225, groundHeightM: () => 0, windSpeedMps: 9.5, windYawRad: 0.2, seed: 11 };

  const body = valueOf(compileBody(QUADRUPED_BASE));
  const way = {
    kind: 'pieces' as const,
    originMoment: 0n,
    waypoints: [{ atS: 0, posM: [-8, 0] as const }, { atS: 10, posM: [24, 0] as const }] as const,
  };
  const poseNow = poseBodyAt(body, way, env, moment, { wind });
  const posePrev = poseBodyAt(body, way, env, prevMoment, { wind });
  const geom = buildBodyMesh(body, { primary: [0.52, 0.38, 0.26], radialSides: 6, lengthRings: 3 });

  const cloth: ClothSpec = {
    id: 'test-cloth', originM: [1.8, 1.5, 1.8], widthM: 1.4, heightM: 0.8, cols: 6, rows: 4,
    yawRad: 0.1, pinMode: 'left', arealMassKgM2: 0.2, bendingStiffnessNm: 0.015, dampingRatio: 0.2, seed: 7,
  };
  const water: WaterSurfaceSpec = {
    id: 'test-water', originM: [2.2, 3.0, 0.0], widthM: 4, lengthM: 4, cols: 5, rows: 5,
    depthM: 3, windSpeedMps: 7.5, windYawRad: 0.3, fetchM: 250, gravityMps2: 9.81, seed: 13,
  };
  const stone: FallingPieceSpec = {
    id: 'stone-0', kind: 'stone', originM: [0.5, 0.8, 2.2], velocity0Mps: [1.8, 0.2, -0.3],
    radiusM: 0.22, restitution: 0.45, friction: 0.5, slopeNormal: [0.2, 0, 0.98], slopeOriginM: [0, 0, 0],
    releaseMoment: moment - steps(0.75), seed: 19,
  };
  const thrown: FallingPieceSpec = {
    id: 'thrown-0', kind: 'thrown', originM: [3.2, 0.5, 1.4], velocity0Mps: [2.2, -0.4, 3.5],
    radiusM: 0.18, restitution: 0.3, friction: 0.5, terminalSpeedMps: 16,
    releaseMoment: moment - steps(0.35), seed: 23,
  };
  const ejectaDesign = PARTICLE_DESIGNS.ejecta!;
  const particleSource: ParticleSourceRecord = {
    address: 'test/motion/ejecta', seed: 31, designId: ejectaDesign.id,
    epoch: moment - steps(0.4), durationS: 1.2, peakRatePerS: 60, activeRateShare: 0.7,
    originM: [2.5, 0.6, 0.8], fluidDensityKgM3: 1.225, gravityMps2: [0, 0, -9.81],
    parts: ejectaDesign.parts,
    wind: { referenceWindMps: wind.meanMps, gustAmplitudeMps: 1.5, roughnessLengthM: 0.05 },
    surface: { groundHeightAtOriginM: 0, groundSlopeX: 0, groundSlopeY: 0, waterLevelM: null },
  };

  const cam = makeLookCamera([poseNow.rootPosM[0] - 1.5, -5.5, 1.8], [poseNow.rootPosM[0] - 1.0, 0.8, 1.0], width, height, 45);
  return {
    moment,
    prevMoment,
    camera: { now: cam, prev: cam, shutterS },
    lighting: LIGHTING,
    skinned: [{ id: 'quad', vertices: geom.vertices, indices: geom.indices, jointsNow: poseNow.engineJoints, jointsPrev: posePrev.engineJoints, emitterId: 10 }],
    cloths: [{ spec: cloth, env, wind, albedo: [0.75, 0.25, 0.2], emitterId: 20, distanceM: 0.8 }],
    waters: [{ spec: water, albedo: [0.08, 0.24, 0.32], foamAlbedo: [0.85, 0.9, 0.95], emitterId: 30, distanceM: 0.8 }],
    pieces: [
      { spec: stone, env, wind, albedo: [0.42, 0.38, 0.34], template: buildFacetedPieceTemplate(19), emitterId: 40 },
      { spec: thrown, env, wind, albedo: [0.48, 0.42, 0.36], template: buildFacetedPieceTemplate(23), emitterId: 41 },
    ],
    particles: [{ source: particleSource, distanceToCameraM: 7.2, emitterId: 50 }],
  };
}

describe('unified GPU motion shaders vs exact CPU reference', () => {
  it('matches CPU reference across bones, cloth, water, pieces, particles, raster hits, and motionPx (< 0.05 px)', () => {
    const scene = makeUnifiedTestScene();
    const cpu = valueOf(renderMotionReference(scene));
    const gpu = runGpuMotion(scene);

    expect(gpu.packed.skinnedVertCount).toBeGreaterThan(20);
    expect(gpu.packed.clothVertCount).toBe(24);
    expect(gpu.packed.waterVertCount).toBe(25);
    expect(gpu.packed.pieceVertCount).toBeGreaterThan(20);
    expect(gpu.packed.particleSlotCount).toBeGreaterThan(0);

    let maxPosDiff = 0;
    let maxPrevDiff = 0;
    let maxNormDiff = 0;
    for (let v = 0; v < gpu.packed.totalVertCount; v++) {
      const o = v * 16;
      for (let c = 0; c < 3; c++) {
        maxPosDiff = Math.max(maxPosDiff, Math.abs(gpu.deformed[o + c]! - cpu.deformed.deformedVerts[o + c]!));
        maxPrevDiff = Math.max(maxPrevDiff, Math.abs(gpu.deformed[o + 4 + c]! - cpu.deformed.deformedVerts[o + 4 + c]!));
        maxNormDiff = Math.max(maxNormDiff, Math.abs(gpu.deformed[o + 8 + c]! - cpu.deformed.deformedVerts[o + 8 + c]!));
      }
    }
    expect(maxPosDiff).toBeLessThan(1.5e-2);
    expect(maxPrevDiff).toBeLessThan(1.5e-2);
    expect(maxNormDiff).toBeLessThan(3e-2);

    expect(gpu.points.length).toBeGreaterThan(0);
    expect(gpu.points.length).toBe(cpu.output.points.length);
    for (let i = 0; i < gpu.points.length; i++) {
      const gp = gpu.points[i]!, cp = cpu.output.points[i]!;
      expect(Math.hypot(gp.centreM[0] - cp.centreM[0], gp.centreM[1] - cp.centreM[1], gp.centreM[2] - cp.centreM[2])).toBeLessThan(1e-3);
      expect(Math.hypot(gp.motionPx![0] - cp.motionPx![0], gp.motionPx![1] - cp.motionPx![1])).toBeLessThan(0.05);
    }

    const { width, height } = scene.camera.now.projection;
    const pixels = width * height;
    let matchedHits = 0;
    let maxMotionDiffPx = 0;
    let maxRadDiff = 0;
    const gFlags = new Uint32Array(gpu.surfaceHits.data.buffer);
    const cFlags = new Uint32Array(cpu.output.surfaceHits.data.buffer);
    for (let i = 0; i < pixels; i++) {
      const o = i * SURFACE_HIT_FLOATS;
      const gHit = gpu.surfaceHits.data[o]! < 1e37;
      const cHit = cpu.output.surfaceHits.data[o]! < 1e37;
      if (!gHit || !cHit) continue;
      if (Math.abs(gpu.surfaceHits.data[o]! - cpu.output.surfaceHits.data[o]!) > 0.05) continue;
      matchedHits++;
      expect(gFlags[o + 7]! & 1).toBe(cFlags[o + 7]! & 1);
      maxMotionDiffPx = Math.max(
        maxMotionDiffPx,
        Math.hypot(
          gpu.surfaceHits.data[o + 1]! - cpu.output.surfaceHits.data[o + 1]!,
          gpu.surfaceHits.data[o + 2]! - cpu.output.surfaceHits.data[o + 2]!,
        ),
      );
      for (let c = 0; c < 3; c++) {
        maxRadDiff = Math.max(maxRadDiff, Math.abs(gpu.surfaceHits.data[o + 8 + c]! - cpu.output.surfaceHits.data[o + 8 + c]!));
      }
    }
    expect(matchedHits).toBeGreaterThan(80);
    expect(maxMotionDiffPx).toBeLessThan(0.05);
    expect(maxRadDiff).toBeLessThan(0.06);
  });

  it('hands surface hits and particles into LightScene and matches GPU compose + motionBlur', () => {
    const scene = makeUnifiedTestScene();
    const { width, height } = scene.camera.now.projection;
    const gpu = runGpuMotion(scene);
    const lightScene = buildMotionLightScene(
      scene,
      {
        surfaceHits: gpu.surfaceHits,
        points: gpu.points,
        switches: ALL_MOTION_PASSES,
        counts: valueOf(renderMotionReference(scene)).output.counts,
      },
      visibleBands,
      channels,
      scene.lighting.skyRadianceWm2Sr,
    );
    const picture = runGpuPicture(lightScene);
    expect(picture.litPixels).toBeGreaterThan(100);

    let movingWithMotion = 0;
    const pixels = width * height;
    const radWords = new Float32Array(pixels * 12);
    const radU32 = new Uint32Array(radWords.buffer);
    const cpuRad = new Radiance(scene.camera.now.projection, visibleBands);
    for (let i = 0; i < pixels; i++) {
      const o = i * 12;
      radWords[o] = picture.radianceWm2Sr[3 * i]!;
      radWords[o + 1] = picture.radianceWm2Sr[3 * i + 1]!;
      radWords[o + 2] = picture.radianceWm2Sr[3 * i + 2]!;
      radWords[o + 3] = Number.isFinite(picture.depthM[i]!) ? picture.depthM[i]! : 1e38;
      radWords[o + 4] = picture.transmission[3 * i]!;
      radWords[o + 5] = picture.transmission[3 * i + 1]!;
      radWords[o + 6] = picture.transmission[3 * i + 2]!;
      radU32[o + 7] = picture.samples[i]!;
      const hasM = Number.isFinite(picture.motionPx[2 * i]!);
      radWords[o + 8] = hasM ? picture.motionPx[2 * i]! : 0;
      radWords[o + 9] = hasM ? picture.motionPx[2 * i + 1]! : 0;
      radU32[o + 10] = picture.emitterIds[i]!;
      radU32[o + 11] = hasM ? 1 : 0;

      cpuRad.radianceWm2Sr[3 * i] = radWords[o]!;
      cpuRad.radianceWm2Sr[3 * i + 1] = radWords[o + 1]!;
      cpuRad.radianceWm2Sr[3 * i + 2] = radWords[o + 2]!;
      cpuRad.depthM[i] = picture.depthM[i]!;
      cpuRad.transmission[3 * i] = radWords[o + 4]!;
      cpuRad.transmission[3 * i + 1] = radWords[o + 5]!;
      cpuRad.transmission[3 * i + 2] = radWords[o + 6]!;
      cpuRad.samples[i] = picture.samples[i]!;
      if (hasM) {
        cpuRad.motionPx[2 * i] = radWords[o + 8]!;
        cpuRad.motionPx[2 * i + 1] = radWords[o + 9]!;
        if (Math.hypot(radWords[o + 8]!, radWords[o + 9]!) > 0.25) movingWithMotion++;
      }
    }
    expect(movingWithMotion).toBeGreaterThan(20);

    const blurCfg = { taps: 9, shutterScale: 1, maxBlurPx: 12, depthSoftM: 0.4 };
    const gpuBlurred = runGpuMotionBlur(radWords, width, height, true, blurCfg);
    const cpuBlurred = blurRadianceReference(cpuRad, true, blurCfg);
    let maxBlurDiff = 0;
    let changedByBlur = 0;
    for (let i = 0; i < pixels; i++) {
      for (let c = 0; c < 3; c++) {
        maxBlurDiff = Math.max(maxBlurDiff, Math.abs(gpuBlurred[12 * i + c]! - cpuBlurred.radianceWm2Sr[3 * i + c]!));
      }
      if (Math.abs(gpuBlurred[12 * i]! - radWords[12 * i]!) > 1e-4) changedByBlur++;
    }
    expect(maxBlurDiff).toBeLessThan(2e-4);
    expect(changedByBlur).toBeGreaterThan(10);

    const disabledBlur = runGpuMotionBlur(radWords, width, height, false, blurCfg);
    expect([...disabledBlur]).toEqual([...radWords]);
  });

  it('switches every pass off independently and produces bit-identical output across 100 ms guard slices', () => {
    const base = makeUnifiedTestScene();
    const single = runGpuMotion(base);
    const sliced = runGpuMotion(base, { budget: { maxVerticesPerSlice: 19, maxParticlesPerSlice: 5, maxTilesPerSlice: 2, maxWorkPerSlice: 80 } });
    expect(sliced.deformSlices).toBeGreaterThan(single.deformSlices);
    expect(sliced.rasterSlices).toBeGreaterThan(single.rasterSlices);
    expect([...sliced.deformed]).toEqual([...single.deformed]);
    expect([...sliced.surfaceHits.data]).toEqual([...single.surfaceHits.data]);

    const noBones = valueOf(renderMotionReference(base, { ...ALL_MOTION_PASSES, bones: false }));
    expect(noBones.output.counts.skinnedVertices).toBe(0);
    const noCloth = valueOf(renderMotionReference(base, { ...ALL_MOTION_PASSES, cloth: false }));
    expect(noCloth.output.counts.clothVertices).toBe(0);
    const noWater = valueOf(renderMotionReference(base, { ...ALL_MOTION_PASSES, water: false }));
    expect(noWater.output.counts.waterVertices).toBe(0);
    const noPieces = valueOf(renderMotionReference(base, { ...ALL_MOTION_PASSES, pieces: false }));
    expect(noPieces.output.counts.pieceVertices).toBe(0);
    const noParticles = valueOf(renderMotionReference(base, { ...ALL_MOTION_PASSES, particles: false }));
    expect(noParticles.output.points.length).toBe(0);
    const noRaster = valueOf(renderMotionReference(base, { ...ALL_MOTION_PASSES, raster: false }));
    expect(noRaster.output.counts.rasterPixelsHit).toBe(0);
  });

  it('computes combined moving-camera and moving-object optical flow to < 0.05 px on the chip', () => {
    const base = makeUnifiedTestScene();
    const { width, height } = base.camera.now.projection;
    const camNow = makeLookCamera([base.camera.now.originM[0] + 0.35, base.camera.now.originM[1] + 0.12, base.camera.now.originM[2]], [1.5, 0.8, 1.0], width, height, 45);
    const movingCamScene: MotionScene = { ...base, camera: { now: camNow, prev: base.camera.prev, shutterS: base.camera.shutterS } };
    const cpu = valueOf(renderMotionReference(movingCamScene));
    const gpu = runGpuMotion(movingCamScene);
    let checked = 0;
    let maxErr = 0;
    let maxSpeed = 0;
    for (let i = 0; i < width * height; i++) {
      const o = i * SURFACE_HIT_FLOATS;
      if (gpu.surfaceHits.data[o]! >= 1e37 || cpu.output.surfaceHits.data[o]! >= 1e37) continue;
      if (Math.abs(gpu.surfaceHits.data[o]! - cpu.output.surfaceHits.data[o]!) > 0.05) continue;
      const gvx = gpu.surfaceHits.data[o + 1]!, gvy = gpu.surfaceHits.data[o + 2]!;
      const cvx = cpu.output.surfaceHits.data[o + 1]!, cvy = cpu.output.surfaceHits.data[o + 2]!;
      maxErr = Math.max(maxErr, Math.hypot(gvx - cvx, gvy - cvy));
      maxSpeed = Math.max(maxSpeed, Math.hypot(gvx, gvy));
      checked++;
    }
    expect(checked).toBeGreaterThan(80);
    expect(maxSpeed).toBeGreaterThan(1.5);
    expect(maxErr).toBeLessThan(0.05);
  });
});
