// source: cloud/engine-light e6a4ee21
import { expect, it } from 'vitest';
import { beside, stand } from '../../../../../src/makers/land/planet-sites/standing';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';

const OLD = {"stand":[[34759.1407,0.999999583,0.000677400723,0.000611776039,1.7,232.646292,-4,5.00001531,64,0.945786151],[84995.6408,0.999999583,0.000677400723,0.000611776039,1.7,121.046332,-4,20.0001207,109,0.855799891]],"beside":[0.820927124,0.568378093,0.055,-0.237270782,0.25191031,0.938213074,0.87023065,79.4436398]} as Record<string, unknown>;
const unit = (v: Vector3): Vector3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const hills = (d: Vector3) => { const x = Math.atan2(d[1], d[0]) * 3.39e6, y = Math.asin(d[2]) * 3.39e6; return 420 * Math.exp(-(((x - 2600) / 500) ** 2)) + 700 * Math.exp(-((x + 2500) ** 2 + (y - 2200) ** 2) / 6e5) + 45 * Math.sin(x / 310) * Math.sin(y / 270); };
function same(a: unknown, b: unknown, at = ''): void {
  if (Array.isArray(b)) { expect((a as unknown[]).length, at).toBe(b.length); b.forEach((x, i) => same((a as unknown[])[i], x, at + '/' + i)); return; }
  expect(Math.abs((a as number) - (b as number)), at).toBeLessThanOrEqual(1e-8 * Math.max(Math.abs(b as number), 1));
}
it('the chooser: two places to stand', () => { same(stand({ near: [1, 0, 0], reachM: 4000, pole: [0, 0, 1], radiusM: 3.39e6, height: hills, dayS: 88000, air: .15, half: .42, seed: 7, suns: t => { const a = 1 - 2 * Math.PI * t / 88000; return [{ way: unit([Math.cos(a), Math.sin(a), .2]), light: 1 }]; } }, 2).map(x => [x.wait, ...x.place, x.high, x.heading, x.pitch, x.sunUp, x.sunOff, x.draft.score]), OLD.stand); });
it('the chooser: the side of a ball', () => { const b = beside({ from: unit([1, .2, .1]), suns: [unit([.7, -.7, .1])], pole: unit([0, .4, .917]), half: .36 }); same([...b.dir, ...b.up, b.score, b.phase], OLD.beside); });
