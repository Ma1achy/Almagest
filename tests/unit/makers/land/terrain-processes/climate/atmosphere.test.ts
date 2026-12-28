/** The light of a star's surface against the study's own solver (cloud/stars-look-3, stars-close/atmosphere.py) at 14 wavelengths and 4 angles. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { atmosphere, LAM, ANGLE_COSINES } from '../../../../../../src/kinds/cosmos/star/atmosphere';
const known = JSON.parse(readFileSync(new URL('../../../../kinds/cosmos/star/atmosphere.json', import.meta.url), 'utf8')) as { n: number; at: number[]; um: number[]; angles: number[]; stars: { teff: number; logg: number; raw: number; light: number[][] }[] };
it('has the wavelengths of the study', () => { expect(LAM).toHaveLength(known.n); known.at.forEach((i, k) => expect(Math.abs(LAM[i]! / known.um[k]! - 1)).toBeLessThan(1e-12)); });
it.each(known.stars.map(s => [s.teff, s.logg, s] as const))('gives the light of a surface of %d K, log g %d', (T, g, s) => {
  const a = atmosphere(T, g); let most = 0, where = '';
  known.at.forEach((i, k) => known.angles.forEach((m, n) => { const off = Math.abs(a.light[i * ANGLE_COSINES.length + m]! / s.light[k]![n]! - 1); if (!(off <= most)) { most = off; where = `${known.um[k]} um, mu ${ANGLE_COSINES[m]}`; } }));
  expect(most, where).toBeLessThan(1e-4); expect(Math.abs(a.raw - s.raw)).toBeLessThan(1e-4);
});
