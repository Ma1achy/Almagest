import { expect, it, vi } from 'vitest';
import { cameraEye, cameraFocalPx, defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { positionAt, childFrame, convert, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { qmul } from '../../../../../src/core/math/vec';
import { VtTree } from '../../../../../src/engine/render/volume/tree/index';
import { VtResidency, type Vector3, type VtContent } from '../../../../../src/engine/render/volume/tree/residency';
import { VT_BUDGET, VT_CONTENT_CAP } from '../../../../../src/engine/render/volume/scene/index';
import { TreeFrame, TreeMotion } from '../../../../../src/engine/render/volume/tree/frame';
import { treeBudget } from '../../../../../src/engine/render/volume/tree/budget';
import { debugTree, treePicture, wholeTree } from '../../../../../src/engine/render/volume/scene/look';
import { treeUse } from '../../../../../src/engine/render/views/debug/overlay.dev';
import { gasDiscsOf } from '../../../../../src/engine/render/volume/light/galaxy-midplanes';
import { FlatTree } from '../../../../../src/engine/render/volume/tree/content';
import { placedFrame } from '../../../../../src/engine/render/volume/scene/origin';
import { generateProceduralSplats } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { VtNodeWord } from '../../../../../src/engine/render/volume/layout';
import { visitCells, walkOctree, type CellWindow } from '../../../../../src/universe/web/octree';
import { starCells } from '../../../../../src/makers/cosmos/galaxy/subsystems/stars/star-cells';
import { VT_IDENTITY } from '../../../../../src/makers/cosmos/galaxy/scene/placement';
import { vtRootLevel } from '../../../../../src/universe/web/lattice';
import { sunPose } from '../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { findScenario } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import { buildGalaxyStructureContext } from '../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { CameraStarfieldRefiner } from '../../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { projectedFraction, stellarView } from '../../../../../src/engine/render/camera/flight/stellar';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word } from '../../../../../src/makers/cosmos/galaxy/types';

const ctx = buildGalaxyStructureContext(findScenario('milky_way')!.params);
const kpcPerUnit = ctx.gas!.tables.kpcPerUnit;
const base = defaultCamera(1280, 860);
const inside: CameraState = { ...base, ...sunPose(0, 0, 40), nearClip: .00015 };
const galaxy = childFrame(universeFrame(), { id: 'disc', kind: 'galaxy', unitPc: kpcPerUnit * 1000 });
const body = childFrame(galaxy, { id: 'ground', kind: 'body', unitPc: PC_PER_KM, offset: inside.flyPos });
const ground = positionAt(body, [0, 0, 6371.002]);
const flyPos = convert(ground, galaxy).offset;
const views: CameraState[] = [
  { ...base, mode: 'orbit', orbitDistance: 5, inclDeg: 22 },
  inside, { ...inside, flyPos, place: { at: ground, flyPos }, fovYDeg: 6 },
  { ...base, mode: 'orbit', orbitDistance: 9, inclDeg: 0, zoom: .65 },
];

function scene(count: number, room?: number) {
  const tree = new VtTree(room);
  let slots = 0;
  const pool: VtResidency['pool'] = { alloc: (group: 'dust', flat: boolean) => {
    if (slots >= VT_BUDGET.dustSlots * 3) return null;
    return { group, flat, slot: Math.floor(slots / 3), sub: slots++ % 3 };
  },
    get dustUsed() { return Math.ceil(slots / 3); },
    free() { expect.fail('Keep the single selection in its allocated slots'); },
  };
  const res = new VtResidency(tree, pool, 10);
  const content: VtContent[] = [];
  for (let i = 0; i < count; i++) {
    tree.addSystem({ rotation: [1,0,0,0,1,0,0,0,1], scale: 1, translation: [([0,-3,3])[i]!,0,0],
      aabbLo: [-5,-5,-1.15], aabbHi: [5,5,1.15], rootLevel: vtRootLevel(5), maxLevel: 10, kpcPerUnit, tableRow: i, eyeRow: i });
    content.push({ level: () => VT_CONTENT_CAP, holds: (lo, edge) => lo[2] < 1.15 && lo[2] + edge > -1.15, full: () => false });
  }
  const places = content.map((_, i) => ({ ...VT_IDENTITY, centre: [-tree.systems[i]![12]!,0,0] as Vector3 }));
  const frames = places.map((p, i) => placedFrame(galaxy, p, 'scene/' + i));
  return { tree, res, content, places, frames };
}

function fingerprint(...arrays: (Float32Array | Uint32Array)[]) {
  let h = 2166136261;
  for (const a of arrays) for (const x of new Uint32Array(a.buffer, a.byteOffset, a.length)) h = Math.imul(h ^ x, 16777619);
  return (h >>> 0).toString(16);
}

it('keeps the ordered stars, weights and brick words of four moving views', () => {
  const records = new Float32Array(76000 * stride), weights = new Float32Array(76000);
  const cuts = views.map((camera, i) => {
    const sc = scene(i === 3 ? 3 : 1), { tree } = sc, cut = new TreeFrame();
    const velocity: Vector3 = [0,0,0];
    const stars = new CameraStarfieldRefiner();
    stars.setWorkerContext('disc', ctx);
    const poses = [camera, { ...camera, azDeg: camera.azDeg + .25, flyQuat: sunPose(.25, 0).flyQuat }];
    const picture = (frame: number, cam = poses[frame % 2]!) => {
      const stats = stars.updateDynamicOctree(stellarView(cam), records, weights, 0, weights.length, false, undefined, projectedFraction(cam),
        view => cut.gather(sc, view, velocity));
      cut.fills(sc, cameraEye(cam), velocity, 2 / Math.fround(cameraFocalPx(cam)), frame);
      return stats.dynamicPrimCount;
    };
    const n = picture(0);
    const digest = () => fingerprint(records.subarray(0, n * stride), weights.subarray(0, n), tree.nodeBuffer());
    const first = digest();
    if (i === 0) {
      const heights = Array.from({ length: n }, (_, j) => records[j * stride + Word.pos + 2]!);
      expect(Math.min(...heights)).toBeLessThan(0);
      expect(Math.max(...heights)).toBeGreaterThan(0);
    }
    if (camera.mode === 'fly') {
      const beforeTurn = fingerprint(records.subarray(0, n * stride));
      const turned = picture(1);
      expect(turned).toBe(n);
      expect(fingerprint(records.subarray(0, turned * stride))).toBe(beforeTurn);
      picture(0);
    }
    const reversed = camera.mode === 'fly'
      ? { ...camera, flyQuat: qmul([0, 0, 1, 0], camera.flyQuat!) }
      : { ...camera, paDeg: camera.paDeg + 180 };
    const ordered = fingerprint(records.subarray(0, n * stride), weights.subarray(0, n));
    expect(picture(0, reversed)).toBe(n);
    expect(fingerprint(records.subarray(0, n * stride), weights.subarray(0, n))).toBe(ordered);
    picture(0);
    const batch = 64;
    let frame = 1;
    const samples: number[] = [];
    for (let b = 0; b < 12; b++) {
      const start = performance.now();
      for (let j = 0; j < batch; j++) picture(frame++);
      if (b >= 3) samples.push((performance.now() - start) * 1000 / batch);
    }
    console.log(i, 'us/frame', samples.sort((a, b) => a - b)[4]!.toFixed(2), 'stars', n, 'nodes', tree.count, first);
    expect(digest()).toBe(first);
    return first;
  });
  expect(cuts).toEqual(['699818a', '80daf42e', '4ef119fc', '988e178c']);
});

it('assigns each signed cell once, even across the root edge, a full tree and a gap over 32 levels', () => {
  for (const level of [-31, -1]) {
    const root = { first: 0, dims: [2,1,1] as Vector3, lo: [-1,0,0] as Vector3, level };
    const seen = new Map<string, number>();
    const w: CellWindow = { level: 15, lo: [-2,-1,-1], side: 5, take(x, y, z, owner) {
      const key = [x,y,z].join();
      expect(seen.has(key)).toBe(false);
      seen.set(key, owner);
    } };
    walkOctree({ eye: [0,0,0], focalPx: 1, windows: [w] }, [
      { root, eyes: [{ eye: [0,0,0], pix: 1 }], finest: () => level + 1, split: n => n === 0 ? 2 : 0 },
    ]);
    expect(seen.size).toBe(125);
    for (const [key, owner] of seen) {
      const [x,y,z] = key.split(',').map(Number);
      expect(owner).toBe(y! < 0 || z! < 0 ? -1 : x! < 0 ? 3 : 1);
    }
  }
});

it('uses the same level and address order in the worker, through the brick tree and with no volume', () => {
  const sc = scene(1, 40), cut = new TreeFrame();
  const keys = (combined: boolean) => {
    const selected: number[] = [];
    visitCells(starCells(stellarView(inside), ctx, 0), (w, x, y, z, key, owner) => {
      if (combined && owner >= 0) {
        const cell = sc.tree.cell(owner), step = 2 ** (w.level - sc.tree.level(owner));
        expect([x,y,z].map(i => Math.floor(i / step))).toEqual(cell);
      }
      selected.push(key);
      return true;
    }, combined ? view => cut.gather(sc, view, [0,0,0]) : undefined);
    return selected;
  };
  const order = keys(true);
  expect(sc.tree.refused).toBeGreaterThan(0);
  expect(order).toEqual(keys(false));
  expect(new Set(order).size).toBe(order.length);
  const worker = new CameraStarfieldRefiner();
  worker.setWorkerContext('disc', ctx);
  const cells = (shard: number, total: number) =>
    worker.generatePrefetchCellsForPoses([stellarView(inside)], new Set(), 4096, shard, total).map(c => c.key53);
  const ahead = cells(0, 1), both = [...cells(0, 2), ...cells(1, 2)];
  expect(new Set(both)).toEqual(new Set(ahead));
  expect(both.length).toBe(ahead.length);
  const wanted = new Set(order);
  expect(ahead.filter(k => wanted.has(k))).toEqual(order);
});

it('reserves once at encode, totals every galaxy and discards a skipped view or replaced scene', () => {
  const cut = new TreeFrame(), sc = scene(3), other = scene(1);
  const branch = vi.spyOn(sc.res, 'branch');
  const view = starCells(stellarView(inside), ctx, 0), velocity: Vector3 = [1,2,3], pix = 2 / Math.fround(view.focalPx);
  cut.gather(other, view, velocity);
  cut.gather(sc, view, velocity);
  expect(sc.res.slotOf(0)).toBeUndefined();
  const jobs = cut.fills(sc, view.eye, velocity, pix, 1);
  expect(branch).toHaveBeenCalledTimes(3);
  expect(sc.res.stats.nodes).toBe(sc.tree.count);
  expect(sc.res.stats.bricks).toBe(jobs.length);
  expect(new Set(jobs.map(j => j.system))).toEqual(new Set([0,1,2]));
  cut.gather(other, view, velocity);
  expect(cut.fills(sc, view.eye, velocity, pix, 2)).toHaveLength(0);
  expect(branch).toHaveBeenCalledTimes(6);
  expect(other.res.slotOf(0)).toBeUndefined();
  cut.gather(sc, view, velocity);
  cut.fills(sc, view.eye, [0,0,0], pix, 3);
  expect(branch).toHaveBeenCalledTimes(12);
  const motion = new TreeMotion();
  expect(motion.observe(inside, .5).velocity).toEqual([0,0,0]);
  const next = views[0]!;
  const speed = motion.speed(cameraEye(next), .5);
  expect(motion.observe(next, .5).velocity).toEqual(speed);
  expect(speed).not.toEqual([0,0,0]);
});

it('shows placed content and reports the occupied device bytes against the same capped reservation', () => {
  const sc = scene(2), { tree } = sc;
  const stars = new CameraStarfieldRefiner(), cut = new TreeFrame();
  stars.setWorkerContext('disc', ctx);
  const room = treeBudget(76000, true, 64);
  const records = new Float32Array(room.stars * stride), weights = new Float32Array(room.stars);
  const stats = stars.updateDynamicOctree(stellarView(inside), records, weights, 0, room.stars, true, undefined, 0,
    view => cut.gather(sc, view, [0,0,0]));
  const jobs = cut.fills(sc, cameraEye(inside), [0,0,0], 2 / Math.fround(cameraFocalPx(inside)), 1);
  expect(stars.cells.some(c => c.owner >= 0)).toBe(true);
  expect(stars.drawn).toBe(stats.dynamicPrimCount);
  expect(stars.drawn).toBeGreaterThan(0);
  expect(stars.drawn).toBeLessThanOrEqual(64);
  expect(stars.cells.length).toBeLessThanOrEqual(stars.drawn);
  const dustUsed = Math.ceil(jobs.length / 3);
  const volume = { poolStats: () => ({ nodes: tree.count, dustUsed }),
    debugTree: (channel: 'dust' | 'gas' | 'ionised') => debugTree(sc, channel), wholeTree: () => wholeTree(sc) };
  const picture = treePicture('stars', volume, stars, room);
  expect(picture.used.bytes).toBe(tree.count * 80 + dustUsed * 2 * 18**3 + stars.drawn * 68);
  expect(room.bytes).toBe(65536 * 80 + 768 * 2 * 18**3 + 64 * 68);
  expect(treeUse(picture).join(' ')).toContain(`Bytes ${picture.used.bytes} / ${room.bytes}`);
  const placed = sc.frames[1]!;
  expect(debugTree(sc, 'dust').some(n => n.place === placed)).toBe(true);
  expect(debugTree(sc, 'ionised')).toEqual([]);
  const child = tree.splitSum(tree.roots[1]!.first);
  tree.setWord(child, VtNodeWord.sum, 1);
  expect(debugTree(sc, 'ionised').map(n => n.owner)).toEqual([child]);
  expect(debugTree(sc, 'dust').some(n => n.owner === child)).toBe(false);
});

it('gives the bare picture the bricks and stars of the photograph, and a box round all of them', () => {
  const { params } = findScenario('milky_way')!, data = generateProceduralSplats({ ...params, qualityTier: 'laptop_32k', nStellar: 100, nDustEmit: 10 });
  const flat = new FlatTree(sceneFrame(kpcPerUnit), data, gasDiscsOf(data)), stars = new CameraStarfieldRefiner();
  stars.setWorkerContext('disc', data.structureCtx);
  const records = new Float32Array(76000 * stride), weights = new Float32Array(76000);
  stars.updateDynamicOctree(stellarView(inside), records, weights, 0, weights.length, true, undefined, 0, view => flat.gather(view));
  const visited = flat.select(inside, 2 / Math.fround(cameraFocalPx(inside)));
  expect(visited).toBe(flat.tree.count);
  expect(stars.cells.some(c => c.owner >= 0)).toBe(true);
  const alone = new TreeFrame(), again = new FlatTree(sceneFrame(kpcPerUnit), data, gasDiscsOf(data));
  alone.fills(again, cameraEye(inside), [0,0,0], 2 / Math.fround(cameraFocalPx(inside)), 1);
  expect(flat.debugTree('dust')).toEqual(again.debugTree('dust'));
  const { nodes, bounds } = flat.wholeTree();
  expect(nodes).toHaveLength(flat.tree.count);
  expect(bounds).toHaveLength(1);
  const { low, high } = bounds[0]!;
  for (const { lo, edge } of nodes) for (let k = 0; k < 3; k++) {
    expect(lo[k]).toBeGreaterThanOrEqual(low[k]!);
    expect(lo[k]! + edge).toBeLessThanOrEqual(high[k]!);
  }
});
