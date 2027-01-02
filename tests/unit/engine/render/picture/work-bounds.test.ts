import { expect, it, vi } from 'vitest';
import { len, type Vector3 } from '../../../../../src/core/math/vec';
import { parsecM } from '../../../../../src/core/physics/constants';
import { makeDefaultDebugConfig } from '../../../../../src/engine/render/camera/defaults';
import { cameraEye, defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { FlatStars } from '../../../../../src/engine/render/debug-picture/points/stars';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import type { BareRequest } from '../../../../../src/engine/render/frame/choice';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { discPixelArea } from '../../../../../src/engine/render/picture/disc';
import { GalaxyColours } from '../../../../../src/engine/render/volume/galaxies/part-colour';
import { observed } from '../volume/galaxies/run';
import { galaxyScene, packNebulaPoints } from '../../../../../src/engine/render/picture/galaxy';
import { createPackArenas, packLightMatter, packLightScene } from '../../../../../src/engine/render/picture/pack';
import { traceReference } from '../../../../../src/engine/render/picture/reference';
import {
  BIN_TOTAL_WORDS,
  cutAlone,
  lightLost,
  tellLost,
  computeBinLayout,
  MAX_COMPOSE_WORK_PER_DISPATCH,
  MAX_DIRECT_TILE_SPAN,
  MAX_META_WORDS_PER_DISPATCH,
  MAX_PIXEL_POINT_SLOTS,
  MAX_PIXELS_PER_DISPATCH,
  MAX_PRIMS_PER_DISPATCH,
  MAX_TILES_PER_WIDE_DISPATCH,
  MAX_WIDE_PER_DISPATCH,
  PASS_WORK_BOUNDS,
  pullPieces,
  pullSizes,
  planBinDispatches,
  planComposeDispatches,
  planRowDispatches,
  type DispatchChunk,
} from '../../../../../src/engine/render/picture/work-bounds';
import { gasDiscsOf } from '../../../../../src/engine/render/volume/light/galaxy-midplanes';
import volume from '../../../../../src/engine/render/volume/plug';
import type { LuminousSpace } from '../../../../../src/engine/render/volume/scene/radiance';
import { FlatTree } from '../../../../../src/engine/render/volume/tree/content';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { runGpuBinnedPicture, runGpuBinOnly } from './wgsl-run';

const channels = valueOf(channelsOf(visibleBands));

function deterministicNoise(index: number): number {
  let x = (index + 1) * 0x9e3779b1;
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function assertCoversExactRange(chunks: readonly DispatchChunk[], total: number, maxCount: number, label: string): void {
  let cursor = 0;
  for (const chunk of chunks) {
    expect(chunk.start, `${label} contiguous start`).toBe(cursor);
    expect(chunk.count, `${label} bounded count`).toBeGreaterThan(0);
    expect(chunk.count, `${label} count <= cap`).toBeLessThanOrEqual(maxCount);
    expect(chunk.groupsX, `${label} groupsX >= 1`).toBeGreaterThanOrEqual(1);
    expect(chunk.groupsX, `${label} groupsX <= 65535`).toBeLessThanOrEqual(65_535);
    cursor += chunk.count;
  }
  expect(cursor, `${label} covers full total`).toBe(total);
}

it('worst-case 1: coalesces 10,000 lights in one 16x16 tile and in one pixel with zero dropped light, exact depth order, and bounded work', () => {
  const view = { width: 16, height: 16, focalPx: 16 };
  const scene = new LightScene(view, visibleBands, channels);

  scene.add({
    kind: 'volume',
    address: 'mid-dust',
    shape: { type: 'slab', fromM: 40, toM: 60 },
    emissionWm3Sr: [0.002, 0.001, 0.0005],
    extinctionPerM: [0.03, 0.02, 0.01],
    scatteringWm3Sr: [0, 0, 0],
  });

  const totalLights = 10_000;
  let singlePxCount = 0;
  for (let i = 0; i < totalLights; i++) {
    const inHotPixel = i < 2000;
    const px = inHotPixel ? 8 : Math.floor(deterministicNoise(i * 3) * 16);
    const py = inHotPixel ? 8 : Math.floor(deterministicNoise(i * 3 + 1) * 16);
    if (px === 8 && py === 8) singlePxCount++;
    const z = 10 + deterministicNoise(i * 3 + 2) * 190;
    const x = ((px + 0.5 - view.width / 2) / view.focalPx) * z;
    const y = ((py + 0.5 - view.height / 2) / view.focalPx) * z;
    const bright = i === 0 ? 1e3 : i < 20 ? 1e1 : 1e-2;
    scene.add({
      kind: 'point',
      address: `cluster-star-${i}`,
      centreM: [x, y, z],
      radiusM: 0,
      irradianceWm2: [bright, bright * 0.7, bright * 0.4],
    });
  }
  expect(singlePxCount).toBeGreaterThanOrEqual(2000);

  const gpu = runGpuBinnedPicture(scene, { tilePx: 16 });
  const cpu = traceReference(scene);

  const metaGlobals = 4 * gpu.layout.tileCount;
  expect(gpu.tileMeta[metaGlobals + 3]).toBe(0);
  expect(gpu.tileMeta[metaGlobals + 4]).toBe(0);
  expect(gpu.tileData[2]).toBe(0);
  expect(gpu.tileData[3]).toBe(1);

  let maxSlotsPerPixel = 0;
  let totalKeptSlots = 0;
  for (let p = 0; p < view.width * view.height; p++) {
    const info = gpu.tileData[gpu.layout.pxInfoOffset + p]!;
    const count = info & 0xf;
    const start = info >>> 4;
    expect(count).toBeLessThanOrEqual(MAX_PIXEL_POINT_SLOTS);
    maxSlotsPerPixel = Math.max(maxSlotsPerPixel, count);
    totalKeptSlots += count;
    let prevDist = -1;
    for (let s = 0; s < count; s++) {
      const slotOff = gpu.layout.ptSlotsOffset + 8 * (start + s);
      const floats = new Float32Array(gpu.tileData.buffer, slotOff * 4, 5);
      expect(Number.isFinite(floats[0]!)).toBe(true);
      expect(floats[0]!).toBeGreaterThanOrEqual(0);
      expect(floats[3]!).toBeGreaterThanOrEqual(prevDist);
      prevDist = floats[3]!;
    }
  }
  expect(maxSlotsPerPixel).toBe(MAX_PIXEL_POINT_SLOTS);
  expect(totalKeptSlots).toBeLessThanOrEqual(view.width * view.height * MAX_PIXEL_POINT_SLOTS);

  for (let c = 0; c < 3; c++) {
    let gpuSum = 0;
    let cpuSum = 0;
    for (let p = 0; p < view.width * view.height; p++) {
      gpuSum += gpu.radianceWm2Sr[3 * p + c]!;
      cpuSum += cpu.radianceWm2Sr[3 * p + c]!;
    }
    expect(Math.abs(gpuSum - cpuSum) / cpuSum).toBeLessThan(0.015);
  }

  const hotIdx = 8 * view.width + 8;
  expect(gpu.samples[hotIdx]!).toBeLessThanOrEqual(MAX_PIXEL_POINT_SLOTS + 12);
  for (let c = 0; c < 3; c++) {
    const actual = gpu.radianceWm2Sr[3 * hotIdx + c]!;
    const expected = cpu.radianceWm2Sr[3 * hotIdx + c]!;
    expect(Math.abs(actual - expected) / expected).toBeLessThan(0.015);
  }
}, 60000);

it('worst-case 2: routes wide overlapping spheres to tile-parallel wide passes inside a dense cluster and bounds every dispatch', () => {
  const view = { width: 160, height: 144, focalPx: 90 };
  const scene = new LightScene(view, visibleBands, channels);

  const wideSpheres = 48;
  for (let i = 0; i < wideSpheres; i++) {
    const radiusM = 15 + deterministicNoise(i * 5) * 40;
    const ox = (deterministicNoise(i * 5 + 1) - 0.5) * 10;
    const oy = (deterministicNoise(i * 5 + 2) - 0.5) * 10;
    const oz = (deterministicNoise(i * 5 + 3) - 0.5) * 10;
    scene.add({
      kind: 'volume',
      address: `cluster-cloud-${i}`,
      shape: { type: 'sphere', centreM: [ox, oy, oz], radiusM },
      emissionWm3Sr: [0.001, 0.0005, 0.0002],
      extinctionPerM: [0.002, 0.0015, 0.001],
      scatteringWm3Sr: [0, 0, 0],
    });
  }
  const surroundingStars = 2_000;
  for (let i = 0; i < surroundingStars; i++) {
    const sx = (deterministicNoise(i * 7 + 100) - 0.5) * 100;
    const sy = (deterministicNoise(i * 7 + 101) - 0.5) * 100;
    const sz = (deterministicNoise(i * 7 + 102) - 0.5) * 100;
    scene.add({
      kind: 'point',
      address: `cluster-surr-${i}`,
      centreM: [sx, sy, sz],
      radiusM: 0,
      irradianceWm2: [0.01, 0.01, 0.01],
    });
  }

  const binned = runGpuBinOnly(scene, { tilePx: 16 });
  expect(binned.layout.tileCount).toBe(90);
  expect(binned.layout.tileCount).toBeGreaterThan(MAX_DIRECT_TILE_SPAN);

  const metaGlobals = 4 * binned.layout.tileCount;
  const wideCount = binned.tileMeta[metaGlobals + 2]!;
  expect(wideCount).toBe(wideSpheres);
  expect(binned.tileMeta[metaGlobals + 3]).toBe(0);
  expect(binned.tileMeta[metaGlobals + 4]).toBe(0);

  for (let t = 0; t < binned.layout.tileCount; t++) {
    expect(binned.tileData[4 * t + 3]).toBe(wideSpheres);
  }
  for (let p = 0; p < binned.layout.pixelCount; p++) {
    expect(binned.tileData[binned.layout.pxInfoOffset + p]! & 0xf).toBeLessThanOrEqual(MAX_PIXEL_POINT_SLOTS);
  }

  const composeChunks = planComposeDispatches(0, binned.layout.tileCount, 16, 1, binned.matter.generalCount, binned.matter.lampCount);
  let coveredTiles = 0;
  for (const chunk of composeChunks) {
    expect(chunk.estWork).toBeLessThanOrEqual(MAX_COMPOSE_WORK_PER_DISPATCH);
    coveredTiles += chunk.tileBatch;
  }
  expect(coveredTiles).toBe(binned.layout.tileCount);
}, 60000);

it('worst-case 3: coalesces a dense edge-on galactic disc band accurately with bounded per-pixel slots and dust ordering', () => {
  const view = { width: 48, height: 24, focalPx: 36 };
  const scene = new LightScene(view, visibleBands, channels);

  scene.add({
    kind: 'volume',
    address: 'edge-dust-lane',
    shape: { type: 'slab', fromM: 80, toM: 120, bounds: { left: 4, top: 10, right: 44, bottom: 14 } },
    emissionWm3Sr: [0.0004, 0.0003, 0.0002],
    extinctionPerM: [0.04, 0.03, 0.02],
    scatteringWm3Sr: [0, 0, 0],
  });

  const bandStars = 3_000;
  for (let i = 0; i < bandStars; i++) {
    const px = 4 + Math.floor(deterministicNoise(i * 4) * 40);
    const py = 10 + Math.floor(deterministicNoise(i * 4 + 1) * 4);
    const z = 50 + deterministicNoise(i * 4 + 2) * 150;
    const x = ((px + 0.5 - view.width / 2) / view.focalPx) * z;
    const y = ((py + 0.5 - view.height / 2) / view.focalPx) * z;
    const irrad = 0.005 * (0.2 + deterministicNoise(i * 4 + 3) * 4);
    scene.add({
      kind: 'point',
      address: `disc-star-${i}`,
      centreM: [x, y, z],
      radiusM: 0,
      irradianceWm2: [irrad, irrad * 0.85, irrad * 0.65],
    });
  }

  const gpu = runGpuBinnedPicture(scene, { tilePx: 16 });
  const cpu = traceReference(scene);

  for (let p = 0; p < view.width * view.height; p++) {
    expect(gpu.tileData[gpu.layout.pxInfoOffset + p]! & 0xf).toBeLessThanOrEqual(MAX_PIXEL_POINT_SLOTS);
  }
  for (let c = 0; c < 3; c++) {
    let gpuBand = 0;
    let cpuBand = 0;
    for (let y = 10; y < 14; y++) {
      for (let x = 4; x < 44; x++) {
        const idx = y * view.width + x;
        gpuBand += gpu.radianceWm2Sr[3 * idx + c]!;
        cpuBand += cpu.radianceWm2Sr[3 * idx + c]!;
      }
    }
    expect(Math.abs(gpuBand - cpuBand) / cpuBand).toBeLessThan(0.01);
  }
}, 60000);

it('proves Seed 1 view interstellar/light 640x360 has <= 8 slots/pixel, bounded bin dispatches, and writes each primitive once', async () => {
  const address = '10/273/448/247/0';
  const moment = 0n;
  const universe = { seed: 1, how: NONE };
  const faces = facesFor(plugs, universe);
  const gas = plugs.find(p => p.id === 'nebulae')!;
  const laws = valueOf(await atPlace(faces(gas), 'galaxy', { address, moment }));
  const data = { structureCtx: laws.structure };
  const frame = sceneFrame(data.structureCtx.units.kpcPerUnit);
  const tree = new FlatTree(frame, data, gasDiscsOf(data));
  const frames = { scene: frame, known: [frame] };
  let wake!: () => void;
  const ready = new Promise<void>(resolve => { wake = resolve; });
  const world = await volume.world.open({ ...universe, take: faces(volume), wake, cause: () => 0 });

  const openShot = (camera: ReturnType<typeof defaultCamera>) => {
    const request: BareRequest = {
      address, time: moment, camera, frames, pictureBands: visibleBands, viewChanged: true,
      debug: { ...makeDefaultDebugConfig(), system: 'interstellar/light' },
    };
    world.begin!(request);
    const levels = world.levels({ request, camera, bodies: null });
    const radiusM = 6 * frame.unitPc * parsecM;
    const home = {
      address, camera, radiusM, distanceM: len(cameraEye(camera)) * frame.unitPc * parsecM,
      galaxy: { address, frame, radiusM, stars: { tree } as FlatStars },
    };
    const flatScene = new FlatScene();
    const countBeforeFrame = tree.tree.count;
    const reading = makeFrame({
      roots: ['homes'],
      levels: {
        ...levels,
        homes: {
          here: () => [home],
          size: () => ({ radiusM, distanceM: home.distanceM, errorM: 0 }),
          attached: () => world.roots,
          children: () => [],
          flat() {},
        },
      },
    }, request, { errorPx: 1, budget: 64 }, flatScene, true);
    const view = new FlatView();
    view.update(camera, frames, flatScene.spaces);
    const spaces: LuminousSpace[] = flatScene.spaces;
    const index = spaces.findIndex(space => space.light);
    if (index < 0) return;
    const light = spaces[index]!.light!;
    const points = packNebulaPoints(light.regions, channels, frame.unitPc, index);
    const scene = new LightScene({ width: camera.width, height: camera.height, focalPx: reading.eye.focalPx }, visibleBands, channels);
    valueOf(galaxyScene(scene, light, frame.unitPc, index, [0, 0, 0], { observed: { revision: 0, bands: observed }, colours: new GalaxyColours(), shelf: flatScene.volumes }, points));
    return { scene, view, light, cellsBefore: countBeforeFrame, cellsAfter: tree.tree.count };
  };

  const openingCam = { ...defaultCamera(640, 360), orbitDistance: 18.87, az: 20, inc: 50, zoom: 0.404 };
  expect(openShot(openingCam)).toBeUndefined();
  await ready;

  const arenas = createPackArenas();
  const warmShot = openShot(openingCam)!;
  valueOf(packLightMatter(warmShot.scene, 128 << 20, arenas));

  const poses: readonly [string, ReturnType<typeof defaultCamera>][] = [
    ['opening', openingCam],
    ['edge-on', { ...defaultCamera(640, 360), mode: 'fly' as const, flyPos: [0, 6, 0] as Vector3, flyQuat: [Math.SQRT1_2, 0, 0, Math.SQRT1_2] as [number, number, number, number] }],
    ['inside', { ...defaultCamera(640, 360), mode: 'fly' as const, flyPos: [0.1, 0, 0] as Vector3, flyQuat: [0, 0, 0, 1] as [number, number, number, number] }],
  ];

  const writePrimitiveFloats = vi.spyOn(arenas.prims, 'ensure');
  const writePrimitiveIndex = vi.spyOn(arenas.primIndex, 'ensure');
  for (const [name, cam] of poses) {
    const shot = openShot(cam)!;
    const repeated = openShot(cam)!;
    expect(repeated.cellsAfter, `${name} repeated frame must not split FlatTree`).toBe(shot.cellsAfter);

    writePrimitiveFloats.mockClear();
    writePrimitiveIndex.mockClear();
    const matter = valueOf(packLightMatter(shot.scene, 128 << 20, arenas));
    expect(matter.primitiveCount, name).toBeGreaterThan(0);
    const indices = writePrimitiveIndex.mock.calls.reduce((sum, [length]) => sum + length, 0);
    expect(indices, name).toBe(matter.primitiveCount);
    const floats = writePrimitiveFloats.mock.calls.reduce((sum, [length]) => sum + length, 0);
    expect(floats, name).toBe(matter.primitives.length);
    const layout = valueOf(computeBinLayout(640, 360, 16, matter.primitiveCount, matter.generalCount, 128 << 20));
    const plan = planBinDispatches(layout);

    const packed = valueOf(packLightScene(shot.scene, shot.view, 128 << 20, 16));
    let maxTileGeneral = 0;
    let maxPixelSlots = 0;
    let totalCoalescedSaved = 0;
    let litPixelsWithPoints = 0;
    for (let t = 0; t < packed.tileCount; t++) {
      maxTileGeneral = Math.max(maxTileGeneral, packed.tileData[4 * t + 2]! + packed.tileData[4 * t + 3]!);
    }
    for (let p = 0; p < 640 * 360; p++) {
      const slots = packed.tileData[packed.pxInfoOffset + p]! & 0xf;
      if (slots > 0) litPixelsWithPoints++;
      maxPixelSlots = Math.max(maxPixelSlots, slots);
      totalCoalescedSaved += packed.coalescedSaved[p]!;
    }
    console.log(`Seed 1 640x360 [${name}]:`, {
      volumes: shot.scene.volumes.length,
      prims: matter.primitiveCount,
      generalCandidates: matter.generalCount,
      maxTileGeneral,
      maxPixelSlots,
      litPixelsWithPoints,
      totalCoalescedSaved,
      binDispatches: plan.totalDispatches,
    });
    expect(maxPixelSlots, `${name} max slots/px`).toBeLessThanOrEqual(MAX_PIXEL_POINT_SLOTS);
    expect(plan.totalDispatches, `${name} bin dispatches`).toBeGreaterThanOrEqual(8);
    expect(plan.totalDispatches, `${name} bin dispatches bounded`).toBeLessThan(64);
  }
  writePrimitiveFloats.mockRestore();
  writePrimitiveIndex.mockRestore();
}, 120000);

it('verifies dispatch chunk bounds across every pass up to 4K and 200k primitives, plus analytical disc area flux conservation', () => {
  expect(PASS_WORK_BOUNDS.length).toBe(34);
  const layout = valueOf(computeBinLayout(3840, 2160, 16, 200_000, 12_000, 512 << 20));
  const plan = planBinDispatches(layout);
  assertCoversExactRange(plan.clearMeta, layout.metaWideBase, MAX_META_WORDS_PER_DISPATCH, 'clearMeta');
  assertCoversExactRange(plan.clearSlots, layout.maxPtSlots, MAX_PRIMS_PER_DISPATCH, 'clearSlots');
  assertCoversExactRange(plan.project, layout.primCount, MAX_PRIMS_PER_DISPATCH, 'project');
  assertCoversExactRange(plan.allocTiles, layout.tileCount, MAX_PRIMS_PER_DISPATCH, 'allocTiles');
  assertCoversExactRange(plan.allocPixels, layout.pixelCount, MAX_PIXELS_PER_DISPATCH, 'allocPixels');
  assertCoversExactRange(plan.scatterDirect, layout.primCount, MAX_PRIMS_PER_DISPATCH, 'scatterDirect');
  assertCoversExactRange(plan.accumSlices, layout.primCount, MAX_PRIMS_PER_DISPATCH, 'accumSlices');
  assertCoversExactRange(plan.finalizePixels, layout.pixelCount, MAX_PIXELS_PER_DISPATCH, 'finalizePixels');

  for (const wideChunk of [...plan.countWide, ...plan.scatterWide]) {
    expect(wideChunk.count).toBeLessThanOrEqual(MAX_WIDE_PER_DISPATCH);
    expect(wideChunk.auxCount).toBeLessThanOrEqual(MAX_TILES_PER_WIDE_DISPATCH);
    expect(wideChunk.groupsX).toBe(wideChunk.auxCount);
    expect(wideChunk.groupsX).toBeLessThanOrEqual(65_535);
  }

  const rows = planRowDispatches(3840, 2160);
  let rowCursor = 0;
  for (const r of rows) {
    expect(r.rowStart).toBe(rowCursor);
    expect(r.rowCount * 3840).toBeLessThanOrEqual(MAX_PIXELS_PER_DISPATCH + 3840 * 32);
    rowCursor += r.rowCount;
  }
  expect(rowCursor).toBe(2160);

  for (const r of [0.35, 0.9, 1.333, 3.7, 12.4]) {
    for (const [ux, uy] of [[5.5, 5.5], [5.13, 5.87], [5.0, 5.0]] as const) {
      let sum = 0;
      const x0 = Math.floor(ux - r), x1 = Math.floor(ux + r) + 1;
      const y0 = Math.floor(uy - r), y1 = Math.floor(uy + r) + 1;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          sum += discPixelArea(ux - x, uy - y, r);
        }
      }
      expect(sum / (Math.PI * r * r)).toBeCloseTo(1, 10);
    }
  }
});

