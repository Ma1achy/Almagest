import { valueOf } from '../../../../names/value';
/** The lands of cloud/niches: the same numbers as its own program gave, and a living place of them. */
import { beforeEach, expect, it } from 'vitest';
import { solved, type LandName, PLANT_WORDS } from '../../../../../../src/makers/land/local-ground/niches';
import { keptOf } from '../../../../../../src/makers/land/local-ground/kept';
import { livingPlace } from '../../../../../../src/makers/life/flora/sites/all';
import { PLANT, type PlantId } from '../../../../../../src/makers/life/flora/herbs/records';
import { TREES } from '../../../../../../src/makers/life/flora/trees/all';
import { mesh, tilesOf } from '../../../../../../src/kinds/land/rock-roof/index';
import old from './checks.reference.json';

beforeEach(() => new Promise<void>(done => { setTimeout(done, 400); }));

it.each(['pan', 'cave'] as const)('solves %s as the old program did', name => {
  const t0 = performance.now(), l = solved(name as LandName), o = old[name]; console.log(name, `${((performance.now() - t0) / 1000).toFixed(1)} s`, l.plants.length / PLANT_WORDS, 'plants');
  expect(l.plants.length / PLANT_WORDS).toBe(o.plants); expect(l.view).toEqual(o.view);
  o.levels.forEach((q, i) => { const m = l.levels[i]!; expect([m.n, m.dx, m.x0, m.y0]).toEqual([q.n, q.dx, q.x0, q.y0]); for (const [k, h, r, g, b, t] of q.at) { expect(m.h[k!]).toBeCloseTo(h!, 3); expect(m.c[4 * k!]).toBeCloseTo(r!, 3); expect(m.c[4 * k! + 1]).toBeCloseTo(g!, 3); expect(m.c[4 * k! + 2]).toBeCloseTo(b!, 3); expect(m.tree[k!]).toBeCloseTo(t!, 3); } });
  for (const [k, ...p] of o.some) p.forEach((x, i) => expect(l.plants[PLANT_WORDS * k! + i]).toBeCloseTo(x, 2));
  const many: Record<string, number> = {}; for (let i = 0; i < l.plants.length; i += PLANT_WORDS) { const k = l.kinds[l.plants[i]!]!.name; many[k] = (many[k] ?? 0) + 1; } expect(many).toEqual(o.many);
}, 600000);
it.each(['pan', 'cave'] as const)('keeps for the page what the maker says of %s', n => { const v = livingPlace(`n-${n}`).view, k = valueOf(keptOf(`n-${n}`)); v.eye.forEach((x, i) => expect(k.eye[i]).toBeCloseTo(x, 4)); v.look.forEach((x, i) => expect(k.look[i]).toBeCloseTo(x, 4)); expect(k.fov).toBeCloseTo(v.fov, 4); }, 600000);
it('puts them into the engine as a living place, each plant by a shape that is there', () => {
  const p = livingPlace('n-cave'); for (const h of p.herbs) expect(h in PLANT, h).toBe(true);
  const box = [-20, -20, 20, 20] as const, trees = [...p.trees(...box)], herbs = p.herbs.map((h, q) => [h, [...p.plants(q, 0, ...box)].length] as const); for (const t of trees) expect(t.stem.S.name in TREES).toBe(true);
  console.log('trees', trees.length, 'herbs', herbs.map(x => x.join(' ')).join(', ')); expect(herbs.reduce((a, x) => a + x[1], 0)).toBeGreaterThan(1000); void (0 as unknown as PlantId);
  const tiles = tilesOf('cave'); expect(tiles.length).toBeGreaterThan(5); for (const t of tiles) { const m = mesh(t, 1); expect(m.index.length).toBeGreaterThan(0); expect(Math.max(...m.index.subarray(0, 60000))).toBeLessThan(m.words.length / 5); }
}, 600000);
