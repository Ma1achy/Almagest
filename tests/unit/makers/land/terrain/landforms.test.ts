import { PLACE } from '../../../../../src/makers/land/terrain/landforms/scene';
import { valueOf } from '../../../names/value';
/** The dry landforms (cloud/landforms-dry) and those of fire (cloud/landforms-fire) as made ground, against what the old picture makers had at the same places. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { firePlace } from '../../../../../src/makers/land/terrain/landforms/fire/place';
import { type Painting, siteMaker } from '../../../../../src/makers/land/terrain/site';
import { CELLS, STORE } from '../../../../../src/core/math/geometry/cube';
import { lawOf } from '../../../../../src/makers/land/planet-sites/made/index';
import { makePage } from '../../../../../src/kinds/land/planet/land/page/index';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';

interface Old { id: string; um: number[]; at: number[][] }
const old = JSON.parse(readFileSync(new URL('../../../../fixtures/land-makers/landforms.json', import.meta.url), 'utf8')) as { dry: Old[]; fire: Old[] };
const one = (n: number): Painting => ({ sent: new Float64Array(n), rough: 0, soil: false });

it.each(old.dry)('$id: the same heights and colours', ({ id, um, at }) => {
  const q = valueOf(siteMaker(id, um)), n = um.length, o = one(n); let flat = 0, sent = 0;
  for (const [x, y, fp, steep, h, ...c] of at as [number, number, number, number, number, ...number[]][]) {
    if (Math.abs(q.height(x, y, fp) - h) < 1e-6) flat++;
    q.paint(x, y, h, steep, fp, o); [0, n >> 1, n - 1].forEach((k, i) => { sent = Math.max(sent, Math.abs(o.sent[k]! - c[i]!)); });
  }
  console.log(id, flat, 'of', at.length, 'places at the plain height; colour off', sent); expect(sent).toBeLessThan(1e-9); expect(flat).toBeGreaterThan(at.length / 4);
});
it.each(old.fire)('fire, $id: the same heights and colours', ({ id, at }) => {
  const q = firePlace(`fire-${id}`), o = one(3); let high = 0, sent = 0, dry = 0;
  for (const [x, y, fp, h, ...c] of at as [number, number, number, number, ...number[]][]) {
    high = Math.max(high, Math.abs(q.height(x, y, fp) - q.lift - h)); q.paint(x, y, h + q.lift, 0, fp, o);
    if (c.length) { dry++; c.forEach((v, k) => { sent = Math.max(sent, Math.abs(o.sent[k]! - v)); }); }
  }
  console.log(id, 'height off', high, 'colour off', sent, 'at', dry, 'dry places of', at.length); expect(high).toBeLessThan(1e-6); expect(sent).toBeLessThan(1e-6); expect(dry).toBeGreaterThan(10);
});
it('makes pages that meet, with the light law each place had', () => {
  const made = { site: 'cliffs-buttes', radiusM: 6.371e6, gravity: 9.81, air: 'dusty' } as const, w = world({ seed: 1, gravity: 9.81, oldestGyr: 1, made }, made.radiusM);
  const d = PLACE, n = 2 ** 14, i = Math.floor((d[1]! / d[0]! + 1) / 2 * n), j = Math.floor((d[2]! / d[0]! + 1) / 2 * n), t = performance.now(), a = makePage(w, 0, 14, i, j), ms = performance.now() - t, b = makePage(w, 0, 14, i + 1, j);
  let off = 0; for (let y = 0; y <= CELLS; y++) off = Math.max(off, Math.abs(a.midM + a.height[2 * ((y + 1) * STORE + 65)]! - b.midM - b.height[2 * ((y + 1) * STORE + 1)]!));
  console.log('page', ms.toFixed(0), 'ms, from', a.lowM.toFixed(0), 'to', a.highM.toFixed(0), 'm; step', off); expect(off).toBeLessThan(0.01); expect(a.highM - a.lowM).toBeGreaterThan(1);
  expect(lawOf({ made })).toEqual({ surge: 0, width: -1, hot: 0 }); expect(lawOf({ made: { ...made, soil: true } }).width).toBe(0.06); expect(lawOf({ made: { ...made, wet: true } }).surge).toBe(1);
});
