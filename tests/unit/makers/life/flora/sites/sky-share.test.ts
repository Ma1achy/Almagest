import { valueOf } from '../../../../names/value';
import { expect, it } from 'vitest';
import { livingPlace } from '../../../../../../src/makers/life/flora/sites/all';
import { keptOf } from '../../../../../../src/makers/land/local-ground/kept';
import { texelM } from '../../../../../../src/core/math/cube';
import { makePage } from '../../../../../../src/kinds/land/planet/land/page/index';
import { world } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { livingSphere } from '../../../../../../src/engine/simulate/worlds/scene';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';
import { herb } from '../../../../../../src/kinds/life/herb/world';
import { tree } from '../../../../../../src/kinds/life/tree/world';
import { treeAt } from '../../../../../../src/engine/simulate/life/tree/record';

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
it('stands in the pages of the ground where trees hide the sky, and fades where the page shows crowns', () => {
  const s = livingSphere(WORLDS.wet, 'world', [0, 0, 0], 6.2e6), { at } = valueOf(keptOf('l-taiga')), page = (texel: number, maker: 'l-taiga' | 'l-meadow') => {
    const w = world({ ...s.land!, grown: true, close: true, place: { maker, at, heading: 0 } }, s.radiusM); let level = 0; while (texelM(s.radiusM, level) > texel) level++; const n = 2 ** level, p = makePage(w, at[0], level, Math.floor((at[1] + 1) / 2 * n), Math.floor((at[2] + 1) / 2 * n));
    let sum = 0; for (let k = 3; k < p.state.length; k += 4) sum += p.state[k]! / 255; return sum / (p.state.length / 4);
  };
  const near = page(0.3, 'l-taiga'), open = page(0.3, 'l-meadow'), far = page(3, 'l-taiga'); console.log('hidden: taiga', near.toFixed(3), 'meadow', open.toFixed(3), 'taiga from afar', far.toFixed(3));
  expect(near).toBeGreaterThan(0.1); expect(open).toBeLessThan(0.5 * near); expect(far).toBe(0);
}, 300000);
