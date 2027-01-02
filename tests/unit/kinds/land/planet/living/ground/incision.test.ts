import { expect, it } from 'vitest';
import { CELLS, faceOf } from '../../../../../../../src/core/math/geometry/cube';
import { REACH } from '../../../../../../../src/makers/land/planet-sites/living/globe';
import { globeOf, livingPlaces, livingSheet } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { WORLDS } from '../../../../../../../src/makers/land/planet-sites/living/record';
import { bankRiseM } from '../../../../../../../src/makers/land/terrain/relief/bank';
import { CYCLE } from '../../../../../../../src/makers/land/terrain/relief/beds';

it('resolves the bedding only on exposed banks and joins the enclosing valley at both ends', () => {
  const top = CYCLE / 2;
  expect(bankRiseM(4, 0, 1)).toBe(0);
  expect(bankRiseM(4, top, 1)).toBe(top);
  expect(bankRiseM(4, top - 0.0001, 1)).toBeCloseTo(top, 3);
  expect(bankRiseM(4, top / 2, top)).toBe(top / 2);
  expect(bankRiseM(4, top / 2, 1)).not.toBe(bankRiseM(5, top / 2, 1));
});

it('reports discharge inside a bent channel and the cut continuing up its dry banks', () => {
  const planet = WORLDS.wet, radiusM = 6.2e6, globe = globeOf(planet, radiusM);
  const level = 11, scale = CELLS / 2 * 2 ** level, rivers = globe.rivers;
  let channels = 0, banks = 0;
  for (let i = 0; i < rivers.length && (!channels || !banks); i += REACH) {
    const { face, u, v } = faceOf([rivers[i]!, rivers[i + 1]!, rivers[i + 2]!]);
    const page = livingSheet({ planet, radiusM, globe }, face, level, Math.round((1 + u) * scale) - 16, Math.round((1 + v) * scale) - 16, 33, 33);
    for (let j = 0; j < page.h.length; j++) {
      if (page.flowM3S[j]! > 0 && page.water[j]! > 0) channels++;
      if (page.flowM3S[j] === 0 && page.incisionM[j]! > 0 && page.water[j] === 0) banks++;
    }
  }
  expect(channels).toBeGreaterThan(0);
  expect(banks).toBeGreaterThan(0);
});

it('cuts the same valley when queried alone or beside the channel in a wide page', () => {
  const planet = WORLDS.wet, radiusM = 6.2e6, source = globeOf(planet, radiusM);
  const level = 10, middle = CELLS / 2 * 2 ** level;
  const rivers = new Float32Array(REACH);
  rivers.set([1, 0, 0, 1, 0, 0.001, -16000, -16000, 100, 100]);
  const start = Uint32Array.from(source.start, (_, i) => i);
  const globe = { ...source, rivers, start, list: new Uint32Array(start.length - 1), basins: undefined };
  const w = { planet, radiusM, globe };
  const x0 = middle + 100, y0 = middle;
  const point = livingPlaces(w, 0, level, x0, y0, 1, 1);
  const wide = livingPlaces(w, 0, level, x0, y0, 1, 1, { x0: middle, y0, nx: 101, ny: 1 });
  point.fill(0);
  wide.fill(0);
  expect(wide.sheet.incisionM[0]).toBeGreaterThan(0);
  const uncut = livingSheet({ planet, radiusM, globe: { shore: source.shore } }, 0, level, x0, y0, 1, 1);
  expect(wide.sheet.crest[0]).toBeLessThan(uncut.crest[0]!);
  expect(point.sheet.h[0]).toBe(wide.sheet.h[0]);
});
