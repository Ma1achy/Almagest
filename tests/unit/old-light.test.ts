/** Numbers of cloud/engine-light e6a4ee21, worked out there by these same lines, and here. The files came over whole, so the tolerance is that of nine written digits. */
import { expect, it } from 'vitest';
import { beside, stand } from '../../src/photometric/body/arrive';
import { lampTable, shining, type Lamp } from '../../src/photometric/body/lamps';
import { laySheets } from '../../src/photometric/body/sunview';
import type { V3 } from '../../src/photometric/body/light';

const OLD = {"stand":[[34759.1407,0.999999583,0.000677400723,0.000611776039,1.7,232.646292,-4,5.00001531,64,0.945786151],[84995.6408,0.999999583,0.000677400723,0.000611776039,1.7,121.046332,-4,20.0001207,109,0.855799891]],"sheets":[[8,3389.99576,2.39852851,3.21980226,-0.992876838,0.119145221,0],[64,3389.93775,19.2258753,25.4159531,-0.992876838,0.119145221,0],[256,3389.30827,76.9286558,101.943516,-0.992876838,0.119145221,0]],"town":[162,0,1,0,1,0,0,1,2.8022728,1,0,0,162,-1,0,0,0,93268053800000,41889617700000,10817599800000,14.1995763,47853,45750,48563,48761],"beside":[0.820927124,0.568378093,0.055,-0.237270782,0.25191031,0.938213074,0.87023065,79.4436398]} as Record<string, unknown>;
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const hills = (d: V3) => { const x = Math.atan2(d[1], d[0]) * 3.39e6, y = Math.asin(d[2]) * 3.39e6; return 420 * Math.exp(-(((x - 2600) / 500) ** 2)) + 700 * Math.exp(-((x + 2500) ** 2 + (y - 2200) ** 2) / 6e5) + 45 * Math.sin(x / 310) * Math.sin(y / 270); };
/** Every number within a part in a hundred million of the old one. */
function same(a: unknown, b: unknown, at = ''): void {
  if (Array.isArray(b)) { expect((a as unknown[]).length, at).toBe(b.length); b.forEach((x, i) => same((a as unknown[])[i], x, at + '/' + i)); return; }
  expect(Math.abs((a as number) - (b as number)), at).toBeLessThanOrEqual(1e-8 * Math.max(Math.abs(b as number), 1));
}
it('the chooser: two places to stand', () => { same(stand({ near: [1, 0, 0], reachM: 4000, pole: [0, 0, 1], radiusM: 3.39e6, height: hills, dayS: 88000, air: .15, half: .42, seed: 7, suns: t => { const a = 1 - 2 * Math.PI * t / 88000; return [{ way: unit([Math.cos(a), Math.sin(a), .2]), light: 1 }]; } }, 2).map(x => [x.wait, ...x.place, x.high, x.heading, x.pitch, x.sunUp, x.sunOff, x.draft.score]), OLD.stand); });
it('the chooser: the side of a ball', () => { const b = beside({ from: unit([1, .2, .1]), suns: [unit([.7, -.7, .1])], pole: unit([0, .4, .917]), half: .36 }); same([...b.dir, ...b.up, b.score, b.phase], OLD.beside); });
it('the sheets of a sun', () => {
  // The rule is the old one; the nearest is narrower and its texels finer, so that a wall near by has an edge (sunview.ts, NEAR and SUN_CELLS). So they lie as far ahead as they did for their size, to a texel's share.
  const now = laySheets(unit([.12, 1, .1]), [0, 0, 1], [3390.5, 0, 0], [0, .6, .8], 3390); expect(now.map(x => x.half)).toEqual([1, 8, 32]);
  now.forEach((x, i) => { const [half, , y, z, ...right] = (OLD.sheets as number[][])[i]!; same([...x.right], right); expect(x.at[1]! / x.half).toBeCloseTo(y! / half!, 1); expect(x.at[2]! / x.half).toBeCloseTo(z! / half!, 1); });
});
it('the table of a town of 700 lamps', () => {
  let q = 3; const rnd = () => (q = q * 48271 % 2147483647) / 2147483647; const bands = { channels: [.61, .547, .462].map(x => [[x, 1] as [number, number]]), z: 0 };
  const lamps: Lamp[] = Array.from({ length: 700 }, () => ({ at: [6e6, 4000 * (rnd() - .5), 4000 * (rnd() - .5)], lumens: 9000 * rnd(), kelvin: rnd() < .2 ? 4000 : 2200, radiusM: .15 })), on = shining(lamps, v => v, [6001, .3, .1], [unit([-.02, 1, 0])], bands, 1e-3), t = lampTable(on, [0, 1, 0], [0, 0, 1], [1, 0, 0], [-1, 0, 0], 1), sum = (a: number, b: number, k: number) => { let x = 0; for (let i = a + k; i < b; i += 4) x += t.texels[i]!; return x; };
  same([on.length, ...t.head, ...[0, 1, 2, 3].map(k => sum(0, 2048, k)), ...[0, 1, 2, 3].map(k => sum(2048, 8960, k))], OLD.town);
});
