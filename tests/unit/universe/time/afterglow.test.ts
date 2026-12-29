import { expect, it } from 'vitest';
import { cosmicSystemKey, cosmologyIn, NONE } from '../../../../src/universe/common';
import { momentAtCosmicGyr } from '../../../../src/universe/ages/cosmic-time';
import { COSMOLOGY } from '../../../../src/universe/time/epochs';
import { firstLightAt } from '../../../../src/universe/time/afterglow';
import { LAYER } from '../../../../src/kinds/cosmos/primordial/background/sky';
import primordial from '../../../../src/kinds/cosmos/primordial/plug';
import { facesFor } from '../../../../src/session/plug/faces';
import { valueOf } from '../../names/value';

it('places first light at the same distant wall as the primordial sky and the catalogue', () => {
  const wall = valueOf(firstLightAt(0n, NONE))!;
  expect(wall.radiusMpc).toBe(LAYER.middle);
  expect(wall.radiusMpc).toBe(COSMOLOGY.chiMax);
  expect(wall.observedTemperatureK).toBe(cosmologyIn(NONE).numbers.firstLightKelvin);
});

it('follows the light cone from before first light and uses the recipe in the bare verb', async () => {
  const how = { ...NONE, systems: { [cosmicSystemKey('hubbleOver100')]: .8 } };
  const wall = valueOf(firstLightAt(0n, how))!, before = momentAtCosmicGyr(wall.emittedGyr / 2, how);
  expect(valueOf(firstLightAt(before, how))).toBeNull();
  expect(wall.radiusMpc).not.toBe(LAYER.middle);
  const earlier = valueOf(firstLightAt(momentAtCosmicGyr(1, how), how))!;
  expect(earlier.radiusMpc).toBeLessThan(wall.radiusMpc);
  expect(earlier.observedTemperatureK).toBeGreaterThan(wall.observedTemperatureK);
  const universe = { seed: 1, how };
  const result = await primordial.verbs[0]!.answer({
    ...universe, moment: 0n, address: null, args: [], flags: {}, take: facesFor([primordial], universe)(primordial),
  });
  expect(valueOf(result)).toMatchObject({ ...wall, emitted: String(wall.emitted) });
});
