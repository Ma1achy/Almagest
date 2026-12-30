import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { template } from '../../../../../src/kinds/shared/template/world';
import { expect, it } from 'vitest';
import { FramesNow } from '../../../../../src/engine/render/camera/flight/frames-now';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { Jobs, type Crew } from '../../../../../src/engine/run/jobs/queue';
import type { AnyKind, Cell } from '../../../../../src/engine/run/things/kind';
import { cellsRound, inCell, placeContext, Placer, placing, settingsOf, type NearGround, type PlaceAsk } from '../../../../../src/engine/run/things/place';
import { fieldsWith, groundOfCell } from '../../../../../src/engine/run/fields/near';
import { farWood } from '../../../../../src/kinds/life/forest-canopy';
import { tree } from '../../../../../src/kinds/life/tree';
import { herb } from '../../../../../src/kinds/life/herb';
import { treesIn, treeTally } from '../../../../../src/engine/simulate/life/tree/sown';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import { filmGround } from '../../simulate/life/film-ground';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatThings } from '../../../../../src/session/things/index';
import type { ByKind } from '../../../../../src/engine/render/level/open-world';

const R = 6e6, later = () => new Promise(r => setImmediate(r));
const ground: NearGround = { body: 'a', frame: 'a/ground', radiusM: R, gravity: 9.8, seed: 1, eyeM: [0, 0, R + 2] };
const post: AnyKind = { ...template, id: 'post', reachM: () => 1, place: { layers: [{ cellM: 100, reachM: 150 }],
  *tally() { yield; return { count: 7, what: 'oak', tallM: 12 }; },
  *items(_: unknown, c: Cell) { yield { n: 0, place: { frame: c.frame, offset: inCell(c, .5, .5).map(x => x * R) as [number, number, number], turn: [0, 0, 0, 1] }, data: {} }; } } };

it('tells a cell at once by its tally, and the true things take its place cell by cell', async () => {
  const source = placing([post]), waiting: { job: string; done: () => void }[] = [];
  const crew: Crew = { size: 2, hands: 1, stop() {}, run: (_s, job, data) => new Promise(done => waiting.push({ job, done: () => done(source.jobs![job]!.run(data as PlaceAsk)) })) };
  const jobs = new Jobs(crew), index = new ItemIndex(), placer = new Placer(index);
  placer.tallies = true;
  const update = () => placer.update([post], [ground], () => ({}), () => jobs, source);
  const next = async () => { const one = waiting.shift()!; one.done(); await later(); update(); return one.job; };
  update();
  const cells = placer.missing;
  expect(cells).toBeGreaterThan(4);
  expect(placer.standIns()).toEqual([]);
  const order: string[] = [];
  while (order.length < cells) order.push(await next());
  expect(order).toEqual(Array(cells).fill('tally'));
  expect(placer.standIns()).toHaveLength(cells);
  expect(index.size).toBe(0);
  expect(placer.standIns()[0]!.tally).toMatchObject({ count: 7, what: 'oak', tallM: 12 });
  expect(Math.hypot(...placer.standIns()[0]!.tally.at)).toBeCloseTo(R, 3);
  while (waiting.length) {
    const before = placer.standIns().length, made = index.size, job = await next();
    if (job === 'cell') { expect(index.size).toBe(made + 1); expect(placer.standIns()).toHaveLength(before - 1); }
  }
  expect(index.size).toBe(cells);
  expect(placer.standIns()).toEqual([]);
  jobs.stop();
});

it('asks no tally for whoever does not show them', () => {
  const asked: string[] = [], jobs = new Jobs({ size: 9, stop() {}, run: (_s, job) => { asked.push(job); return new Promise(() => {}); } });
  new Placer(new ItemIndex()).update([post], [ground], () => ({}), () => jobs, placing([post]));
  expect(new Set(asked)).toEqual(new Set(['cell']));
  jobs.stop();
});

