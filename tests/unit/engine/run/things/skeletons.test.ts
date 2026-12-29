import { expect, it } from 'vitest';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { growing } from '../../../../../src/engine/run/things/skeleton';
import { tree } from '../../../../../src/kinds/life/tree';
import { farWood } from '../../../../../src/kinds/life/forest-canopy';
import { herb } from '../../../../../src/kinds/life/herb';
import { formOf, grownOf, type FormKey } from '../../../../../src/engine/simulate/life/tree/form';
import { skeletonOf } from '../../../../../src/makers/life/flora/axes';
import { skeletonOf as outlineOf } from '../../../../../src/kinds/life/herb/skeleton';
import { Skeletons, WOOD, type Plant } from '../../../../../src/session/skeletons';

const birch: FormKey = { species: 'oak', stand: 2, g: 10 }, kinds = [tree, farWood, herb];
const plant = (pxPerM: number, from: object = birch): Plant => ({ kind: tree, from, size: 1, turn: [0, 0, 0, 1], at: [0, 0, 0], heightM: 10, pxPerM, frame: 0, offset: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], metres: 1 });
const later = () => new Promise(done => setImmediate(done));

it('has every piece of living wood of the very tree at its finest, and hangs together at each level', () => {
  const { K, reachM } = formOf(birch), { levels, leaves } = skeletonOf(grownOf(birch)), wood = K.r.filter((r, i) => i && K.up[i]! >= 0 && r > 0).length + K.roots.reduce((n, { p }) => n + p.length - 1, 0);
  expect(levels.at(-1)!.radiiM.length).toBe(wood);
  expect(leaves.length).toBe(1200);
  for (const [n, { ends, radiiM, errorM }] of levels.entries()) {
    expect(ends.length).toBe(6 * radiiM.length);
    if (n) expect(radiiM.length).toBeGreaterThanOrEqual(levels[n - 1]!.radiiM.length);
    if (n) expect(errorM).toBeLessThan(levels[n - 1]!.errorM);
    for (let i = 0; i < ends.length; i += 3) expect(Math.hypot(ends[i]!, ends[i + 1]!, ends[i + 2]!)).toBeLessThanOrEqual(reachM + 1e-3);
  }
  expect(levels[1]!.radiiM.length).toBeGreaterThan(2);
  expect(levels[1]!.radiiM.length).toBeLessThan(levels.at(-1)!.radiiM.length / 10);
});

it('leaves a plant its mark until it has grown, then draws more of it the nearer it is', async () => {
  const source = growing(kinds), jobs = new Jobs({ size: 1, stop() {}, run: async (_s, job, data) => source.jobs![job]!.run(data) as object });
  const skeletons = new Skeletons(kinds, jobs), out = new FlatScene(), first = plant(4);
  expect(skeletons.draw(out, [first])).toEqual([first]);
  expect(out.lines.count).toBe(0);
  expect(skeletons.missing).toBe(1);
  const lines: number[] = [];
  for (const pxPerM of [4, 20, 100]) {
    skeletons.draw(new FlatScene(), [plant(pxPerM)]);
    await later(); await later();
    expect(skeletons.draw(new FlatScene(), [plant(pxPerM)])).toEqual([]);
    expect(skeletons.missing).toBe(0);
    lines.push(skeletons.lines);
  }
  expect(lines[0]).toBeGreaterThan(0);
  expect(lines[1]).toBeGreaterThan(2 * lines[0]!);
  expect(lines[2]).toBeGreaterThan(lines[1]!);
  const marks = skeletons.draw(new FlatScene(), Array.from({ length: 500 }, (_, i) => plant(400 / (1 + i / 10))));
  expect(skeletons.lines).toBeLessThanOrEqual(24_000);
  expect(skeletons.lines).toBeGreaterThan(6_000);
  expect(skeletons.drawn).toBeGreaterThan(5);
  expect(skeletons.drawn + marks.length).toBe(500);
  jobs.stop();
});

it('keeps the long lens detail when an earlier wide-angle job finishes last', async () => {
  const source = growing(kinds), replies: (() => void)[] = [];
  const jobs = new Jobs({ size: 2, stop() {}, run: (_s, job, data) => new Promise(resolve => {
    replies.push(() => resolve(source.jobs![job]!.run(data)));
  }) });
  try {
    const skeletons = new Skeletons(kinds, jobs), wide = plant(4), longLens = plant(100);
    skeletons.draw(new FlatScene(), [wide]);
    skeletons.draw(new FlatScene(), [longLens]);
    expect(replies).toHaveLength(2);
    replies[1]!();
    await later();
    const sharp = new FlatScene();
    skeletons.draw(sharp, [longLens]);
    expect(sharp.lines.count).toBeGreaterThan(0);
    replies[0]!();
    await later();
    const finished = new FlatScene();
    expect(skeletons.draw(finished, [longLens])).toEqual([]);
    expect(finished.lines.count).toBe(sharp.lines.count);
    expect(skeletons.missing).toBe(0);
  } finally { jobs.stop(); }
});

it.each([['all of them', 6_000_000], ['a few', 400_000]])('stops growing the plants of a picture that stands still, with room for %s', async (_, room) => {
  const source = growing(kinds); let grown = 0;
  const jobs = new Jobs({ size: 4, stop() {}, run: async (_s, job, data) => { grown++; return source.jobs![job]!.run(data) as object; } });
  const skeletons = new Skeletons(kinds, jobs, room), wood = Array.from({ length: 40 }, (_, i) => plant(3 + i, { species: 'oak', stand: i % 4, g: 5 + (i >> 2) } satisfies FormKey));
  const turns = async (n: number) => { for (let i = 0; i < n; i++) { skeletons.draw(new FlatScene(), wood); await later(); } };
  await turns(80);
  const first = grown;
  expect(first).toBeLessThanOrEqual(2 * wood.length);
  await turns(40);
  expect(grown).toBe(first);
  expect(skeletons.missing).toBe(0);
  expect(skeletons.drawn).toBeGreaterThan(2);
  jobs.stop();
});

it('asks for the largest in the picture and lets go of what was left behind', () => {
  const asked: string[] = [], jobs = new Jobs({ size: 1, stop() {}, run: (_s, _j, data) => { asked.push((data as { from: FormKey }).from.species); return new Promise(() => {}); } });
  const skeletons = new Skeletons(kinds, jobs), other = (species: string): FormKey => ({ species, stand: 1, g: 10 });
  skeletons.draw(new FlatScene(), [plant(5, other('oak')), plant(80, other('beech')), plant(20, other('spruce'))]);
  expect(asked).toEqual(['beech']);
  expect(jobs.status().waiting).toBe(2);
  skeletons.draw(new FlatScene(), [plant(5, other('oak'))]);
  expect(jobs.status().waiting).toBe(1);
  jobs.stop();
});

it('gives a small plant the outline of its own mesh', () => {
  const made = outlineOf({ plant: 'reed', form: 1 });
  expect(made.levels.at(-1)!.radiiM.length).toBeGreaterThan(3);
  expect(Math.max(...made.levels.at(-1)!.ends)).toBeGreaterThan(.3);
  expect(WOOD.map(w => w.fromM)).toEqual([...WOOD.map(w => w.fromM)].sort((a, b) => b - a));
});
