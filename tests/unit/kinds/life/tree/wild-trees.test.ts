/** Species that no list holds (makers/life/flora/trees/wild.ts): drawn from an address, of one family, fit to stand. */
import { expect, it } from 'vitest';
import { childOf } from '../../../../../src/core/random/chain';
import { SUBSTANCES } from '../../../../../src/core/physics/matter/substances/index';
import { leafMix, paintMix } from '../../../../../src/core/physics/matter/substances/wild';
import { leafColour } from '../../../../../src/core/physics/light/colour/pigment';
import { half } from '../../../../../src/makers/life/flora/growth/leaf';
import { TREES } from '../../../../../src/makers/life/flora/trees/all';
import { LINEAGES, addressOf, climateOf, homeOf, kindsNear, lineageOf, nameFor, wildNamed } from '../../../../../src/makers/life/flora/trees/wild';
import { matterOf } from '../../../../../src/engine/simulate/life/tree/record';
import { boughs } from '../../../../../src/engine/simulate/life/tree/boughs';
import { formOf, leaves, timber } from '../../../../../src/engine/simulate/life/tree/form';

const home = (i: number, star = 5772, g = 9.81) => homeOf({ world: childOf(11, 'world', i), star, light: 1 }, g, 101325);
const all = Array.from({ length: 24 }, (_, i) => home(i)).flatMap(h => [[-6, 0.5], [9, 0.5], [16, 0.3], [25, 0.85]].flatMap(([T, w]) => [0, 1, 2].flatMap(l => kindsNear(h, T!, w!, l))));
it('a name is an address: the same record from the name alone, in any order', () => {
  expect(all.length).toBeGreaterThan(600); const some = all.filter((_, i) => i % 7 === 0), first = some.map(n => JSON.stringify(wildNamed(n))); for (const n of [...some].reverse()) expect(nameFor(addressOf(n))).toBe(n);
  expect([...some].reverse().map(n => JSON.stringify(TREES[n])).reverse()).toEqual(first); expect(TREES.oak!.name).toBe('oak'); expect(TREES['no such tree']).toBeUndefined(); expect(Object.keys(TREES).some(k => k.startsWith('wild:'))).toBe(false);
});
it('every one can stand, and its numbers are sound', () => {
  for (const n of all) { const S = wildNamed(n), a = addressOf(n); expect(S.H, n).toBeGreaterThan(0.2); expect(S.H, n).toBeLessThan(110); if (a.layer < 2) expect(S.D, n).toBeGreaterThanOrEqual((S.H / 45) ** 1.5 * Math.sqrt(a.home.g) - 1e-9);
    for (const v of [S.R, S.lai, S.leaf.L, S.leaf.W, S.marks, S.limbs, ...S.angle, S.niche.T, ...S.bark.top]) expect(Number.isFinite(v) && v > 0 || v === S.niche.T, n).toBe(true); for (let i = 1; i < 40; i++) { const w = half(S.leaf, i / 40); expect(w >= -1e-9 && w < 1.3, `${n} ${w}`).toBe(true); } expect(Math.abs(S.niche.T - climateOf(a)[0])).toBeLessThan(2.01); }
});
it('traits go together: dry kinds have smaller leaves than wet ones, cold ones are lower, and a family keeps its leaf and bark', () => {
  const of = (T: number, w: number, f: (n: string) => number) => { const v = Array.from({ length: 60 }, (_, i) => kindsNear(home(100 + i), T, w, 0)).flat().map(f); return v.reduce((a, b) => a + b, 0) / v.length; }, size = (n: string) => Math.log(wildNamed(n).leaf.L * wildNamed(n).leaf.W), tall = (n: string) => wildNamed(n).H;
  expect(of(22, 0.9, size)).toBeGreaterThan(of(22, 0.1, size) + 0.8); expect(of(14, 0.7, tall)).toBeGreaterThan(1.5 * of(-8, 0.7, tall));
  const by = new Map<string, Set<string>>(); for (const n of all) { const a = addressOf(n), k = `${a.home.world} ${a.lineage}`; by.set(k, (by.get(k) ?? new Set()).add(`${wildNamed(n).leaf.shape} ${wildNamed(n).bark.kind}`)); } for (const s of by.values()) expect(s.size).toBe(1);
  expect(new Set([...by.values()].map(s => [...s][0])).size).toBeGreaterThan(12); expect(new Set(Array.from({ length: LINEAGES }, (_, i) => JSON.stringify(lineageOf(home(1), i)))).size).toBe(LINEAGES);
});
it('its colours are mixed from what the table holds, near to what its pigments say', () => {
  const ids = new Set(SUBSTANCES.map(s => s.id)); let worst = 0;
  for (const n of all.filter((_, i) => i % 9 === 0)) { const S = wildNamed(n), m = leafMix(S.pigment); expect(m.ids.every(x => ids.has(x))).toBe(true); expect(m.share.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6); expect(m.ids.length).toBeLessThanOrEqual(4); expect(paintMix(S.bark.top).ids.every(x => ids.has(x))).toBe(true); void matterOf(n); void matterOf(n, 5); worst = Math.max(worst, leafColour(S.pigment).refl[1]!); }
  expect(worst).toBeLessThan(0.4);
});
it('grows: wood, leaves and the marks of a far crown for one of each layer', () => {
  for (const l of [0, 1, 2]) { const n = kindsNear(home(3), 12, 0.6, l)[0]!, key = { species: n, stand: 0, g: 10, as: { age: 0.8, seed: 5, crowd: 0.2 } }, f = formOf(key); expect(f.K.H).toBeGreaterThan(0.2); for (const m of [timber(key, 5), leaves(key, 5), boughs(key)]) expect(m.words.length, n).toBeGreaterThan(20); }
});
