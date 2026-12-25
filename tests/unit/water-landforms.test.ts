/** The water landforms of cloud/landforms-water as made ground, against what the old picture maker's own drawer had at the same places (fixture: height, liquid, colour of dry ground). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { waterPlace } from '../../src/land-makers/landforms-water/place';
import { EAST, NORTH, PLACE } from '../../src/land-makers/landforms/scene';
import { CELLS, STORE, faceOf, texelM } from '../../src/photometric/body/land/cube';
import { onOld } from '../../src/photometric/body/land/made';
import { makePage } from '../../src/photometric/body/land/page';
import { world } from '../../src/photometric/body/land/relief';
import type { V3 } from '../../src/photometric/body/light';

const old = JSON.parse(readFileSync(new URL('../fixtures/land-makers/water.json', import.meta.url), 'utf8')) as { id: string; at: number[][] }[];
it.each(old)('$id: the same heights, shore and colours', ({ id, at }) => {
  const q = waterPlace(`water-${id}`), o = { sent: new Float64Array(3), rough: 0, soil: false, water: 0 }; let high = 0, sent = 0, wet = 0;
  for (const [x, y, fp, h, w, ...rgb] of at as [number, number, number, number, number, ...number[]][]) {
    const z = Math.max(h, w); high = Math.max(high, Math.abs(q.height(x, y, fp) - q.lift - z)); q.paint(x, y, z + q.lift, 0.3, fp, o);
    if (w > h) { wet++; expect(Math.min(...o.sent)).toBeGreaterThanOrEqual(0); expect(Math.max(...o.sent)).toBeLessThanOrEqual(1); } else { expect(o.water).toBe(0); rgb.forEach((v, k) => { sent = Math.max(sent, Math.abs(v - o.sent[k]!)); }); }
  }
  console.log(id, at.length, 'places,', wet, 'wet; height off', high, 'm, colour off', sent); expect(high).toBeLessThan(1e-9); expect(sent).toBeLessThan(1e-9);
}, 120000);
it('lies in the pages where the plane says, with its water', () => {
  const q = waterPlace('water-coast'), R = q.region.R, half = q.region.n * q.region.dx / 2, w = world({ seed: 1, gravity: 9.81, oldestGyr: 1, made: { site: 'water-coast', radiusM: R, gravity: 9.81, wet: true, air: 'earth' } }, R);
  let shown = 0, dry = 0;
  for (const [X, Y] of [[400, 300], [700, 900], [1200, 1300]] as const) for (const level of [14, 17]) {
    const x = (X - half) / R, y = (Y - half) / R, d = onOld([0, 1, 2].map(i => PLACE[i]! * Math.sqrt(1 - x * x - y * y) + EAST[i]! * x + NORTH[i]! * y) as V3), { face, u, v } = faceOf(d), n = 2 ** level, i = Math.floor((u + 1) / 2 * n), j = Math.floor((v + 1) / 2 * n), t = performance.now(), p = makePage(w, face, level, i, j), ms = performance.now() - t;
    const a = Math.round(((u + 1) / 2 * n - i) * CELLS) + 1, b = Math.round(((v + 1) / 2 * n - j) * CELLS) + 1, k = b * STORE + a, h = p.midM + p.height[2 * k]!, own = q.height(X, Y, texelM(R, level)), wet = p.state[4 * k + 2]!;
    console.log(X, Y, 'level', level, ms.toFixed(0), 'ms; page', h.toFixed(2), 'own', own.toFixed(2), 'water', wet);
    expect(Math.abs(h - own)).toBeLessThan(3 * texelM(R, level)); if (wet > 100) shown++; else if (!wet) dry++;
  }
  expect(shown).toBeGreaterThan(0); expect(dry).toBeGreaterThan(0);
}, 120000);
