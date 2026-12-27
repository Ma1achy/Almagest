import { localWorkers } from './flight-workers';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { bareReading } from '../../src/app/bare-picture';
import { prepareFlight } from '../../src/app/flight-frames';
import { flightPanel } from '../../src/app/flight-panel';
import { FlightScene, type FlightRow } from '../../src/app/flight-scene';
import { cameraFocalPx, cameraRotationMatrix, defaultCamera, mat3ToQuat, type CameraState } from '../../src/core/camera';
import { universeFrame, UNIVERSE_CELL_PC, type Vec3 } from '../../src/core/frames';
import type { BareRenderer } from '../../src/engine/bare';
import { FlatHost, FlatScene } from '../../src/engine/flat';
import { NEAR_M } from '../../src/engine/flat-view';
import { emptyWebSelection, webFrustum, webLevel } from '../../src/engine/level-web';
import code from '../../src/engine/shaders/flat.wgsl?raw';
import { EMERGE_SHAPE_BIT } from '../../src/engine/growth';
import { mpcToMetres, WebTree, type WebCell } from '../../src/engine/web-tree';
import { makeFrame } from '../../src/engine/world-frame';
import { loadWeb } from '../../src/session/flight-load';
import { webCentreMpc } from '../../src/session/flight-web';
import { GLYPHS } from '../../src/ui/dots';
import { openCatalogue, placeOf } from '../../src/universe/catalogue';
import { simulated } from './bare-device';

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
    winding: 1,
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

it('builds summary marks strictly from their members, preserves sums, culls off-view cells and never draws a parent beside its child', () => {
  const sky = openCatalogue({ seed: 1 });
  const origin = placeOf(webCentreMpc).cell;
  const root = universeFrame();
  const space = { frame: root, cell: origin };
  const tree = new WebTree(origin);
  let clock = 0;
  loadWeb(sky, 'Test', () => ++clock, (cell, rows) => tree.addTile(cell, rows), 36, webCentreMpc);
  tree.ensureBuilt();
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
  const sample = tree.drawnSample(sel.chosenCells, [0, 0, 152], cameraFocalPx(farCam));
  expect(sample.totalGalaxies).toBe(tree.count);
  expect(sample.totalLight / allLight).toBeCloseTo(1, 9);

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
}, 120_000);

