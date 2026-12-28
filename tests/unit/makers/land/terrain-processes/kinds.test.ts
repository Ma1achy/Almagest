import { valueOf } from '../../../names/value';
/** The lands of cloud/land-kinds and the rock of cloud/rock-look as made ground, against what the old picture maker's tiles held (fixture: nodes of its bake, every width). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeCloud } from '../../../../../src/makers/land/terrain-processes/cloud';
import { hasHanging } from '../../../../../src/makers/land/terrain-processes/hanging';
import { LAND_KINDS, landKind } from '../../../../../src/makers/land/terrain-processes/patterns/place';
import type { Painting } from '../../../../../src/makers/land/terrain-processes/site';
import { SIDE, WORDS, columnsIn, mesh } from '../../../../../src/kinds/land/hanging-rock/index';
import { CELLS, STORE } from '../../../../../src/core/math/cube';
import { makePage } from '../../../../../src/kinds/land/planet/land/page/index';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { LAND_VIEWS } from '../../../../../src/kinds/land/planet/land/views';

const old = JSON.parse(readFileSync(new URL('../../../../fixtures/land-makers/kinds.json', import.meta.url), 'utf8')) as { id: string; at: [number, number, number, number][] }[];
it.each(old)('$id: heights at every width', ({ id, at }) => {
  const q = landKind(`kind-${id}`), o: Painting = { sent: new Float64Array(3), rough: 0, soil: false }; let worst = 0;
  for (const [x, y, c, h] of at) {
    const level = q.land.water?.level(x, y) ?? -1e9; worst = Math.max(worst, Math.abs(q.height(x, y, c) - q.lift - Math.max(h, level)) / c);
    q.paint(x, y, q.height(x, y, c), 0.1, c, o); for (const v of o.sent) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1.2); }
    if (level > h + 0.1) expect(o.water).toBeCloseTo(1, 6);
  }
  console.log(id, 'worst off, cells', worst.toExponential(1)); expect(worst).toBeLessThan(1e-3);
}, 60000);
it('makes pages that meet', () => {
  const made = LAND_VIEWS.find(v => v.id === 'kind-stone-circles')!.made as { radiusM: number }, w = world({ seed: 1, gravity: 9.81, oldestGyr: 1, made: made as never }, made.radiusM), n = 2 ** 16, i = Math.floor((-0.2 / 0.88 + 1) / 2 * n), j = Math.floor((0.4 / 0.88 + 1) / 2 * n), t = performance.now(), a = makePage(w, 0, 16, i, j), ms = performance.now() - t, b = makePage(w, 0, 16, i + 1, j);
  let off = 0; for (let y = 0; y <= CELLS; y++) off = Math.max(off, Math.abs(a.midM + a.height[2 * ((y + 1) * STORE + 65)]! - b.midM - b.height[2 * ((y + 1) * STORE + 1)]!)); console.log('page', ms.toFixed(0), 'ms, step', off); expect(off).toBeLessThan(0.02);
}, 60000);
it('close rock stands as columns cut small, and only where the old scene had bodies', () => {
  expect(LAND_KINDS.filter(hasHanging).length).toBeGreaterThan(15); expect(hasHanging('kind-spring-ground')).toBe(false); expect(hasHanging('rock-balls')).toBe(false);
  const all = valueOf(columnsIn('rock-granite', [-6, 2, 6, 14])), side = all[0]!.side, t = performance.now(), made = all.map(c => mesh(c, 20)), full = made.filter(m => m.index.length > 0).length, one = performance.now(), fine = mesh(all[all.length >> 1]!, 128);
  console.log('granite:', all.length, 'columns of', side, 'm,', full, 'with a face,', (one - t).toFixed(0), 'ms; one cut fine', (performance.now() - one).toFixed(0), 'ms,', fine.words.length / WORDS, 'corners'); expect(side).toBeLessThan(SIDE); expect(full).toBeGreaterThan(8);
}, 300000);
it('steams where its land did', () => { const c = valueOf(makeCloud({ site: 'kind-geyser', sun: [0.6, 0.5, 0.62] })); console.log('geyser', [...c.words.slice(0, 3)].join('x'), 'thickest', c.most.toPrecision(3), 'at', c.at.map(x => x.toFixed(1)).join(' ')); expect(c.most).toBeGreaterThan(0.01); expect(c.at[2]).toBeGreaterThan(0); }, 120000);
