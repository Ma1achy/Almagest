import { afterEach, expect, it } from 'vitest';
import { Mesh, Scene } from '../../../../../../src/makers/life/flora/growth/kit';
import '../../../../../../src/makers/life/flora/herbs/slots';
import { grow, wood } from '../../../../../../src/makers/life/flora/growth/grow';
import { thinnedShoot } from '../../../../../../src/makers/life/flora/growth/leaf';
import { ready } from '../../../../../../src/makers/life/flora/growth/tree';
import { plant } from '../../../../../../src/makers/life/flora/herbs/plants';
import { TREES } from '../../../../../../src/makers/life/flora/trees/all';
import { STANDING, alone, measure, rowOf, skeletonRow } from './measure';
import old from './forms.reference.json';

const SHAPE = 3;
const FORM = 2e-5, COLOUR = 0.01, FAINT = 5e-3;
function same(now: readonly number[], then: readonly number[], what: string): void {
  expect(now[0], `triangles of ${what}`).toBe(then[0]);
  now.forEach((v, i) => {
    const shape = i < SHAPE, off = Math.abs(v - then[i]!) / Math.max(Math.abs(then[i]!), shape ? 1e-9 : FAINT);
    expect(off, `number ${i} of ${what}`).toBeLessThan(shape ? FORM : COLOUR);
  });
}
const thirds = [0, 1, 2];
afterEach(() => new Promise<void>(done => { setImmediate(done); }));

for (const third of thirds) it(`small plants keep the triangles, area, height and colours of the old ones (${third + 1} of 3)`, () => {
  for (const [key, then] of Object.entries(old.herbs).filter((_, i) => i % 3 === third)) {
    const [name, seed, thin] = key.split('/') as [string, string, string], sc = Object.assign(new Scene(), { herbGrowth: 'whole-plant' as const });
    same(rowOf(measure(sc, plant(sc, name, Number(seed), Number(thin)))), then, key);
  }
}, 90_000);

const EVERY_FULL_GROWN = 4;
for (const [index, [name, then]] of Object.entries(old.trees).entries()) it(`${name} keeps the skeleton, wood and shoots of the old one`, () => {
  const S = TREES[name]!, sc = new Scene(), k = ready(sc, S, {}), mats = [k.plain, k.leaf, k.extra].map(i => sc.mat[i]!);
  STANDING.forEach((stand, i) => {
    if (stand.age === 1 && index % EVERY_FULL_GROWN) return;
    const K = grow(S, stand), was = then.grown[i]!;
    skeletonRow(K).forEach((v, q) => expect(Math.abs(v - was.skeleton[q]!), `skeleton ${q}`).toBeLessThanOrEqual(FORM * Math.abs(was.skeleton[q]!)));
    was.wood.forEach((row, l) => same(rowOf(measure(alone(wood(S, K, 0, l + 1, { cell: S.bark.cell, holdsGirth: false }), mats), 0)), row, `wood ${l + 1}`));
  });
  // source: growth/leaf.ts, ribs and stalks are leaf now; painted as wood, as the old program did, each shoot is the old one
  then.shoots.forEach((row, l) => same(rowOf(measure(alone(thinnedShoot(k.shoots[0]!, { wood: 0, leaf: 1, extra: 2, rib: 0 }, l, 0, new Mesh()), mats), 0)), row, `shoot ${l}`));
}, 60_000);
