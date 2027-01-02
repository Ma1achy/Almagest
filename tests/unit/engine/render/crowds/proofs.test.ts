import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../../../../src/core/random/mulberry';
import { emitCrowdsToLightScene, rasterizeCrowdHitGrid, type CrowdMeshGeometry } from '../../../../../src/engine/render/crowds/light';
import { buildReferenceHiz, evaluateReferenceCrowd } from '../../../../../src/engine/render/crowds/reference';
import { CrowdStream } from '../../../../../src/engine/render/crowds/stream';
import {
  ALL_CROWD_SWITCHES,
  type CrowdArchetypeSpec,
  type CrowdSceneInput,
} from '../../../../../src/engine/render/crowds/types';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { defaultStoreBudget, MemoryLedger } from '../../../../../src/engine/render/memory/ledger';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { valueOf } from '../../../names/value';
import { runGpuPicture } from '../picture/wgsl-run';
import { runGpuCrowd, runGpuHiz } from './wgsl-run';

const channels = valueOf(channelsOf(visibleBands));

function makeUprightView(width: number, height: number, focalPx: number, eye: readonly [number, number, number] = [0, 0, 0]): FlatView {
  const view = new FlatView();
  view.rows.next();
  view.rows.floats.set([
    eye[0], eye[1], eye[2], 2 / width,
    0, 0, 0, -2 / height,
    1, 0, 0, focalPx,
    0, -1, 0, 1,
    0, 0, -1, 0,
    10, 1, 0, 0,
  ]);
  return view;
}

function makePyramidMesh(width: number, height: number): CrowdMeshGeometry {
  const positions = new Float32Array([
    -width, 0, -width,
    width, 0, -width,
    width, 0, width,
    -width, 0, width,
    0, height, 0,
  ]);
  const normals = new Float32Array([
    -0.5, 0.7, -0.5,
    0.5, 0.7, -0.5,
    0.5, 0.7, 0.5,
    -0.5, 0.7, 0.5,
    0, 1, 0,
  ]);
  const indices = new Uint32Array([
    0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4,
  ]);
  return { positions, normals, indices };
}

function makeBoxMesh(hx: number, hy: number, hz: number): CrowdMeshGeometry {
  const positions = new Float32Array([
    -hx, 0, -hz, hx, 0, -hz, hx, hy, -hz, -hx, hy, -hz,
    -hx, 0, hz, hx, 0, hz, hx, hy, hz, -hx, hy, hz,
  ]);
  const normals = new Float32Array([
    -0.5, 0.3, -0.8, 0.5, 0.3, -0.8, 0.5, 0.8, -0.5, -0.5, 0.8, -0.5,
    -0.5, 0.3, 0.8, 0.5, 0.3, 0.8, 0.5, 0.8, 0.5, -0.5, 0.8, 0.5,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5,
    3, 7, 6, 3, 6, 2,
  ]);
  return { positions, normals, indices };
}

function assertGpuMatchesReference(
  scene: CrowdSceneInput,
  focalPx: number,
  view?: FlatView,
  depth?: { data: Float32Array; width: number; height: number },
) {
  const gpuHiz = depth ? runGpuHiz(depth.data, depth.width, depth.height) : undefined;
  const refHiz = depth ? buildReferenceHiz(depth.data, depth.width, depth.height) : undefined;
  const gpu = runGpuCrowd(scene, view, focalPx, { hiz: gpuHiz });
  const ref = evaluateReferenceCrowd(scene, view, focalPx, refHiz);

  expect(gpu.counts.sentInstances).toBe(ref.counts.sentInstances);
  expect(gpu.counts.drawnInstances).toBe(ref.counts.drawnInstances);
  expect(gpu.counts.hiddenInstances).toBe(ref.counts.hiddenInstances);
  expect(gpu.counts.culledFrustum).toBe(ref.counts.culledFrustum);
  expect(gpu.counts.culledSmall).toBe(ref.counts.culledSmall);
  expect(gpu.counts.culledOccluded).toBe(ref.counts.culledOccluded);
  expect(gpu.counts.culledByCell).toBe(ref.counts.culledByCell);
  expect(gpu.counts.drawnByLod).toEqual(ref.counts.drawnByLod);
  expect(gpu.counts.trianglesDrawn).toBe(ref.counts.trianglesDrawn);
  expect(gpu.draws).toEqual(ref.draws);

  const gpuSet = new Set(gpu.visible.map(v => `${v.bucketIndex}:${v.instanceIndex}`));
  const refSet = new Set(ref.visible.map(v => `${v.bucketIndex}:${v.instanceIndex}`));
  expect(gpuSet).toEqual(refSet);
  return { gpu, ref };
}