it('opens a cell at 1 pixel of error, emerges marks out of the parent place in flat.wgsl with zero jump, and keeps filament and void picture counts within a tenth', () => {
  const sky = openCatalogue({ seed: 1 });
  const origin = placeOf(webCentreMpc).cell;
  const root = universeFrame();
  const space = { frame: root, cell: origin };
  const tree = new WebTree(origin);
  let clock = 0;
  loadWeb(sky, 'Test', () => ++clock, (cell, rows) => tree.addTile(cell, rows), 32, webCentreMpc);
  tree.ensureBuilt();

  const target = tree.nodes.find(n => n.level === 12 && n.moments.count > 80 && n.errorMpc > 0)!;
  expect(target).toBeDefined();
  const openBuilt = tree.marksFor(tree.cellOf(target, true), 0);
  const closedBuilt = tree.marksFor(tree.cellOf(target, false), 0);
  expect(closedBuilt.markCount).toBeLessThan(openBuilt.markCount);

  const probeShader = code.replace('override nearM: f32;', 'const nearM = ' + NEAR_M + ';') + `
    @group(1) @binding(0) var<storage, read_write> result: array<vec4f>;
    @compute @workgroup_size(1) fn probe(@builtin(global_invocation_id) id: vec3u) {
      result[id.x] = markPosition(marks[id.x]);
    }`;
  const parsed = new WgslParser().parse(probeShader);
  const focalPx = 935;

  const floats = new Float32Array(openBuilt.words.buffer);
  let emergingIdx = -1;
  for (let i = 0; i < openBuilt.markCount; i++) {
    if ((openBuilt.words[12 * i + 10]! & EMERGE_SHAPE_BIT) !== 0) { emergingIdx = i; break; }
  }
  expect(emergingIdx).toBeGreaterThanOrEqual(0);
  const base = 12 * emergingIdx;
  const ownX = floats[base]!, ownY = floats[base + 1]!, ownZ = floats[base + 2]!;
  const dX = floats[base + 4]!, dY = floats[base + 5]!, dZ = floats[base + 6]!;
  const parentX = ownX + dX, parentY = ownY + dY, parentZ = ownZ + dZ;
  const parentErrM = floats[base + 11]!;
  const metresPerUnit = mpcToMetres(tree.unitMpc);

  const runProbeAt = (ratio: number) => {
    const distUnits = (parentErrM * focalPx / ratio) / metresPerUnit;
    const viewRow = new Float32Array(24);
    viewRow[0] = ownX; viewRow[1] = ownY; viewRow[2] = ownZ + distUnits;
    viewRow[3] = 2 / 1920; viewRow[7] = -2 / 1080; viewRow[11] = focalPx;
    viewRow[8] = 1; viewRow[13] = 1; viewRow[18] = 1;
    viewRow[15] = metresPerUnit;
    const markWords = openBuilt.words.slice(base, base + 12);
    const allMarks = new Uint32Array(36);
    const allFloats = new Float32Array(allMarks.buffer);
    allMarks.set(markWords, 0);
    allFloats[12] = parentX; allFloats[13] = parentY; allFloats[14] = parentZ; allMarks[22] = 1;
    allFloats[24] = ownX; allFloats[25] = ownY; allFloats[26] = ownZ; allMarks[34] = 1;
    const out = new Float32Array(12);
    new WgslExec(parsed).dispatchWorkgroups('probe', 3, {
      0: [viewRow, new Float32Array(8), allFloats],
      1: [out],
    });
    const screen = (k: number) => [
      (out[4 * k]! / out[4 * k + 3]! + 1) * 960,
      (1 - out[4 * k + 1]! / out[4 * k + 3]!) * 540,
    ] as const;
    return { emerged: screen(0), parent: screen(1), own: screen(2) };
  };

  const atOpen = runProbeAt(1.0);
  expect(Math.hypot(atOpen.emerged[0] - atOpen.parent[0], atOpen.emerged[1] - atOpen.parent[1])).toBeLessThan(1e-3);
  expect(Math.hypot(atOpen.own[0] - atOpen.parent[0], atOpen.own[1] - atOpen.parent[1])).toBeGreaterThan(0.2);

  const atHalf = runProbeAt(1.5);
  const dParent = Math.hypot(atHalf.emerged[0] - atHalf.parent[0], atHalf.emerged[1] - atHalf.parent[1]);
  const dOwn = Math.hypot(atHalf.emerged[0] - atHalf.own[0], atHalf.emerged[1] - atHalf.own[1]);
  expect(dParent).toBeGreaterThan(0.1);
  expect(dOwn).toBeGreaterThan(0.1);

  const atFull = runProbeAt(2.0);
  expect(Math.hypot(atFull.emerged[0] - atFull.own[0], atFull.emerged[1] - atFull.own[1])).toBeLessThan(1e-3);

  const frames = { scene: root, known: [root] };
  const gridPictureCounts = (cam: CameraState, errorPx: number) => {
    const sel = emptyWebSelection();
    makeFrame({
      roots: ['web'], spaces: [space],
      levels: { web: webLevel({ tree, space, camera: cam, selection: sel }) },
    }, { address: 'web', time: 0n, camera: cam, frames }, { errorPx, budget: 8192 }, new FlatScene());
    const { eyeMpc } = webFrustum(cam, frames, space, origin);
    const focal = cameraFocalPx(cam);
    const sample = tree.drawnSample(sel.chosenCells, eyeMpc, focal);
    const rot = cameraRotationMatrix(cam);
    const bins = new Float64Array(16);
    for (let i = 0; i < sample.totalMarks; i++) {
      const ux = sample.pointsMpc[3 * i]! - (origin[0] + eyeMpc[0]);
      const uy = sample.pointsMpc[3 * i + 1]! - (origin[1] + eyeMpc[1]);
      const uz = sample.pointsMpc[3 * i + 2]! - (origin[2] + eyeMpc[2]);
      const z = -(ux * rot[6]! + uy * rot[7]! + uz * rot[8]!);
      if (z <= 0) continue;
      const sx = cam.width / 2 + focal * (ux * rot[0]! + uy * rot[1]! + uz * rot[2]!) / z;
      const sy = cam.height / 2 + focal * (ux * rot[3]! + uy * rot[4]! + uz * rot[5]!) / z;
      if (sx < 0 || sx >= cam.width || sy < 0 || sy >= cam.height) continue;
      const gx = Math.min(3, Math.floor((sx / cam.width) * 4));
      const gy = Math.min(3, Math.floor((sy / cam.height) * 4));
      bins[gy * 4 + gx]! += sample.weights[i]!;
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
}, 120_000);

it('bounds web cell visits per flight step, uploads cells once, keeps GPU bytes proportional to drawn marks, and formats both panels', async () => {
  const sky = openCatalogue({ seed: 1 });
  let clock = 0;
  const { destination, universeFlight } = await import('../../src/session/universe-flight');
  const { flightFrames } = await import('../../src/app/flight-frames');
  const { mpcOf } = await import('../../src/universe/catalogue');
  const preparation: { part: string; worker: string; madeMs: number }[] = [];
  const { route: goal, stars } = await destination(sky, part => {
    preparation.push({ part, worker: 'Test', madeMs: 1 });
  });
  const origin = placeOf(webCentreMpc).cell;
  const webTree = new WebTree(origin);
  const loads = loadWeb(sky, 'Test', () => ++clock, (cell, rows) => webTree.addTile(cell, rows), 48, webCentreMpc);
  const before = loads.at(-1)!.total;
  const groupMpc = mpcOf(goal.web.group.galaxy.place);
  for (const cell of loadWeb(sky, 'Test', () => ++clock, (c, rows) => webTree.addTile(c, rows), 16, groupMpc)) {
    loads.push({ ...cell, total: before + cell.total });
  }
  webTree.ensureBuilt();
  const knownBytes = webTree.count * 48;

  const width = 1920, height = 1080, fps = 30;
  const film = flightFrames(sky, goal, stars, width, height, fps, loads, preparation, webTree);
  localWorkers([]);
  const flight = new FlightScene(film, film.webSpace, GLYPHS);
  const path = universeFlight(goal, fps);

  const { device, canvas, write } = simulated();
  const host = await FlatHost.create(device, canvas);
  const page = new FlatScene(GLYPHS);

  const webStages = ['web', 'filament', 'cluster', 'void', 'group'] as const;
  let lastRow: FlightRow | undefined;
  for (const stage of webStages) {
    const leg = path.legs.find(l => l.stage === stage)!;
    const midFrame = Math.floor(0.5 * (leg.first + leg.last));
    const moved = await flight.move(midFrame);
    lastRow = moved.row;
    const transfer: ArrayBuffer[] = [];
    page.apply({ spaces: flight.out.spaces, edits: flight.out.take(transfer) });
    expect(moved.web).toBeDefined();
    host.webMarks.update(moved.web!, page.marks.stride);
    expect(host.draw(page, moved.camera, moved.frames, true)).toBe(true);
    console.log(
      `Flight stage ${stage} (frame ${midFrame}): drawn=${moved.row.galaxies} standsFor=${moved.row.standsFor} chipBytes=${host.webMarks.bytes} passes=${host.webMarks.passCount}`,
    );

    expect(moved.row.galaxies).toBeGreaterThan(0);
    expect(moved.row.galaxies).toBeLessThan(webTree.count);
    expect(moved.row.standsFor).toBeGreaterThanOrEqual(moved.row.galaxies);
    checkNoAncestorDrawnBesideChild(moved.chosenWeb);
    expect(host.webMarks.passCount).toBe(1);
    expect(moved.row.galaxies * 48).toBeLessThan(knownBytes * 0.5);
    expect(host.webMarks.bytes).toBeLessThan(knownBytes * 0.8);

    write.mockClear();
    const nextStep = await flight.move(midFrame);
    expect(nextStep.web!.words).toBeUndefined();
    expect(nextStep.web!.spans).toBeUndefined();
    host.webMarks.update(nextStep.web!, page.marks.stride);
    expect(write).not.toHaveBeenCalled();
  }

  const mockFlat = {
    numbers: {
      error: '', late: 0, framesPerSecond: 60, p99Ms: 1.5, worstMs: 1.8, firstMs: 10,
      replies: 5, requests: 5, movingFrames: 4, skipped: 0, pageMs: 0.4, advanceMs: 0.1, prepareMs: 0.1,
      chooseMs: 0.2, receiveMs: 0.1, workerMs: 0.5, visited: 120, galaxies: 12345, standsFor: 6070000,
      patches: 0, things: 0,
    },
    startup: { deviceMs: 1, openMs: 2, recordMs: 3, firstWorkerMs: 4, firstReceiveMs: 1, firstDrawMs: 1, detailMs: 12 },
    host: { offscreen: false, stats: host.stats, time: { ms: 0.8 } },
  } as unknown as BareRenderer;
  expect(bareReading(mockFlat)).toContain('galaxies drawn 12345, stand for 6070000');
  const panelLines: string[] = [];
  const panelScene = new FlatScene(GLYPHS);
  const writeText = panelScene.text.bind(panelScene);
  panelScene.text = (f, p, t, c, x, y, d) => { panelLines.push(t); writeText(f, p, t, c, x, y, d); };
  flightPanel(panelScene, { width, height }, lastRow!, []);
  expect(panelLines).toContain(`galaxies drawn ${lastRow!.galaxies}, stand for ${lastRow!.standsFor}`);

  const root = goal.root, space = film.webSpace;
  const sent = new Set<number>();
  const budget = 8192;
  let visits = 0;
  const cellOf = webTree.cellOf.bind(webTree);
  webTree.cellOf = (...args) => { visits++; return cellOf(...args); };
  const stepScene = new FlatScene();
  for (let i = 0; i < 60; i++) {
    visits = 0;
    const cycle = i % 40;
    const k = cycle <= 20 ? cycle : 40 - cycle;
    const angle = -0.04 + 0.004 * k;
    const cam = flyCameraAt(root, [128, 128, 145], [128 + 30 * Math.sin(angle), 128, 115 - 30 * Math.cos(angle)], 1920, 1080, 60);
    const sel = emptyWebSelection();
    const world = {
      roots: ['web'], spaces: [space],
      levels: { web: webLevel({ tree: webTree, space, camera: cam, selection: sel, sent }) },
    };
    const frames = { scene: root, known: [root] };
    const reading = makeFrame(world, { address: 'web', time: 0n, camera: cam, frames }, { errorPx: 1, budget }, stepScene);
    sel.finish!();
    expect(reading.faults).toEqual([]);
    expect(sel.chosenCells.length).toBeGreaterThan(0);
    expect(sel.chosenCells.length).toBeLessThanOrEqual(budget);
    expect(reading.asked).toBeLessThanOrEqual(budget);
    expect(visits).toBeLessThanOrEqual(reading.asked);
    expect(visits).toBeGreaterThan(0);
  }

  expect(typeof prepareFlight).toBe('function');
  host.destroy();
}, 240_000);
