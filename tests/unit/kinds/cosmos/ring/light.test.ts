import { expect, it } from 'vitest';
import { ringedPlace, visit } from './ringed';

it('finds a ringed world in the seeded universe and lays its ring in the light picture', async () => {
  const found = await ringedPlace();
  const v = await visit();
  const { light, faults } = await v.settle();
  expect(light.rings.length).toBeGreaterThan(0);
}, 120000);
