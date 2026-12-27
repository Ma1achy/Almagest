import { expect, it } from 'vitest';
import { openCatalogue } from '../../../../src/universe/catalogue/index';
import { KNOTS } from '../../../../src/universe/interface';
import { unresolved } from '../../../../src/universe/sky/index';

it('has the light of all galaxies together of the order that is measured: 3 to 20 nW a square metre and steradian in visible light', async () => {
  const mean = await openCatalogue().mean({ magnitude: 5 }), [red] = unresolved(mean, KNOTS, [0.62]);
  // nMgy a square arcsecond to nu I_nu
  const nW = red! * 3.6307805e-32 * (648000 / Math.PI) ** 2 * 2.99792458e14 / 0.62 * 1e9;
  expect(nW).toBeGreaterThan(3); expect(nW).toBeLessThan(20);
}, 60000);