it('counts and names every entry that finds no room, and never lets a crowd push a body out', () => {
  const view = { width: 160, height: 144, focalPx: 90 }, scene = new LightScene(view, visibleBands, channels), crowd = 40;
  for (let i = 0; i < crowd; i++) scene.add({ kind: 'volume', address: 'smoke' + i, shape: { type: 'sphere', centreM: [0, 0, 1], radiusM: 20 + i }, emissionWm3Sr: [1e-3, 1e-3, 1e-3], extinctionPerM: [0, 0, 0], scatteringWm3Sr: [0, 0, 0] });
  scene.add({ kind: 'custom-volume', address: 'water', frame: 0, unitM: 1, hookId: 3, least: [-5, -5, -5], edge: 10, params: [1, 2, 3, 4], blocks: [] });
  const roomy = runGpuBinOnly(scene, { tilePx: 16 }), { tileCount } = roomy.layout, all = tileCount * (crowd + 1), room = 1000;
  const totals = (binned: ReturnType<typeof runGpuBinOnly>) => binned.tileMeta.subarray(4 * tileCount, 4 * tileCount + BIN_TOTAL_WORDS);
  expect(lightLost(totals(roomy), roomy.layout)).toEqual({ entries: 0, points: 0, cutRays: 0, fullRays: 0 });
  expect(totals(roomy)[0]! - 4 * tileCount).toBe(all);
  const crowded = runGpuBinOnly(scene, { tilePx: 16, room });
  expect(lightLost(totals(crowded), crowded.layout)).toEqual({ entries: all - room, points: 0, cutRays: 0, fullRays: 0 });
  const { customFirst, customCount, primitives } = crowded.matter, words = new Uint32Array(primitives.buffer, primitives.byteOffset, primitives.length);
  expect(customCount).toBe(1);
  expect(words[4 * (customFirst + 1) + 2]).toBe(3);
  expect([...primitives.subarray(4 * (customFirst + 2), 4 * (customFirst + 3))]).toEqual([1, 2, 3, 4]);
  const faults = ['another'];
  tellLost(faults, { entries: 5, points: 0, cutRays: 0, fullRays: 0 });
  tellLost(faults, { entries: 7, points: 2, cutRays: 4, fullRays: 5 });
  expect(faults).toEqual(['another', 'Light left out for want of room: 7 entries in the lists of the tiles and 2 points in the pixels and the end of 4 rays that took all their steps and the farther lights of 5 rays']);
  expect(cutAlone(faults[1]!)).toBeUndefined();
  tellLost(faults, { entries: 0, points: 0, cutRays: 1, cutAt: { x: 12, y: 7 }, fullRays: 0 });
  expect(cutAlone(faults[1]!)).toEqual({ rays: 1, pixel: '12 7' });
  expect(cutAlone(faults.join('\n'))).toBeUndefined();
  tellLost(faults, { entries: 0, points: 0, cutRays: 0, fullRays: 0, unsound: { pixels: 9, x: 350, y: 30 } });
  tellLost(faults, { entries: 0, points: 0, cutRays: 0, fullRays: 0, unsound: { pixels: 3, x: 34, y: 82 } });
  expect(faults).toEqual(['another', 'Light that is infinite or no number: 3 pixels, one at 34 82']);
  tellLost(faults, { entries: 0, points: 0, cutRays: 0, fullRays: 0 });
  expect(faults).toEqual(['another']);
}, 60000);

