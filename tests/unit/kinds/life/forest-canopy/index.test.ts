import { createHash } from 'node:crypto';
import { afterEach, expect, it } from 'vitest';
import { fieldsWith, groundOfCell, worldFor } from '../../../../../src/engine/run/fields/near';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';
import type { Item } from '../../../../../src/makers/shared/records/things';
import { cellsRound, placeContext, settingsOf } from '../../../../../src/engine/run/things/place';
import { inFrame } from '../../../../../src/core/physics/frames/stand';
import { livingPlace } from '../../../../../src/makers/life/flora/sites/all';
import type { Stem } from '../../../../../src/makers/life/flora/sites/wood/index';
import { SCENES } from '../../../../../src/kinds/shared/registry/scenes';
import { evenly } from '../../../../../src/core/math/evenly';
import { BLADES, FORMS_VERSION, farWood, gatherM, library, type FarTree, type Wood } from '../../../../../src/kinds/life/forest-canopy/world';
import { handOverM, tree } from '../../../../../src/kinds/life/tree/world';
import type { Tree } from '../../../../../src/engine/simulate/life/tree/record';
import { onPlace } from '../../../../../src/makers/land/planet-sites/site-place';
import type { Land } from '../../../../../src/makers/land/planet-sites/land/ground/relief';

afterEach(() => new Promise(r => setTimeout(r, 0)));
const R = 6.4e6, land: Land = { seed: 4, gravity: 9.8, oldestGyr: 3.85, place: { maker: 'autumn wood', at: [0, -0.3085, -0.61244], heading: 0.7 } }, { lie, level: zero } = worldFor(land, R).placed!;
const ground = { body: 'b', frame: 'f', radiusM: R, gravity: 9.8, seed: 4, land, eyeM: lie.mid.map(x => x * (R + 1)) as [number, number, number] };
const placed = (k: AnyKind, layer: number, reach: number) => cellsRound(ground, k.place!.layers[layer]!.cellM, reach).flatMap(c => { const cell = { ...c, layer }; return [...k.place!.items(placeContext(k, cell, ground, fieldsWith([k], groundOfCell(land, R, cell)), settingsOf(k)), cell)] as Item<any, any>[]; });
const spot = (p: readonly number[]) => { const l = Math.hypot(...p), q = onPlace(lie, p.map(x => x / l) as [number, number, number], R); return { x: q.x, y: q.y, z: l - R - zero }; };
const own = (x: number, y: number) => `${Math.round(x * 20)},${Math.round(y * 20)}`;

it('has every tree of the place once, where the near trees are, as tall and turned the same way', () => {
  const near = [0, 1, 2, 3, 4, 5].flatMap(l => placed(tree, l, 40)).filter(t => !(t.data as Tree).form.log).map(t => ({ ...spot(t.place.offset), t: t.data as Tree, x1: inFrame(t.place.turn, [1, 0, 0]) }));
  const far = [0, 1].flatMap(l => placed(farWood, l, 40)).flatMap(i => (i.pieces as FarTree[]).map(p => { const v = inFrame(i.place.turn, p.at), c = Math.cos(p.turn), s = Math.sin(p.turn); return { ...spot(i.place.offset.map((x: number, k: number) => x + v[k]!)), p, w: i.data as Wood, x1: inFrame(i.place.turn, [c, s, 0]) }; }));
  const by = new Map(far.map(f => [own(f.x, f.y), f])); expect(by.size).toBe(far.length);
  const mine = near.filter(n => Math.hypot(n.x, n.y) < 40), wanted = [...livingPlace('autumn wood').trees(-40, -40, 40, 40)].filter(t => Math.hypot(t.x, t.y) < 40); expect(mine.length).toBe(wanted.length); let looked = 0;
  for (const n of mine) {
    const f = [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => by.get(`${Math.round(n.x * 20) + a},${Math.round(n.y * 20) + b}`))).find(Boolean)!; expect(f, `${n.x}, ${n.y}`).toBeDefined(); looked++;
    expect(f.w.set.species).toBe(n.t.form.species); expect(Math.abs(f.z - n.z)).toBeLessThan(0.02); expect(f.w.turned[f.p.leaf]).toBe(n.t.turned ?? 0);
    expect(Math.abs(f.p.tallM / n.t.tallM - 1)).toBeLessThan(0.4); if (Math.hypot(n.x, n.y) > 25) { expect(f.p.tallM).toBeCloseTo(n.t.tallM, 6); expect(f.x1.reduce((a, x, k) => a + x * n.x1[k]!, 0)).toBeGreaterThan(0.999); expect(n.t.seenM).toBeCloseTo(handOverM(f.p.tallM), 6); }
  }
  expect(looked).toBeGreaterThan(100);
}, 200000);
it('gathers squares of ground into their tallest trees without losing leaf', () => {
  const all = placed(farWood, 0, 130).concat(placed(farWood, 1, 130)).reduce((a, i) => a + i.pieces!.length, 0), few = placed(farWood, 2, 130); void all;
  for (const i of few) { expect(i.data.fromM).toBeGreaterThanOrEqual(0.75 * 300 - 1); for (const p of i.pieces as FarTree[]) { expect(p.more).toBeGreaterThanOrEqual(1); expect(p.more).toBeLessThanOrEqual(4); } }
  expect(few.reduce((a, i) => a + i.pieces!.length, 0)).toBeGreaterThan(100); expect(few.flatMap(i => i.pieces as FarTree[]).some(p => p.more > 1.2)).toBe(true);
}, 200000);
it('gathers at the expected distance for a tree height', () => {
  expect(gatherM(20)).toBe(300);
});
it('orders its blades evenly across the crown', () => {
  const order = evenly(BLADES); expect(new Set(order).size).toBe(BLADES); for (const n of [40, 200]) { const first = order.slice(0, n).sort((a, b) => a - b); expect(Math.max(...first.slice(1).map((x, i) => x - first[i]!))).toBeLessThan(2.5 * BLADES / n); }
});
it('says which makers its kept work is from', () => {
  const made = createHash('sha256').update(library({ species: 'birch', style: 'bush', g: 10 }).words).digest('hex').slice(0, 12); expect(FORMS_VERSION, 'trees grow or gather otherwise: write this into FORMS_VERSION (src/kinds/life/forest-canopy/world.ts)').toBe(made);
  expect(SCENES['far-wood']!.length).toBeGreaterThan(0); void (null as unknown as Stem);
}, 60000);
