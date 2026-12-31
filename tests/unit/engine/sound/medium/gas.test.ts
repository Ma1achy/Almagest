import { expect, it } from 'vitest';
import { gasLaw, gasMedium, keeps } from '../../../../../src/engine/sound/medium/index';
import { mediumNamed } from '../../../../../src/engine/sound/medium/media';
import { sure } from '../ask';

const air = { temperatureK: 293.15, molarKg: 0.02896, humidity: 0, pressurePa: 101325 };

it('lets long waves through rarefied gas and loses short waves first', () => {
  const low = gasMedium({ ...air, pressurePa: 49 })!;
  expect(low).not.toBeNull();
  expect(keeps(low, 0, 10)).toBeGreaterThan(0.99);
  expect(keeps(low, 7, 10)).toBeLessThan(0.001);
  expect(gasLaw({ ...air, pressurePa: 0 })).toBeNull();
});

it('does not give helium oxygen resonances or assign heavy molecules the density of carbon dioxide', () => {
  const helium = sure(mediumNamed('helium'))!;
  expect(helium.lossPerM[4]).toBeLessThan(1e-5);
  const heavy = gasLaw({ ...air, molarKg: 0.06407, gases: { so2: 1 } })!;
  expect(heavy.densityKgM3).toBeGreaterThan(2.6);
  const loss = (o2: number) => gasLaw({ ...air, gases: { o2 } })!.lossPerM(500);
  expect(loss(1)).toBeGreaterThan(loss(0));
});
