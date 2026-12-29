/** Small plants, stems and logs know what share of the sky the trees over them leave open: the old maker's own `shade`, by which it sowed them. */
import { expect, it } from 'vitest';
import { livingPlace } from '../../../src/flora/sites/all';
import { herb } from '../../../src/kinds/herb/index';
import { tree, treeAt } from '../../../src/kinds/tree/index';

it('is small in a dense wood and whole on open land', () => {
  const of = (id: 'l-taiga' | 'p-rainforest' | 'l-meadow') => { const p = livingPlace(id), all: number[] = []; for (let x = -20; x <= 20; x += 2) for (let y = -20; y <= 20; y += 2) all.push(p.open!(x, y)); return all; };
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length, [t, r, m] = [of('l-taiga'), of('p-rainforest'), of('l-meadow')]; console.log('taiga', mean(t).toFixed(2), 'rainforest', mean(r).toFixed(2), 'meadow', mean(m).toFixed(2));
  for (const v of [...t, ...r, ...m]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1.001); } expect(mean(t)).toBeLessThan(0.8); expect(mean(r)).toBeLessThan(mean(m)); expect(mean(m)).toBeGreaterThan(0.85);
}, 120000);
it('goes with each plant and each stem, and is whole where nobody says it', () => {
  const v = (open?: number) => (herb.piece!.values as (h: object) => { form: number })({ at: [0, 0, 0], turn: [0, 0, 0, 1], size: 1, form: 3, own: 0.5, open }).form;
  expect(v(0.2) >>> 16).toBe(51); expect(v() >>> 16).toBe(255); expect(v(0.2) & 255).toBe(3); expect(v(0.2) >>> 8 & 255).toBe(128);
  const place = { frame: 'site', offset: [0, 0, 0], turn: [0, 0, 0, 1] } as never, open = (o?: number) => (tree.fixed as (t: unknown) => { open: number })(treeAt(0, place, { species: 'oak', stand: 0, g: 10 }, 1, 0.5, 0, o).data).open; expect(open(0.3)).toBe(0.3); expect(open()).toBe(1);
});
