import { succeeded } from '../../../../../src/core/result';
import { expect, it } from 'vitest';
import { universeFrame, type FramePosition, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { EMERGE_SHAPE_BIT, GROW_SHAPE_BIT } from '../../../../../src/engine/run/level/growth';
import { WebSea } from '../../../../../src/engine/render/web/sea';
import { WebTree } from '../../../../../src/engine/render/web/tree';
import { openCatalogue } from '../../../../../src/universe/catalogue/index';
import { octantOf, parentOf, standShares, standsPerOctant, stoodAt, stoodFor, tileMpc } from '../../../../../src/universe/web/stands';
import type { LatticeCell } from '../../../../../src/universe/interface';
import { EndlessWeb } from '../../../../../src/session/web/stream';
import { markPoints } from '../../../../../src/engine/render/debug-picture/mark-positions.dev';
import { testRows } from '../../simulate/web/tiles';
import { sampleOctant } from '../../../../../src/engine/simulate/web/stands';
import { tilesRound } from '../../../../../src/session/web/reach';
import { TODAY } from '../../../../../src/universe/time/now';
import { COSMOLOGY } from '../../../../../src/universe/time/epochs';

function expectStandAgreement(ratio: number, measured: string) {
  expect(ratio, measured).toBeGreaterThan(.75);
  expect(ratio, measured).toBeLessThan(1.3);
}

const viewAt = (nowS: number) => {
  const view = new FlatView(), root = universeFrame(), place: FramePosition = { frame: root, cell: [0, 0, 0], offset: [0, 0, 0] };
  const camera: CameraState = { ...defaultCamera(640, 360), mode: 'fly', flyPos: [0, 0, 0], place: { at: place, flyPos: [0, 0, 0] } };
  view.nowS = nowS;
  view.update(camera, { scene: root, known: [root] }, new FlatScene().spaces.concat({ frame: root, cell: [0, 0, 0] }));
  return view.rows.floats;
};
const drawn = (words: Uint32Array, nowS: number) => {
  const at = markPoints(viewAt(nowS), words);
  return Array.from({ length: at.length / 4 }, (_, i): Vec3 => [at[4 * i]!, at[4 * i + 1]!, at[4 * i + 2]!]);
};

it('shares the packed octant between marks and light across a rebase and rejects old growth replies', () => {
  const sea = new WebSea(1, 1), cell: LatticeCell = { level: 10, cell: [3, 5, 2] };
  sea.put(cell);
  const tile = [...sea.shown][0]!, octant = 5;
  const queued = sampleOctant(sea.seed, sea.growthFactor, cell, octant);
  sea.keepSamples(tile, octant, queued, 1);
  expect(sea.block(tile, octant, 0).count).toBe(standsPerOctant(cell.level));
  expect(tile.samples[octant]).toBe(queued);
  const light = [...sea.standSamples(tile, octant)];
  expect(light.length).toBeGreaterThan(0);
  sea.rebase([40, 60, 20]);
  sea.block(tile, octant, 1);
  expect([...sea.standSamples(tile, octant)]).toEqual(light);
  expect(tile.samples[octant]).toBe(queued);
  expect(queued.byteLength).toBe(40 * standsPerOctant(cell.level));
  sea.useGrowth(0.5);
  sea.keepSamples(tile, octant, queued, 1);
  expect(tile.samples[octant]).toBeUndefined();
  expect([...sea.standSamples(tile, octant)]).not.toEqual(light);
});

it('places arriving tile and sea marks at their fixed positions with zero travel and coarse-field voids and threads', () => {
  const sky = openCatalogue({ seed: 1 }), child: LatticeCell = { level: 11, cell: [3, 5, 2] }, parent = parentOf(child);
  const tree = new WebTree(), sea = new WebSea(1, tree.unitMpc);
  sea.put(parent);
  const octant = octantOf(child), parentTile = [...sea.shown][0]!;
  const coarseBlock = sea.block(parentTile, octant, 0);
  const coarseDrawn = drawn(coarseBlock.words, 100);
  let movedFromUniform = 0;
  for (let n = 0; n < standsPerOctant(parent.level); n++) {
    expect(coarseBlock.words[12 * n + 10]! & (EMERGE_SHAPE_BIT | GROW_SHAPE_BIT)).toBe(0);
    const share = standShares(1, parent, octant, n);
    const uniformMpc = share.map((s, a) => (parent.cell[a]! + s) * tileMpc(parent.level));
    const p = coarseDrawn[n]!;
    const shiftMpc = Math.hypot(p[0]! / 1e6 - uniformMpc[0]!, p[1]! / 1e6 - uniformMpc[1]!, p[2]! / 1e6 - uniformMpc[2]!);
    if (shiftMpc > 0.5) movedFromUniform++;
  }
  expect(movedFromUniform).toBeGreaterThan(standsPerOctant(parent.level) / 2);

  const weights: number[] = [];
  for (let ix = 0; ix < 4; ix++) for (let iy = 0; iy < 4; iy++) for (let iz = 0; iz < 4; iz++) {
    weights.push(stoodAt(1, 6, [ix * 64, iy * 64, iz * 64]).densityWeight);
  }
  const minW = Math.min(...weights), maxW = Math.max(...weights), meanW = weights.reduce((a, b) => a + b, 0) / weights.length;
  expect(maxW / minW).toBeGreaterThan(1.5);
  expect(meanW).toBeGreaterThan(0.75);
  expect(meanW).toBeLessThan(1.3);

  const rows = testRows(child, 20);
  tree.addTile(child, rows);
  sea.put(child, sky.tileStands(child));
  expect(parentTile.covered).toBe(1 << octant);
  tree.ensureBuilt();
  const marks = [...tree.roots.map(r => tree.marksFor(tree.cellOf(r), 0).words), sea.block([...sea.shown][1]!, 0, 0).words];
  for (const words of marks) {
    for (let i = 0; i < words.length; i += 12) {
      expect(words[i + 10]! & (EMERGE_SHAPE_BIT | GROW_SHAPE_BIT)).toBe(0);
    }
    const atStart = drawn(words, 100), atMid = drawn(words, 100.5), atEnd = drawn(words, 101);
    atStart.forEach((p, i) => {
      expect(Math.hypot(p[0]! - atMid[i]![0]!, p[1]! - atMid[i]![1]!, p[2]! - atMid[i]![2]!)).toBeLessThan(1e-3);
      expect(Math.hypot(p[0]! - atEnd[i]![0]!, p[1]! - atEnd[i]![1]!, p[2]! - atEnd[i]![2]!)).toBeLessThan(1e-3);
    });
  }
});

it('has at every place the marks of one level, whatever tiles have come: number and volume are whole at every step', async () => {
  const held: (() => void)[] = [], sky = openCatalogue({ seed: 1 });
  const web = new EndlessWeb(
    tile => new Promise(done => { held.push(() => { done(succeeded({ rows: testRows(tile), places: sky.tileStands(tile).fill(0) })); }); }),
    () => {},
    { reach: [0, 0, 0, 0, 0, 0, 0], hands: 4 }
  );
  const at: FramePosition = { frame: universeFrame(), cell: [70, 90, 40], offset: [0, 0, 0] };
  const volume = (skipFrom: number) => [...web.sea.shown].reduce(
    (sum, t) => sum + (t.level > skipFrom ? 0 : [0, 1, 2, 3, 4, 5, 6, 7].filter(o => !(t.covered >> o & 1)).length * (t.wide / 2) ** 3),
    0
  );
  web.look(at, { nowS: 1 });
  const whole = volume(11);
  for (let nowS = 2; web.coming && nowS < 200; nowS++) {
    held.reverse().splice(0).forEach(done => { done(); });
    await new Promise(done => setTimeout(done, 0));
    web.look(at, { nowS });
    const twelve = [...web.sea.shown].filter(t => t.level === 12).length * tileMpc(12) ** 3;
    expect((volume(11) + twelve) / whole).toBeCloseTo(1, 12);
  }
  expect(web.coming).toBe(0);
  web.destroy();
});

it('stands for a tile’s finer galaxies with their number and light', () => {
  const sky = openCatalogue({ seed: 1, fieldRoom: 90e6 }), { number, lightSun } = stoodFor(10);
  let galaxies = 0, light = 0, volume = 0;
  for (const cell of [[40, 6, -30], [-900, 71, 12], [300, 300, -7], [15, -800, 460], [2222, -9, 31], [-70, -61, 900]] as Vec3[]) {
    for (const tile of [{ level: 11, cell: cell.map(c => 2 * c) }, { level: 12, cell: cell.map(c => 4 * c + 1) }, { level: 12, cell: cell.map(c => 4 * c + 2) }] as LatticeCell[]) {
      const rows = sky.tileRows(tile), share = tileMpc(10) ** 3 / tileMpc(tile.level) ** 3 / (tile.level === 12 ? 2 : 1);
      galaxies += rows.count * share;
      for (let i = 0; i < rows.count; i++) light += rows.light[8 * i + 4]! * share;
    }
    volume += tileMpc(10) ** 3;
  }
  expectStandAgreement(galaxies / volume / number, 'galaxy count');
  expectStandAgreement(light / volume / lightSun, 'r-band light');
});

it('keeps galaxy count and r-band light within 50, 100 and 200 Mpc as a finer tile arrives', () => {
  const sky = openCatalogue({ seed: 1 });
  const web = new EndlessWeb(tile => Promise.resolve(succeeded({ rows: sky.tileRows(tile), places: sky.tileStands(tile) })));
  const child: LatticeCell = { level: 8, cell: [1, 1, 1] };
  const middle = (child.cell[0] + .5) * tileMpc(child.level);
  const eyeMpc: Vec3 = [middle, middle, middle];
  const radiiMpc = [50, 100, 200];
  const { sea, tree } = web;
  try {
    for (const tile of tilesRound([eyeMpc], [1], parentOf(child).level)) sea.put(tile);
    const before = radiiMpc.map(radiusMpc => sea.within(eyeMpc, radiusMpc));
    web.prime(child, { rows: sky.tileRows(child), places: sky.tileStands(child) }, TODAY);
    expect(sea.growthFactor).toBe(COSMOLOGY.growth(TODAY.a));
    for (const [index, radiusMpc] of radiiMpc.entries()) {
      const stood = sea.within(eyeMpc, radiusMpc);
      let number = 0, lightSun = 0;
      for (let entry = 0; entry < tree.count; entry++) {
        const distanceMpc = Math.hypot(tree.xMpc[entry]! - eyeMpc[0], tree.yMpc[entry]! - eyeMpc[1], tree.zMpc[entry]! - eyeMpc[2]);
        if (distanceMpc > radiusMpc) continue;
        number++;
        lightSun += tree.lightSun[entry]!;
      }
      expect(number, `resolved galaxies within ${radiusMpc} Mpc`).toBeGreaterThan(0);
      expectStandAgreement((number + stood.number) / before[index]!.number, `galaxy count within ${radiusMpc} Mpc`);
      expectStandAgreement((lightSun + stood.lightSun) / before[index]!.lightSun, `r-band light within ${radiusMpc} Mpc`);
    }
  } finally { web.destroy(); }
});
