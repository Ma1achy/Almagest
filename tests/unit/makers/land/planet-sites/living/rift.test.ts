import { expect, it } from 'vitest';
import { laidSystem } from '../../../../../../src/universe/systems/laid';
import { surfaceOf } from '../../../../../../src/session/deep-field/dated-surface';
import { crustOf } from '../../../../../../src/makers/land/planet-sites/living/crust';
import { netOf } from '../../../../../../src/makers/land/planet-sites/living/net';

it('keeps active uplift on belts instead of making new rifts where opposite sides meet far from the axis', () => {
  const sol = laidSystem('sol');
  const { land, radiusM } = surfaceOf(sol, sol.bodies.find(body => body.name === 'Earth')!, 0n);
  const crust = crustOf(land!.planet!, radiusM), net = netOf(crust.n);
  const uplift = crust.upliftIndex;
  // source: crust-fields.ts starts a range at index 6 and saturates at 81.
  const high = Array.from(uplift.keys()).filter(i => net.same[i] === i && uplift[i]! >= 81);
  expect(high.length).toBeGreaterThan(0);
  const isolated = high.filter(i => net.near(i).every(j => uplift[j]! <= 6));
  expect(isolated.length).toBe(0);
});
