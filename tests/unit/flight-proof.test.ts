import { describe, expect, it } from 'vitest';
import {
  cameraEye,
  cameraFocalPx,
  cameraPlace,
  defaultCamera,
  jumped,
} from '../../src/core/camera';
import { PC_PER_KM, convert } from '../../src/core/frames';
import { TOP_SCALES, gasScaleM } from '../../src/photometric/body/air';
import { fromEye, viewAxes } from '../../src/photometric/body/frame';
import { reads, TEXEL_PX, type GroundView } from '../../src/photometric/body/land/ask';
import { choose, type Read } from '../../src/photometric/body/land/choose';
import {
  CELLS,
  DEEPEST,
  STORE,
  direction,
  faceOf,
  finestLevel,
  neighboursOf,
  type CubePatch,
  texelM,
} from '../../src/photometric/body/land/cube';
import { cross, unit } from '../../src/photometric/body/land/noise';
import type { Page } from '../../src/photometric/body/land/page';
import { sheet, world as makeWorld } from '../../src/photometric/body/land/relief';
import { LandStore, cellsOf } from '../../src/photometric/body/land/store';
import { PageTable, type PageName } from '../../src/photometric/body/land/table';
import type { V3 } from '../../src/photometric/body/light';
import { systemFrames, twoSuns } from '../../src/photometric/body/scene';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/photometric/milky-way';
import { flightFrames } from '../../src/photometric/scene/frames';
import { createFlightPath, type FlightStage } from '../../src/proof/flight-path';
import { place } from '../body/poses';

function cpuCard(): GPUDevice {
  Object.assign(globalThis, {
    GPUTextureUsage: { TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 },
    GPUBufferUsage: { STORAGE: 128, COPY_DST: 8, UNIFORM: 64 },
  });
  const noop = () => {};
  return {
    createTexture: ({ size: [width, height, depthOrArrayLayers] }: { size: number[] }) => ({
      width,
      height,
      depthOrArrayLayers,
      createView: () => ({}),
      destroy: noop,
    }),
    createBuffer: ({ size }: { size: number }) => ({ size, destroy: noop }),
    createSampler: () => ({}),
    createCommandEncoder: () => ({ copyTextureToTexture: noop, finish: () => ({}) }),
    queue: { writeTexture: noop, writeBuffer: noop, submit: noop },
  } as unknown as GPUDevice;
}

