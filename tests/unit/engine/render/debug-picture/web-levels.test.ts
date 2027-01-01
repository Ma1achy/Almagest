import { expect, it } from 'vitest';
import { defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { mat3ToQuat } from '../../../../../src/core/physics/frames/rotation';
import { universeFrame, UNIVERSE_CELL_PC, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { FlatView, NEAR_M } from '../../../../../src/engine/render/debug-picture/view';
import { emptyWebSelection, webFrustum, webLevel } from '../../../../../src/engine/render/level/web';
import { markPoints, markPositions } from '../../../../../src/engine/render/debug-picture/mark-positions.dev';
import { webMarkPoints, webMarkWeights } from '../../../../../src/engine/render/web/sample.dev';
import { EMERGE_SHAPE_BIT, growFrom, GROW_S } from '../../../../../src/engine/run/level/growth';
import { mpcToMetres } from '../../../../../src/engine/simulate/web/entries';
import { WebTree, type WebCell } from '../../../../../src/engine/render/web/tree';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { loadWeb } from '../../../../../src/session/flight/load.dev';
import { webCentreMpc } from '../../../../../src/session/flight/web';
import { openCatalogue, placeOf } from '../../../../../src/universe/catalogue/index';

function flyCameraAt(root: ReturnType<typeof universeFrame>, eyeMpc: Vec3, lookAtMpc: Vec3, width = 1920, height = 1080, fovYDeg = 60): CameraState {
  const dx = lookAtMpc[0] - eyeMpc[0], dy = lookAtMpc[1] - eyeMpc[1], dz = lookAtMpc[2] - eyeMpc[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const fx = dx / len, fy = dy / len, fz = dz / len;
  let rx = -fy, ry = fx, rz = 0;
  const rLen = Math.hypot(rx, ry);
  if (rLen < 1e-5) { rx = 1; ry = 0; } else { rx /= rLen; ry /= rLen; }
  const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;
  const place = placeOf(eyeMpc);
  const flyPos: [number, number, number] = [
    place.cell[0] * UNIVERSE_CELL_PC + place.offset[0],
    place.cell[1] * UNIVERSE_CELL_PC + place.offset[1],
    place.cell[2] * UNIVERSE_CELL_PC + place.offset[2],
  ];
  return {
    ...defaultCamera(width, height),
    mode: 'fly',
    fovYDeg,
    flyPos,
    place: { at: { frame: root, ...place }, flyPos: [...flyPos] },
    flyQuat: mat3ToQuat([rx, ry, rz, ux, uy, uz, -fx, -fy, -fz]),
  };
}

function checkNoAncestorDrawnBesideChild(chosen: readonly WebCell[]) {
  const chosenNodes = new Set(chosen.map(c => c.node));
  const seenSlots = new Set<number>();
  for (const cell of chosen) {
    expect(seenSlots.has(cell.slot)).toBe(false);
    seenSlots.add(cell.slot);
    expect(seenSlots.has(cell.slot ^ 1)).toBe(false);
    for (let p = cell.node.parent; p; p = p.parent) {
      expect(chosenNodes.has(p)).toBe(false);
    }
  }
}

function sampleWeb(radiusMpc: number) {
  const sky = openCatalogue({ seed: 1 });
  const origin = placeOf(webCentreMpc).cell;
  const root = universeFrame();
  const space = { frame: root, cell: origin };
  const tree = new WebTree(origin);
  let clock = 0;
  loadWeb(sky, 'Test', () => ++clock, (cell, rows) => tree.addTile(cell, rows), radiusMpc, webCentreMpc);
  tree.ensureBuilt();
  return { root, space, tree, origin };
}

it('samples a growing mark between its parent and its own place', () => {
  const root = universeFrame(), tree = new WebTree(), camera = defaultCamera(), scene = new FlatScene();
  const frame = scene.space(root), step = 1 / tree.unitMpc;
  scene.mark(frame, 3 * step, 0, 0, 0xffffffff, 2);
  growFrom(scene.marks.floats, scene.marks.words, 0, [step, 0, 0], 1);
  const frames = { scene: root, known: [root] };
  expect(webMarkPoints(scene, tree, camera, frames, 1 + GROW_S / 2)[0]).toBeCloseTo(2);
  expect(webMarkPoints(scene, tree, camera, frames, 1 + GROW_S)[0]).toBeCloseTo(3);
});

it('builds summary marks strictly from their members, preserves sums, culls off-view cells and never draws a parent beside its child', () => {
  const { root, space, tree } = sampleWeb(36);
  expect(tree.count).toBeGreaterThan(70_000);

  let rootTotal = 0, rootLight = 0, allLight = 0;
  for (let i = 0; i < tree.count; i++) allLight += tree.lightSun[i]!;
  for (const r of tree.roots) {
    rootTotal += r.moments.count;
    rootLight += r.moments.light;
  }
  expect(rootTotal).toBe(tree.count);
  expect(rootLight / allLight).toBeCloseTo(1, 10);

  const level10 = tree.nodes.find(n => n.level === 10 && n.moments.count > 200)!;
  expect(level10).toBeDefined();
  const built = tree.marksFor(tree.cellOf(level10, false), 0);
  expect(built.standsFor).toBe(level10.moments.count);
  expect(built.summedLightSun / level10.moments.light).toBeCloseTo(1, 10);
  expect(built.summaries.length).toBeGreaterThan(0);
  expect(built.summaries.length).toBeLessThanOrEqual(64);
  expect(built.markCount).toBe(level10.top.length + built.summaries.length);

  const farCam = flyCameraAt(root, [128, 128, 280], webCentreMpc, 1920, 1080, 60);
  const frames = { scene: root, known: [root] };
  const sent = new Set<number>();
  const sel = emptyWebSelection();
  makeFrame({
    roots: ['web'], spaces: [space],
    levels: { web: webLevel({ tree, space, camera: farCam, selection: sel, sent }) },
  }, { address: 'web', time: 0n, camera: farCam, frames }, { errorPx: 1, budget: 8192 }, new FlatScene());
  sel.finish!();

  expect(sel.standsFor).toBe(tree.count);
  expect(sel.drawnMarks).toBeLessThan(tree.count / 3);
  checkNoAncestorDrawnBesideChild(sel.chosenCells);
  const weights = webMarkWeights(tree, sel.chosenCells);
  expect(weights.reduce((sum, n) => sum + n, 0)).toBe(tree.count);
  const totalLight = sel.chosenCells.reduce((sum, cell) => sum + tree.marksFor(cell, 0).summedLightSun, 0);
  expect(totalLight / allLight).toBeCloseTo(1, 9);

  const awaySent = new Set<number>();
  const awaySel = emptyWebSelection();
  const awayCam = flyCameraAt(root, [128, 128, 250], [128, 128, 400], 1920, 1080, 60);
  makeFrame({
    roots: ['web'], spaces: [space],
    levels: { web: webLevel({ tree, space, camera: awayCam, selection: awaySel, sent: awaySent }) },
  }, { address: 'web', time: 0n, camera: awayCam, frames }, { errorPx: 1, budget: 8192 }, new FlatScene());
  const awayUpdate = awaySel.finish!()!;
  expect(awaySel.drawnMarks).toBe(0);
  expect(awaySel.standsFor).toBe(0);
  expect(awaySent.size).toBe(0);
  expect(awayUpdate.words).toBeUndefined();
  expect(awayUpdate.drawn).toHaveLength(0);
});

it('opens a cell without mark travel in flat.wgsl, keeps brightest members fixed, and keeps filament and void picture counts within a tenth', () => {
  const { root, space, tree } = sampleWeb(32);

  const target = tree.nodes.find(n => n.level === 12 && n.moments.count > 80 && n.errorMpc > 0)!;
  expect(target).toBeDefined();
  const openBuilt = tree.marksFor(tree.cellOf(target, true), 0);
  const closedBuilt = tree.marksFor(tree.cellOf(target, false), 0);
  expect(closedBuilt.markCount).toBeLessThan(openBuilt.markCount);

  const focalPx = 935;

  for (let i = 0; i < openBuilt.markCount; i++) {
    expect(openBuilt.words[12 * i + 10]! & EMERGE_SHAPE_BIT).toBe(0);
  }
  for (let i = 0; i < closedBuilt.markCount; i++) {
    expect(closedBuilt.words[12 * i + 10]! & EMERGE_SHAPE_BIT).toBe(0);
  }

  const closedFloats = new Float32Array(closedBuilt.words.buffer);
  const openFloats = new Float32Array(openBuilt.words.buffer);
  const members = tree.galaxiesOf(tree.cellOf(target, true));
  for (let i = 0; i < target.top.length; i++) {
    const g = target.top[i]!;
    const openIdx = members.indexOf(g);
    expect(openIdx).toBeGreaterThanOrEqual(0);
    for (const k of [0, 1, 2, 4, 5, 6]) {
      expect(closedFloats[12 * i + k]).toBe(openFloats[12 * openIdx + k]);
    }
  }

  const probeIdx = Math.min(openBuilt.markCount - 1, target.top.length);
  const base = 12 * probeIdx;
  const markWords = openBuilt.words.slice(base, base + 12);
  const point = markPoints(new Float32Array(24), markWords);
  const ownX = point[0]!, ownY = point[1]!, ownZ = point[2]!;
  const metresPerUnit = mpcToMetres(tree.unitMpc);

  const runProbeAt = (ratio: number) => {
    const distUnits = (mpcToMetres(target.errorMpc) * focalPx / ratio) / metresPerUnit;
    const viewRow = new Float32Array(24);
    viewRow[0] = ownX; viewRow[1] = ownY; viewRow[2] = ownZ + distUnits;
    viewRow[3] = 2 / 1920; viewRow[7] = -2 / 1080; viewRow[11] = focalPx;
    viewRow[8] = 1; viewRow[13] = 1; viewRow[18] = 1;
    viewRow[15] = metresPerUnit;
    const allMarks = new Uint32Array(24);
    const allFloats = new Float32Array(allMarks.buffer);
    allMarks.set(markWords, 0);
    allFloats[12] = Math.fround(ownX); allFloats[13] = Math.fround(ownY); allFloats[14] = Math.fround(ownZ);
    allFloats[16] = Math.fround(ownX - allFloats[12]!); allFloats[17] = Math.fround(ownY - allFloats[13]!); allFloats[18] = Math.fround(ownZ - allFloats[14]!);
    allMarks[22] = 1;
    const out = markPositions(viewRow, allMarks);
    const screen = (k: number) => [
      (out[4 * k]! / out[4 * k + 3]! + 1) * 960,
      (1 - out[4 * k + 1]! / out[4 * k + 3]!) * 540,
    ] as const;
    return { actual: screen(0), own: screen(1) };
  };

  for (const ratio of [1.0, 1.5, 2.0]) {
    const probed = runProbeAt(ratio);
    expect(Math.hypot(probed.actual[0] - probed.own[0], probed.actual[1] - probed.own[1])).toBeLessThan(1e-3);
  }

  const frames = { scene: root, known: [root] };
  const gridPictureCounts = (cam: CameraState, errorPx: number) => {
    const sel = emptyWebSelection(), scene = new FlatScene(), view = new FlatView();
    makeFrame({
      roots: ['web'], spaces: [space],
      levels: { web: webLevel({ tree, space, camera: cam, selection: sel }) },
    }, { address: 'web', time: 0n, camera: cam, frames }, { errorPx, budget: 8192 }, scene);
    view.update(cam, frames, scene.spaces);
    const { marks } = scene, out = markPositions(view.rows.floats, marks.words.subarray(0, marks.count * marks.stride));
    const weights = webMarkWeights(tree, sel.chosenCells);
    expect(weights.length).toBe(marks.count);
    const bins = new Float64Array(16);
    for (let i = 0; i < marks.count; i++) {
      const w = out[4 * i + 3]!;
      if (w < NEAR_M) continue;
      const x = (1 + out[4 * i]! / w) / 2, y = (1 - out[4 * i + 1]! / w) / 2;
      if (x < 0 || x >= 1 || y < 0 || y >= 1) continue;
      bins[Math.floor(4 * y) * 4 + Math.floor(4 * x)]! += weights[i]!;
    }
    return { bins, drawnMarks: sel.drawnMarks };
  };

  for (const dist of [120, 90, 65]) {
    const cam = flyCameraAt(root, [128, 128, 128 + dist], webCentreMpc, 1920, 1080, 50);
    const lod = gridPictureCounts(cam, 1);
    const exact = gridPictureCounts(cam, 0);
    expect(lod.drawnMarks).toBeLessThan(exact.drawnMarks);
    const totalVisible = exact.bins.reduce((a, b) => a + b, 0);
    expect(totalVisible).toBeGreaterThan(10_000);
    for (let b = 0; b < 16; b++) {
      if (exact.bins[b]! < 200) continue;
      const relDiff = Math.abs(lod.bins[b]! - exact.bins[b]!) / exact.bins[b]!;
      expect(relDiff, `dist=${dist} cell=${b}`).toBeLessThan(0.1);
    }
  }
});

it('keeps the cut of a still eye, and lets no galaxy in sight go while it moves and turns a little', () => {
  const { root, space, tree } = sampleWeb(36), frames = { scene: root, known: [root] };
  const seen = (camera: CameraState) => {
    const selection = emptyWebSelection();
    const { asked, over, faults } = makeFrame({ roots: ['web'], spaces: [space], levels: { web: webLevel({ tree, space, camera, selection }) } },
      { address: 'web', time: 0n, camera, frames }, { errorPx: 1, budget: 8192 }, new FlatScene());
    expect([over, faults]).toEqual([0, []]);
    checkNoAncestorDrawnBesideChild(selection.chosenCells);
    return { asked, cells: selection.chosenCells };
  };
  const names = (cells: readonly WebCell[]) => cells.map(cell => cell.address).sort();
  const at = (x: number, turn: number) => flyCameraAt(root, [128 + x, 128, 200], [128 + turn, 128, 128], 1920, 1080, 60);
  const first = seen(at(0, 0)), again = seen(at(0, 0));
  expect(names(again.cells)).toEqual(names(first.cells));
  expect(again.asked).toBe(first.cells.length);
  expect(first.asked).toBeGreaterThan(1.2 * again.asked);

  const lostAt = (camera: CameraState) => {
    const { cells } = seen(camera);
    const drawn = new Uint8Array(tree.xMpc.length);
    for (const cell of cells) for (const galaxy of tree.galaxiesOf(cell)) drawn[galaxy] = 1;
    const { eyeMpc, planes } = webFrustum(camera, frames, space, tree.originCell);
    let lost = 0;
    for (const node of tree.nodes) for (const galaxy of node.own ?? []) {
      const x = tree.xMpc[galaxy]! - eyeMpc[0], y = tree.yMpc[galaxy]! - eyeMpc[1], z = tree.zMpc[galaxy]! - eyeMpc[2];
      if (!drawn[galaxy] && planes.every(({ nx, ny, nz }) => x * nx + y * ny + z * nz > 0)) lost++;
    }
    return lost;
  };
  let kept = 0;
  for (let i = 1; i <= 20; i++) {
    const before = tree.kept;
    expect(lostAt(at(0.01 * i, 0.3 * i))).toBe(0);
    if (tree.kept === before) kept++;
  }
  for (const turn of [10, 40, -30, 90, 0]) {
    const before = tree.kept;
    expect(lostAt(at(0.2, turn))).toBe(0);
    expect(tree.kept).not.toBe(before);
  }
  expect(kept).toBeGreaterThan(10);
});