it('tells the developer when a strip of 32 rows holds more pixels than its caller allows, and keeps quiet when it does not', () => {
  const told = vi.spyOn(console, 'error').mockImplementation(() => {});
  planRowDispatches(1920, 1080, { pixels: 65_536, of: 'a pass that fits' });
  planRowDispatches(3840, 2160);
  planRowDispatches(1920, 20, { pixels: 40_000, of: 'a low picture' });
  expect(told).not.toHaveBeenCalled();
  const strips = planRowDispatches(3840, 2160, { pixels: 65_536, of: 'a pass that does not' });
  planRowDispatches(2560, 1440, { pixels: 65_536, of: 'a pass that does not' });
  expect(strips[0]).toEqual({ rowStart: 0, rowCount: 32 });
  expect(told.mock.calls).toEqual([['A pass of a pass that does not holds more pixels than its limit allows.\n122880 where 65536 are allowed, at 3840 x 2160']]);
  told.mockRestore();
});

it.each([[640, 384], [1920, 1080], [3840, 2160]])('takes the squares of light at %i x %i in pieces that hold each row once, as large as a piece of any other pass or one workgroup high', (width, height) => {
  const pieces = pullPieces(width, height), [across, down] = pullSizes(width, height)[0]!;
  expect(pieces.reduce((next, { rowStart, rowCount }) => rowStart === next ? next + rowCount : NaN, 0)).toBe(down);
  for (const { rowCount } of pieces) expect(256 * across! * rowCount <= MAX_PIXELS_PER_DISPATCH || rowCount <= 8).toBe(true);
});
