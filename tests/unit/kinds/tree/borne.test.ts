import { expect, it } from 'vitest';
import '../../../../src/makers/flora/herbs/litter';
import { onLog, onTree, stones } from '../../../../src/makers/flora/sites/borne';
import { gentle } from '../../../../src/makers/flora/sites/site';
import { grownFor, wood } from '../../../../src/makers/flora/sites/wood/index';
import { TREES } from '../../../../src/makers/flora/trees/all';

const site = gentle(11, { T: 9.5, wet: 0.56, relief: 2.2, cover: 0.86 });
it('puts on the trees what the old maker put there', () => {
  // Counted by the old files themselves, run with node: living-ground/place.ts `wood`, `shared`, tree.ts `tree`.
  const all = wood(site, 0, 0, 60, 60, { trees: ['oak', 'birch', 'maple'], bushes: ['hazel'], about: [0, 0, 60] }), on = all.map(s => onTree(s.S, grownFor(s, undefined, false).E)).filter(b => b.length);
  expect(all.length).toBe(236); expect(on.length).toBeLessThanOrEqual(13); expect(on.reduce((n, b) => n + b.length, 0)).toBe(1702); expect(on.flat().reduce((z, b) => z + b.at[2], 0)).toBeCloseTo(7937.265, 1);
  for (const b of on.flat()) { expect(Math.hypot(...b.turn)).toBeCloseTo(1, 5); expect(b.size).toBeGreaterThan(0); }
}, 200000);
it('lays the stones where the old maker laid them, whatever box asks', () => {
  const big = stones(site, 0.3, 6, 6, 30, 30).filter(s => s.size > 0.088);
  expect(big.length).toBe(9); expect(big.reduce((a, s) => a + s.at[0] * s.size, 0)).toBeCloseTo(20.38131, 4);
  const four = [[6, 6, 18, 18], [18, 6, 30, 18], [6, 18, 18, 30], [18, 18, 30, 30]].flatMap(b => stones(site, 0.3, b[0]!, b[1]!, b[2]!, b[3]!)).filter(s => s.size > 0.088); expect(four.length).toBe(9);
});
it('has brackets and moss on a log', () => {
  const b = onLog(site, TREES.oak!, 10, 10, 0.7, 0.3, 5, 4321); expect(b.filter(x => x.plant === 'bracket').length).toBeGreaterThan(3); expect(b.filter(x => x.plant.includes('moss')).length).toBe(7);
  for (const x of b) expect(Math.hypot(x.at[0] - 10, x.at[1] - 10)).toBeLessThan(3);
}, 60000);
