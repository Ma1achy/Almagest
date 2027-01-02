import { expect, it } from 'vitest';
import { HOLM_TREES } from '../../../../../src/makers/life/flora/trees/invent';
import { earthBushes, earthTrees } from '../../../../../src/makers/life/flora/growth/species/earth';
import { TREES } from '../../../../../src/makers/life/flora/trees/all';
import { HOLM, body, frameOf, isles } from '../../../../../src/makers/land/local-ground/isles/index';
import { strandsOf, treesOn } from '../../../../../src/makers/land/local-ground/isles/growth';

import type { Cell } from '../../../../../src/engine/run/things/kind';
import { islesOver } from '../../../../../src/engine/run/things/ground/isles';
import { hanging } from '../../../../../src/makers/land/local-ground/isles/strands';
import { PLANT, type PlantId } from '../../../../../src/makers/life/flora/herbs/records';

const all = isles(HOLM, -6000, -6000, 6000, 6000, 12);
it('grows the old maker\'s woods on the pieces, and nothing on a splinter', () => {
  // Counted in alien-lands (cloud/alien-lands acf744467) by its own code: the same trees at the same feet.
  expect([3, 8].map(k => treesOn(HOLM, all[k]!).length)).toEqual([5363, 102]);
  expect(treesOn(HOLM, all[20]!)).toEqual([]);
});
it('stands every tree on rock, upright on the land\'s axes', () => {
  const i = all[8]!, B = body(i), from = frameOf(i).from;
  for (const t of treesOn(HOLM, i)) { const [x, y, z] = from(t.at); expect(B.f(x, y, z - 0.4)).toBeGreaterThan(0); expect(B.f(x, y, z + 1.2)).toBeLessThanOrEqual(0); expect(t.stem.S.name).not.toBe('holm-giant'); }
});
it('its kinds are known to the tree maker, with matter of their own', () => { for (const k of Object.keys(HOLM_TREES)) { expect(TREES[k]).toBe(HOLM_TREES[k]); expect([...earthTrees, ...earthBushes]).not.toContain(HOLM_TREES[k]); } });
it('hangs vines and roots from rock, down and never up through the piece', () => {
  const i = all[3]!, B = body(i), from = frameOf(i).from, s = strandsOf(i), sorts = new Set(s.map(x => x.plant));
  const held = s.filter(x => { const [a, b, z] = from(x.at); return B.f(a * 0.985, b * 0.985, z - 0.3) > -1.5; }).length;
  console.log(s.length, 'strands of', sorts.size, 'sorts;', held, 'against rock'); expect(s.length).toBeGreaterThan(1000); expect(held / s.length).toBeGreaterThan(0.9);
  for (const id of sorts) { const p = PLANT[id as PlantId]; expect(p.low).toBeLessThan(-1); expect(-p.low).toBeGreaterThan(p.high); }
  const beds = hanging(i); expect(beds.reduce((a, b) => a + b.all.length, 0)).toBe(s.length);
});
it('floats over a world only where its record says so, the same for every kind, and clear of the ground', () => {
  const R = 6e6, high = 400, climate = Array.from({ length: 12 }, () => ({ kelvin: 292, rainMm: 5, wind: [3, 1, 0] as const })), cell: Cell = { frame: 'ground', level: 10, at: [0, 500, 520] };
  const ctx = (floats?: number) => ({ body: { id: 'a', radiusM: R, gravity: 9.8, land: { seed: 3, gravity: 9.8, oldestGyr: 3, ...floats !== undefined && { floats } } }, fields: { at: (f: string) => f === 'climate' ? climate : high } }) as unknown as Parameters<typeof islesOver>[0];
  expect(islesOver(ctx(), cell)).toBeNull(); expect(islesOver(ctx(0), cell)).toBeNull(); expect(islesOver(ctx(1), cell)!.isles).toEqual([]);
  const a = islesOver(ctx(14), cell)!, b = islesOver(ctx(14), cell)!, near = Array.from({ length: 12 }, (_, k) => islesOver(ctx(14), { ...cell, at: [0, 500 + k, 520] })!.isles.length);
  console.log('pieces over 12 cells:', near.join()); expect(JSON.stringify(a.isles)).toBe(JSON.stringify(b.isles)); expect(near.some(n => n > 3)).toBe(true);
  for (const i of a.isles) { expect(i.c[2] - 0.95 * i.T).toBeGreaterThan(high); expect(Math.hypot(...a.put(i.c)) - R).toBeCloseTo(i.c[2], -1); }
});
