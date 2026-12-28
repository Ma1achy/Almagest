/** The Sun's table of light by temperature and angle against the study's (cloud/stars-look-3, stars-close/star.py, Table), at three wavelengths. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { lightTable, readLight, starLight, surfacesOf } from '../../../../../src/kinds/cosmos/star/sun/light';
import { sunLaws } from '../../../../../src/makers/cosmos/magnetism/star/sun-rows';
const k = JSON.parse(readFileSync(new URL('./sun/light.json', import.meta.url), 'utf8')) as { teff: number; logg: number; lum: number; radius: number; period: number; seed: number; um: number[]; T: number[]; mu: number[]; light: number[][][]; surfaces: number[] };
it('gives the light the study gives, from umbra to faculae and from the middle to the edge', () => {
  const asks = surfacesOf(sunLaws(k), k.logg); asks.forEach((a, i) => expect(Math.abs(a.teff - k.surfaces[i]!)).toBeLessThan(.06));
  const table = lightTable(asks.map(a => starLight.jobs.surface.run(a)), { channels: k.um.map(u => [[u, 1]]) as never, z: 0 }); let most = 0;
  k.T.forEach((T, i) => k.mu.forEach((mu, j) => k.um.forEach((_, c) => { most = Math.max(most, Math.abs(Math.exp(readLight(table, asks, T, mu, c)) / k.light[c]![i]![j]! - 1)); })));
  expect(most).toBeLessThan(1e-3);
}, 60000);