describe('gpu-crowds lane proofs: forest to horizon, city, and swarm of stations', () => {
  it('Proof 1: forest to the horizon — counts sent, drawn, hidden, bytes, LOD ladder, and zero missing vs slow reference', () => {
    const rand = mulberry32(101);
    const ledger = new MemoryLedger(defaultStoreBudget(64 << 20));
    const stream = new CrowdStream(ledger);
    const conifer: CrowdArchetypeSpec = {
      key: 'forest/conifer',
      emittedWm2Sr: [0, 0, 0],
      transmission: 0,
      pointRadiusM: 1.5,
      lods: [
        { key: 'conifer/lod0', indexCount: 12, firstIndex: 0, baseVertex: 0, resident: true, errorM: 0, lowerM: 0 },
        { key: 'conifer/lod1', indexCount: 12, firstIndex: 12, baseVertex: 5, resident: true, errorM: 0.45, lowerM: 0.05 },
        { key: 'conifer/lod2', indexCount: 12, firstIndex: 24, baseVertex: 10, resident: true, errorM: 2.0, lowerM: 0.15 },
        { key: 'conifer/lod3', indexCount: 12, firstIndex: 36, baseVertex: 15, resident: true, errorM: 9.0, lowerM: 0.3 },
      ],
    };
    expect(stream.registerArchetype(conifer, 'forest', 0).ok).toBe(true);

    const patches = 10;
    const perPatch = 180;
    for (let p = 0; p < patches; p++) {
      const zCenter = 12 + Math.pow(1.75, p) * 14;
      const spreadX = 32 + zCenter * 0.9;
      const instances = [];
      for (let i = 0; i < perPatch; i++) {
        const px = (rand() - 0.5) * spreadX * 2;
        const pz = zCenter + (rand() - 0.5) * (zCenter * 0.45);
        const py = -2 + 0.03 * pz + (rand() - 0.5) * 2;
        const h = 4 + rand() * 8;
        instances.push({
          archetypeIndex: 0,
          position: [px, py, pz] as [number, number, number],
          radiusM: h * 0.55,
          scaleM: h,
          rotation: [0, 0, 0, 1] as [number, number, number, number],
          reflectance: [0.12 + rand() * 0.06, 0.24 + rand() * 0.12, 0.09 + rand() * 0.05] as readonly [number, number, number],
        });
      }
      expect(stream.admitCell({
        key: `forest/band-${p}`, owner: 'forest', frameIndex: 0,
        center: [0, 0.03 * zCenter, zCenter], radiusM: spreadX * 1.4, instances,
      }, 0).ok).toBe(true);
    }
    stream.stepStream(0, 10, 5000, 64 << 20);
    const built = stream.buildSceneInput(
      { width: 64, height: 40, nearM: 0.1, targetErrorPx: 1, minSizePx: 1.0, logDepthSpan: 24 },
      ALL_CROWD_SWITCHES,
    );
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const forestView = makeUprightView(64, 40, 110, [0, 4, 0]);
    const ridgeDepth = new Float32Array(32 * 20).fill(0);
    for (let y = 12; y < 20; y++) {
      for (let x = 0; x < 12; x++) {
        ridgeDepth[y * 32 + x] = 0.1 / 40;
      }
    }
    const { gpu } = assertGpuMatchesReference(built.value, 110, forestView, { data: ridgeDepth, width: 32, height: 20 });

    expect(gpu.counts.sentInstances).toBe(patches * perPatch);
    expect(gpu.counts.drawnInstances).toBeGreaterThan(200);
    expect(gpu.counts.hiddenInstances).toBeGreaterThan(200);
    expect(gpu.counts.culledFrustum).toBeGreaterThan(0);
    expect(gpu.counts.culledSmall + gpu.counts.culledByCell).toBeGreaterThan(0);
    expect(gpu.counts.drawnByLod[0]).toBeGreaterThan(0);
    expect(gpu.counts.drawnByLod[1]).toBeGreaterThan(0);
    expect(gpu.counts.drawnByLod[2]).toBeGreaterThan(0);
    expect(gpu.counts.drawnByLod[3]).toBeGreaterThan(0);
    expect(ledger.snapshot(0).totalBytes).toBeGreaterThan(0);
    expect(gpu.counts.bufferBytes).toBeGreaterThan(0);

    const meshMap = new Map<string, CrowdMeshGeometry>([
      ['conifer/lod0', makePyramidMesh(0.35, 1.0)],
      ['conifer/lod1', makePyramidMesh(0.35, 1.0)],
      ['conifer/lod2', makePyramidMesh(0.35, 1.0)],
      ['conifer/lod3', makePyramidMesh(0.35, 1.0)],
    ]);
    const rast = rasterizeCrowdHitGrid(built.value, gpu.visible, meshMap, forestView, 110, {
      sunDir: [0.4, 0.7, -0.55], sunIrradianceWm2: [2.2, 2.1, 1.8], skyIrradianceWm2: [0.25, 0.35, 0.55],
    });
    const lightScene = new LightScene({ width: 64, height: 40, focalPx: 110 }, visibleBands, channels);
    lightScene.surfaceHits = rast.grid;
    const pic = runGpuPicture(lightScene, { view: forestView });
    expect(pic.litPixels).toBeGreaterThan(50);
  });

  it('Proof 2: city — near blocks hide rear blocks via Hi-Z with zero missing items beside slow reference', () => {
    const rand = mulberry32(202);
    const ledger = new MemoryLedger(defaultStoreBudget(64 << 20));
    const stream = new CrowdStream(ledger);
    const blockArch: CrowdArchetypeSpec = {
      key: 'city/structure',
      emittedWm2Sr: [0.06, 0.05, 0.03],
      transmission: 0,
      pointRadiusM: 4,
      lods: [
        { key: 'city/lod0', indexCount: 30, firstIndex: 0, baseVertex: 0, resident: true, errorM: 0, lowerM: 0 },
        { key: 'city/lod1', indexCount: 30, firstIndex: 30, baseVertex: 8, resident: true, errorM: 0.4, lowerM: 0.05 },
        { key: 'city/lod2', indexCount: 30, firstIndex: 60, baseVertex: 16, resident: true, errorM: 2.0, lowerM: 0.2 },
      ],
    };
    expect(stream.registerArchetype(blockArch, 'city', 0).ok).toBe(true);

    for (let row = 0; row < 12; row++) {
      const z = 45 + row * 22;
      const instances = [];
      for (let col = -12; col <= 12; col++) {
        const x = col * 14;
        const isFrontOccluder = row === 0 && col === 0;
        const height = isFrontOccluder ? 26 : 6 + rand() * 8;
        instances.push({
          archetypeIndex: 0,
          position: [x, height * 0.5, z] as [number, number, number],
          radiusM: isFrontOccluder ? 14 : height * 0.55,
          scaleM: height,
          rotation: [0, 0, 0, 1] as [number, number, number, number],
          reflectance: [0.42 + rand() * 0.15, 0.4 + rand() * 0.14, 0.38 + rand() * 0.14] as readonly [number, number, number],
          emittedScale: rand() > 0.7 ? 1 : 0,
        });
      }
      expect(stream.admitCell({
        key: `city/row-${row}`, owner: 'city', frameIndex: 0, center: [0, 10, z], radiusM: 220, instances,
      }, 0).ok).toBe(true);
    }
    stream.stepStream(0, 10, 5000, 64 << 20);
    const built = stream.buildSceneInput(
      { width: 64, height: 40, nearM: 0.2, targetErrorPx: 1, minSizePx: 1.0, logDepthSpan: 24 },
      ALL_CROWD_SWITCHES,
    );
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const centeredBox = (): CrowdMeshGeometry => {
      const b = makeBoxMesh(0.38, 1.0, 0.38);
      for (let i = 1; i < b.positions.length; i += 3) b.positions[i] = b.positions[i]! - 0.5;
      return b;
    };
    const meshMap = new Map<string, CrowdMeshGeometry>([
      ['city/lod0', centeredBox()],
      ['city/lod1', centeredBox()],
      ['city/lod2', centeredBox()],
    ]);
    const cityView = makeUprightView(64, 40, 48, [0, 12, 0]);
    const frontOnly = built.value.instances
      .map((inst, instanceIndex) => ({ inst, instanceIndex }))
      .filter(({ inst }) => inst.cellIndex === 0)
      .map(({ instanceIndex }) => ({
        instanceIndex, bucketIndex: 0, archetypeIndex: 0, lodIndex: 0, depthM: 45, growShare: 1,
      }));
    const frontPass = rasterizeCrowdHitGrid(built.value, frontOnly, meshMap, cityView, 48, {
      sunDir: [0.5, 0.65, -0.55], sunIrradianceWm2: [2.0, 1.9, 1.7], skyIrradianceWm2: [0.22, 0.28, 0.42],
    });
    const { gpu } = assertGpuMatchesReference(built.value, 48, cityView, { data: frontPass.depthBuffer, width: 64, height: 40 });

    expect(gpu.counts.sentInstances).toBe(12 * 25);
    expect(gpu.counts.drawnInstances).toBeGreaterThan(80);
    expect(gpu.counts.culledOccluded).toBeGreaterThan(15);
    expect(gpu.counts.culledFrustum).toBeGreaterThan(0);

    const rast = rasterizeCrowdHitGrid(built.value, gpu.visible, meshMap, cityView, 48, {
      sunDir: [0.5, 0.65, -0.55], sunIrradianceWm2: [2.0, 1.9, 1.7], skyIrradianceWm2: [0.22, 0.28, 0.42],
    });
    const lightScene = new LightScene({ width: 64, height: 40, focalPx: 48 }, visibleBands, channels);
    lightScene.surfaceHits = rast.grid;
    const pic = runGpuPicture(lightScene, { view: cityView });
    expect(pic.litPixels).toBeGreaterThan(200);
  });

  it('Proof 3: swarm of stations — orbital ring spans near meshes to sub-pixel luminous points with zero missing vs reference', () => {
    const rand = mulberry32(303);
    const ledger = new MemoryLedger(defaultStoreBudget(64 << 20));
    const stream = new CrowdStream(ledger);
    const collector: CrowdArchetypeSpec = {
      key: 'swarm/collector',
      emittedWm2Sr: [0.35, 0.55, 0.9],
      transmission: 0,
      pointRadiusM: 12,
      lods: [
        { key: 'swarm/lod0', indexCount: 30, firstIndex: 0, baseVertex: 0, resident: true, errorM: 0, lowerM: 0 },
        { key: 'swarm/lod1', indexCount: 30, firstIndex: 30, baseVertex: 8, resident: true, errorM: 2.0, lowerM: 0.1 },
        { key: 'swarm/lod2', indexCount: 12, firstIndex: 60, baseVertex: 16, resident: true, errorM: 25.0, lowerM: 0.5 },
      ],
    };
    expect(stream.registerArchetype(collector, 'swarm', 0).ok).toBe(true);

    for (let ring = 0; ring < 8; ring++) {
      const radiusOrb = 400 + ring * 2500;
      const instances = [];
      for (let i = 0; i < 160; i++) {
        const angle = (i / 160) * Math.PI * 2 + rand() * 0.03;
        const px = Math.sin(angle) * radiusOrb;
        const py = (rand() - 0.5) * radiusOrb * 0.25;
        const pz = Math.cos(angle) * radiusOrb;
        instances.push({
          archetypeIndex: 0,
          position: [px, py, pz] as [number, number, number],
          radiusM: 14,
          scaleM: 14,
          rotation: [0, 0, 0, 1] as [number, number, number, number],
          reflectance: [0.65, 0.72, 0.8] as readonly [number, number, number],
          emittedScale: 1,
          keepPoint: true,
        });
      }
      expect(stream.admitCell({
        key: `swarm/shell-${ring}`, owner: 'swarm', frameIndex: 0,
        center: [0, 0, 0], radiusM: radiusOrb + 50, keepPoint: true, instances,
      }, 0).ok).toBe(true);
    }
    stream.stepStream(0, 10, 5000, 64 << 20);
    const built = stream.buildSceneInput(
      { width: 64, height: 40, nearM: 1, targetErrorPx: 1, minSizePx: 1, logDepthSpan: 32 },
      ALL_CROWD_SWITCHES,
    );
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const { gpu } = assertGpuMatchesReference(built.value, 56, undefined);
    expect(gpu.counts.sentInstances).toBe(8 * 160);
    expect(gpu.counts.drawnInstances).toBeGreaterThan(100);
    expect(gpu.counts.culledFrustum).toBeGreaterThan(500);
    expect(gpu.counts.culledSmall).toBe(0);
    expect(gpu.counts.drawnByLod[0] + gpu.counts.drawnByLod[1]).toBeGreaterThan(0);
    expect(gpu.counts.drawnByLod[2]).toBeGreaterThan(0);

    const lightScene = new LightScene({ width: 64, height: 40, focalPx: 56 }, visibleBands, channels);
    const emitted = emitCrowdsToLightScene(built.value, gpu.visible, lightScene, undefined, {
      sunDir: [0.6, 0.3, -0.7], sunIrradianceWm2: [3, 3, 3], skyIrradianceWm2: [0.02, 0.02, 0.03],
    });
    expect(emitted.pointGivers).toBeGreaterThan(50);
    expect(emitted.surfaceGivers + emitted.pointGivers).toBe(gpu.counts.drawnInstances);
    const pic = runGpuPicture(lightScene);
    expect(pic.litPixels).toBeGreaterThan(30);
  });
});