it('marks a cell that is told on the bare page, and names it in the list of kinds', () => {
  const jobs = new Jobs({ size: 1, stop() {}, run: () => new Promise(() => {}) }), flat = new FlatThings(jobs, () => {});
  const placer = flat['things'].placer;
  expect(placer.tallies).toBe(true);
  const kind: AnyKind = { ...post, place: { ...post.place!, layers: [{ cellM: 100, reachM: 1000 }] } }, marks: number[][] = [], lines: number[][][] = [];
  placer.standIns = () => [{ kind, cell: { frame: 'f', level: 1, at: [0, 0, 0] }, tally: { count: 7.4, what: 'oak', tallM: 12, at: [0, 0, -100] } }];
  const byKind: ByKind = new Map(), out = new FlatScene();
  out.mark = (_, x, y, z) => { marks.push([x, y, z]); };
  out.line = (_, a, b) => { lines.push([[...a], [...b]]); };
  const camera = defaultCamera(800, 600), frame = universeFrame('f');
  const now = new FramesNow(camera, { scene: frame, known: [frame] });
  now.in = () => ({ eye: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], metres: 1 });
  flat['standIns'](out, camera, now, byKind);
  expect([...byKind]).toEqual([['post, not made yet, mostly oak', { count: 7, colour: expect.any(Number) }]]);
  expect(marks).toEqual([[0, 0, -100]]);
  expect(lines[0]![1]![2]).toBeCloseTo(-112, 6);
  jobs.stop();
});

it('tallies a wood from its causes near to what is then sown', () => {
  const { ground: g } = filmGround(), l = farWood.place!.layers[2]!, on = [tree];
  const told = { count: 0, tall: 0 }, sown = { count: 0, tall: 0 }, species = new Set<string>(), toldSpecies = new Set<string>();
  for (const at of cellsRound(g, l.cellM, 900).slice(0, 12)) {
    const cell = { ...at, layer: 2 }, fields = fieldsWith(on, groundOfCell(g.land, g.radiusM, cell)), ctx = placeContext(farWood, cell, g, fields, settingsOf(farWood));
    const tally = atOnce(treeTally(ctx, cell, true, 8)), trees = [...treesIn(ctx, cell, true, 8)];
    if (tally) { told.count += tally.count; told.tall += tally.count * tally.tallM; toldSpecies.add(tally.what); }
    for (const t of trees) { sown.count++; sown.tall += t.tallM; species.add(t.set.species); }
  }
  console.log({ told: told.count, sown: sown.count, toldTallM: told.tall / told.count, sownTallM: sown.tall / sown.count, toldSpecies: [...toldSpecies], species: species.size });
  expect(sown.count).toBeGreaterThan(100);
  expect(told.count / sown.count).toBeGreaterThan(0.5);
  expect(told.count / sown.count).toBeLessThan(2);
  expect(told.tall / told.count / (sown.tall / sown.count)).toBeGreaterThan(0.75);
  expect(told.tall / told.count / (sown.tall / sown.count)).toBeLessThan(1.33);
  expect(told.count).toBe(sown.count);
  for (const s of toldSpecies) expect(species).toContain(s);
});

it('tallies the small plants of a place from its causes near to what is then sown', () => {
  const { ground: g } = filmGround(), on = [tree, herb];
  let told = 0, sown = 0;
  for (const layer of [2, 3, 4]) {
    const l = herb.place!.layers[layer]!;
    for (const at of cellsRound(g, l.cellM, l.reachM).slice(0, 8)) {
      const cell = { ...at, layer }, fields = fieldsWith(on, groundOfCell(g.land, g.radiusM, cell)), ctx = placeContext(herb, cell, g, fields, settingsOf(herb, { amount: 1 }));
      const tally = atOnce(herb.place!.tally!(ctx, cell));
      told += tally?.count ?? 0;
      for (const item of herb.place!.items(ctx, cell)) if (item.n < 500) sown += item.pieces!.length;
    }
  }
  console.log({ told, sown });
  expect(sown).toBeGreaterThan(200);
  expect(told / sown).toBeGreaterThan(0.5);
  expect(told / sown).toBeLessThan(2);
});
