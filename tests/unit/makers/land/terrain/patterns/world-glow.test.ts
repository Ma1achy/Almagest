import { expect, it } from 'vitest';
import { planckUm } from '../../../../../../src/core/physics/light/planck';
import { exitanceWm2 } from '../../../../../../src/core/physics/light/stellar';
import { glowK, landKind } from '../../../../../../src/makers/land/terrain/patterns/place';

it('heats the lava of Io until it sends the light that its old picture gave it', () => {
  const place = landKind('kind-w-io-sulphur'), { own } = place.land, out = { sent: new Float64Array(3), rough: 0, soil: false } as Parameters<typeof place.paint>[5];
  const fallsWm2Um = Math.PI * planckUm(0.62, 5772) * 50.3 / exitanceWm2(5772);
  let most = 0, glowing = 0;
  for (let x = -2500; x < 4500; x += 40) for (let y = 6000; y < 12000; y += 40) {
    place.paint(x, y, place.bed!(x, y, 4), 0, 4, out);
    if (!out.warm) continue;
    glowing++;
    most = Math.max(most, out.warm);
  }
  expect(own).toBeDefined();
  expect(glowing).toBeGreaterThan(20);
  // source: ESTIMATE of silicate lava on Io, 1,300 to 1,600 K (Keszthelyi et al. 2007)
  expect(most).toBeGreaterThan(1300);
  expect(most).toBeLessThan(1600);
  expect(planckUm(0.62, glowK(0.7, 50.3)) / fallsWm2Um).toBeCloseTo(0.7, 3);
  expect(glowK(0)).toBe(0);
});
