import { expect, it } from 'vitest';
import { cellLevel } from '../../../../../../../src/engine/run/things/strewn';
import { faceOf } from '../../../../../../../src/core/math/geometry/cube';
import { sheet, world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { REACH } from '../../../../../../../src/makers/land/planet-sites/living/globe';
import { globeOf, type LivingSheet } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { livingScene } from '../../../../../../../src/kinds/land/planet/living/example';

it('every river of the map runs over the ground: a line across it meets its water', () => {
  const w = livingScene('wet').spheres.find(x => x.id === 'world')!, W = world(w.land!, w.radiusM), r = globeOf(w.planet!, w.radiusM).rivers, n = r.length / REACH, level = cellLevel(w.radiusM, 4000), N = 64 * 2 ** level, dry: number[] = [];
  for (let i = 0; i < 160; i++) {
    const id = Math.floor((i + 0.5) * n / 160), o = id * REACH;
    if (r[o + 6]! <= 1) continue;
    const q = faceOf([0, 1, 2].map(k => (r[o + k]! + r[o + 3 + k]!) / 2) as never), x = Math.round((q.u + 1) / 2 * N), y = Math.round((q.v + 1) / 2 * N);
    const met = [0, 1].some(turn => { const s = sheet(W, q.face, level, turn ? x - 1 : x - 400, turn ? y - 400 : y - 1, turn ? 3 : 800, turn ? 800 : 3) as LivingSheet; return s.water.some((v, j) => v > 0.125 && s.h[j]! > 1); });
    if (!met) dry.push(id);
  }
  expect(dry).toEqual([]);
});
