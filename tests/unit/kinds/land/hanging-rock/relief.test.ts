import { expect, it } from 'vitest';
import { valueOf } from '../../../names/value';
import { PAINT_UM } from '../../../../../src/makers/land/planet-sites/land/paint';
import { siteMaker, type Painting } from '../../../../../src/makers/land/terrain/site';
import { WORDS, columnsIn, mesh } from '../../../../../src/kinds/land/hanging-rock/index';

it('turns the face of a wall by the grain, pits and cracks of its rock, and says how matte it is', () => {
  const maker = valueOf(siteMaker('rock-granite', PAINT_UM)), [column] = valueOf(columnsIn('rock-granite', [-2, 8, 2, 12]));
  const r = maker.hangs!, fp = r.side! / 48, made = mesh(column!, 48);
  const f = new Float32Array(made.words.buffer), middle = [(column!.i + 0.5) * r.side!, (column!.j + 0.5) * r.side!, (column!.low + column!.high) / 2];
  const one: Painting = { sent: new Float64Array(3), rough: 0, soil: false };
  let turned = 0, count = 0;
  for (let k = 0; k < made.words.length / WORDS; k += 23) {
    const [x, y, z] = [0, 1, 2].map(a => f[k * WORDS + a]! + middle[a]!) as [number, number, number], e = 0.4 * fp, g = r.gap(x, y, z, 0.5 * fp);
    const way = [r.gap(x + e, y, z, 0.5 * fp) - g, r.gap(x, y + e, z, 0.5 * fp) - g, r.gap(x, y, z + e, 0.5 * fp) - g], long = Math.hypot(...way) || 1;
    const n = way.map(v => v / long) as [number, number, number];
    maker.paint(x, y, z, 1, fp, one, n);
    expect(Math.hypot(...one.facing!)).toBeCloseTo(1, 6);
    const apart = Math.acos(Math.min(1, one.facing!.reduce((sum, v, a) => sum + v * n[a]!, 0))) * 180 / Math.PI;
    turned += apart; count++;
  }
  expect(turned / count).toBeGreaterThan(0.5);
  expect(turned / count).toBeLessThan(40);
  expect(one.matte).toBeGreaterThan(0.45);
});
