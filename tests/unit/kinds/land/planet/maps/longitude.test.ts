import { expect, it } from 'vitest';
import { gasMaps } from '../../../../../../src/kinds/land/planet/maps/bodies';
import { toward } from '../../../../../../src/kinds/land/planet/maps/projection';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';

it('reads east longitude in the direction of increasing cloud columns', () => {
  const cloud = new Uint8Array(4 * 2 * 4);
  cloud[0] = 255;
  const level = { size: [4, 2] as [number, number], layers: [cloud] };
  const maps = gasMaps({
    planet: { ...WORLDS.giant, like: 'jupiter' }, radiusM: 6e7,
    gas: { kind: 'jupiter', map: { rows: 2, levels: [level], mean: new Float32Array() } },
  });
  const clouds = maps.find(m => m.id === 'gas-cloud')!;
  expect(clouds.read(toward(-45, 45))).toBeCloseTo(100, 10);
  expect(clouds.read(toward(-45, -45))).toBeCloseTo(0, 10);
});
