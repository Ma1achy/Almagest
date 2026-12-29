import { succeeded } from '../../../../../src/core/result';
import { expect, it } from 'vitest';
import { universeFrame, type FramePosition, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { GROW_S } from '../../../../../src/engine/run/level/growth';
import { WebSea } from '../../../../../src/engine/render/web/sea';
import { WebTree } from '../../../../../src/engine/render/web/tree';
import { openCatalogue } from '../../../../../src/universe/catalogue/index';
import { octantOf, parentOf, stoodFor, tileMpc } from '../../../../../src/universe/web/stands';
import type { LatticeCell } from '../../../../../src/universe/interface';
import { EndlessWeb } from '../../../../../src/session/web/stream';
import { markPoints } from '../debug-picture/mark-positions';
import { testRows } from '../../simulate/web/tiles';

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
const nearest = (p: Vec3, all: readonly Vec3[]) => Math.min(...all.map(q => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))) / 1e6;

it('lets the marks and galaxies of a finer tile come out of the mark that stood for them, and go back into it', () => {
  const sky = openCatalogue({ seed: 1 }), child: LatticeCell = { level: 11, cell: [3, 5, 2] }, parent = parentOf(child);
  const tree = new WebTree(), sea = new WebSea(1, tree.unitMpc);
  sea.put(parent, sky.tileStands(parent));
  const octant = octantOf(child), tile = [...sea.shown][0]!, before = drawn(sea.block(tile, octant, 0).words, 100);
  const rows = testRows(child, 20), from = sea.growsFrom(child);
  tree.addTile(child, rows, { from, bornS: 100 });
  sea.put(child, sky.tileStands(child), 100);
  expect(tile.covered).toBe(1 << octant);
  tree.ensureBuilt();
  const marks = () => [...tree.roots.map(r => tree.marksFor(tree.cellOf(r), 0).words), ...[0, 1].map(o => sea.block([...sea.shown][1]!, o, 0).words)];
  for (const words of marks()) for (const p of drawn(words, 100)) expect(nearest(p, before)).toBeLessThan(.01);
  const own = marks().map(words => drawn(words, 100 + GROW_S)), middle = marks().map(words => drawn(words, 100 + GROW_S / 2));
  expect(own.flat().filter(p => nearest(p, before) > .5).length).toBeGreaterThan(120);
  own.forEach((all, k) => all.forEach((p, i) => {
    const start = drawn(marks()[k]!.subarray(12 * i, 12 * i + 12), 100)[0]!, half = middle[k]![i]!;
    expect(Math.abs(nearest(half, [start]) - nearest(p, [start]) / 2)).toBeLessThan(.001);
  }));

  tree.settle(102);
  tree.ensureBuilt();
  drawn(marks()[0]!, 0).forEach((p, i) => expect(nearest(p, [own[0]![i]!])).toBeLessThan(.001));
  tree.growTile(child, from, -200);
  sea.grow(child, -200);
  marks().forEach((words, k) => drawn(words, 200).forEach((p, i) => expect(nearest(p, [own[k]![i]!])).toBeLessThan(.001)));
  for (const words of marks()) for (const p of drawn(words, 200 + GROW_S)) expect(nearest(p, before)).toBeLessThan(.01);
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
  expect(galaxies / volume / number).toBeGreaterThan(.75);
  expect(galaxies / volume / number).toBeLessThan(1.3);
  expect(light / volume / lightSun).toBeGreaterThan(.75);
  expect(light / volume / lightSun).toBeLessThan(1.3);
});