const TILE_WORDS = STORE * STORE;
function makeWorldReliefSampler(land: NonNullable<ReturnType<typeof twoSuns>['spheres'][number]['land']>, radiusM: number) {
  const w = makeWorld(land, radiusM);
  const samples = new Map<string, number>();
  function node(face: number, level: number, x: number, y: number) {
    const finest = finestLevel(radiusM), scale = 2 ** (finest - level);
    const key = patchKey(face, finest, x * scale, y * scale);
    let h = samples.get(key);
    if (h === undefined) {
      h = sheet(w, face, finest, x * scale, y * scale, 1, 1).h[0]!;
      samples.set(key, h);
    }
    return h;
  }
  const tile = new Uint8Array(4 * TILE_WORDS);
  const heights = new Float32Array(2 * TILE_WORDS);
  const cache = new Map<string, Page>();
  return (face: number, level: number, i: number, j: number): Page => {
    const key = `${face}/${level}/${i}/${j}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const heightsM = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([x, y]) =>
      node(face, level, (i + x!) * CELLS, (j + y!) * CELLS));
    const lowM = Math.min(...heightsM), highM = Math.max(...heightsM);
    const page: Page = {
      height: heights,
      share: tile,
      state: tile,
      cover: tile,
      horizon: new Int8Array(0),
      midM: (lowM + highM) / 2, lowM, highM,
      steepest: (highM - lowM) / (CELLS * texelM(radiusM, level)),
      names: [0, 1, 2, 3, 4],
      rest: new Float32Array(8),
    };
    cache.set(key, page);
    return page;
  };
}

const patchKey = (face: number, level: number, i: number, j: number) => `${face}/${level}/${i}/${j}`;

function verifyQuadtreePartition(reads: readonly Read[]) {
  const nodes = new Set<string>(), leafSet = new Set<string>(), leaves: PageName[] = [];
  const key = (n: CubePatch) => patchKey(n.face, n.level, n.i, n.j);
  const parent = (n: CubePatch) => patchKey(n.face, n.level - 1, n.i >> 1, n.j >> 1);
  for (const { name } of reads) {
    const k = key(name);
    if (nodes.has(k)) throw Error('Repeated page ' + k);
    if (name.level && !nodes.has(parent(name))) throw Error('Orphan ' + k);
    nodes.add(k);
  }
  const area = Array<number>(6).fill(0);
  for (const { name: n } of reads) {
    let childCount = 0;
    for (let q = 0; q < 4; q++) {
      if (nodes.has(patchKey(n.face, n.level + 1, 2 * n.i + (q & 1), 2 * n.j + (q >> 1)))) childCount++;
    }
    if (childCount === 4) continue;
    if (childCount !== 0) throw Error('Partial split ' + key(n));
    leaves.push(n);
    leafSet.add(key(n));
    area[n.face]! += 4 ** (DEEPEST - n.level);
  }
  expect(area).toEqual(Array(6).fill(4 ** DEEPEST));
  let maxJump = 0;
  for (const leaf of leaves) {
    for (const nb of neighboursOf(leaf.face, leaf.level, leaf.i, leaf.j)) {
      if (nodes.has(key(nb))) continue;
      if (!leafSet.has(parent(nb))) throw Error('Unbalanced edge ' + key(leaf) + ' to ' + key(nb));
      maxJump = 1;
    }
  }
  return { leaves, maxJump };
}

function leafAtDirection(leaves: readonly PageName[], dir: V3): PageName {
  const { face, u, v } = faceOf(dir);
  const matches = leaves.filter(p => {
    if (p.face !== face) return false;
    const n = 2 ** p.level;
    const u0 = (2 * p.i) / n - 1, u1 = (2 * (p.i + 1)) / n - 1;
    const v0 = (2 * p.j) / n - 1, v1 = (2 * (p.j + 1)) / n - 1;
    return u >= u0 && (u < u1 || u === 1 && u1 === 1) && v >= v0 && (v < v1 || v === 1 && v1 === 1);
  });
  expect(matches.length).toBe(1);
  return matches[0]!;
}

function shaderSpotSinglePrecision(cells: Float32Array, n: V3, off: V3, level: number) {
  const f = Math.fround;
  const words = new Int32Array(cells.buffer);
  const p = n.map((x, k) => f(f(x) + off[k]!)) as V3;
  const m = p.map(Math.abs);
  const a = m[0]! >= m[1]! && m[0]! >= m[2]! ? 0 : m[1]! >= m[2]! ? 1 : 2;
  const b = (a + 1) % 3, c = (a + 2) % 3;
  const way = p[a]! < 0 ? -1 : 1;
  const o = cells.subarray(4 * a, 4 * a + 4);
  const at = 12 + 4 * (3 * level + a);
  const near = o[3] === way;
  const out: number[] = [];
  [b, c].forEach((q, k) => {
    if (near) {
      const du = f(f(off[q]! - f(f(o[k]! * way) * off[a]!)) / m[a]!);
      const g = f(cells[at + 2 + k]! + f(du * 2 ** (level - 1)));
      const w = Math.floor(g);
      out.push(words[at + k]! + w, f(g - w));
    } else {
      const g = f(f(f(f(p[q]! / m[a]!) + 1) * 0.5) * 2 ** level);
      const w = Math.floor(g);
      out.push(w, f(g - w));
    }
  });
  return { face: 2 * a + Number(way < 0), i: out[0]! + out[1]!, j: out[2]! + out[3]!, near };
}

describe('cube-sphere neighbour topology', () => {
  it('does not widen a fine patch sideways when its height limits come from an ancestor', () => {
    const view: GroundView = { eye: [0, 0, 1000], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], focalPx: 1000, widthPx: 1000, heightPx: 1000 };
    const patch = { mid: unit([0.001, 0, 1]), reach: 0.01, low: -5, high: 5 };
    expect(reads(view, 1000, -5, 1, patch, 0.0001)).toBe(false);
    expect(reads(view, 1000, -5, 1, { ...patch, mid: [0, 0, 1] }, 0.0001)).toBe(true);
  });

  it('maps every intra-face and cross-face edge symmetrically with exact 3D seam coincidence', () => {
    for (const level of [0, 1, 2, 4]) {
      const n = 2 ** level;
      for (let face = 0; face < 6; face++) {
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            const nbs = neighboursOf(face, level, i, j);
            expect(nbs).toHaveLength(4);

            nbs.forEach((nb, side) => {
              const back = neighboursOf(nb.face, nb.level, nb.i, nb.j);
              expect(back.some(b => b.face === face && b.level === level && b.i === i && b.j === j)).toBe(true);

              const uMid = (2 * (i + 0.5)) / n - 1;
              const vMid = (2 * (j + 0.5)) / n - 1;
              const edgeDir =
                side === 0
                  ? direction(face, (2 * i) / n - 1, vMid)
                  : side === 1
                    ? direction(face, (2 * (i + 1)) / n - 1, vMid)
                    : side === 2
                      ? direction(face, uMid, (2 * j) / n - 1)
                      : direction(face, uMid, (2 * (j + 1)) / n - 1);

              const nbUmid = (2 * (nb.i + 0.5)) / n - 1;
              const nbVmid = (2 * (nb.j + 0.5)) / n - 1;
              const edgeMidFromNb = [
                direction(nb.face, (2 * nb.i) / n - 1, nbVmid),
                direction(nb.face, (2 * (nb.i + 1)) / n - 1, nbVmid),
                direction(nb.face, nbUmid, (2 * nb.j) / n - 1),
                direction(nb.face, nbUmid, (2 * (nb.j + 1)) / n - 1),
              ];
              const minDist = Math.min(
                ...edgeMidFromNb.map(m => Math.hypot(m[0] - edgeDir[0], m[1] - edgeDir[1], m[2] - edgeDir[2])),
              );
              expect(minDist).toBeLessThan(1e-12);
            });
          }
        }
      }
    }
  });

  it('prunes atomic 4-sibling splits without holes, overlaps, or >1 jumps even when `most` is not 2 mod 4', () => {
    const table = new PageTable(3600);
    const heights = { low: new Float32Array(3600).fill(-0.4), high: new Float32Array(3600).fill(0.9) };
    for (let face = 0; face < 6; face++) table.take({ ball: 0, face, level: 0, i: 0, j: 0 }, 1, true);
    const n = unit([-0.72, 0.52, 0.46]);
    const east = unit(cross([0, 0, 1], n));
    const back = unit(n.map((x, k) => x * Math.sin(0.2) - east[k]! * Math.cos(0.2)) as V3);
    const right = unit(cross(n, back));
    const down = unit(cross(back, right)).map(x => -x) as V3;
    const view: GroundView = {
      eye: n.map(x => x * (3389.5 + 0.002)) as V3,
      axes: [right, down, back],
      focalPx: 1080 / (2 * Math.tan(Math.PI / 6)),
      widthPx: 1920,
      heightPx: 1080,
    };

    for (const most of [500, 501, 502, 503, 1200, 3312]) {
      const chosen = choose(table, heights, 0, 3389.5, [view], TEXEL_PX, most);
      expect(chosen.length).toBeLessThanOrEqual(most);
      expect((chosen.length - 6) % 4).toBe(0);
      const { maxJump } = verifyQuadtreePartition(chosen);
      expect(maxJump).toBeLessThanOrEqual(1);
    }
  });
});

describe('unbroken flight proof from galaxy to 100 m ground walk', () => {
  it('crosses a face seam on foot without a camera cut and covers 100 m on the sphere', () => {
    const path = createFlightPath(), camera = path.createCamera();
    let last: V3 | undefined, metres = 0;
    const faces = new Set<number>(), cuts: number[] = [];
    for (let i = 0; i <= path.totalFrames; i++) {
      const before = structuredClone(camera);
      const step = path.step(camera, i);
      if (i && jumped(before, camera, path.frames())) cuts.push(i);
      if (i < path.descentFrames) continue;
      const p = step.underGround;
      faces.add(faceOf(p).face);
      if (last) metres += path.world.radiusM * Math.asin(Math.hypot(...cross(last, p)));
      last = p;
    }
    expect(cuts).toEqual([]);
    expect(faces.size).toBe(2);
    expect(metres).toBeCloseTo(100, 5);
  });

  it('flies continuously by the clock through every stage and frame with zero cuts, balanced gap-free patches, monotonic approach detail, and bounded counts', () => {
    const path = createFlightPath({
      fps: 30,
      descentFrames: 180,
      walkFrames: 180,
      walkMetres: 100,
      eyeHeightM: 1.7,
      width: 1920,
      height: 1080,
    });
    const samplePage = makeWorldReliefSampler(path.world.land!, path.world.radiusM);
    const store = new LandStore(
      cpuCard(),
      [path.world],
      () => {},
      {
        layers: 4,
        make: job => samplePage(job.face, job.level, job.i, job.j),
      },
    );

    const cam = path.createCamera();
    let prevCam = structuredClone(cam);
    const stagesSeen: FlightStage[] = [];
    const framesSeen: string[] = [];

    const drops = [];
    let prevHeightM = Infinity;
    let prevDeepest = -1, prevUnder = -1;
    let prevMetricThreshold = Infinity;
    let maxPagesRead = 0;
    let maxPagesHeld = 0;
    let maxLeafPatches = 0;
    let crossFaceSplitsChecked = 0;

    for (let i = 0; i <= path.totalFrames; i++) {

      const info = path.step(cam, i);
      const frames = path.frames();

      if (info.stage === 'planet orbit' || info.stage === 'atmosphere') {
        const top = TOP_SCALES * gasScaleM(path.world.air!, path.world.gravity!);
        expect(info.distanceToGroundM + info.terrainM <= top).toBe(info.stage === 'atmosphere');
      }
      if (stagesSeen.at(-1) !== info.stage) stagesSeen.push(info.stage);
      if (framesSeen.at(-1) !== info.frameId) framesSeen.push(info.frameId);

      if (i > 0) {
        expect(jumped(prevCam, cam, frames), `frame ${i} jumped`).toBe(false);
      }
      prevCam = structuredClone(cam);

      store.update(path.scene, cam, frames, i === 0 ? Infinity : 1 / path.fps, true);
      expect(store.pendingPages).toBe(0);
      if (i === 0) expect(store.ready).toBe(true);

      expect(store.made.read).toBeGreaterThanOrEqual(6);
      expect(store.made.read).toBeLessThanOrEqual(3312);
      expect(store.made.held).toBeLessThanOrEqual(3600);
      expect(store.table.faults.refused).toBe(0);
      maxPagesRead = Math.max(maxPagesRead, store.made.read);
      maxPagesHeld = Math.max(maxPagesHeld, store.made.held);

      const ground = path.groundFrame();
      const k = ground.unitPc / PC_PER_KM;
      const gView: GroundView = {
        eye: convert(cameraPlace(cam, frames), ground).offset.map(x => x * k) as V3,
        axes: viewAxes(cam, frames, ground) as [V3, V3, V3],
        focalPx: cameraFocalPx(cam),
        widthPx: cam.width,
        heightPx: cam.height,
      };
      const own = store as unknown as {
        heightsOf(g: unknown): Parameters<typeof choose>[1];
        grounds: { row: number }[];
      };
      const currentReads = choose(
        store.table,
        own.heightsOf(own.grounds[0]),
        0,
        path.world.radiusM / 1e3,
        [gView],
        store.made.texelPx,
        3312,
        finestLevel(path.world.radiusM),
      );
      const { leaves, maxJump } = verifyQuadtreePartition(currentReads);
      expect(maxJump).toBeLessThanOrEqual(1);
      maxLeafPatches = Math.max(maxLeafPatches, leaves.length);

      const hist = new Uint32Array(DEEPEST + 1);
      for (const leaf of leaves) hist[leaf.level]!++;
      expect([...store.patchesByLevel!], `frame ${i}`).toEqual([...hist]);

      const underLeaf = leafAtDirection(leaves, info.underGround);
      const farLeaf = leafAtDirection(leaves, info.underGround.map(x => -x) as V3);
      expect(underLeaf.level).toBeGreaterThanOrEqual(farLeaf.level);

      if (leaves.some(l => l.level >= 8 && (l.i === 0 || l.j === 0 || l.i === 2 ** l.level - 1 || l.j === 2 ** l.level - 1))) {
        crossFaceSplitsChecked++;
      }

      const deepestNow = Math.max(...leaves.map(l => l.level));
      const focal = cameraFocalPx(cam);

      if (i <= path.descentFrames) {
        expect(info.distanceToGroundM).toBeLessThan(prevHeightM);

        expect(deepestNow, `frame ${i} deepest dropped`).toBeGreaterThanOrEqual(prevDeepest);
        if (underLeaf.level < prevUnder) drops.push({ i, height: info.distanceToGroundM, prevUnder, under: underLeaf.level, deepestNow, texelPx: store.made.texelPx });
        prevUnder = underLeaf.level;
        const metricThreshold = (store.made.texelPx / focal) * info.distanceToGroundM;
        expect(metricThreshold).toBeLessThanOrEqual(prevMetricThreshold * (1 + 1e-6));
        prevHeightM = info.distanceToGroundM;
        prevDeepest = deepestNow;
        prevMetricThreshold = metricThreshold;
      } else {
        expect(info.distanceToGroundM).toBeCloseTo(1.7, 5);
        expect(deepestNow).toBeGreaterThanOrEqual(23);
      }
    }

    expect(drops).toEqual([]);
    expect(stagesSeen).toEqual([
      'galaxy outside',
      'into disc',
      'star system',
      'planet orbit',
      'atmosphere',
      'ground',
      'walk',
    ]);

    expect(framesSeen).toEqual(['scene', 'two-suns', 'two-suns/world', 'two-suns/world/ground']);

    expect(prevDeepest).toBeGreaterThanOrEqual(23);
    expect(crossFaceSplitsChecked).toBeGreaterThan(20);
    expect(maxLeafPatches).toBeLessThanOrEqual(2500);
    expect(maxPagesRead).toBeLessThanOrEqual(3312);
    expect(maxPagesHeld).toBeLessThanOrEqual(3600);

    for (let k = 0; k < 40 && !store.ready; k++) {
      store.update(path.scene, cam, path.frames(), 1 / 30, true);
    }
    expect(store.ready, JSON.stringify({ made: store.made, faults: store.table.faults, pending: store.pendingPages })).toBe(true);
    store.destroy();

    const endStep = path.step(path.createCamera(), path.totalFrames);
    expect(endStep.walkedM).toBeCloseTo(100, 9);

    const camA = path.createCamera();
    for (let i = 0; i <= 250; i++) path.step(camA, i);
    const pathB = createFlightPath({ fps: 30, descentFrames: 180, walkFrames: 180 });
    const camB = pathB.createCamera();
    const stepB = pathB.step(camB, 250);
    expect(stepB.moment).toBe(path.scene.time);
    expect(convert(cameraPlace(camA, path.frames()), path.groundFrame()).offset[0]).toBeCloseTo(
      convert(cameraPlace(camB, pathB.frames()), pathB.groundFrame()).offset[0],
      9,
    );

  }, 60000);

  it('prevents detail regression on slow micro-approaches right at the store capacity threshold', () => {
    const scene = twoSuns();
    const k = MILKY_WAY_KPC_PER_UNIT;
    const frames = flightFrames(k, systemFrames(scene));
    const W = scene.spheres.find(s => s.id === 'world')!;
    const samplePage = makeWorldReliefSampler(W.land!, W.radiusM);
    const store = new LandStore(cpuCard(), [W], () => {}, {
      layers: 4,
      make: job => samplePage(job.face, job.level, job.i, job.j),
    });
    const n = unit([0.31, -0.52, 0.79]);
    const east = unit(cross([0, 0, 1], n));
    const cam = defaultCamera(3024, 1890);

    const setAtHeight = (hM: number) => {
      Object.assign(
        cam,
        defaultCamera(3024, 1890),
        place(
          scene,
          k,
          n.map((x, i) => W.position[i]! + x * (W.radiusM + hM)) as V3,
          east.map((x, i) => x * Math.cos(0.4) - n[i]! * Math.sin(0.4)) as V3,
          n,
          60,
        ),
      );
    };

    setAtHeight(1200);
    store.update(scene, cam, frames, Infinity);
    let lastDeepest = store.made.deepest;
    let lastScale = store.made.texelPx * 1200;

    let h = 1200;
    for (let step = 1; step <= 80; step++) {
      h *= 0.9985;
      setAtHeight(h);
      store.update(scene, cam, frames, 1 / 60);
      expect(store.made.deepest).toBeGreaterThanOrEqual(lastDeepest);
      expect(store.made.texelPx * h).toBeLessThanOrEqual(lastScale * (1 + 1e-4));
      lastDeepest = store.made.deepest;
      lastScale = store.made.texelPx * h;
    }
    store.destroy();
  });

  it('keeps camera-relative positions free of jitter down to well under 1 millimetre at the ground across spin and 100 m walk', () => {
    const path = createFlightPath({
      fps: 30,
      descentFrames: 180,
      walkFrames: 180,
      walkMetres: 100,
      eyeHeightM: 1.7,
    });
    const cam = path.createCamera();
    for (let i = 0; i <= path.descentFrames; i++) path.step(cam, i);

    const R = path.world.radiusM;
    let worstFrameRelativeErrM = 0;
    let worstShaderSinglePrecisionErrM = 0;
    const cells = new Float32Array(12 + 12 * (DEEPEST + 1));
    const f = Math.fround;

    for (let i = path.descentFrames; i <= path.totalFrames; i++) {
      path.step(cam, i);
      const frames = path.frames();
      const ground = path.groundFrame();
      const eyeGround = convert(cameraPlace(cam, frames), ground).offset as V3;
      const eyeRadial = Math.hypot(...eyeGround);
      const N = eyeGround.map(x => x / eyeRadial) as V3;
      const tangent = unit(cross([0, 0, 1], N));

      const alpha = 5 / R;
      const landmarkDir = unit(N.map((x, k) => x * Math.cos(alpha) + tangent[k]! * Math.sin(alpha)) as V3);
      const terrain = frames.solid!.find(s => s.ground.id === ground.id)!.height!(landmarkDir);
      const landmarkRadius = R + terrain;
      const landmarkGround: V3 = landmarkDir.map(x => x * landmarkRadius) as V3;
      const trueRelGround: V3 = [
        landmarkGround[0] - eyeGround[0],
        landmarkGround[1] - eyeGround[1],
        landmarkGround[2] - eyeGround[2],
      ];
      const trueDistM = Math.hypot(...trueRelGround);

      const landmarkInSystem = convert({ frame: ground, cell: [0, 0, 0], offset: landmarkGround }, path.scene.frame).offset as V3;
      const viewRelKm = fromEye(path.scene, cam, frames)(landmarkInSystem);
      viewAxes(cam, frames, ground).forEach((axis, k) => {
        const projected = axis.reduce((m, x, j) => m + x * trueRelGround[j]!, 0);
        worstFrameRelativeErrM = Math.max(worstFrameRelativeErrM, Math.abs(viewRelKm[k]! * 1e3 - projected));
      });
      const viewDistM = Math.hypot(...viewRelKm) * 1e3;
      worstFrameRelativeErrM = Math.max(worstFrameRelativeErrM, Math.abs(viewDistM - trueDistM));

      cellsOf(N, cells);
      const aboveKm = (eyeRadial - R) / 1e3;
      const aKm = terrain / 1e3;
      const rayVecKm: V3 = trueRelGround.map(x => x / 1e3) as V3;
      const vKm = f(Math.hypot(...rayVecKm));
      const wayF32 = rayVecKm.map(x => f(x / Math.hypot(...rayVecKm))) as V3;
      const rKmF32 = f(f(R / 1e3) + f(aKm));
      const offF32 = N.map((x, k) => f(f(f(f(x) * f(f(aboveKm) - f(aKm))) + f(wayF32[k]! * vKm)) / rKmF32)) as V3;

      const got = shaderSpotSinglePrecision(cells, N, offF32, DEEPEST);
      const want = faceOf(landmarkDir);
      expect(got.face).toBe(want.face);
      {
        const texelWidthM = texelM(R, DEEPEST);
        const errTexels =
          CELLS *
          Math.max(
            Math.abs(got.i - ((want.u + 1) * 2 ** DEEPEST) / 2),
            Math.abs(got.j - ((want.v + 1) * 2 ** DEEPEST) / 2),
          );
        worstShaderSinglePrecisionErrM = Math.max(worstShaderSinglePrecisionErrM, errTexels * texelWidthM);
      }

      expect(Math.hypot(...cameraEye(cam))).toBeGreaterThan(1.5);
    }

    expect(worstFrameRelativeErrM).toBeLessThan(1e-4);
    expect(worstShaderSinglePrecisionErrM).toBeLessThan(1e-4);
  });
});
